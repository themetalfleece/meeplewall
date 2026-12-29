import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";
import { hostname } from "node:os";
import {
  type SentryIngestStub,
  startSentryIngestStub,
} from "@meeplewall/error-report/testing/ingest-stub";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ErrorReport, ErrorReportingConfig } from "./error-reporting.ts";
import { JsonLogger, LOG_LEVELS } from "./logger.ts";
import {
  createWorkerId,
  logIdleConnectionErrors,
  type RunnableWorker,
  runWorkerProcess,
  type StartedWorker,
  type WorkerProcessConfig,
} from "./worker-process.ts";

const logEntrySchema = z.looseObject({
  level: z.enum(LOG_LEVELS),
  message: z.string(),
});

const startedEntrySchema = z.looseObject({
  message: z.literal("Test worker started"),
  workerId: z.string(),
  healthPort: z.number(),
  sentry: z.enum(["on", "off"]),
});

const REPORTING_OFF: ErrorReportingConfig = {
  dsn: undefined,
  release: undefined,
  environment: "local",
};

/** Runs until stopped, recording each call in `events`. */
class FakeWorker implements RunnableWorker {
  isStopping = false;
  readonly #events: string[];
  #finish: () => void = () => {};

  constructor(events: string[]) {
    this.#events = events;
  }

  stop(): void {
    this.#events.push("stop");
    this.isStopping = true;
    this.#finish();
  }

  async run(): Promise<void> {
    this.#events.push("run");
    await new Promise<void>((resolve) => {
      this.#finish = resolve;
    });
    this.#events.push("run returned");
  }
}

/** A port free a moment ago: taken from the system, then released. */
async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0);
  await once(server, "listening");
  const address = server.address();
  server.close();
  await once(server, "close");
  if (address === null || typeof address === "string") {
    throw new Error("The probe server has no port");
  }

  return address.port;
}

function parseLines(lines: string[]) {
  return lines.map((line) => logEntrySchema.parse(JSON.parse(line)));
}

/** A worker process wired to fakes, with every log line and lifecycle event captured. */
function startFakeProcess({
  config = { logLevel: "info", healthPort: 0, errorReporting: REPORTING_OFF },
  overrides = {},
}: {
  config?: WorkerProcessConfig;
  overrides?: Partial<StartedWorker>;
} = {}) {
  const lines: string[] = [];
  const events: string[] = [];
  const signals = new EventEmitter();
  const worker = new FakeWorker(events);

  const exitCode = runWorkerProcess({
    name: "Test worker",
    stoppingMessage: "Stopping after the current task",
    loadConfig: () => config,
    start: () => {
      return Promise.resolve({
        worker,
        ping: () => Promise.resolve(),
        close: () => {
          events.push("close");
          return Promise.resolve();
        },
        ...overrides,
      });
    },
    write: (line) => lines.push(line),
    signals,
  });

  /** Resolves once the worker runs, which is after the signal listeners are attached. */
  async function running(): Promise<void> {
    await vi.waitFor(() => {
      expect(events).toContain("run");
    });
  }

  /** The started log line, once the process is running. */
  async function startedEntry() {
    await running();
    const startedLine = lines.find((line) =>
      line.includes("Test worker started")
    );
    return startedEntrySchema.parse(JSON.parse(startedLine ?? ""));
  }

  async function healthUrl(): Promise<string> {
    const { healthPort } = await startedEntry();
    return `http://127.0.0.1:${healthPort}/healthz`;
  }

  async function stop(signal: NodeJS.Signals = "SIGTERM"): Promise<number> {
    signals.emit(signal, signal);
    return exitCode;
  }

  return {
    lines,
    events,
    worker,
    running,
    startedEntry,
    healthUrl,
    stop,
  };
}

