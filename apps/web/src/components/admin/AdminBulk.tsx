"use client";

import type { ReactNode } from "react";
import { BulkRoot } from "@/components/school/Bulk";
import { adminBulk, type AdminBulkKind } from "@/lib/admin/bulk-actions";

export { BulkBar, BulkCheck } from "@/components/school/Bulk";

/** An RBC admin list whose lines can be ticked and switched off, on or deleted together. */
export function AdminBulk({ kind, ids, scope, children }: { kind: AdminBulkKind; ids: string[]; scope?: string; children: ReactNode }) {
  return <BulkRoot kind={kind} ids={ids} act={(a, list) => adminBulk(kind, a, list, scope)}>{children}</BulkRoot>;
}
