import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 100ms (video rooms for live classes). Server only.
 * Needs HMS_APP_ACCESS_KEY and HMS_APP_SECRET in the hosting settings
 * (100ms dashboard → Developer). Tokens follow the 100ms docs:
 * HS256 JWT, app token {access_key, room_id, user_id, role, type:"app", version:2},
 * management token {access_key, type:"management", version:2}.
 */

const API = "https://api.100ms.live/v2";
const TEMPLATE_NAME = "durshikkhon-live";
const TEMPLATE_SETTING = "hms_template_id";

/** Roles in our 100ms template. A student moves to "speaker" when the teacher gives the microphone. */
export const HMS_ROLES = { teacher: "teacher", speaker: "speaker", student: "student" } as const;

export function hmsConfigured() {
  return !!process.env.HMS_APP_ACCESS_KEY && !!process.env.HMS_APP_SECRET;
}

function b64url(data: string | Buffer) {
  return Buffer.from(data).toString("base64url");
}

function sign(payload: Record<string, unknown>, seconds: number) {
  const key = process.env.HMS_APP_ACCESS_KEY!;
  const secret = process.env.HMS_APP_SECRET!;
  const now = Math.floor(Date.now() / 1000);
  const body = { access_key: key, version: 2, iat: now, nbf: now, exp: now + seconds, jti: randomUUID(), ...payload };
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const data = `${head}.${b64url(JSON.stringify(body))}`;
  return `${data}.${b64url(createHmac("sha256", secret).update(data).digest())}`;
}

/** Token for the browser to join one room with one role. */
export function appToken(roomId: string, userId: string, role: string, seconds: number) {
  return sign({ room_id: roomId, user_id: userId, role, type: "app" }, Math.max(600, Math.min(seconds, 86400)));
}

export class HmsError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function api<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${sign({ type: "management" }, 600)}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new HmsError(res.status, `100ms ${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

type Role = Record<string, unknown> & {
  publishParams?: Record<string, unknown>;
  subscribeParams?: Record<string, unknown>;
  permissions?: Record<string, unknown>;
};
interface Template { id: string; name: string; roles: Record<string, Role>; [k: string]: unknown }

/** Our roles: what each may send, whom it hears/sees, and what it may do. */
function shapeRoles(roles: Record<string, Role>) {
  const all = [HMS_ROLES.teacher, HMS_ROLES.speaker];
  const set = (name: string, allowed: string[], perms: Record<string, boolean>, priority: number) => {
    const r = roles[name] ?? {};
    roles[name] = {
      ...r,
      name,
      publishParams: { ...(r.publishParams ?? {}), allowed },
      subscribeParams: { ...(r.subscribeParams ?? {}), subscribeToRoles: all },
      permissions: {
        ...(r.permissions ?? {}),
        endRoom: false, removeOthers: false, mute: false, unmute: false, changeRole: false,
        browserRecording: false, rtmpStreaming: false, hlsStreaming: false,
        ...perms,
      },
      priority,
      maxPeerCount: 0,
    };
  };
  set(HMS_ROLES.teacher, ["audio", "video", "screen"], { endRoom: true, removeOthers: true, mute: true, unmute: true, changeRole: true }, 1);
  set(HMS_ROLES.speaker, ["audio"], {}, 2);
  set(HMS_ROLES.student, [], {}, 3);
  return roles;
}

/**
 * The 100ms template with our three roles. Made once, on the first live class,
 * and remembered in settings.hms_template_id. Recording starts by itself and is
 * kept in 100ms for RBC only; students never see it.
 */
export async function ensureTemplate(): Promise<string> {
  const db = createAdminClient();
  const { data } = await db.from("settings").select("value").eq("key", TEMPLATE_SETTING).maybeSingle();
  const saved = typeof data?.value === "string" ? data.value : null;
  if (saved) return saved;

  // Empty role objects get 100ms defaults; then we post the whole template back with our changes.
  const created = await api<Template>("POST", "/templates", {
    name: TEMPLATE_NAME,
    roles: { [HMS_ROLES.teacher]: {}, [HMS_ROLES.speaker]: {}, [HMS_ROLES.student]: {} },
  });
  const full = await api<Template>("GET", `/templates/${created.id}`);
  full.roles = shapeRoles(full.roles ?? {});
  await api("POST", `/templates/${created.id}`, full);
  try {
    await api("POST", `/templates/${created.id}/recordings`, [
      {
        name: "default",
        role: HMS_ROLES.student,
        maxDuration: 10800,
        presignDuration: 3600,
        compositeRecording: { browserComposite: { autoStart: true, autoStopTimeout: 300, width: 1280, height: 720 } },
      },
    ]);
  } catch (e) {
    // Classes still work without recording; the admin page says so.
    console.error("100ms recording setup failed", e);
  }
  await db.from("settings").upsert({ key: TEMPLATE_SETTING, value: created.id });
  return created.id;
}

/** One room per live class. Same name → 100ms returns the same room, so this is safe to repeat. */
export async function ensureRoom(liveId: string): Promise<string> {
  const templateId = await ensureTemplate();
  const room = await api<{ id: string }>("POST", "/rooms", {
    name: `live-${liveId}`,
    description: "Durshikkhon live class",
    template_id: templateId,
  });
  await createAdminClient().from("live_classes").update({ hms_room_id: room.id }).eq("id", liveId);
  return room.id;
}

export interface Recording { id: string; createdAt: string; duration: number | null; url: string | null }

/** Recordings of one room, for the admin only, with short-lived download links. */
export async function roomRecordings(roomId: string): Promise<Recording[]> {
  const list = await api<{ data?: { id: string; type: string; status: string; created_at: string; duration?: number }[] }>(
    "GET",
    `/recording-assets?room_id=${encodeURIComponent(roomId)}&status=completed&limit=20`,
  );
  const assets = (list.data ?? []).filter((a) => a.type === "room-composite" || a.type === "room-vod");
  return Promise.all(
    assets.map(async (a) => {
      const signed = await api<{ url?: string }>("GET", `/recording-assets/${a.id}/presigned-url?presign_duration=3600`).catch(() => ({ url: undefined }));
      return { id: a.id, createdAt: a.created_at, duration: a.duration ?? null, url: signed.url ?? null };
    }),
  );
}
