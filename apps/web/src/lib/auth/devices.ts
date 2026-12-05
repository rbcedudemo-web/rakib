/**
 * "At most 2 devices" for students (Rakib, 2 Dec). Each browser gets a random
 * device id in a cookie; the database keeps the devices a student is signed in on.
 * Signing in on a 3rd device is refused unless the student chooses to sign the
 * oldest device out. Teachers and admins have no limit.
 */

export const DEVICE_COOKIE = "rb_device";
export const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 3600;

export interface DeviceRow {
  id: string;
  device_id: string;
  label: string | null;
  last_seen_at: string;
}

export type DeviceDecision =
  | { kind: "known"; rowId: string }
  | { kind: "add"; remove: string[] }
  | { kind: "full"; devices: DeviceRow[] };

/** What to do when this device signs in. Pure, so it is easy to test. */
export function decideDevice(rows: DeviceRow[], deviceId: string, max: number, replaceOldest: boolean): DeviceDecision {
  const known = rows.find((r) => r.device_id === deviceId);
  if (known) return { kind: "known", rowId: known.id };
  if (rows.length < max) return { kind: "add", remove: [] };
  if (!replaceOldest) return { kind: "full", devices: rows };
  const oldestFirst = [...rows].sort((a, b) => Date.parse(a.last_seen_at) - Date.parse(b.last_seen_at));
  return { kind: "add", remove: oldestFirst.slice(0, rows.length - max + 1).map((r) => r.id) };
}

export function newDeviceId(): string {
  return crypto.randomUUID().replaceAll("-", "");
}

export function isDeviceId(v: string | undefined): v is string {
  return !!v && /^[a-f0-9]{32}$/.test(v);
}
