import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The worker's real entry, run as the image runs it, crashing at once on a database that refuses
// every connection, with its Sentry DSN on an ingest that takes each request and never answers.
// It proves the reporter's abort of the unanswered request frees the process: with the abort gone,
// the socket keeps it alive. `process.exit(exitCode)` at the end of `main.ts` is a second guard
// with no test of its own, since the abort alone already lets the process exit.

const appDirectory = path.dirname(import.meta.dirname);

/** A port nothing listens on: taken from the system, then released. */
async function closedPort(): Promise<number> {
  const server = createTcpServer();
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
  if (address === null || typeof address === "string") {
    throw new Error("The probe server has no port");
  }
  return address.port;
}

describe("the sync worker's entry", () => {
  it("exits 1 within about 3 seconds of a crash whose report Sentry never answers", async () => {
    let requests = 0;
    const silentIngest = createServer(() => {
      requests += 1;
    });
    await new Promise<void>((resolve) => {
      silentIngest.listen(0, "127.0.0.1", resolve);
    });
    const address = silentIngest.address();
    if (address === null || typeof address === "string") {
      throw new Error("The silent ingest has no port");
    }
    const databasePort = await closedPort();
    const healthPort = await closedPort();

    const child = spawn(process.execPath, ["src/main.ts"], {
      cwd: appDirectory,
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: `postgres://meeplewall:meeplewall@127.0.0.1:${databasePort}/meeplewall`,
        BGG_USER_AGENT: "meeplewall tests",
        BGG_API_TOKEN: "a-bgg-token",
        WEB_INTERNAL_URL: "http://127.0.0.1:1",
        INTERNAL_REVALIDATE_SECRET: "a-revalidate-secret-of-at-least-32-chars",
        SYNC_WORKER_HEALTH_PORT: String(healthPort),
        LOG_LEVEL: "error",
        SENTRY_DSN: `http://e2epublickey@127.0.0.1:${address.port}/1`,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    // Timed from the crash line, so the time Node takes to start under a loaded machine is not.
    let output = "";
    let crashedAt: number | undefined;
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (crashedAt === undefined && output.includes("Sync worker crashed")) {
        crashedAt = performance.now();
      }
    });
    const exit = await new Promise<{ code: number | null; exitedAt: number }>(
      (resolve) => {
        const kill = setTimeout(() => {
          child.kill("SIGKILL");
        }, 20_000);
        child.once("exit", (code) => {
          clearTimeout(kill);
          resolve({ code, exitedAt: performance.now() });
        });
      }
    );
    silentIngest.closeAllConnections();
    await new Promise<void>((resolve) => {
      silentIngest.close(() => {
        resolve();
      });
    });

    expect(output).toContain('"message":"Sync worker crashed"');
    expect(output).toContain(`ECONNREFUSED 127.0.0.1:${databasePort}`);
    expect(requests).toBe(1);
    expect(exit.code).toBe(1);
    expect(
      exit.exitedAt - (crashedAt ?? Number.POSITIVE_INFINITY)
    ).toBeLessThan(3_000);
  }, 30_000);
});
