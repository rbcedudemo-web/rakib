import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "@/lib/env";
import { DEVICE_COOKIE } from "@/lib/auth/devices";

const PROTECTED = ["/me", "/learn", "/teacher", "/admin", "/onboarding", "/school"];
const PUBLIC_UNDER_PROTECTED = ["/admin/login", "/school/login"];

/** Refreshes the auth cookie on every request and sends signed-out visitors to the login page. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!isSupabaseConfigured) return response;

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;

  // Students: at most 2 devices, and a blocked account sees only the "blocked" page.
  if (user && path !== "/logout") {
    const { data: check } = await supabase.rpc("session_check", { p_device: request.cookies.get(DEVICE_COOKIE)?.value ?? null });
    if (check === "device") {
      await supabase.auth.signOut({ scope: "local" });
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "?out=device";
      return withCookies(NextResponse.redirect(url), response);
    }
    if (check === "blocked" && path !== "/blocked") {
      const url = request.nextUrl.clone();
      url.pathname = "/blocked";
      url.search = "";
      return withCookies(NextResponse.redirect(url), response);
    }
  }

  const needsLogin =
    PROTECTED.some((p) => path === p || path.startsWith(p + "/")) && !PUBLIC_UNDER_PROTECTED.includes(path);
  if (needsLogin && !user) {
    const url = request.nextUrl.clone();
    url.pathname = path.startsWith("/admin") ? "/admin/login" : path.startsWith("/school") ? "/school/login" : "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

/** Carries refreshed or cleared auth cookies over to a redirect. */
function withCookies(target: NextResponse, source: NextResponse) {
  for (const c of source.cookies.getAll()) target.cookies.set(c);
  return target;
}
