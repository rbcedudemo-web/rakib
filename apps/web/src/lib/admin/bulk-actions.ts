"use server";

import { revalidatePath } from "next/cache";
import { isUuid, LESSON_FILES, lessonFilePath, type MessageKey } from "@rupshi/shared";
import { getSession } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { BulkAction, BulkResult } from "@/lib/school/bulk-actions";

/**
 * RBC admin: tick several lines in a list and switch them off, on, or delete them together.
 * Every kind checks the admin role first, then works with the service client.
 *
 * students  off/on/delete. Delete removes the login and all আমার দূরশিক্ষণ data (exams, progress,
 *           packages, AI Tutor chats). The school keeps its own record of the student: the roster
 *           line, attendance, exam marks and homework stay (the link to the login is cleared).
 * teachers  off/on/delete (login goes; lessons, marks and live classes stay without the name).
 * lessons   on = publish (only with a video and length), off = back to draft, delete (+ files).
 * live      delete.            results  delete all attempts of the ticked lessons.
 * results_student  delete one lesson's attempts of the ticked students (`scope` = lesson id).
 * notices   off/on/delete.     messages  on = read, off = unread, delete.
 * class_requests  delete.      tutor     on = approve, delete.
 * schools   delete only when no student is linked (roster or login); the school's staff logins go too.
 */
export type AdminBulkKind =
  | "students" | "teachers" | "lessons" | "live" | "results" | "results_student"
  | "notices" | "messages" | "class_requests" | "tutor" | "schools";

const MAX = 500;
const ok = (done: number, total: number): BulkResult => ({ ok: true, done, failed: Math.max(0, total - done) });

