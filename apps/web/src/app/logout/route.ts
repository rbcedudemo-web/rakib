import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { DEVICE_COOKIE } from "@/lib/auth/devices";

// POST only, so link prefetching can never sign anyone out.
export async function POST(request: NextRequest) {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const device = request.cookies.get(DEVICE_COOKIE)?.value;
    // This device no longer counts towards the 2-device limit.
    if (device) await supabase.from("user_devices").delete().eq("device_id", device);
    await supabase.auth.signOut({ scope: "local" });
  }
  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}
