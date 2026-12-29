import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import {
  type ErrorReporter,
  type ErrorReportingConfig,
  REPORT_FLUSH_MILLISECONDS,
  type ReportError,
  startErrorReporting,
} from "./error-reporting.ts";
import { type HealthCheck, HealthServer } from "./health-server.ts";
import { describeError, JsonLogger, type LogLevel } from "./logger.ts";

const HEALTH_CHECK_TIMEOUT_MILLISECONDS = 2_000;

/** What a worker process runs until SIGTERM or SIGINT. */
export interface RunnableWorker {
  readonly isStopping: boolean;
  /** Asks `run` to return once the work in hand is finished. */
  stop(): void;
  run(): Promise<void>;
}

/** The settings every worker's env module resolves. */
export interface WorkerProcessConfig {
  logLevel: LogLevel;
  healthPort: number;
  errorReporting: ErrorReportingConfig;
}

/** The worker `start` built, and how to check and release what it opened. */
export interface StartedWorker {
  worker: RunnableWorker;
  /** Rejects when a backing service is down, which fails the health check. */
  ping: () => Promise<unknown>;
  /** Releases what `start` opened, once the worker and the health server have stopped. */
  close: () => Promise<void>;
}

/** Where shutdown signals come from: `process`, or an emitter in tests. */
export interface SignalSource {
  once(
    signal: NodeJS.Signals,
    listener: (signal: NodeJS.Signals) => void
  ): unknown;
}

/** A pool that emits `error` when an idle connection drops, such as a `pg.Pool`. */
export interface ConnectionPool {
  on(event: "error", listener: (error: Error) => void): unknown;
}

/** What `start` is handed. */
export interface StartContext<Config extends WorkerProcessConfig> {
  config: Config;
  logger: JsonLogger;
  /** Sends an error to Sentry when the worker's DSN is set; the job worker takes it. */
  reportError: ReportError;
  /**
   * Says the worker is ready but for another process that must leave first: from here to the end of
   * `start`, `/healthz` is 200 while `ping` resolves. A deploy that stops the old process only once
   * the new one is healthy would otherwise wait for ever.
   */
  onStandby: (ping: () => Promise<unknown>) => void;
}

export interface WorkerProcessOptions<Config extends WorkerProcessConfig> {
  /** Starts the lifecycle log lines: `<name> started`, `stopped` and `crashed`. */
  name: string;
  /** Logged with the signal when one arrives, such as `Stopping after the current job`. */
  stoppingMessage: string;
  loadConfig: () => Config;
  start: (context: StartContext<Config>) => Promise<StartedWorker>;
  /** Receives each log line. Defaults to stdout. */
  write?: (line: string) => void;
  /** Defaults to `process`. */
  signals?: SignalSource;
}

/** Writes a log line to stdout, for whatever collects the container's output. */
export function writeStdout(line: string): void {
  process.stdout.write(line);
}

/** Unique per process and readable in the logs: `<host>-<pid>-<random>`. */
export function createWorkerId(): string {
  return `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
}

/**
 * Logs and reports an idle connection dropping, which Node would otherwise treat as an uncaught
 * error.
 */
export function logIdleConnectionErrors({
  pool,
  logger,
  reportError,
}: {
  pool: ConnectionPool;
  logger: JsonLogger;
  reportError: ReportError;
}): void {
  pool.on("error", (error) => {
    const message = "Idle database connection failed";
    logger.error(message, { error: describeError(error) });
    reportError({ message, error });
  });
}

async function runStarted<Config extends WorkerProcessConfig>({
  options: { name, stoppingMessage, start, signals },
  config,
  reporter,
  write,
}: {
  options: WorkerProcessOptions<Config>;
  config: Config;
  reporter: ErrorReporter;
  write: (line: string) => void;
}): Promise<void> {
  const logger = new JsonLogger({ write, level: config.logLevel });
  const workerId = createWorkerId();
  let check: HealthCheck = () => Promise.resolve(false);
  // Listens before `start`, which may stand by for longer than a deploy waits for a healthy worker.
  const healthServer = await HealthServer.start({
    port: config.healthPort,
    timeoutMilliseconds: HEALTH_CHECK_TIMEOUT_MILLISECONDS,
    check: () => check(),
  });
  const started = await start({
    config,
    logger,
    reportError: reporter.report,
    onStandby: (ping) => {
      check = async () => {
        await ping();
        return true;
      };
    },
  }).catch(async (error: unknown) => {
    await healthServer.close();
    throw error;
  });
  const { worker, ping, close } = started;
  check = async () => {
    if (worker.isStopping) {
      return false;
    }
    await ping();
    return true;
  };

  const shutDown = (signal: NodeJS.Signals) => {
    logger.info(stoppingMessage, { signal });
    worker.stop();
  };
  const signalSource = signals ?? process;
  signalSource.once("SIGTERM", shutDown);
  signalSource.once("SIGINT", shutDown);

  logger.info(`${name} started`, {
    workerId,
    healthPort: healthServer.port,
    sentry: reporter.isEnabled ? "on" : "off",
  });
  // A worker that crashes still releases what it holds, so the process can exit.
  try {
    await worker.run();
  } finally {
    await healthServer.close();
    await close();
  }
  logger.info(`${name} stopped`, { workerId });
}

/**
 * Runs a worker process: loads its config, starts error reporting when the config names a DSN,
 * serves `/healthz`, starts the worker, and on SIGTERM or SIGINT lets the work in hand
 * finish before closing the health server and then whatever `start` opened. `/healthz` is 200 only
 * while the worker runs, or stands by (`onStandby`), and `ping` resolves within 2 seconds. When the worker's `run` rejects, both
 * are still closed before the crash is logged. A crash after the config loaded is also reported,
 * and the process waits up to 2 seconds for the report to be sent before it returns, as it does for
 * any report still in flight after a clean stop. A config that fails to load is logged only: the
 * DSN is part of it.
 *
 * @returns The exit code: 0 after a clean stop, 1 after logging a crash.
 */
export async function runWorkerProcess<Config extends WorkerProcessConfig>(
  options: WorkerProcessOptions<Config>
): Promise<number> {
  const write = options.write ?? writeStdout;
  // Reports a crash before LOG_LEVEL is known. Errors pass every level, so this drops nothing.
  const crashLogger = new JsonLogger({ write, level: "error" });
  let reporter: ErrorReporter | undefined;

  try {
    const config = options.loadConfig();
    reporter = await startErrorReporting(config.errorReporting);
    await runStarted({ options, config, reporter, write });
    await reporter.close(REPORT_FLUSH_MILLISECONDS);
    return 0;
  } catch (error) {
    const message = `${options.name} crashed`;
    crashLogger.error(message, { error: describeError(error) });
    reporter?.report({ message, error });
    await reporter?.close(REPORT_FLUSH_MILLISECONDS);
    return 1;
  }
}
