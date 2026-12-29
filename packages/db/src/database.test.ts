import { createConnection, createServer, type Socket } from "node:net";
import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  closeDatabase,
  createDatabase,
  isDatabaseTimeout,
} from "./database.ts";
import { resolveTestServerUrl } from "./testing/vitest.ts";

const serverUrl = await resolveTestServerUrl();

// The server's code for a statement it cancelled, which `statement_timeout` raises.
const QUERY_CANCELED = "57014";

function noFailure(): null {
  return null;
}

function caught(error: unknown): unknown {
  return error;
}

describe("isDatabaseTimeout", () => {
  it("finds a timeout wrapped as a cause, and nothing in other failures", () => {
    const cancelled = Object.assign(new Error("canceling statement"), {
      code: QUERY_CANCELED,
    });

    expect(
      isDatabaseTimeout(new Error("Failed query", { cause: cancelled }))
    ).toBe(true);
    expect(isDatabaseTimeout(new Error("Query read timeout"))).toBe(true);
    expect(
      isDatabaseTimeout(new Error("timeout exceeded when trying to connect"))
    ).toBe(true);
    expect(
      isDatabaseTimeout(
        Object.assign(new Error("duplicate key"), { code: "23505" })
      )
    ).toBe(false);
    expect(isDatabaseTimeout("Query read timeout")).toBe(false);
    const looped = new Error("looped");
    looped.cause = looped;
    expect(isDatabaseTimeout(looped)).toBe(false);
  });
});

describe("createDatabase", () => {
  it("hands the bounds to the pool under node-postgres's own names", async () => {
    const database = createDatabase({
      connectionString: "postgres://localhost/unused",
      bounds: {
        connectMilliseconds: 10_000,
        queryMilliseconds: 3_000,
        statementMilliseconds: 2_000,
      },
    });

    expect(database.$client.options).toMatchObject({
      connectionTimeoutMillis: 10_000,
      query_timeout: 3_000,
      statement_timeout: 2_000,
    });
    await closeDatabase(database);
  });

  it("sets no bound when none is given", async () => {
    const database = createDatabase({
      connectionString: "postgres://localhost/unused",
    });

    expect(database.$client.options.connectionTimeoutMillis).toBeUndefined();
    expect(database.$client.options.query_timeout).toBeUndefined();
    expect(database.$client.options.statement_timeout).toBeUndefined();
    await closeDatabase(database);
  });
});

describe.skipIf(serverUrl === undefined)("createDatabase's bounds", () => {
  function openBounded({
    queryMilliseconds,
    statementMilliseconds,
  }: {
    queryMilliseconds: number;
    statementMilliseconds: number;
  }) {
    if (serverUrl === undefined) {
      throw new Error("The suite ran without a server");
    }

    return createDatabase({
      connectionString: serverUrl,
      bounds: {
        connectMilliseconds: 10_000,
        queryMilliseconds,
        statementMilliseconds,
      },
    });
  }

  it("lets a statement inside the bounds finish", async () => {
    const database = openBounded({
      queryMilliseconds: 2_000,
      statementMilliseconds: 2_000,
    });
    try {
      const result = await database.execute(
        sql`select pg_sleep(0.1), 1 as answer`
      );

      expect(result.rows).toEqual([{ pg_sleep: "", answer: 1 }]);
    } finally {
      await closeDatabase(database);
    }
  });

  it("has the server cancel a statement past the statement bound, as a timeout", async () => {
    const database = openBounded({
      queryMilliseconds: 10_000,
      statementMilliseconds: 300,
    });
    try {
      const failure = await database
        .execute(sql`select pg_sleep(5)`)
        .then(noFailure, caught);

      // Only the server gives this code, and the sleep would have succeeded without its bound.
      expect(failure).toMatchObject({ cause: { code: QUERY_CANCELED } });
      expect(isDatabaseTimeout(failure)).toBe(true);
    } finally {
      await closeDatabase(database);
    }
  });

  it("gives up getting a connection past the connect bound, as a timeout, when the server never answers the login", async () => {
    const accepted = new Set<Socket>();
    const silent = createServer((socket) => {
      accepted.add(socket);
    });
    await new Promise<void>((resolve) => {
      silent.listen(0, "127.0.0.1", resolve);
    });
    const address = silent.address();
    if (address === null || typeof address === "string") {
      throw new Error("The silent server has no port");
    }
    const database = createDatabase({
      connectionString: `postgres://nobody@127.0.0.1:${address.port}/none`,
      bounds: {
        connectMilliseconds: 300,
        queryMilliseconds: 2_000,
        statementMilliseconds: 2_000,
      },
    });
    try {
      const failure = await database
        .execute(sql`select 1`)
        .then(noFailure, caught);

      expect(isDatabaseTimeout(failure)).toBe(true);
    } finally {
      await closeDatabase(database);
      for (const socket of accepted) {
        socket.destroy();
      }
      await new Promise<void>((resolve) => {
        silent.close(() => resolve());
      });
    }
  });

  it("gives up on a query past the query bound, as a timeout, when the server keeps it running", async () => {
    const database = openBounded({
      queryMilliseconds: 300,
      statementMilliseconds: 10_000,
    });
    try {
      const failure = await database
        .execute(sql`select pg_sleep(5)`)
        .then(noFailure, caught);

      expect(failure).toMatchObject({
        cause: { message: "Query read timeout" },
      });
      expect(isDatabaseTimeout(failure)).toBe(true);
    } finally {
      await closeDatabase(database);
    }
  });
});

