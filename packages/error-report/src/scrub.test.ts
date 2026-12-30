import { describe, expect, it } from "vitest";
import {
  FILTERED,
  redactUsernamePaths,
  scrubBreadcrumb,
  scrubEvent,
  scrubText,
} from "./scrub.ts";

/**
 * An error event as the Next.js server SDK builds one for a route that threw on a failed query,
 * before `beforeSend`, with every field the SDK can fill when collection is left on.
 */
function failedSyncReadEvent() {
  return {
    event_id: "0f3c7d2a9b8e4f61a2b3c4d5e6f70812",
    level: "error",
    platform: "node",
    server_name: "web-1",
    environment: "production",
    release: "4f2a9c1",
    transaction: "GET /api/sync/[uId]",
    request: {
      method: "GET",
      url: "https://meeplewall.com/api/sync/seed-user?username=seed-user&debug=1#top",
      query_string: "username=seed-user&debug=1",
      cookies: { "meeplewall-split": "0.42" },
      headers: {
        cookie: "meeplewall-split=0.42",
        "user-agent": "Mozilla/5.0",
        "x-forwarded-for": "203.0.113.7",
        "cf-connecting-ip": "203.0.113.7",
      },
      data: '{"token":"XXXX.DUMMY.TOKEN.XXXX"}',
      env: { REMOTE_ADDR: "203.0.113.7" },
    },
    user: { ip_address: "203.0.113.7", username: "seed-user" },
    exception: {
      values: [
        {
          type: "Error",
          value: "connect ECONNREFUSED 127.0.0.1:5432",
          mechanism: { type: "chained", handled: false },
        },
        {
          type: "DrizzleQueryError",
          value:
            'Failed query: select "id" from "bgg_users" where "username" = $1 and "ip_hash" = $2\nparams: seed-user,9f86d081884c7d65',
          mechanism: {
            type: "auto.function.nextjs.on_request_error",
            handled: false,
          },
          stacktrace: {
            frames: [
              {
                filename: "/app/apps/web/.next/server/chunks/route.js",
                function: "readOrBusy",
                lineno: 12,
                colno: 4,
                context_line: "const sync = await read();",
                vars: { username: "seed-user", ipHash: "9f86d081884c7d65" },
              },
            ],
          },
        },
      ],
    },
    contexts: {
      nextjs: {
        request_path: "/api/sync/seed-user?username=seed-user",
        router_kind: "App Router",
        router_path: "/api/sync/[uId]",
        route_type: "route",
      },
      runtime: { name: "node", version: "v26.15.0" },
      username: { value: "seed-user" },
    },
    tags: { turbopack: true, username: "seed-user" },
    extra: {
      logMessage: "Reading a sync's status failed",
      username: "seed-user",
      ipHash: "9f86d081884c7d65",
      bggId: 13,
      nested: { url: "/u/seed-user/g/13-catan", IPHash: "9f86d081884c7d65" },
    },
    breadcrumbs: [
      {
        category: "console",
        level: "error",
        message: '{"level":"error","username":"seed-user"}',
        timestamp: 1_766_300_000,
      },
      {
        category: "fetch",
        type: "http",
        data: {
          method: "GET",
          url: "https://boardgamegeek.com/xmlapi2/collection?username=seed-user&stats=1",
          status_code: 202,
        },
        timestamp: 1_766_300_001,
      },
    ],
  };
}

describe("redactUsernamePaths", () => {
  it.each([
    ["/u/seed-user", "/u/:uId"],
    ["/u/seed-user/g/13-catan", "/u/:uId/g/13-catan"],
    ["https://meeplewall.com/u/Seed%20User", "https://meeplewall.com/u/:uId"],
    ["/collection/user/seed-user", "/collection/user/:uId"],
    [
      "https://boardgamegeek.com/collection/user/seed-user?own=1",
      "https://boardgamegeek.com/collection/user/:uId?own=1",
    ],
    ["/profile/seed-user/games", "/profile/:uId/games"],
    ["/user/seed-user", "/user/:uId"],
    ["/api/sync/seed-user", "/api/sync/:uId"],
    ["/api/refresh/seed-user", "/api/refresh/:uId"],
    ["/api/view/seed-user", "/api/view/:uId"],
    [
      "GET /u/a-name failed, then /u/b-name",
      "GET /u/:uId failed, then /u/:uId",
    ],
  ])("redacts %s to %s", (path, expected) => {
    expect(redactUsernamePaths(path)).toBe(expected);
  });

  it.each([
    "/g/13-catan",
    "/api/game-fetch/13",
    "/sitemaps/games/1.xml",
    "/menu/seed-user",
    "/api/internal/revalidate",
    "/u/",
    "/api/sync/[uId]",
    "/u/[uId]/g/[gId]",
    "/u/:uId",
  ])("leaves %s, which carries no username, as it is", (path) => {
    expect(redactUsernamePaths(path)).toBe(path);
  });

  it("is unchanged by a second pass", () => {
    const once = redactUsernamePaths("/u/seed-user/g/13");

    expect(redactUsernamePaths(once)).toBe(once);
  });
});

