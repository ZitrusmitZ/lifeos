import Link from "next/link";
import { loadCareer } from "@/integrations/loaders";
import { APP_STATUS_LABEL } from "@/lib/career";
import { PROJECT_LABEL, PROJECTS } from "@/lib/todos";
import { WidgetCard } from "../widget-card";

export async function CareerWidget({ className }: { className?: string }) {
  const { summary: s, openTodos } = await loadCareer();
  const total = Object.values(s.counts).reduce((a, b) => a + b, 0);
  return (
    <WidgetCard title="Praktikum & Business" href="/leben/business" hrefLabel="Öffnen" className={className}>
      <div className="space-y-2 text-subhead">
        <p>
          {total ? (
            <>
              {s.counts.beworben} beworben · {s.counts.gespraech} {APP_STATUS_LABEL.gespraech} · {s.counts.zusage} Zusage
            </>
          ) : (
            <Link href="/leben/business" className="font-semibold text-tint-text">
              Erste Firma für das Praktikum eintragen
            </Link>
          )}
        </p>
        {s.upcoming[0] ? (
          <p className="text-muted-foreground">
            Als Nächstes: {s.upcoming[0].company} – {s.upcoming[0].nextStep ?? "nächster Schritt"} ({s.upcoming[0].nextDay?.slice(8)}.{s.upcoming[0].nextDay?.slice(5, 7)}.)
          </p>
        ) : s.nextMilestone ? (
          <p className="text-muted-foreground">Meilenstein: {s.nextMilestone.label}</p>
        ) : null}
        <p className="text-footnote text-muted-foreground">
          Offen: {PROJECTS.map((p) => `${PROJECT_LABEL[p]} ${openTodos[p]}`).join(" · ")}
        </p>
      </div>
    </WidgetCard>
  );
}
