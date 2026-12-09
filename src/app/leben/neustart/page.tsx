import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { CheckinButton, CravingButton, RestartSheet, SetupForm, SosSheet } from "@/components/restart/restart-actions";
import { RestartRing } from "@/components/restart/restart-ring";
import { WidgetCard, WidgetSkeleton } from "@/components/widget-card";
import { loadRestart, loadSettings } from "@/integrations/loaders";
import { env } from "@/lib/env";
import { formatEuroCents, milestoneLabel } from "@/lib/restart";
import { formatDayLong, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Neustart" };

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] bg-card p-3">
      <p className="text-footnote text-muted-foreground">{label}</p>
      <p className="font-heading text-title3 font-bold tabular-nums">{value}</p>
    </div>
  );
}

const KIND_LABEL = { craving: "Verlangen", sos: "SOS", checkin: "Check-in", note: "Notiz" } as const;

async function Content() {
  const [{ today, summary: s, events }, settings] = await Promise.all([loadRestart(), loadSettings()]);
  const tz = env().APP_TZ;

  if (!s.run) {
    return (
      <WidgetCard title="Los geht’s" footer="Alles bleibt privat in LifeOS. Mitteilungen auf dem Sperrbildschirm sagen nur „LifeOS · Tag N“.">
        <p className="mb-4 text-body">Wähle deinen Tag 1. Ab dann zählt LifeOS jeden Tag, zeigt Meilensteine und wie viel Geld frei wird.</p>
        <SetupForm startDay={today} dailyEuro="" submitLabel="Starten" />
      </WidgetCard>
    );
  }

  const checkedIn = events.some((e) => e.day === today && e.kind === "checkin");
  const caption =
    s.day === 0
      ? `Start in ${s.startsIn} ${s.startsIn === 1 ? "Tag" : "Tagen"}`
      : s.milestoneToday
        ? milestoneLabel(s.day)
        : s.daysToNext
          ? `noch ${s.daysToNext} bis ${s.nextMilestone}`
          : "Alle Meilensteine geschafft";

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-[20px] bg-card p-5">
        <RestartRing day={s.day} progress={s.progress} caption={caption} />
        {s.day === 0 ? (
          <p className="text-center text-subhead text-muted-foreground">Tag 1 ist am {formatDayLong(s.run.startDay)}. Bis dahin: Plan machen, Umfeld vorbereiten, Menschen einweihen.</p>
        ) : null}
        <SosSheet contacts={settings.restart.contacts} />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <CravingButton />
          <CheckinButton done={checkedIn} />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Frei geworden" value={formatEuroCents(s.savedCents)} />
        <Stat label="Längste Serie" value={`${s.longestDays} ${s.longestDays === 1 ? "Tag" : "Tage"}`} />
        <Stat label="Verlangen (7 Tage)" value={String(s.cravings7)} />
        <Stat label="Ø Stärke (7 Tage)" value={s.avgIntensity7 === null ? "–" : s.avgIntensity7.toLocaleString("de-DE")} />
      </div>

      <WidgetCard title="Letzte 14 Tage">
        <ol className="flex justify-between gap-1" aria-label="Letzte 14 Tage">
          {s.last14.map((d) => (
            <li key={d.day} className="flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${d.clean ? "im Neustart" : "–"}${d.cravings ? `, ${d.cravings}× Verlangen` : ""}`}>
              <span
                className={cn("aspect-square w-full max-w-6 rounded-full", d.clean ? "" : "bg-muted")}
                style={d.clean ? { background: "var(--cat-leben)" } : undefined}
                aria-hidden
              />
              <span className="text-caption2 text-muted-foreground tabular-nums">{d.cravings ? `${d.cravings}×` : " "}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-footnote text-muted-foreground">Gefüllt = Tag im Neustart · Zahl = eingetragenes Verlangen</p>
      </WidgetCard>

      {events.length ? (
        <WidgetCard title="Verlauf">
          <ul className="ios-inset-rows -mx-4 -my-2 [--inset:16px]">
            {events.slice(0, 15).map((e) => (
              <li key={e.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
                <span className="w-20 shrink-0 text-footnote text-muted-foreground tabular-nums">{formatTime(new Date(e.at), tz)} · {e.day.slice(8)}.{e.day.slice(5, 7)}.</span>
                <span className="flex-1 text-body">
                  {KIND_LABEL[e.kind]}
                  {e.intensity ? ` · ${e.intensity}/10` : ""}
                  {e.note ? <span className="block text-footnote text-muted-foreground">{e.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </WidgetCard>
      ) : null}

      <WidgetCard title="Einstellungen" footer="Den Tagesbetrag nutzt LifeOS, um das frei gewordene Geld zu zeigen.">
        <SetupForm startDay={s.run.startDay} dailyEuro={s.run.dailyCents ? String(s.run.dailyCents / 100).replace(".", ",") : ""} />
        <div className="mt-4 border-t border-border pt-2">
          <RestartSheet day={s.day} longest={s.longestDays} />
        </div>
      </WidgetCard>
    </div>
  );
}

export default function RestartPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Neustart" back={{ href: "/leben", label: "Leben" }} />
      <Suspense fallback={<WidgetSkeleton lines={10} />}>
        <Content />
      </Suspense>
    </div>
  );
}