describe("runWorkerProcess", () => {
  it("logs the start with its worker id, the port /healthz is on and error reporting off", async () => {
    const fake = startFakeProcess();

    const started = await fake.startedEntry();
    await fake.stop();

    expect(started.workerId.startsWith(`${hostname()}-`)).toBe(true);
    expect(started.healthPort).toBeGreaterThan(0);
    expect(started.sentry).toBe("off");
  });

  it("answers /healthz with 200 while the worker runs and the ping resolves", async () => {
    const fake = startFakeProcess();

    const response = await fetch(await fake.healthUrl());
    await fake.stop();

    expect(response.status).toBe(200);
  });

  it("answers /healthz with 503 when the ping rejects", async () => {
    const fake = startFakeProcess({
      overrides: {
        ping: () => Promise.reject(new Error("connection refused")),
      },
    });

    const response = await fetch(await fake.healthUrl());
    await fake.stop();

    expect(response.status).toBe(503);
  });

  it("answers /healthz with 503 once the worker is stopping", async () => {
    const fake = startFakeProcess();
    const url = await fake.healthUrl();
    fake.worker.isStopping = true;

    const response = await fetch(url);
    await fake.stop();

    expect(response.status).toBe(503);
  });

  it("answers /healthz with 503 while start prepares, then 200 while it stands by and the ping resolves", async () => {
    const healthPort = await freePort();
    const signals = new EventEmitter();
    const events: string[] = [];
    const steps = new EventEmitter();
    let isDatabaseUp = true;
    const ping = () =>
      isDatabaseUp ? Promise.resolve() : Promise.reject(new Error("down"));
    const health = () =>
      fetch(`http://127.0.0.1:${healthPort}/healthz`).then(
        (response) => response.status,
        () => undefined
      );

    const exitCode = runWorkerProcess({
      name: "Test worker",
      stoppingMessage: "Stopping",
      loadConfig: () => ({
        logLevel: "error",
        healthPort,
        errorReporting: REPORTING_OFF,
      }),
      start: async ({ onStandby }) => {
        await once(steps, "prepared");
        onStandby(ping);
        await once(steps, "alone");
        return {
          worker: new FakeWorker(events),
          ping,
          close: () => Promise.resolve(),
        };
      },
      write: () => undefined,
      signals,
    });

    await vi.waitFor(async () => {
      expect(await health()).toBe(503);
    });
    steps.emit("prepared");
    await vi.waitFor(async () => {
      expect(await health()).toBe(200);
    });
    expect(events).toEqual([]);
    isDatabaseUp = false;
    expect(await health()).toBe(503);
    isDatabaseUp = true;
    steps.emit("alone");
    await vi.waitFor(() => {
      expect(events).toContain("run");
    });
    expect(await health()).toBe(200);

    signals.emit("SIGTERM", "SIGTERM");
    expect(await exitCode).toBe(0);
  });

  it.each(["SIGTERM", "SIGINT"] as const)(
    "on %s lets the worker finish, then closes the health server, then what start opened",
    async (signal) => {
      let url = "";
      let healthWhileClosing = "";
      const fake = startFakeProcess({
        overrides: {
          close: async () => {
            healthWhileClosing = await fetch(url).then(
              () => "open",
              () => "closed"
            );
          },
        },
      });
      url = await fake.healthUrl();

      const exitCode = await fake.stop(signal);

      expect(exitCode).toBe(0);
      expect(fake.events).toEqual(["run", "stop", "run returned"]);
      expect(healthWhileClosing).toBe("closed");
      expect(parseLines(fake.lines)).toEqual([
        expect.objectContaining({
          level: "info",
          message: "Test worker started",
        }),
        expect.objectContaining({
          level: "info",
          message: "Stopping after the current task",
          signal,
        }),
        expect.objectContaining({
          level: "info",
          message: "Test worker stopped",
        }),
      ]);
    }
  );

  it("drops log lines below the configured level", async () => {
    const fake = startFakeProcess({
      config: {
        logLevel: "warn",
        healthPort: 0,
        errorReporting: REPORTING_OFF,
      },
    });

    await fake.running();
    const exitCode = await fake.stop();

    expect(exitCode).toBe(0);
    expect(fake.events).toEqual(["run", "stop", "run returned", "close"]);
    expect(fake.lines).toEqual([]);
  });

  it("logs a crash in loadConfig at error level, never starts, and exits 1", async () => {
    const lines: string[] = [];
    let started = false;

    const exitCode = await runWorkerProcess({
      name: "Test worker",
      stoppingMessage: "Stopping",
      loadConfig: () => {
        throw new Error("Invalid environment. LOG_LEVEL: Required");
      },
      start: () => {
        started = true;
        return Promise.reject(new Error("unreachable"));
      },
      write: (line) => lines.push(line),
      signals: new EventEmitter(),
    });

    expect(exitCode).toBe(1);
    expect(started).toBe(false);
    expect(parseLines(lines)).toEqual([
      expect.objectContaining({
        level: "error",
        message: "Test worker crashed",
        error: "Invalid environment. LOG_LEVEL: Required",
      }),
    ]);
  });

  it("closes the health server and what start opened when the worker crashes, and exits 1", async () => {
    const lines: string[] = [];
    const events: string[] = [];

    const exitCode = await runWorkerProcess({
      name: "Test worker",
      stoppingMessage: "Stopping",
      loadConfig: () => ({
        logLevel: "error",
        healthPort: 0,
        errorReporting: REPORTING_OFF,
      }),
      start: () =>
        Promise.resolve({
          worker: {
            isStopping: false,
            stop: () => undefined,
            run: () => Promise.reject(new Error("lock lost")),
          },
          ping: () => Promise.resolve(),
          close: () => {
            events.push("close");
            return Promise.resolve();
          },
        }),
      write: (line) => lines.push(line),
      signals: new EventEmitter(),
    });

    expect(exitCode).toBe(1);
    expect(events).toEqual(["close"]);
    expect(parseLines(lines)).toEqual([
      expect.objectContaining({
        level: "error",
        message: "Test worker crashed",
        error: "lock lost",
      }),
    ]);
  });

  it("logs a crash in start, closes the health server and exits 1", async () => {
    const lines: string[] = [];
    const healthPort = await freePort();

    const exitCode = await runWorkerProcess({
      name: "Test worker",
      stoppingMessage: "Stopping",
      loadConfig: () => ({
        logLevel: "error",
        healthPort,
        errorReporting: REPORTING_OFF,
      }),
      start: () => Promise.reject(new Error("migration failed")),
      write: (line) => lines.push(line),
      signals: new EventEmitter(),
    });

    expect(exitCode).toBe(1);
    expect(parseLines(lines)).toEqual([
      expect.objectContaining({
        level: "error",
        message: "Test worker crashed",
        error: "migration failed",
      }),
    ]);
    await expect(
      fetch(`http://127.0.0.1:${healthPort}/healthz`)
    ).rejects.toThrow();
  });
});

