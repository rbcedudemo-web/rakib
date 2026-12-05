"use server";

import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { appToken, ensureRoom, hmsConfigured, HMS_ROLES } from "./hms";

export interface JoinInfo {
  token: string;
  name: string;
  role: "teacher" | "student";
  /** Watermark text over the video (student code, phone…). Empty for staff. */
  mark: string;
}
export type JoinResult = { ok: true; info: JoinInfo } | { ok: false; error: MessageKey };

interface Row { id: string; room_id: string | null; role: "teacher" | "student"; name: string; mark: string; starts_at: string; duration_minutes: number }

const KNOWN: MessageKey[] = ["live.error.notFound", "live.error.locked", "live.error.notOpen", "live.error.ended", "live.error.notYourClass"];

/** A 100ms token for one live class, after the database has checked the package and the time. */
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
  if (!hmsConfigured()) return { ok: false, error: "live.error.noService" };
  try {
    const roomId = row.room_id ?? (await ensureRoom(row.id));
    const ends = new Date(row.starts_at).getTime() + (row.duration_minutes + 60) * 60_000;
    const seconds = Math.round((ends - Date.now()) / 1000);
    const role = row.role === "teacher" ? HMS_ROLES.teacher : HMS_ROLES.student;
    return {
      ok: true,
      info: {
        token: appToken(roomId, session.user.id, role, seconds),
        name: row.name,
        role: row.role,
        mark: row.role === "student" ? row.mark : "",
      },
    };
  } catch (e) {
    console.error("live join failed", e);
    return { ok: false, error: "live.error.server" };
  }
}
