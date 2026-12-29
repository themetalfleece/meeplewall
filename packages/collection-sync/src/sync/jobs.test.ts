import { THING_BATCH_SIZE as CLIENT_BATCH_SIZE } from "@meeplewall/boardgamegeek/thing";
import { describe, expect, it } from "vitest";
import {
  collectionJobKey,
  THING_BATCH_SIZE,
  thingJobIds,
  thingJobKey,
} from "./jobs.ts";

describe("job keys", () => {
  it("keys a collection job by the lower-cased username", () => {
    expect(collectionJobKey("TheMetalFleece")).toBe(
      "collection:themetalfleece"
    );
  });

  it("keys a batch by its ids in ascending order, each once", () => {
    expect(thingJobKey([30, 4, 30, 12])).toBe("thing:4,12,30");
  });

  it("reads a batch's ids back from its key", () => {
    expect(thingJobIds(thingJobKey([30, 4, 12]))).toEqual([4, 12, 30]);
  });

  it.each(["collection:alice", "thing:4,x", "thing:"])(
    "refuses %s as a batch key",
    (key) => {
      expect(() => thingJobIds(key)).toThrow();
    }
  );
});

describe("THING_BATCH_SIZE", () => {
  it("is the batch size the BGG thing client asks for", () => {
    expect(THING_BATCH_SIZE).toBe(CLIENT_BATCH_SIZE);
  });
});
