import type { Metadata } from "next";
import { Suspense } from "react";
import { EntryList, GoalActions, GoalForm, MoneyEntrySheet } from "@/components/leben/money";
import { PageHeader } from "@/components/page-header";
import { WidgetCard, WidgetSkeleton } from "@/components/widget-card";
import { currentDay, loadMoney, loadRestart } from "@/integrations/loaders";
import { db } from "@/lib/db";
import { bookedFromRestart, euroCents } from "@/lib/money";
import { formatDayLong } from "@/lib/time";

export const metadata: Metadata = { title: "Geld" };

/** Noch nicht zurückgelegter Teil des frei gewordenen Gelds aus dem Neustart (0 ohne laufenden Anlauf). */
async function restartOpenCents(): Promise<number> {
  const { summary } = await loadRestart();
  if (!summary.run || !summary.savedCents) return 0;
  return Math.max(0, summary.savedCents - bookedFromRestart(db(), summary.run.startDay));
}

async function Content() {
  const [m, today, open] = await Promise.all([loadMoney(), currentDay(), restartOpenCents()]);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      <div className="space-y-6">
        <section className="space-y-4 rounded-[20px] bg-card p-5">
          <div>
            <p className="text-footnote font-medium text-muted-foreground">Kontostand</p>
            <p className="font-heading text-[3rem] leading-none font-bold tracking-tight tabular-nums">{m.balanceCents === null ? "–" : euroCents(m.balanceCents)}</p>
            {m.freeCents !== null && m.freeCents !== m.balanceCents ? (
              <p className="mt-1 text-subhead text-muted-foreground tabular-nums">davon frei: {euroCents(m.freeCents)}</p>
            ) : null}
            {m.balanceCents === null ? <p className="mt-1 text-subhead text-muted-foreground">Trag einmal deinen Kontostand ein – danach rechnet LifeOS mit.</p> : null}
          </div>
          <div className="grid grid-cols-2 gap-2 text-subhead tabular-nums">
            <p className="rounded-[12px] bg-muted/60 p-2.5">
              <span className="block text-footnote text-muted-foreground">Rein diesen Monat</span>+{euroCents(m.monthInCents)}
            </p>
            <p className="rounded-[12px] bg-muted/60 p-2.5">
              <span className="block text-footnote text-muted-foreground">Raus diesen Monat</span>−{euroCents(m.monthOutCents)}
            </p>
          </div>
          <MoneyEntrySheet goals={m.goals.map(({ id, title, emoji }) => ({ id, title, emoji }))} today={today} />
        </section>

        <WidgetCard title="Letzte Einträge" footer="Nach links wischen zum Löschen.">
          <EntryList entries={m.recent} />
        </WidgetCard>
      </div>

      <div className="space-y-6">
        {m.goals.map((g) => (
          <section key={g.id} className="space-y-3 rounded-[20px] bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-headline">
                  {g.emoji} {g.title}
                </h2>
                <p className="text-footnote text-muted-foreground">
                  {g.dueDay ? `bis ${formatDayLong(g.dueDay)}${g.daysLeft !== null && g.daysLeft >= 0 ? ` · noch ${g.daysLeft} Tage` : ""}` : "ohne Termin"}
                </p>
              </div>
              <p className="text-right font-heading text-title3 font-bold tabular-nums">
                {euroCents(g.savedCents)}
                <span className="block text-footnote font-normal text-muted-foreground">von {euroCents(g.targetCents)}</span>
              </p>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(g.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.title}: ${Math.round(g.progress * 100)} %`}>
              <div className={g.progress >= 1 ? "h-full rounded-full bg-good" : "h-full rounded-full bg-series-1"} style={{ width: `${g.progress * 100}%` }} />
            </div>
            <p className="text-subhead">
              {g.leftCents === 0
                ? "Geschafft 🎉"
                : g.monthlyCents
                  ? `Noch ${euroCents(g.leftCents)} – das sind ${euroCents(g.monthlyCents)} pro Monat.`
                  : `Noch ${euroCents(g.leftCents)}.`}
            </p>
            <GoalActions goalId={g.id} restartOpenCents={open} />
          </section>
        ))}
        <WidgetCard title={m.goals.length ? "Weiteres Sparziel" : "Erstes Sparziel"}>
          <GoalForm />
        </WidgetCard>
      </div>
    </div>
  );
}

export default function MoneyPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Geld" back={{ href: "/leben", label: "Leben" }} />
      <Suspense fallback={<WidgetSkeleton lines={8} />}>
        <Content />
      </Suspense>
    </div>
  );
}
