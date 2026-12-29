import { createHmac } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";

/** The first six groups of an IPv4-mapped IPv6 address (`::ffff:0:0/96`). */
const IPV4_MAPPED_GROUPS = ["0000", "0000", "0000", "0000", "0000", "ffff"];

/**
 * The visitor's IP address as the request carries it: Cloudflare's `CF-Connecting-IP`, which only
 * the Cloudflare edge in front of the site sets. Outside production, where no Cloudflare stands in
 * front, the first `X-Forwarded-For` hop stands in for it. Null when neither holds an address.
 */
export function readClientIp({
  headers,
  production,
}: {
  headers: Headers;
  production: boolean;
}): string | null {
  const fromCloudflare = parseAddress(headers.get("cf-connecting-ip"));
  if (fromCloudflare !== null || production) {
    return fromCloudflare;
  }

  const [firstHop] = (headers.get("x-forwarded-for") ?? "").split(",");
  return parseAddress(firstHop);
}

function parseAddress(value: string | null | undefined): string | null {
  const address = value?.trim();
  if (address === undefined || address === "") {
    return null;
  }
  if (isIPv4(address) || isIPv6(address)) {
    return address;
  }
  return null;
}

/**
 * What an address is counted as: an IPv4 address itself, and an IPv6 address by its /64, since one
 * home or phone holds a whole /64 and could otherwise pass as billions of visitors. An
 * IPv4-mapped IPv6 address counts as its IPv4 address, in any of its spellings (`::ffff:1.2.3.4`,
 * `::ffff:102:304`, or written out in full).
 */
export function ipCountingKey(address: string): string {
  const lowered = address.toLowerCase();
  if (!isIPv6(lowered)) {
    return lowered;
  }
  const groups = expandIpv6(lowered);
  const mapped = mappedIpv4(groups);
  if (mapped !== null) {
    return mapped;
  }

  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** The IPv4 address an IPv4-mapped IPv6 address's eight groups carry, or null for any other. */
function mappedIpv4(groups: string[]): string | null {
  const isMapped = IPV4_MAPPED_GROUPS.every(
    (group, index) => groups[index] === group
  );
  if (!isMapped) {
    return null;
  }
  const octets = groups.slice(6).flatMap((group) => {
    const value = Number.parseInt(group, 16);
    return [value >> 8, value & 0xff];
  });

  return octets.join(".");
}

/** The eight groups of an IPv6 address, each as four hex digits. */
function expandIpv6(address: string): string[] {
  const [head = "", tail] = address.split("::");
  const headGroups = groupsOf(head);
  if (tail === undefined) {
    return headGroups;
  }
  const tailGroups = groupsOf(tail);
  const zeros = Array.from(
    { length: 8 - headGroups.length - tailGroups.length },
    () => "0000"
  );
  return [...headGroups, ...zeros, ...tailGroups];
}

/** Groups of one side of `::`; an embedded IPv4 tail becomes its two groups. */
function groupsOf(part: string): string[] {
  if (part === "") {
    return [];
  }
  return part.split(":").flatMap((group) => {
    if (isIPv4(group)) {
      const [first = 0, second = 0, third = 0, fourth = 0] = group
        .split(".")
        .map(Number);
      return [
        ((first << 8) | second).toString(16).padStart(4, "0"),
        ((third << 8) | fourth).toString(16).padStart(4, "0"),
      ];
    }
    return [group.padStart(4, "0")];
  });
}

/** HMAC-SHA256 of an address's counting key, as hex, so no stored value reveals the address. */
export function hashIp({
  address,
  secret,
}: {
  address: string;
  secret: string;
}): string {
  return createHmac("sha256", secret)
    .update(ipCountingKey(address))
    .digest("hex");
}
