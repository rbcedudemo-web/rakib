import { formatBdPhone, toBanglaDigits } from "@rupshi/shared";
import { getT } from "@/lib/i18n-server";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card } from "@/components/ui";
import { AdminBulk, BulkBar, BulkCheck } from "@/components/admin/AdminBulk";
import { ReadToggle } from "./ReadToggle";

export const metadata = { title: "Messages" };
export const dynamic = "force-dynamic";

interface Message { id: string; name: string; phone: string | null; message: string; is_read: boolean; created_at: string; student_code: string | null; role: string | null }

export default async function AdminMessagesPage() {
  const { t, locale } = await getT();
  const num = (n: number) => (locale === "bn" ? toBanglaDigits(n) : String(n));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_contact_messages");
  const rows = (data ?? []) as Message[];
  const unread = rows.filter((m) => !m.is_read).length;
  const when = new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  const phone = (p: string) => (/^8801\d{9}$/.test(p) ? formatBdPhone(p) : p);
  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("admin.messages.title")}</h1>
        <p className="mt-1 text-sm text-neutral-600">{t("admin.messages.note", { n: num(unread) })}</p>
      </div>
      {error ? (
        <Card className="text-accent-700">{t("admin.students.loadFailed")}</Card>
      ) : rows.length === 0 ? (
        <Card className="text-neutral-600">{t("admin.messages.empty")}</Card>
      ) : (
        <AdminBulk kind="messages" ids={rows.map((m) => m.id)}>
        <BulkBar actions={["on", "off", "delete"]} onLabel="admin.bulk.markRead" offLabel="admin.bulk.markUnread" />
        <ul className="mt-3 space-y-3">
          {rows.map((m) => (
            <li key={m.id}>
              <Card className={m.is_read ? "space-y-2 bg-neutral-50" : "space-y-2 border-primary-100"}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 gap-3">
                    <span className="pt-0.5"><BulkCheck id={m.id} label={m.name} /></span>
                    <div className="min-w-0">
                    <p className="font-semibold text-neutral-900">
                      {m.name} {!m.is_read && <Badge tone="green">{t("admin.messages.new")}</Badge>}{" "}
                      {m.student_code && <Badge tone="gray">{m.student_code}</Badge>}
                    </p>
                    <p className="text-sm text-neutral-500">
                      {m.phone && <a href={`tel:+${m.phone.replace(/\D/g, "")}`} className="text-primary-700 hover:underline">{phone(m.phone)}</a>}
                      {m.phone && " · "}{when.format(new Date(m.created_at))}
                    </p>
                    </div>
                  </div>
                  <ReadToggle id={m.id} read={m.is_read} />
                </div>
                <p className="whitespace-pre-line break-words text-neutral-800">{m.message}</p>
              </Card>
            </li>
          ))}
        </ul>
        </AdminBulk>
      )}
    </main>
  );
}
