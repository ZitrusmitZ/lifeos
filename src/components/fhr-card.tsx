import { connection } from "next/server";
import { db } from "@/lib/db";
import { getFhr } from "@/lib/fhr-store";
import { FhrSummary } from "./fhr-summary";
import { WidgetCard } from "./widget-card";

/** FHR-Ampel für Schule, Noten und die Heute-Seite. */
export async function FhrCard({ className, compact = false }: { className?: string; compact?: boolean }) {
  await connection();
  const s = getFhr(db());
  const hasData = s.results.some((r) => r.points !== null);
  return (
    <WidgetCard
      title="Fachhochschulreife"
      href="/noten/fhr"
      hrefLabel="Details"
      className={className}
      footer={compact ? undefined : "Schulischer Teil nach § 32 GOSTV. Welche Kurse zählen, legt am Ende die Schule fest – im Zweifel mit der Oberstufenkoordination abgleichen."}
    >
      {hasData ? <FhrSummary s={s} compact={compact} levers={compact ? 1 : 3} /> : <p className="text-subhead text-muted-foreground">Sobald Kurse und Noten eingetragen sind, steht hier, ob die FHR klappt.</p>}
    </WidgetCard>
  );
}
