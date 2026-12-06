"use client";

import { useState, useTransition } from "react";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";
import { sendContactMessage } from "@/lib/site/actions";

const input = "w-full rounded-[10px] border border-neutral-300 bg-white px-3 py-2 text-base focus:border-primary-600 focus:outline-none";

export function ContactForm({ signedIn, name: initialName }: { signedIn: boolean; name: string }) {
  const { t } = useT();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      setMsg(null);
      start(async () => {
        const r = await sendContactMessage({ name, phone, message });
        if (r.ok) { setMessage(""); setMsg({ ok: true, text: t("contact.form.sent") }); } else setMsg({ ok: false, text: t(r.error) });
      });
    }}>
      <label className="block text-sm font-semibold text-neutral-700">{t("contact.form.name")}
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required className={`${input} mt-1`} />
      </label>
      <label className="block text-sm font-semibold text-neutral-700">
        {t(signedIn ? "contact.form.phoneOptional" : "contact.form.phone")}
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={30} required={!signedIn} className={`${input} mt-1`} />
      </label>
      <label className="block text-sm font-semibold text-neutral-700">{t("contact.form.message")}
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} required rows={5} className={`${input} mt-1`} />
      </label>
      <Button type="submit" disabled={pending}>{t("contact.form.send")}</Button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm font-semibold text-primary-700" : "text-sm font-semibold text-accent-700"}>{msg.text}</p>}
    </form>
  );
}
