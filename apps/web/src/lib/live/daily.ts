import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Daily.co video rooms for live classes. Server only.
 * Needs DAILY_API_KEY in the hosting settings (dashboard.daily.co/developers).
 * REST API: https://api.daily.co/v1 with "Authorization: Bearer <key>".
 */
const API = "https://api.daily.co/v1";

export function dailyConfigured() {
  return !!process.env.DAILY_API_KEY;
}

export class DailyError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function api<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.DAILY_API_KEY}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new DailyError(res.status, `Daily ${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/** Daily room names: letters, numbers, "-" and "_". One room per live class. */
export function roomNameFor(liveId: string) {
  return `live-${liveId.replace(/-/g, "")}`;
}

/**
 * The private room of one class; made the first time someone enters.
 * It closes (and puts everyone out) one hour after the planned end.
 */
export async function ensureRoom(liveId: string, endsAt: number): Promise<{ name: string; url: string }> {
  const name = roomNameFor(liveId);
  const exp = Math.floor(endsAt / 1000) + 3600;
  let room: { name: string; url: string };
  try {
    room = await api<{ name: string; url: string }>("GET", `/rooms/${name}`);
  } catch (e) {
    if (!(e instanceof DailyError) || e.status !== 404) throw e;
    room = await api<{ name: string; url: string }>("POST", "/rooms", {
      name,
      privacy: "private",
      properties: { exp, eject_at_room_exp: true, enable_screenshare: true, start_audio_off: true, start_video_off: true },
    });
  }
  await createAdminClient().from("live_classes").update({ room_name: room.name }).eq("id", liveId);
  return room;
}

/**
 * Entry ticket for one person. The teacher is the room owner (camera, mic, screen,
 * can give or take a student's microphone). Students can send nothing until the
 * teacher gives them the microphone.
 */
export async function meetingToken(o: { room: string; userId: string; userName: string; teacher: boolean; expSeconds: number }) {
  const exp = Math.floor(Date.now() / 1000) + Math.max(600, Math.min(o.expSeconds, 86400));
  const r = await api<{ token: string }>("POST", "/meeting-tokens", {
    properties: {
      room_name: o.room,
      user_id: o.userId.slice(0, 36),
      user_name: o.userName.slice(0, 60),
      is_owner: o.teacher,
      exp,
      start_audio_off: !o.teacher,
      start_video_off: !o.teacher,
      enable_screenshare: o.teacher,
      permissions: o.teacher
        ? { hasPresence: true, canSend: true, canAdmin: ["participants"] }
        : { hasPresence: true, canSend: false, canAdmin: false },
    },
  });
  return r.token;
}
