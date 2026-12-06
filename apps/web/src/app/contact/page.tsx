import { getT } from "@/lib/i18n-server";
import { getSession } from "@/lib/supabase/server";
import { loadSiteContent } from "@/lib/site/content";
import { Card } from "@/components/ui";
import { ContactForm } from "./ContactForm";

export const metadata = { title: "Contact" };

export default async function ContactPage() {
  const [{ t }, content, session] = await Promise.all([getT(), loadSiteContent(), getSession()]);
  const phoneHref = (p: string) => `tel:${p.replace(/[^0-9+]/g, "")}`;
  const wa = content.contact_whatsapp?.replace(/[^0-9]/g, "");
  const rows = [
    content.contact_phone && { icon: "📞", label: t("contact.phone"), value: content.contact_phone, href: phoneHref(content.contact_phone) },
    wa && { icon: "💬", label: t("contact.whatsapp"), value: content.contact_whatsapp!, href: `https://wa.me/${wa.startsWith("0") ? `88${wa}` : wa}` },
    content.contact_email && { icon: "✉️", label: t("contact.email"), value: content.contact_email, href: `mailto:${content.contact_email}` },
    content.contact_address && { icon: "📍", label: t("contact.address"), value: content.contact_address },
    content.contact_hours && { icon: "🕘", label: t("contact.hours"), value: content.contact_hours },
  ].filter((r): r is { icon: string; label: string; value: string; href?: string } => !!r);

  return (
    <main className="page max-w-3xl space-y-5 py-8">
      <h1 className="text-2xl font-bold text-neutral-900 sm:text-3xl">{t("nav.contact")}</h1>
      <Card>
        {rows.length === 0 ? (
          <p className="text-neutral-600">{t("contact.noInfo")}</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {rows.map((r) => (
              <li key={r.label} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span aria-hidden="true" className="text-xl">{r.icon}</span>
                <span className="min-w-0">
                  <span className="block text-sm text-neutral-500">{r.label}</span>
                  {r.href
                    ? <a href={r.href} className="break-words font-semibold text-primary-700 hover:underline" {...(r.href.startsWith("https") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{r.value}</a>
                    : <span className="whitespace-pre-line break-words font-semibold text-neutral-900">{r.value}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="space-y-3">
        <h2 className="text-lg font-bold text-neutral-900">{t("contact.form.title")}</h2>
        <p className="text-sm text-neutral-600">{t("contact.form.note")}</p>
        <ContactForm signedIn={!!session} name={session?.profile.full_name ?? ""} />
      </Card>
    </main>
  );
}
