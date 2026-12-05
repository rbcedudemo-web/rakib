import { describe, expect, it } from "vitest";
import { decideDevice, isDeviceId, newDeviceId, type DeviceRow } from "./devices";

const row = (id: string, device: string, seen: string): DeviceRow => ({ id, device_id: device, label: null, last_seen_at: seen });

describe("two-device rule", () => {
  const a = row("1", "dev-a", "2026-12-01T10:00:00Z");
  const b = row("2", "dev-b", "2026-12-03T10:00:00Z");
  it("lets a known device in", () => expect(decideDevice([a, b], "dev-b", 2, false)).toEqual({ kind: "known", rowId: "2" }));
  it("adds a 2nd device", () => expect(decideDevice([a], "dev-c", 2, false)).toEqual({ kind: "add", remove: [] }));
  it("refuses a 3rd device", () => expect(decideDevice([a, b], "dev-c", 2, false)).toEqual({ kind: "full", devices: [a, b] }));
  it("signs the oldest out when asked", () => expect(decideDevice([b, a], "dev-c", 2, true)).toEqual({ kind: "add", remove: ["1"] }));
  it("makes valid ids", () => {
    expect(isDeviceId(newDeviceId())).toBe(true);
    expect(isDeviceId("x")).toBe(false);
  });
});