describe("createWorkerId", () => {
  it("names the host and process, then a random suffix", () => {
    const workerId = createWorkerId();

    expect(workerId.startsWith(`${hostname()}-${process.pid}-`)).toBe(true);
    expect(workerId).toMatch(/-[0-9a-f]{8}$/);
  });

  it("differs between calls in one process", () => {
    expect(createWorkerId()).not.toBe(createWorkerId());
  });
});

describe("logIdleConnectionErrors", () => {
  it("logs and reports each error the pool emits, the error whole", () => {
    const lines: string[] = [];
    const reports: ErrorReport[] = [];
    const pool = new EventEmitter();
    const error = new Error(
      "terminating connection due to administrator command"
    );

    logIdleConnectionErrors({
      pool,
      logger: new JsonLogger({
        write: (line) => lines.push(line),
        level: "error",
      }),
      reportError: (report) => reports.push(report),
    });
    pool.emit("error", error);

    expect(reports).toEqual([
      { message: "Idle database connection failed", error },
    ]);
    expect(reports[0]?.error).toBe(error);
    expect(parseLines(lines)).toEqual([
      expect.objectContaining({
        level: "error",
        message: "Idle database connection failed",
        error: "terminating connection due to administrator command",
      }),
    ]);
  });

  it("logs and reports nothing while the pool is quiet", () => {
    const lines: string[] = [];
    const reports: ErrorReport[] = [];

    logIdleConnectionErrors({
      pool: new EventEmitter(),
      logger: new JsonLogger({
        write: (line) => lines.push(line),
        level: "info",
      }),
      reportError: (report) => reports.push(report),
    });

    expect(lines).toEqual([]);
    expect(reports).toEqual([]);
  });
});

const eventSchema = z.looseObject({
  exception: z.object({
    values: z.array(z.looseObject({ type: z.string(), value: z.string() })),
  }),
  extra: z.record(z.string(), z.unknown()),
});

/** A worker whose `run` rejects with `error` as soon as it starts. */
function crashingWorker(error: Error): StartedWorker {
  return {
    worker: {
      isStopping: false,
      stop: () => undefined,
      run: () => Promise.reject(error),
    },
    ping: () => Promise.resolve(),
    close: () => Promise.resolve(),
  };
}

/**
 * Starts an ingest that takes each envelope's request and never answers it, counting the
 * connections the client has closed.
 */
