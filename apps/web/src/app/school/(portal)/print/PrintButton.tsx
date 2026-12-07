"use client";

import { Printer } from "lucide-react";
import { useT } from "@/lib/i18n-client";
import { Button } from "@/components/ui";

export function PrintButton() {
  const { t } = useT();
  return <Button type="button" onClick={() => window.print()}><Printer aria-hidden="true" className="h-4 w-4" />{t("school.print.print")}</Button>;
}
