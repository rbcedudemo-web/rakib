"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui";

/** Opens the browser's print box once; there the person picks "Save as PDF". */
export function PrintButton({ label }: { label: string }) {
  useEffect(() => {
    const id = setTimeout(() => window.print(), 400);
    return () => clearTimeout(id);
  }, []);
  return <Button type="button" className="print:hidden" onClick={() => window.print()}>{label}</Button>;
}
