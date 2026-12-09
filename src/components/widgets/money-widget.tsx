import Link from "next/link";
import { loadMoney } from "@/integrations/loaders";
import { euroCents } from "@/lib/money";
import { WidgetCard } from "../widget-card";

export async function MoneyWidget({ className }: { className?: string }) {
  const m = await loadMoney();
  return (
    <WidgetCard title="Geld" href="/leben/geld" hrefLabel="Öffnen" className={className}>
      {m.balanceCents === null ? (
        <Link href="/leben/geld" className="flex min-h-11 items-center text-subhead font-semibold text-tint-text">
          Kontostand eintragen
        </Link>
      ) : (
        <div className="space-y-3">
          <p className="font-heading text-title1 font-bold tabular-nums">{euroCents(m.balanceCents)}</p>
          {m.goals.slice(0, 2).map((g) => (
            <div key={g.id} className="space-y-1">
              <p className="flex justify-between text-subhead">
                <span className="truncate">
                  {g.emoji} {g.title}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {euroCents(g.savedCents)} / {euroCents(g.targetCents)}
                </span>
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={g.progress >= 1 ? "h-full bg-good" : "h-full bg-series-1"} style={{ width: `${g.progress * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </WidgetCard>
  );
}
