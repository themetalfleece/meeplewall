import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import path from "node:path";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { afterEach, describe, expect, it } from "vitest";

// Two of the worker's real entries on one database, as a deploy runs them that stops the old
// worker only once the new one is healthy. Nothing is queued, so neither calls BGG.

const serverUrl = await resolveTestServerUrl();
const appDirectory = path.dirname(import.meta.dirname);

interface RunningWorker {
  child: ChildProcess;
  output: () => string;
  /** The status of its `/healthz`, or undefined while nothing listens. */
  health: () => Promise<number | undefined>;
}

/** A port free a moment ago: taken from the system, then released. */
async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  server.close();
  await once(server, "close");
  if (address === null || typeof address === "string") {
    throw new Error("The probe server has no port");
  }

  return address.port;
}

describe.skipIf(serverUrl === undefined)("a second sync worker", () => {
  const children: ChildProcess[] = [];
  const database = useTestDatabase(serverUrl);

  afterEach(async () => {
    for (const child of children.splice(0)) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await once(child, "exit");
      }
    }
  });

  async function startWorker(databaseUrl: string): Promise<RunningWorker> {
    const port = await freePort();
    const child = spawn(process.execPath, ["src/main.ts"], {
      cwd: appDirectory,
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: databaseUrl,
        BGG_USER_AGENT: "meeplewall tests",
        BGG_API_TOKEN: "a-bgg-token",
        WEB_INTERNAL_URL: "http://127.0.0.1:1",
        INTERNAL_REVALIDATE_SECRET: "a-revalidate-secret-of-at-least-32-chars",
        SYNC_WORKER_HEALTH_PORT: String(port),
        LOG_LEVEL: "info",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    children.push(child);
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });

    return {
      child,
      output: () => output,
      health: () =>
        fetch(`http://127.0.0.1:${port}/healthz`).then(
          (response) => response.status,
          () => undefined
        ),
    };
  }

  it("is healthy while it waits for the first, and starts once that one stops", async () => {
    const { connectionString } = database().$client.options;
    if (connectionString === undefined) {
      throw new Error("The test database has no address");
    }
    const patience = { timeout: 12_000 };

    const first = await startWorker(connectionString);
    await expect
      .poll(first.output, patience)
      .toContain('"message":"Sync worker started"');
    const second = await startWorker(connectionString);
    await expect.poll(second.health, patience).toBe(200);
    expect(second.output()).toContain("Waiting for the sync worker lock");
    expect(second.output()).not.toContain("Sync worker started");

    first.child.kill("SIGTERM");
    await expect
      .poll(second.output, patience)
      .toContain('"message":"Sync worker started"');
    await expect
      .poll(first.output, patience)
      .toContain('"message":"Sync worker stopped"');
    expect(await second.health()).toBe(200);
  }, 60_000);
});