export async function adminBulk(kind: AdminBulkKind, action: BulkAction, ids: string[], scope?: string): Promise<BulkResult> {
  const me = (await getSession())?.profile;
  if (!me || me.role !== "admin") return { ok: false, error: "admin.error.notAllowed" };
  const list = [...new Set(ids)].filter(isUuid);
  if (list.length === 0) return { ok: false, error: "school.bulk.none" };
  if (list.length > MAX) return { ok: false, error: "school.import.tooMany" };
  const db = createAdminClient();
  const fail = (e: unknown, key: MessageKey = "admin.form.saveFailed"): BulkResult => {
    console.error("admin bulk failed", kind, action, e);
    return { ok: false, error: key };
  };
  let result: BulkResult;

  switch (kind) {
    case "students":
    case "teachers": {
      const role = kind === "students" ? "student" : "teacher";
      const { data } = await db.from("profiles").select("id").in("id", list).eq("role", role);
      const targets = (data ?? []).map((r: { id: string }) => r.id).filter((id) => id !== me.id);
      let done = 0;
      if (action === "delete") {
        for (const id of targets) {
          const { error } = await db.auth.admin.deleteUser(id);
          if (error) console.error("delete user failed", id, error.message); else done++;
        }
      } else {
        const { error, count } = await db.from("profiles").update({ is_active: action === "on" }, { count: "exact" }).in("id", targets);
        if (error) return fail(error);
        done = count ?? targets.length;
        // a switched-off student is signed out of every device at once
        if (action === "off" && kind === "students" && targets.length) await db.from("user_devices").delete().in("user_id", targets);
      }
      result = ok(done, list.length);
      revalidatePath(`/admin/${kind}`);
      break;
    }
    case "lessons": {
      if (action === "delete") {
        const { error, count } = await db.from("lessons").delete({ count: "exact" }).in("id", list);
        if (error) return fail(error);
        // best effort: remove the lessons' files
        await Promise.all([
          db.storage.from(LESSON_FILES.note.bucket).remove(list.flatMap((id) => [lessonFilePath(id, "note"), lessonFilePath(id, "video")])),
          db.storage.from(LESSON_FILES.transcript.bucket).remove(list.map((id) => lessonFilePath(id, "transcript"))),
        ]);
        result = ok(count ?? 0, list.length);
      } else if (action === "off") {
        const { error, count } = await db.from("lessons").update({ is_published: false }, { count: "exact" }).in("id", list);
        if (error) return fail(error);
        result = ok(count ?? 0, list.length);
      } else {
        // only lessons that have a video and a length can be published; the rest are counted as not done
        const { data } = await db.from("lessons").select("id, video_url, video_path, duration_seconds").in("id", list);
        const ready = (data ?? []).filter((l) => (l.video_url || l.video_path) && l.duration_seconds).map((l) => l.id as string);
        let done = 0;
        if (ready.length) {
          const { error, count } = await db.from("lessons").update({ is_published: true }, { count: "exact" }).in("id", ready);
          if (error) return fail(error);
          done = count ?? ready.length;
        }
        result = ok(done, list.length);
      }
      revalidatePath("/admin/lessons");
      break;
    }
    case "live":
    case "results":
    case "results_student":
    case "class_requests": {
      if (action !== "delete") return { ok: false, error: "admin.error.notAllowed" };
      let q;
      if (kind === "live") q = db.from("live_classes").delete({ count: "exact" }).in("id", list);
      else if (kind === "class_requests") q = db.from("class_change_requests").delete({ count: "exact" }).in("id", list);
      else if (kind === "results") q = db.from("exam_attempts").delete({ count: "exact" }).in("lesson_id", list);
      else {
        if (!scope || !isUuid(scope)) return { ok: false, error: "admin.error.notAllowed" };
        q = db.from("exam_attempts").delete({ count: "exact" }).eq("lesson_id", scope).in("student_id", list);
      }
      const { error, count } = await q;
      if (error) return fail(error);
      // results count attempts (several per line), so report the ticked lines as done
      result = kind === "results" || kind === "results_student" ? ok(list.length, list.length) : ok(count ?? 0, list.length);
      revalidatePath(kind === "live" ? "/admin/live" : kind === "class_requests" ? "/admin/class-requests" : "/admin/results", "layout");
      break;
    }
    case "notices":
    case "messages":
    case "tutor": {
      const table = kind === "notices" ? "notices" : kind === "messages" ? "contact_messages" : "lesson_qa";
      const field = kind === "notices" ? "is_active" : kind === "messages" ? "is_read" : "approved";
      if (kind === "tutor" && action === "off") return { ok: false, error: "admin.error.notAllowed" };
      const { error, count } = action === "delete"
        ? await db.from(table).delete({ count: "exact" }).in("id", list)
        : await db.from(table).update(
            kind === "tutor" ? { approved: true, approved_by: me.id } : { [field]: action === "on" },
            { count: "exact" },
          ).in("id", list);
      if (error) return fail(error);
      result = ok(count ?? 0, list.length);
      revalidatePath(kind === "notices" ? "/admin/notices" : kind === "messages" ? "/admin/messages" : "/admin/tutor", "layout");
      break;
    }
    case "schools": {
      if (action !== "delete") return { ok: false, error: "admin.error.notAllowed" };
      const [{ data: rost }, { data: studs }] = await Promise.all([
        db.from("school_roster").select("school_id").in("school_id", list),
        db.from("profiles").select("school_id").in("school_id", list).eq("role", "student"),
      ]);
      const busy = new Set([...(rost ?? []), ...(studs ?? [])].map((r: { school_id: string }) => r.school_id));
      const free = list.filter((id) => !busy.has(id));
      let done = 0;
      if (free.length) {
        const { data: staff } = await db.from("profiles").select("id").in("school_id", free).in("role", ["school_admin", "school_teacher"]);
        for (const s of staff ?? []) {
          const { error } = await db.auth.admin.deleteUser(s.id as string);
          if (error) console.error("delete school staff failed", s.id, error.message);
        }
        const { error, count } = await db.from("schools").delete({ count: "exact" }).in("id", free);
        if (error) return fail(error);
        done = count ?? 0;
      }
      if (done === 0 && busy.size) return { ok: false, error: "admin.bulk.schoolBusy" };
      result = ok(done, list.length);
      revalidatePath("/admin/schools");
      break;
    }
    default:
      return { ok: false, error: "admin.error.notAllowed" };
  }
  revalidatePath("/admin", "layout");
  return result;
}