/**
 * A TCP relay in front of the compose Postgres that can stop passing the client's bytes on, as a
 * database that has stopped answering does, and start again.
 */
async function openRelay(target: URL) {
  let isHung = false;
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const upstream = createConnection({
      host: target.hostname,
      port: Number(target.port),
    });
    sockets.add(client);
    sockets.add(upstream);
    client.on("data", (chunk) => {
      if (!isHung) {
        upstream.write(chunk);
      }
    });
    upstream.on("data", (chunk) => {
      client.write(chunk);
    });
    client.on("close", () => upstream.destroy());
    upstream.on("close", () => client.destroy());
    client.on("error", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The relay has no port");
  }
  const url = new URL(target);
  url.hostname = "127.0.0.1";
  url.port = String(address.port);

  return {
    url: url.toString(),
    hang: () => {
      isHung = true;
    },
    resume: () => {
      isHung = false;
    },
    close: async () => {
      for (const socket of sockets) {
        socket.destroy();
      }
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

describe.skipIf(serverUrl === undefined)(
  "createDatabase's transactions",
  () => {
    const closers: (() => Promise<void>)[] = [];

    afterEach(async () => {
      for (const close of closers.splice(0)) {
        await close();
      }
    });

    it("hands its client back when the server stops answering at begin, and the pool serves the next query", async () => {
      if (serverUrl === undefined) {
        throw new Error("The suite ran without a server");
      }
      const relay = await openRelay(new URL(serverUrl));
      closers.push(relay.close);
      const database = createDatabase({
        connectionString: relay.url,
        bounds: {
          connectMilliseconds: 10_000,
          queryMilliseconds: 1_000,
          statementMilliseconds: 2_000,
        },
      });
      closers.push(() => closeDatabase(database));
      const pool = database.$client;
      await database.execute(sql`select 1`);
      relay.hang();

      await expect(
        database.transaction((transaction) =>
          transaction.execute(sql`select 1`)
        )
      ).rejects.toThrow(
        expect.objectContaining({
          message: expect.stringContaining("begin"),
          cause: expect.objectContaining({ message: "Query read timeout" }),
        })
      );

      // No client is left checked out: every client the pool holds is idle.
      expect(pool.totalCount).toBe(pool.idleCount);
      relay.resume();
      const result = await database.execute(sql`select 1 as answer`);
      expect(result.rows).toEqual([{ answer: 1 }]);
    });

    it("throws the work's own timeout at once, not the rollback's after a second wait, and hands its client back", async () => {
      if (serverUrl === undefined) {
        throw new Error("The suite ran without a server");
      }
      const database = createDatabase({
        connectionString: serverUrl,
        bounds: {
          connectMilliseconds: 10_000,
          queryMilliseconds: 1_000,
          statementMilliseconds: 10_000,
        },
      });
      closers.push(() => closeDatabase(database));
      const pool = database.$client;
      // A login first, so its time does not count against the bound below.
      await database.execute(sql`select 1`);

      const started = performance.now();
      await expect(
        database.transaction((transaction) =>
          transaction.execute(sql`select pg_sleep(4)`)
        )
      ).rejects.toThrow(
        expect.objectContaining({
          message: expect.stringContaining("pg_sleep"),
          cause: expect.objectContaining({ message: "Query read timeout" }),
        })
      );

      // One query bound, not a second one for a rollback queued behind the running statement.
      expect(performance.now() - started).toBeLessThan(1_900);
      expect(pool.totalCount).toBe(pool.idleCount);
      const result = await database.execute(sql`select 1 as answer`);
      expect(result.rows).toEqual([{ answer: 1 }]);
    });

    it("throws a commit's timeout at once, not the rollback's after a second wait, and hands its client back", async () => {
      if (serverUrl === undefined) {
        throw new Error("The suite ran without a server");
      }
      const relay = await openRelay(new URL(serverUrl));
      closers.push(relay.close);
      const database = createDatabase({
        connectionString: relay.url,
        bounds: {
          connectMilliseconds: 10_000,
          queryMilliseconds: 1_000,
          statementMilliseconds: 10_000,
        },
      });
      closers.push(() => closeDatabase(database));
      const pool = database.$client;
      await database.execute(sql`select 1`);

      const started = performance.now();
      await expect(
        database.transaction(async (transaction) => {
          await transaction.execute(sql`select 1`);
          // The server stops answering as the work ends, so `commit` gets no answer.
          relay.hang();
        })
      ).rejects.toThrow(
        expect.objectContaining({ message: "Query read timeout" })
      );

      expect(performance.now() - started).toBeLessThan(1_900);
      expect(pool.totalCount).toBe(pool.idleCount);
      relay.resume();
      const result = await database.execute(sql`select 1 as answer`);
      expect(result.rows).toEqual([{ answer: 1 }]);
    });

    it("rolls back the work's writes when it throws, and throws its error", async () => {
      if (serverUrl === undefined) {
        throw new Error("The suite ran without a server");
      }
      const database = createDatabase({ connectionString: serverUrl });
      closers.push(async () => {
        await database.execute(sql`drop table if exists rollback_probe`);
      });
      closers.push(() => closeDatabase(database));
      const failure = new Error("The work gave up");

      await expect(
        database.transaction(async (transaction) => {
          await transaction.execute(sql`create table rollback_probe (id int)`);
          throw failure;
        })
      ).rejects.toBe(failure);

      const probe = await database.execute(
        sql`select to_regclass('rollback_probe') is null as absent`
      );
      expect(probe.rows).toEqual([{ absent: true }]);
    });

    it("reuses the database's relational config in every transaction, and builds relational queries", async () => {
      if (serverUrl === undefined) {
        throw new Error("The suite ran without a server");
      }
      const database = createDatabase({ connectionString: serverUrl });
      closers.push(() => closeDatabase(database));

      function readConfig() {
        return database.transaction(async (transaction) => {
          const query = transaction.query.bggGames.findFirst().toSQL();
          expect(query.sql).toContain('"bgg_games"');
          return transaction._.schema;
        });
      }
      const first = await readConfig();
      const second = await readConfig();

      expect(database._.schema).toBeDefined();
      expect(first).toBe(database._.schema);
      expect(second).toBe(database._.schema);
    });

    it("commits a transaction that succeeds and hands its client back", async () => {
      if (serverUrl === undefined) {
        throw new Error("The suite ran without a server");
      }
      const database = createDatabase({ connectionString: serverUrl });
      closers.push(() => closeDatabase(database));

      const answer = await database.transaction(async (transaction) => {
        const result = await transaction.execute(sql`select 2 as answer`);
        return result.rows;
      });

      expect(answer).toEqual([{ answer: 2 }]);
      expect(database.$client.totalCount).toBe(1);
      expect(database.$client.idleCount).toBe(1);
    });
  }
);