async function startSilentIngest() {
  let closedConnections = 0;
  const server = createServer(() => {});
  server.on("connection", (socket) => {
    socket.once("close", () => {
      closedConnections += 1;
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "localhost", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The silent ingest has no port");
  }

  return {
    dsn: `http://e2epublickey@localhost:${address.port}/1`,
    closedConnections: () => closedConnections,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}

describe("runWorkerProcess with error reporting", () => {
  let ingest: SentryIngestStub;

  beforeAll(async () => {
    ingest = await startSentryIngestStub({ port: 0 });
  });

  afterAll(async () => {
    await ingest.close();
  });

  it("logs error reporting as on, and hands start a reporter that sends", async () => {
    const lines: string[] = [];
    const before = ingest.envelopes().length;
    const signals = new EventEmitter();
    const events: string[] = [];
    const worker = new FakeWorker(events);

    const exitCode = runWorkerProcess({
      name: "Test worker",
      stoppingMessage: "Stopping",
      loadConfig: () => ({
        logLevel: "info",
        healthPort: 0,
        errorReporting: {
          dsn: ingest.dsn,
          release: undefined,
          environment: "local",
        },
      }),
      start: ({ reportError }) => {
        reportError({ message: "Job failed", error: new Error("job failed") });
        return Promise.resolve({
          worker,
          ping: () => Promise.resolve(),
          close: () => Promise.resolve(),
        });
      },
      write: (line) => lines.push(line),
      signals,
    });
    await vi.waitFor(() => {
      expect(events).toContain("run");
    });
    signals.emit("SIGTERM", "SIGTERM");

    expect(await exitCode).toBe(0);
    const startedLine = lines.find((line) =>
      line.includes("Test worker started")
    );
    expect(startedEntrySchema.parse(JSON.parse(startedLine ?? "")).sentry).toBe(
      "on"
    );
    // Sent before the process returns: the clean stop waits for it too.
    expect(ingest.envelopes()).toHaveLength(before + 1);
  });

  it("reports a crash, the error whole, before it returns 1", async () => {
    const lines: string[] = [];
    const before = ingest.envelopes().length;

    const exitCode = await runWorkerProcess({
      name: "Test worker",
      stoppingMessage: "Stopping",
      loadConfig: () => ({
        logLevel: "error",
        healthPort: 0,
        errorReporting: {
          dsn: ingest.dsn,
          release: undefined,
          environment: "local",
        },
      }),
      start: () =>
        Promise.resolve(crashingWorker(new TypeError("the lock is gone"))),
      write: (line) => lines.push(line),
      signals: new EventEmitter(),
    });

    // Read at once, with no wait: the report was sent before runWorkerProcess returned.
    const envelopes = ingest.envelopes().slice(before);
    expect(exitCode).toBe(1);
    expect(envelopes).toHaveLength(1);
    const event = eventSchema.parse(envelopes[0]?.lines[2]);
    expect(event.exception.values).toEqual([
      expect.objectContaining({ type: "TypeError", value: "the lock is gone" }),
    ]);
    expect(event.extra).toEqual({ logMessage: "Test worker crashed" });
    expect(parseLines(lines)).toEqual([
      expect.objectContaining({
        level: "error",
        message: "Test worker crashed",
        error: "the lock is gone",
      }),
    ]);
  });

  it("gives up on a crash report Sentry does not answer after 2 seconds, closing its request, and still returns 1", async () => {
    const silent = await startSilentIngest();
    const startedAt = performance.now();

    const exitCode = await runWorkerProcess({
      name: "Test worker",
      stoppingMessage: "Stopping",
      loadConfig: () => ({
        logLevel: "error",
        healthPort: 0,
        errorReporting: {
          dsn: silent.dsn,
          release: undefined,
          environment: "local",
        },
      }),
      start: () => Promise.resolve(crashingWorker(new Error("lock lost"))),
      write: () => undefined,
      signals: new EventEmitter(),
    });
    const elapsed = performance.now() - startedAt;
    // The abandoned request's socket is closed, so nothing keeps the process alive.
    await vi.waitFor(
      () => {
        expect(silent.closedConnections()).toBe(1);
      },
      { timeout: 500 }
    );
    await silent.close();

    expect(exitCode).toBe(1);
    expect(elapsed).toBeGreaterThanOrEqual(1_900);
    expect(elapsed).toBeLessThan(3_000);
  });
});
