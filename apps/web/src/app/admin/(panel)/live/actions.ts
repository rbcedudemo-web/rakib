"use server";

import { revalidatePath } from "next/cache";
import { CLASS_LEVELS, isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";
import { hmsConfigured, roomRecordings, type Recording } from "@/lib/live/hms";

export interface LiveInput {
  kind: string;
  classId: string; // "" = all classes
  title: string;
  startsLocal: string; // "2026-12-10T19:00", Dhaka time
  minutes: number;
  teacherId: string; // "" = not given yet
}
export type LiveResult = { ok: true } | { ok: false; error: MessageKey };

const KINDS = ["live", "ssc_prep", "hsc_prep"];

async function admin() {
  const session = await getSession();
  return session?.profile.role === "admin" ? await createClient() : null;
}

function clean(input: LiveInput): { row: Record<string, unknown> } | { error: MessageKey } {
  if (!KINDS.includes(input.kind)) return { error: "live.admin.error.failed" };
  const title = input.title.trim().slice(0, 150);
  if (!title) return { error: "live.admin.error.title" };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.startsLocal)) return { error: "live.admin.error.time" };
  const starts = new Date(`${input.startsLocal}:00+06:00`);
  if (Number.isNaN(starts.getTime())) return { error: "live.admin.error.time" };
  const minutes = Math.round(Number(input.minutes));
  if (!(minutes >= 5 && minutes <= 600)) return { error: "live.admin.error.minutes" };
  const classId = input.classId === "" ? null : Number(input.classId);
  if (classId !== null && !(CLASS_LEVELS as readonly number[]).includes(classId)) return { error: "live.admin.error.failed" };
  if (input.teacherId && !isUuid(input.teacherId)) return { error: "live.admin.error.failed" };
  return { row: { kind: input.kind, class_id: classId, title, starts_at: starts.toISOString(), duration_minutes: minutes, teacher_id: input.teacherId || null } };
}

function done(): LiveResult {
  revalidatePath("/admin/live");
  revalidatePath("/live");
  revalidatePath("/live/prep");
  revalidatePath("/teacher/live");
  revalidatePath("/me");
  return { ok: true };
}

export async function saveLiveClass(id: string | null, input: LiveInput): Promise<LiveResult> {
  const supabase = await admin();
  if (!supabase || (id !== null && !isUuid(id))) return { ok: false, error: "admin.error.notAllowed" };
  const c = clean(input);
  if ("error" in c) return { ok: false, error: c.error };
  const { error } = id
    ? await supabase.from("live_classes").update(c.row).eq("id", id)
    : await supabase.from("live_classes").insert(c.row);
  if (error) {
    console.error("save live class failed", error);
    return { ok: false, error: "live.admin.error.failed" };
  }
  return done();
}

export async function deleteLiveClass(id: string): Promise<LiveResult> {
  const supabase = await admin();
  if (!supabase || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  const { error } = await supabase.from("live_classes").delete().eq("id", id);
  if (error) return { ok: false, error: "live.admin.error.failed" };
  return done();
}

export type RecordingsResult = { ok: true; list: Recording[] } | { ok: false; error: MessageKey };

/** Recordings of one class from 100ms. Admin only; students never get these. */
export async function liveRecordings(id: string): Promise<RecordingsResult> {
  const supabase = await admin();
  if (!supabase || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  if (!hmsConfigured()) return { ok: false, error: "live.error.noService" };
  const { data } = await supabase.rpc("live_admin_list");
  const row = ((data ?? []) as { id: string; hms_room_id: string | null }[]).find((r) => r.id === id);
  if (!row?.hms_room_id) return { ok: true, list: [] };
  try {
    return { ok: true, list: await roomRecordings(row.hms_room_id) };
  } catch (e) {
    console.error("live recordings failed", e);
    return { ok: false, error: "live.error.server" };
  }
}
