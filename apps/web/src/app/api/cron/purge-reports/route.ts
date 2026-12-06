import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Daily clean-up (Vercel Cron, see vercel.json; 3 AM Dhaka):
 *  1. answer-sheet photos older than photo_keep_days (30) are removed from storage
 *     (the answers keep their marks and feedback);
 *  2. exams older than report_keep_days (365) are deleted.
 * It only ever removes what is already past the limit, so an extra call does no harm.
 * When CRON_SECRET is set in Vercel, only Vercel's own call is accepted.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  try {
    const admin = createAdminClient();
    const { data: paths, error: listError } = await admin.rpc("old_report_photos");
    if (listError) throw listError;
    const all = (paths ?? []) as string[];
    for (let i = 0; i < all.length; i += 500) {
      const batch = all.slice(i, i + 500);
      const { error } = await admin.storage.from("answer-sheets").remove(batch);
      if (error) throw error;
      const { error: clearError } = await admin.rpc("clear_old_report_photos", { p_paths: batch });
      if (clearError) throw clearError;
    }
    const { data: deleted, error } = await admin.rpc("purge_old_reports");
    if (error) throw error;
    // Contact-page messages older than a year (D13). Before that migration runs the function is missing: not an error.
    const { data: messages } = await admin.rpc("purge_old_contact_messages");
    return NextResponse.json({ ok: true, photos: all.length, exams: deleted, messages: messages ?? 0 });
  } catch (e) {
    console.error("report clean-up failed", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
