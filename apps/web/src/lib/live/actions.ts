"use server";

import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { dailyConfigured, ensureRoom, meetingToken } from "./daily";

export interface JoinInfo {
  url: string;
  token: string;
  role: "teacher" | "student";
  /** Watermark text over the video (student code, phone…). Empty for staff. */
  mark: string;
}
export type JoinResult = { ok: true; info: JoinInfo } | { ok: false; error: MessageKey };

interface Row { id: string; role: "teacher" | "student"; name: string; mark: string; starts_at: string; duration_minutes: number }

const KNOWN: MessageKey[] = ["live.error.notFound", "live.error.locked", "live.error.notOpen", "live.error.ended", "live.error.notYourClass"];

/** A Daily room ticket for one live class, after the database has checked the package and the time. */
export async function joinLive(id: string): Promise<JoinResult> {
  if (!isUuid(id)) return { ok: false, error: "live.error.notFound" };
  const session = await getSession();
  if (!session) return { ok: false, error: "live.error.locked" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("live_join", { p_id: id });
  if (error || !data) {
    const hint = error?.hint as MessageKey | undefined;
    return { ok: false, error: hint && KNOWN.includes(hint) ? hint : "live.error.server" };
  }
  const row = data as Row;
  if (!dailyConfigured()) return { ok: false, error: "live.error.noService" };
  try {
    const ends = new Date(row.starts_at).getTime() + row.duration_minutes * 60_000;
    const room = await ensureRoom(row.id, ends);
    const teacher = row.role === "teacher";
    const token = await meetingToken({
      room: room.name,
      userId: session.user.id,
      userName: row.name,
      teacher,
      expSeconds: Math.round((ends + 3600_000 - Date.now()) / 1000),
    });
    return { ok: true, info: { url: room.url, token, role: row.role, mark: teacher ? "" : row.mark } };
  } catch (e) {
    console.error("live join failed", e);
    return { ok: false, error: "live.error.server" };
  }
}
