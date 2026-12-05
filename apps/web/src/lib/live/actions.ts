"use server";

import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { accessToken, closeRoom, liveConfigured, liveUrl, lowerHand, roomNameFor, setStudentMic } from "./livekit";

export interface JoinInfo {
  url: string;
  token: string;
  role: "teacher" | "student";
  /** Watermark text over the video (student code, phone…). Empty for staff. */
  mark: string;
}
export type JoinResult = { ok: true; info: JoinInfo } | { ok: false; error: MessageKey };
export type HostResult = { ok: true } | { ok: false; error: MessageKey };

interface Row { id: string; role: "teacher" | "student"; name: string; mark: string; starts_at: string; duration_minutes: number }

const KNOWN: MessageKey[] = ["live.error.notFound", "live.error.locked", "live.error.notOpen", "live.error.ended", "live.error.notYourClass"];

/** The database checks the package, the time and (for staff) whose class it is. */
async function check(id: string): Promise<{ ok: true; row: Row; userId: string } | { ok: false; error: MessageKey }> {
  if (!isUuid(id)) return { ok: false, error: "live.error.notFound" };
  const session = await getSession();
  if (!session) return { ok: false, error: "live.error.locked" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("live_join", { p_id: id });
  if (error || !data) {
    const hint = error?.hint as MessageKey | undefined;
    return { ok: false, error: hint && KNOWN.includes(hint) ? hint : "live.error.server" };
  }
  return { ok: true, row: data as Row, userId: session.user.id };
}

/** A LiveKit room ticket for one live class. */
export async function joinLive(id: string): Promise<JoinResult> {
  const c = await check(id);
  if (!c.ok) return c;
  if (!liveConfigured()) return { ok: false, error: "live.error.noService" };
  const { row } = c;
  try {
    const ends = new Date(row.starts_at).getTime() + row.duration_minutes * 60_000;
    const teacher = row.role === "teacher";
    const token = await accessToken({
      room: roomNameFor(row.id),
      userId: c.userId,
      userName: row.name,
      teacher,
      ttlSeconds: Math.round((ends + 3600_000 - Date.now()) / 1000),
    });
    return { ok: true, info: { url: liveUrl(), token, role: row.role, mark: teacher ? "" : row.mark } };
  } catch (e) {
    console.error("live join failed", e);
    return { ok: false, error: "live.error.server" };
  }
}

/** Only the class's teacher (or an admin) may run these; only students can be changed. */
async function asHost(id: string, identity: string | null, run: (room: string) => Promise<void>): Promise<HostResult> {
  const c = await check(id);
  if (!c.ok) return c;
  if (c.row.role !== "teacher") return { ok: false, error: "live.error.notYourClass" };
  if (identity !== null && !/^s-[0-9a-f-]{36}$/.test(identity)) return { ok: false, error: "live.error.server" };
  if (!liveConfigured()) return { ok: false, error: "live.error.noService" };
  try {
    await run(roomNameFor(c.row.id));
    return { ok: true };
  } catch (e) {
    console.error("live host action failed", e);
    return { ok: false, error: "live.error.server" };
  }
}

export async function setMic(id: string, identity: string, on: boolean) {
  return asHost(id, identity, (room) => setStudentMic(room, identity, on));
}

export async function dismissHand(id: string, identity: string) {
  return asHost(id, identity, (room) => lowerHand(room, identity));
}

export async function endLive(id: string) {
  return asHost(id, null, (room) => closeRoom(room));
}