describe("scrubText", () => {
  it("filters the name in a BGG user request, and leaves another name= alone", () => {
    expect(
      scrubText("https://boardgamegeek.com/xmlapi2/user?name=Some%20One failed")
    ).toBe("https://boardgamegeek.com/xmlapi2/user?name=[Filtered] failed");
    expect(scrubText("/search?name=catan")).toBe("/search?name=catan");
  });

  it("masks a username query value and keeps the other parameters", () => {
    expect(
      scrubText(
        "BGG answered 500 for https://boardgamegeek.com/xmlapi2/collection?username=seed-user&stats=1"
      )
    ).toBe(
      `BGG answered 500 for https://boardgamegeek.com/xmlapi2/collection?username=${FILTERED}&stats=1`
    );
  });

  it("masks a username query value that is not the first parameter, in any case", () => {
    expect(scrubText("/xmlapi2/collection?stats=1&UserName=seed-user")).toBe(
      `/xmlapi2/collection?stats=1&UserName=${FILTERED}`
    );
  });

  it("masks an empty username value and leaves a parameter only ending in username", () => {
    expect(scrubText("?username=&nousername=kept")).toBe(
      `?username=${FILTERED}&nousername=kept`
    );
  });

  it("masks a failed query's bound values and keeps its statement", () => {
    expect(
      scrubText(
        'Failed query: insert into "ip_sync_requests" ("ip_hash", "username") values ($1, $2)\nparams: 9f86d081884c7d65,seed-user'
      )
    ).toBe(
      `Failed query: insert into "ip_sync_requests" ("ip_hash", "username") values ($1, $2)\nparams: ${FILTERED}`
    );
  });

  it("masks bound values that run over several lines, to the end of the text", () => {
    expect(
      scrubText("Failed query: select $1\nparams: first\nsecond line")
    ).toBe(`Failed query: select $1\nparams: ${FILTERED}`);
  });

  it("leaves a query with no params line, and text with nothing personal, as they are", () => {
    expect(scrubText("Failed query: select 1")).toBe("Failed query: select 1");
    expect(scrubText("connect ECONNREFUSED 127.0.0.1:5432")).toBe(
      "connect ECONNREFUSED 127.0.0.1:5432"
    );
  });
});

