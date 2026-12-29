import { describe, expect, it } from "vitest";
import { hashIp, ipCountingKey, readClientIp } from "./client-ip";

const SECRET = "s".repeat(32);

describe("readClientIp", () => {
  it("reads CF-Connecting-IP first", () => {
    const headers = new Headers({
      "cf-connecting-ip": "203.0.113.7",
      "x-forwarded-for": "198.51.100.1",
    });

    expect(readClientIp({ headers, production: true })).toBe("203.0.113.7");
  });

  it("falls back to the first X-Forwarded-For hop outside production", () => {
    const headers = new Headers({
      "x-forwarded-for": " 198.51.100.1 , 10.0.0.1",
    });

    expect(readClientIp({ headers, production: false })).toBe("198.51.100.1");
  });

  it("ignores X-Forwarded-For in production, which anyone can send", () => {
    const headers = new Headers({ "x-forwarded-for": "198.51.100.1" });

    expect(readClientIp({ headers, production: true })).toBeNull();
  });

  it("returns null for a value that is not an address", () => {
    const headers = new Headers({ "cf-connecting-ip": "not-an-ip" });

    expect(readClientIp({ headers, production: true })).toBeNull();
    expect(readClientIp({ headers: new Headers(), production: false })).toBe(
      null
    );
  });
});

describe("ipCountingKey", () => {
  it("keeps an IPv4 address whole", () => {
    expect(ipCountingKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("counts every IPv6 address of one /64 as one, however it is written", () => {
    const keys = [
      "2001:db8:1:2:aaaa:bbbb:cccc:dddd",
      "2001:0DB8:0001:0002::1",
      "2001:db8:1:2::",
    ].map(ipCountingKey);

    expect(new Set(keys)).toEqual(new Set(["2001:0db8:0001:0002::/64"]));
  });

  it("tells two /64s apart", () => {
    expect(ipCountingKey("2001:db8:1:2::1")).not.toBe(
      ipCountingKey("2001:db8:1:3::1")
    );
  });

  it("expands a compressed head", () => {
    expect(ipCountingKey("::1")).toBe("0000:0000:0000:0000::/64");
    expect(ipCountingKey("fe80::1:2:3:4")).toBe("fe80:0000:0000:0000::/64");
  });

  it("counts an IPv4-mapped address as its IPv4 address, dotted, in hex or written out", () => {
    expect(ipCountingKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipCountingKey("::ffff:cb00:7107")).toBe("203.0.113.7");
    expect(ipCountingKey("::FFFF:CB00:7107")).toBe("203.0.113.7");
    expect(ipCountingKey("0:0:0:0:0:ffff:cb00:7107")).toBe("203.0.113.7");
    expect(ipCountingKey("0000:0000:0000:0000:0000:ffff:cb00:7107")).toBe(
      "203.0.113.7"
    );
    expect(ipCountingKey("0:0:0:0:0:ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("tells mapped addresses apart, so they never share the zero /64's cap", () => {
    expect(ipCountingKey("::ffff:c000:280")).toBe("192.0.2.128");
    expect(ipCountingKey("::ffff:c000:280")).not.toBe(
      ipCountingKey("::ffff:c000:281")
    );
  });
});

describe("hashIp", () => {
  it("is a stable HMAC that hides the address and depends on the secret", () => {
    const hash = hashIp({ address: "203.0.113.7", secret: SECRET });

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("203.0.113.7");
    expect(hashIp({ address: "203.0.113.7", secret: SECRET })).toBe(hash);
    expect(hashIp({ address: "203.0.113.7", secret: "t".repeat(32) })).not.toBe(
      hash
    );
  });

  it("hashes two addresses of one /64 alike", () => {
    expect(hashIp({ address: "2001:db8:1:2::1", secret: SECRET })).toBe(
      hashIp({ address: "2001:db8:1:2::ffff", secret: SECRET })
    );
  });
});
