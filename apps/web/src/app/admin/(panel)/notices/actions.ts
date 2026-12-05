"use server";

import { revalidatePath } from "next/cache";
import { isUuid, type MessageKey } from "@rupshi/shared";
import { createClient, getSession } from "@/lib/supabase/server";

export type NoticeResult = { ok: true } | { ok: false; error: MessageKey };

async function adminOnly() {
  const session = await getSession();
  return session?.profile.role === "admin" ? session : null;
}

function done(): NoticeResult {
  revalidatePath("/admin/notices");
  revalidatePath("/notice");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function addNotice(input: { titleBn: string; bodyBn: string; titleEn: string; bodyEn: string }): Promise<NoticeResult> {
  const session = await adminOnly();
  if (!session) return { ok: false, error: "admin.error.notAllowed" };
  const titleBn = input.titleBn.trim().slice(0, 150);
  const bodyBn = input.bodyBn.trim().slice(0, 2000);
  if (!titleBn || !bodyBn) return { ok: false, error: "notice.error.empty" };
  const supabase = await createClient();
  const { error } = await supabase.from("notices").insert({
    title_bn: titleBn,
    body_bn: bodyBn,
    title_en: input.titleEn.trim().slice(0, 150) || null,
    body_en: input.bodyEn.trim().slice(0, 2000) || null,
    created_by: session.user.id,
  });
  if (error) {
    console.error("add notice failed", error);
    return { ok: false, error: "account.error.failed" };
  }
  return done();
}

export async function setNoticeActive(id: string, active: boolean): Promise<NoticeResult> {
  if (!(await adminOnly()) || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  const supabase = await createClient();
  const { error } = await supabase.from("notices").update({ is_active: active }).eq("id", id);
  if (error) return { ok: false, error: "account.error.failed" };
  return done();
}

export async function deleteNotice(id: string): Promise<NoticeResult> {
  if (!(await adminOnly()) || !isUuid(id)) return { ok: false, error: "admin.error.notAllowed" };
  const supabase = await createClient();
  const { error } = await supabase.from("notices").delete().eq("id", id);
  if (error) return { ok: false, error: "account.error.failed" };
  return done();
}