describe("scrubEvent", () => {
  it("keeps the request's method and path alone, the username redacted", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event.request).toEqual({
      method: "GET",
      url: "https://meeplewall.com/api/sync/:uId",
    });
  });

  it("drops the user, IP address and username together", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect("user" in event).toBe(false);
  });

  it("masks the failed query's values in the exception and keeps the other exceptions", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event.exception.values.map((exception) => exception.value)).toEqual([
      "connect ECONNREFUSED 127.0.0.1:5432",
      `Failed query: select "id" from "bgg_users" where "username" = $1 and "ip_hash" = $2\nparams: ${FILTERED}`,
    ]);
  });

  it("drops stack frame variables and keeps the frame", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event.exception.values[1]).toMatchObject({
      stacktrace: {
        frames: [
          {
            filename: "/app/apps/web/.next/server/chunks/route.js",
            function: "readOrBusy",
            lineno: 12,
            colno: 4,
            context_line: "const sync = await read();",
          },
        ],
      },
    });
    expect(JSON.stringify(event.exception.values[1])).not.toContain("vars");
  });

  it("cuts the query from a stack frame's file and redacts its username, as a browser names an inline script by the page", () => {
    const page = "https://meeplewall.com/u/seed-user?username=seed-user";
    const event = scrubEvent({
      exception: {
        values: [
          {
            value: "Inline failure",
            stacktrace: {
              frames: [
                { filename: page, abs_path: page },
                { filename: "https://meeplewall.com/_next/static/chunks/a.js" },
              ],
            },
          },
        ],
      },
    });

    expect(event.exception.values[0]?.stacktrace.frames).toEqual([
      {
        filename: "https://meeplewall.com/u/:uId",
        abs_path: "https://meeplewall.com/u/:uId",
      },
      { filename: "https://meeplewall.com/_next/static/chunks/a.js" },
    ]);
  });

  it("drops username and IP hash extras at any depth and scrubs the rest", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event.extra).toEqual({
      logMessage: "Reading a sync's status failed",
      bggId: 13,
      nested: { url: "/u/:uId/g/13-catan" },
    });
  });

  it("redacts the request path in the contexts, drops a username context and keeps the rest", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event.contexts).toEqual({
      nextjs: {
        request_path: `/api/sync/:uId?username=${FILTERED}`,
        router_kind: "App Router",
        router_path: "/api/sync/[uId]",
        route_type: "route",
      },
      runtime: { name: "node", version: "v26.15.0" },
    });
  });

  it("drops a username tag and keeps the others", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event.tags).toEqual({ turbopack: true });
  });

  it("drops console breadcrumbs and masks the username in a fetch's URL", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event.breadcrumbs).toEqual([
      {
        category: "fetch",
        type: "http",
        data: {
          method: "GET",
          url: `https://boardgamegeek.com/xmlapi2/collection?username=${FILTERED}&stats=1`,
          status_code: 202,
        },
        timestamp: 1_766_300_001,
      },
    ]);
  });

  it("keeps the fields that name no one", () => {
    const event = scrubEvent(failedSyncReadEvent());

    expect(event).toMatchObject({
      event_id: "0f3c7d2a9b8e4f61a2b3c4d5e6f70812",
      level: "error",
      environment: "production",
      release: "4f2a9c1",
      transaction: "GET /api/sync/[uId]",
      server_name: "web-1",
    });
  });

  it("scrubs a captured message, its transaction and drops its parameters", () => {
    const event = scrubEvent({
      message: "Collection read failed for /u/seed-user",
      logentry: {
        message: "Collection read failed for %s",
        params: ["seed-user"],
      },
      transaction: "/u/seed-user",
    });

    expect(event).toEqual({
      message: "Collection read failed for /u/:uId",
      logentry: { message: "Collection read failed for %s" },
      transaction: "/u/:uId",
    });
  });

  it("drops a log entry's parameters when it has no message", () => {
    expect(scrubEvent({ logentry: { params: ["seed-user"] } })).toEqual({
      logentry: {},
    });
  });

  it("returns an event with nothing to scrub as it came", () => {
    const event = { event_id: "1", exception: { values: [{ value: "Boom" }] } };

    expect(scrubEvent(event)).toEqual({
      event_id: "1",
      exception: { values: [{ value: "Boom" }] },
    });
  });

  it("replaces an object nested past the depth it reads, so nothing unread is sent", () => {
    const deep = {
      a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } },
    };

    expect(scrubEvent({ extra: deep }).extra).toEqual({
      a: { b: { c: { d: { e: { f: { g: { h: FILTERED } } } } } } },
    });
  });

  it("scrubs strings inside arrays", () => {
    expect(
      scrubEvent({ extra: { paths: ["/u/seed-user", 4, null] } }).extra
    ).toEqual({ paths: ["/u/:uId", 4, null] });
  });
});

describe("scrubBreadcrumb", () => {
  it("drops a console breadcrumb", () => {
    expect(
      scrubBreadcrumb({ category: "console", message: "Boom /u/seed-user" })
    ).toBeNull();
  });

  it("redacts both paths of a navigation and keeps the breadcrumb", () => {
    expect(
      scrubBreadcrumb({
        category: "navigation",
        data: { from: "/u/seed-user", to: "/u/seed-user/g/13-catan" },
      })
    ).toEqual({
      category: "navigation",
      data: { from: "/u/:uId", to: "/u/:uId/g/13-catan" },
    });
  });

  it("scrubs the message and drops username fields from the data", () => {
    expect(
      scrubBreadcrumb({
        category: "storage",
        message: "Browser storage write failed on /u/seed-user",
        data: { storageKey: "meeplewall-view", username: "seed-user" },
      })
    ).toEqual({
      category: "storage",
      message: "Browser storage write failed on /u/:uId",
      data: { storageKey: "meeplewall-view" },
    });
  });

  it("keeps a breadcrumb with no message or data", () => {
    expect(scrubBreadcrumb({ category: "ui.click" })).toEqual({
      category: "ui.click",
    });
  });
});
