import { CLASS_LEVELS, toBanglaDigits, type ClassLevel } from "@rupshi/shared";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth/guards";
import { DEVICE_COOKIE } from "@/lib/auth/devices";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { ClassChangeForm, DeviceList, PasswordForm, SchoolForm, type ClassStatus } from "./SettingsForms";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { profile } = await requireRole("student");
  const { t, locale } = await getT();
  const supabase = await createClient();
  const [{ data: devices }, { data: status }, { data: schools }] = await Promise.all([
    supabase.from("user_devices").select("id, device_id, label, last_seen_at").eq("user_id", profile.id).order("created_at"),
    supabase.rpc("my_class_status"),
    supabase.from("schools").select("id, name").eq("is_registered", true).order("name").returns<{ id: string; name: string }[]>(),
  ]);
  const myDevice = (await cookies()).get(DEVICE_COOKIE)?.value;
  const dateFmt = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka",
  });
  const current = profile.class_id as ClassLevel;
  const higher = CLASS_LEVELS.filter((c) => c > current);
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));

  return (
    <main className="page max-w-3xl space-y-5 py-8">
      <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("settings.title")}</h1>

      <Card id="school" className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">{t("settings.school")}</h2>
        <p className="text-sm text-neutral-600">{t("settings.schoolNote")}</p>
        <SchoolForm schools={schools ?? []} initialId={profile.school_id ?? null} initialName={profile.school_name ?? ""} />
      </Card>

      <Card id="class" className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">{t("settings.class")}</h2>
        <p className="text-sm text-neutral-600">{t("settings.classNow", { n: num(current) })}</p>
        <ClassChangeForm
          current={current}
          currentVersion={profile.version ?? "bangla"}
          currentGroup={profile.group_code ?? ""}
          status={(status ?? {}) as ClassStatus}
          higher={[...higher]}
        />
      </Card>

      <Card id="devices" className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">{t("settings.devices")}</h2>
        <p className="text-sm text-neutral-600">{t("settings.devicesNote")}</p>
        <DeviceList
          devices={(devices ?? []).map((d) => ({
            id: d.id as string,
            label: (d.label as string | null) ?? "?",
            lastSeen: dateFmt.format(new Date(d.last_seen_at as string)),
            mine: d.device_id === myDevice,
          }))}
        />
      </Card>

      <Card id="password" className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">{t("settings.password")}</h2>
        <PasswordForm />
      </Card>
    </main>
  );
}
