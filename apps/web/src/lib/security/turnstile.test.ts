import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SITEVERIFY_DEADLINE_MILLISECONDS,
  verifyTurnstileToken,
  verifyTurnstileTokenWith,
} from "./turnstile";

const REAL_SECRET = "0x4AAAAAAA-real-secret";
const TEST_PASS_SECRET = "1x0000000000000000000000000000000AA";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
  fetchMock.mockReset();
});

function answer(body: unknown, status = 200) {
  fetchMock.mockImplementation(async () => Response.json(body, { status }));
}

function verify(
  overrides: Partial<Parameters<typeof verifyTurnstileTokenWith>[0]> = {}
) {
  return verifyTurnstileTokenWith({
    token: "token",
    action: "sync",
    remoteIp: "203.0.113.7",
    secret: REAL_SECRET,
    deployedHostname: "meeplewall.com",
    ...overrides,
  });
}

describe("verifyTurnstileTokenWith", () => {
  it("is verified when siteverify succeeds for the action and the site", async () => {
    answer({ success: true, action: "sync", hostname: "meeplewall.com" });

    expect(await verify()).toBe("verified");
  });

  it("posts the secret, the token and the visitor's IP to siteverify", async () => {
    answer({ success: true, action: "sync", hostname: "meeplewall.com" });

    await verify();

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify"
    );
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeInstanceOf(URLSearchParams);
    expect(String(init?.body)).toBe(
      new URLSearchParams({
        secret: REAL_SECRET,
        response: "token",
        remoteip: "203.0.113.7",
      }).toString()
    );
  });

  it("fails when siteverify rejects the token", async () => {
    answer({ success: false, "error-codes": ["timeout-or-duplicate"] });

    expect(await verify()).toBe("failed");
  });

  it("fails a token issued for another action", async () => {
    answer({ success: true, action: "refresh", hostname: "meeplewall.com" });

    expect(await verify()).toBe("failed");
  });

  it("fails a token issued on another site, when the hostname is checked", async () => {
    answer({ success: true, action: "sync", hostname: "evil.example" });

    expect(await verify()).toBe("failed");
    expect(await verify({ deployedHostname: null })).toBe("verified");
  });

  it("fails an empty or overlong token without asking siteverify", async () => {
    expect(await verify({ token: "" })).toBe("failed");
    expect(await verify({ token: "x".repeat(2049) })).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is unavailable when siteverify does not answer within the deadline", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(init.signal?.reason);
          });
        })
    );

    const verdict = verify();
    await vi.advanceTimersByTimeAsync(SITEVERIFY_DEADLINE_MILLISECONDS);

    expect(await verdict).toBe("unavailable");
  });

  it("is unavailable when siteverify cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    expect(await verify()).toBe("unavailable");
  });

  it("is unavailable when siteverify answers an error status or rejects the secret", async () => {
    answer({ success: false }, 500);
    expect(await verify()).toBe("unavailable");

    answer({ success: false, "error-codes": ["invalid-input-secret"] });
    expect(await verify()).toBe("unavailable");
  });

  it("skips the action and hostname checks under a Cloudflare test secret on a local site", async () => {
    answer({ success: true, hostname: "example.com" });

    expect(
      await verify({ secret: TEST_PASS_SECRET, deployedHostname: null })
    ).toBe("verified");
  });

  it("refuses a Cloudflare test secret on a deployed site, without asking siteverify", async () => {
    answer({ success: true, hostname: "example.com" });

    expect(
      await verify({
        secret: TEST_PASS_SECRET,
        deployedHostname: "meeplewall.com",
      })
    ).toBe("unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe("verifyTurnstileToken", () => {
  it("checks the hostname against SITE_URL in production only", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", REAL_SECRET);
    vi.stubEnv("SITE_URL", "https://meeplewall.com");
    answer({ success: true, action: "sync", hostname: "localhost" });

    expect(
      await verifyTurnstileToken({
        token: "token",
        action: "sync",
        remoteIp: null,
      })
    ).toBe("verified");

    vi.stubEnv("NODE_ENV", "production");
    expect(
      await verifyTurnstileToken({
        token: "token",
        action: "sync",
        remoteIp: null,
      })
    ).toBe("failed");
  });
});
