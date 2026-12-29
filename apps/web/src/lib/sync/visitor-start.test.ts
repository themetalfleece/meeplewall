import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashIp } from "@/lib/security/client-ip";
import type { TurnstileVerdict } from "@/lib/security/turnstile";
import { UNAVAILABLE_RETRY_AFTER_SECONDS } from "@/lib/server/unavailable-page";
import { startForVisitor, type VisitorStart } from "./visitor-start";

const mocks = vi.hoisted(() => ({
  verify:
    vi.fn<
      (options: {
        token: string;
        action: string;
        remoteIp: string | null;
      }) => Promise<TurnstileVerdict>
    >(),
}));

vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));
vi.mock("@/lib/security/turnstile", () => ({
  MAX_TOKEN_LENGTH: 2048,
  verifyTurnstileToken: mocks.verify,
}));

const VISITOR_IP = "203.0.113.7";
const IP_HASH_SECRET = "h".repeat(32);

function visitorRequest({
  token = "the-token",
  ip = VISITOR_IP,
}: {
  token?: string | null;
  ip?: string | null;
} = {}): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (ip !== null) {
    headers.set("cf-connecting-ip", ip);
  }

  return new Request("https://meeplewall.com/api/start", {
    method: "POST",
    headers,
    body: token === null ? "{}" : JSON.stringify({ token }),
  });
}

const start = vi.fn<VisitorStart["start"]>();

function startWith(
  options: Partial<Omit<VisitorStart, "start">> = {}
): Promise<Response> {
  return startForVisitor({
    request: visitorRequest(),
    action: "game",
    log: {
      failed: "Requesting a thing failed",
      timedOut: "Requesting a thing ran out of time",
      fields: { bggId: 13 },
    },
    start,
    ...options,
  });
}

describe("startForVisitor", () => {
  beforeEach(() => {
    vi.stubEnv("IP_HASH_SECRET", IP_HASH_SECRET);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.verify.mockResolvedValue("verified");
    start.mockResolvedValue(new Response(null, { status: 202 }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    mocks.verify.mockReset();
    start.mockReset();
  });

  it("checks the token for the route's action and the visitor's IP, then starts with the IP's hash alone", async () => {
    const response = await startWith();

    expect(response.status).toBe(202);
    expect(mocks.verify).toHaveBeenCalledWith({
      token: "the-token",
      action: "game",
      remoteIp: VISITOR_IP,
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0]?.[0]).toEqual({
      database: "database",
      requester: {
        verified: true,
        ipHash: hashIp({ address: VISITOR_IP, secret: IP_HASH_SECRET }),
      },
    });
    expect(JSON.stringify(start.mock.calls[0]?.[0])).not.toContain(VISITOR_IP);
  });

  it("answers what the check before the bot check answers, verifying and starting nothing", async () => {
    const answerBeforeCheck = vi.fn(
      async () => new Response(null, { status: 404 })
    );

    const response = await startWith({ answerBeforeCheck });

    expect(response.status).toBe(404);
    expect(answerBeforeCheck).toHaveBeenCalledWith("database");
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it("stops reading a body far longer than a token's, and answers 403 verify_failed", async () => {
    const pull = vi.fn((controller: ReadableStreamDefaultController) => {
      controller.enqueue(new Uint8Array(1024));
    });
    // Node asks for `duplex` with a streamed body, and the DOM's type does not know it.
    const init: RequestInit & { duplex: "half" } = {
      method: "POST",
      headers: { "cf-connecting-ip": VISITOR_IP },
      body: new ReadableStream({ pull }),
      duplex: "half",
    };
    const request = new Request("https://meeplewall.com/api/start", init);

    const response = await startWith({ request });

    expect(response.status).toBe(403);
    expect(pull.mock.calls.length).toBeLessThan(10);
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("goes on to the bot check when the check before it answers nothing", async () => {
    const response = await startWith({ answerBeforeCheck: async () => null });

    expect(response.status).toBe(202);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no token", visitorRequest({ token: null })],
    ["no client IP", visitorRequest({ ip: null })],
    ["a token too long to be one", visitorRequest({ token: "t".repeat(2049) })],
    [
      "a body that is no JSON",
      new Request("https://meeplewall.com/api/start", {
        method: "POST",
        headers: { "cf-connecting-ip": VISITOR_IP },
        body: "token",
      }),
    ],
  ])(
    "answers 403 verify_failed for %s, without asking siteverify",
    async (_case, request) => {
      const response = await startWith({ request });

      expect(response.status).toBe(403);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ refusal: "verify_failed" });
      expect(mocks.verify).not.toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
    }
  );

  it("answers 403 verify_failed for a token siteverify fails, starting nothing", async () => {
    mocks.verify.mockResolvedValue("failed");

    const response = await startWith();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ refusal: "verify_failed" });
    expect(start).not.toHaveBeenCalled();
  });

  it("answers 503 verify_unavailable when siteverify could not check the token, starting nothing", async () => {
    mocks.verify.mockResolvedValue("unavailable");

    const response = await startWith();

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBeNull();
    expect(await response.json()).toEqual({ refusal: "verify_unavailable" });
    expect(start).not.toHaveBeenCalled();
  });

  it("answers 503 busy with Retry-After when the start runs out of the database's time, and logs it", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    start.mockRejectedValue(
      Object.assign(new Error("canceling statement due to statement timeout"), {
        code: "57014",
      })
    );

    const response = await startWith();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ refusal: "busy" });
    expect(response.headers.get("Retry-After")).toBe(
      String(UNAVAILABLE_RETRY_AFTER_SECONDS)
    );
    expect(logged).toHaveBeenCalledTimes(1);
    const line = String(logged.mock.calls[0]?.[0]);
    expect(line).toContain('"message":"Requesting a thing ran out of time"');
    expect(line).toContain('"bggId":13');
  });

  it("logs any other failure once and throws an error naming only the failed message", async () => {
    const logged = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    start.mockRejectedValue(new Error("insert failed with params ip-hash"));

    const failure = await startWith().then(
      () => null,
      (error: unknown) => error
    );

    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).toBe("Error: Requesting a thing failed");
    expect(failure).not.toHaveProperty("cause");
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0]?.[0])).toContain(
      '"message":"Requesting a thing failed"'
    );
  });
});
