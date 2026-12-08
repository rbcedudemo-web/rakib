import type { Metadata, Viewport } from "next";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/500.css";
import "@fontsource/noto-sans-bengali/600.css";
import "@fontsource/noto-sans-bengali/700.css";
import "./globals.css";
import { translate } from "@rupshi/shared";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { LocaleProvider } from "@/lib/i18n-client";
import { SiteChromeProvider } from "@/lib/site-chrome";
import { getLocale } from "@/lib/i18n-server";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient, getSession } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    title: { default: translate(locale, "app.name"), template: `%s · ${translate(locale, "app.org")}` },
    description: translate(locale, "app.tagline"),
    // investor demo: keep the site out of Google and other search engines
    robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  };
}

export const viewport: Viewport = { themeColor: "#006a4e", width: "device-width", initialScale: 1 };

/** The 3 newest notices for the header bell. A failed read just shows no notices. */
async function latestNotices() {
  if (!isSupabaseConfigured) return [];
  try {
    const { data } = await (await createClient())
      .from("notices")
      .select("id, title_bn, title_en, body_bn, body_en, published_at")
      .eq("is_active", true)
      .order("published_at", { ascending: false })
      .limit(3);
    return data ?? [];
  } catch {
    return [];
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const session = await getSession();
  const user = session
    ? {
        name: session.profile.full_name || session.profile.email || session.profile.phone || "",
        role: session.profile.role,
        avatarUrl: session.profile.avatar_url ?? undefined,
        detail: session.profile.student_code ?? undefined,
      }
    : null;
  const rows = await latestNotices();
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", timeZone: "Asia/Dhaka" });
  const notices = rows.map((n) => ({
    id: n.id as string,
    title: ((locale === "en" && n.title_en) || n.title_bn) as string,
    body: ((locale === "en" && n.body_en) || n.body_bn) as string,
    date: dateFmt.format(new Date(n.published_at as string)),
  }));
  return (
    <html lang={locale}>
      <body className="flex min-h-screen flex-col font-sans">
        <LocaleProvider locale={locale}>
          <SiteChromeProvider user={user} notices={notices}>
            {/* portal pages (admin, school, teacher) hide this header and footer and use their own top bar */}
            <Header user={user} notices={notices} />
            <div className="flex-1">{children}</div>
            <Footer />
          </SiteChromeProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
