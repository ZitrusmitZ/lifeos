import Link from "next/link";
import { loadRestart } from "@/integrations/loaders";
import { formatEuroCents } from "@/lib/restart";
import { RestartRing } from "../restart/restart-ring";
import { WidgetCard } from "../widget-card";

export async function RestartWidget({ className }: { className?: string }) {
  const { summary: s } = await loadRestart();
  return (
    <WidgetCard title="Neustart" href="/leben/neustart" hrefLabel="Öffnen" className={className}>
      {s.run ? (
        <div className="flex items-center gap-4">
          <RestartRing day={s.day} progress={s.progress} caption="" size={88} />
          <div className="min-w-0 space-y-0.5 text-subhead">
            <p className="font-semibold">
              {s.day === 0 ? `Start in ${s.startsIn} ${s.startsIn === 1 ? "Tag" : "Tagen"}` : s.daysToNext ? `Meilenstein ${s.nextMilestone} in ${s.daysToNext} ${s.daysToNext === 1 ? "Tag" : "Tagen"}` : "Alle Meilensteine"}
            </p>
            {s.savedCents ? <p className="text-muted-foreground">{formatEuroCents(s.savedCents)} frei geworden</p> : null}
            <Link href="/leben/neustart" className="flex min-h-11 items-center font-semibold text-tint-text">
              SOS & Check-in
            </Link>
          </div>
        </div>
      ) : (
        <Link href="/leben/neustart" className="flex min-h-11 items-center text-subhead font-semibold text-tint-text">
          Tag 1 festlegen
        </Link>
      )}
    </WidgetCard>
  );
}
