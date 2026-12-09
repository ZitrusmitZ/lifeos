import type { Metadata } from "next";
import { ChevronRight, Heart, Rocket, Sprout, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { SettingsLink } from "@/components/nav";
import { PageHeader } from "@/components/page-header";
import { RestartRing } from "@/components/restart/restart-ring";
import { WidgetSkeleton } from "@/components/widget-card";
import { currentDay, loadCareer, loadHealth, loadLatestHealthDay, loadMoney, loadRestart, loadSettings } from "@/integrations/loaders";
import { APP_STATUS_LABEL } from "@/lib/career";
import { euroCents } from "@/lib/money";
import { daysBetween } from "@/lib/habits";
import { formatEuroCents } from "@/lib/restart";

export const metadata: Metadata = { title: "Leben" };

function HubCard({ href, icon: Icon, color, title, children }: { href: string; icon: LucideIcon; color: string; title: string; children: ReactNode }) {
  return (
    <Link href={href} className="group block rounded-[20px] bg-card p-4 active:opacity-70">
      <p className="mb-2 flex items-center gap-1.5 text-subhead font-semibold" style={{ color }}>
        <Icon className="size-4" aria-hidden />
        <span className="flex-1">{title}</span>
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </p>
      {children}
    </Link>
  );
}

async function RestartCard() {
  const { summary: s } = await loadRestart();
  return (
    <HubCard href="/leben/neustart" icon={Sprout} color="var(--cat-leben)" title="Neustart">
      {s.run ? (
        <div className="flex items-center gap-4">
          <RestartRing day={s.day} progress={s.progress} caption="" size={96} />
          <div className="min-w-0 space-y-0.5 text-subhead">
            <p className="font-semibold">{s.day === 0 ? `Start in ${s.startsIn} ${s.startsIn === 1 ? "Tag" : "Tagen"}` : s.daysToNext ? `Meilenstein ${s.nextMilestone} in ${s.daysToNext} ${s.daysToNext === 1 ? "Tag" : "Tagen"}` : "Alle Meilensteine"}</p>
            {s.savedCents ? <p className="text-muted-foreground">{formatEuroCents(s.savedCents)} frei geworden</p> : null}
            <p className="text-muted-foreground">Längste Serie: {s.longestDays} {s.longestDays === 1 ? "Tag" : "Tage"}</p>
          </div>
        </div>
      ) : (
        <p className="text-subhead text-muted-foreground">Tag 1 festlegen und mitzählen lassen.</p>
      )}
    </HubCard>
  );
}

async function MoneyCard() {
  const m = await loadMoney();
  const g = m.goals[0];
  return (
    <HubCard href="/leben/geld" icon={Wallet} color="var(--cat-habits)" title="Geld">
      <p className="font-heading text-title2 font-bold tabular-nums">{m.balanceCents === null ? "–" : euroCents(m.balanceCents)}</p>
      <p className="text-subhead text-muted-foreground">
        {g ? `${g.emoji} ${g.title}: ${euroCents(g.savedCents)} von ${euroCents(g.targetCents)}${g.monthlyCents ? ` · ${euroCents(g.monthlyCents)}/Monat` : ""}` : "Kontostand und Sparziele"}
      </p>
    </HubCard>
  );
}

async function CareerCard() {
  const { summary: s, openTodos } = await loadCareer();
  return (
    <HubCard href="/leben/business" icon={Rocket} color="var(--cat-school)" title="Praktikum & Business">
      <p className="text-subhead">
        {s.counts.idee} Ideen · {s.counts.beworben} beworben · {s.counts.gespraech} {APP_STATUS_LABEL.gespraech} · {s.counts.zusage} Zusage
      </p>
      <p className="text-subhead text-muted-foreground">
        {s.upcoming[0] ? `Als Nächstes: ${s.upcoming[0].company}` : s.nextMilestone ? `Meilenstein: ${s.nextMilestone.label}` : ""}
        {` · Todos: Tiluvo ${openTodos.tiluvo}, Webwerk ${openTodos.webwerk}`}
      </p>
    </HubCard>
  );
}

async function HealthCard() {
  const [{ series }, latest, today, { goals }] = await Promise.all([loadHealth(1), loadLatestHealthDay(), currentDay(), loadSettings()]);
  const age = latest ? daysBetween(latest, today) : null;
  const steps = series.steps[0];
  const sleep = series.sleep[0];
  return (
    <HubCard href="/leben/gesundheit" icon={Heart} color="var(--cat-health)" title="Gesundheit">
      <p className="font-heading text-title2 font-bold tabular-nums">
        {steps === null ? "–" : steps.toLocaleString("de-DE")}
        <span className="ml-1 text-subhead font-semibold text-muted-foreground">Schritte · Ziel {goals.steps.toLocaleString("de-DE")}</span>
      </p>
      <p className="text-subhead text-muted-foreground">
        {sleep !== null ? `${String(sleep).replace(".", ",")} h Schlaf · ` : ""}
        {age === null ? "Noch keine Daten" : age === 0 ? "Daten von heute" : age === 1 ? "Letzte Daten von gestern" : `Letzte Daten vor ${age} Tagen`}
      </p>
      {age !== null && age > 2 ? <p className="mt-1 text-footnote text-warning">Der iPhone-Kurzbefehl schickt seit {age} Tagen nichts mehr (Einstellungen → Gesundheit).</p> : null}
    </HubCard>
  );
}

export default function LebenPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Leben" trailing={<SettingsLink className="desktop:hidden" />} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Suspense fallback={<WidgetSkeleton lines={4} />}>
          <RestartCard />
        </Suspense>
        <Suspense fallback={<WidgetSkeleton lines={3} />}>
          <MoneyCard />
        </Suspense>
        <Suspense fallback={<WidgetSkeleton lines={3} />}>
          <CareerCard />
        </Suspense>
        <Suspense fallback={<WidgetSkeleton lines={3} />}>
          <HealthCard />
        </Suspense>
      </div>
    </div>
  );
}
