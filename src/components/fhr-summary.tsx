import { CheckCircle2, CircleAlert, XCircle } from "lucide-react";
import type { FhrStatus } from "@/lib/fhr";
import { cn } from "@/lib/utils";

const LEVEL = {
  green: { label: "Auf Kurs", className: "bg-good/12 text-good" },
  yellow: { label: "Erreichbar – im Blick behalten", className: "bg-warning/15 text-warning" },
  red: { label: "Gefährdet", className: "bg-critical/12 text-critical" },
} as const;

const fmtNote = (n: number) => n.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Ampel, Punkte, Note (geschätzt), Regeln und Hebel – auf Server und im Simulator gleich. */
export function FhrSummary({ s, levers = 3, compact = false }: { s: FhrStatus; levers?: number; compact?: boolean }) {
  const level = LEVEL[s.level];
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className={cn("inline-flex rounded-full px-2.5 py-1 text-footnote font-semibold", level.className)}>{level.label}</p>
          <p className="mt-2 text-footnote text-muted-foreground">
            {s.semesters.join(" + ")}
            {s.assumed ? " · mit deinen Annahmen" : s.estimated ? " · offene Halbjahre geschätzt" : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="text-footnote whitespace-nowrap text-muted-foreground">Note (Schätzung)</p>
          <p className="font-heading text-[2.5rem] leading-none font-bold tracking-tight tabular-nums">{s.note === null ? "–" : fmtNote(s.note)}</p>
          <p className="text-footnote text-muted-foreground tabular-nums">{s.total} von 285 P.</p>
        </div>
      </div>
      {compact ? null : (
        <ul className="ios-inset-rows -mx-4 border-y border-border [--inset:44px]">
          {s.checks.map((c) => {
            const Icon = !c.ok ? XCircle : c.tight ? CircleAlert : CheckCircle2;
            return (
              <li key={c.id} className="flex min-h-11 items-start gap-3 px-4 py-2">
                <Icon className={cn("mt-0.5 size-5 shrink-0", !c.ok ? "text-critical" : c.tight ? "text-warning" : "text-good")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-subhead">{c.label}</span>
                  <span className={cn("block text-footnote", c.ok ? "text-muted-foreground" : "text-critical")}>{c.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {compact ? (
        <p className="text-subhead text-muted-foreground">
          {s.checks.filter((c) => !c.ok).map((c) => c.detail).join(" · ") || `${s.checks.filter((c) => c.ok).length} von ${s.checks.length} Regeln erfüllt`}
        </p>
      ) : null}
      {levers && s.levers.length ? (
        <section>
          <h3 className="mb-1 text-subhead font-semibold">Hebel</h3>
          <ul className="space-y-1 text-subhead">
            {s.levers.slice(0, levers).map((l) => (
              <li key={`${l.courseId}-${l.semester}-${l.target}`} className={cn(l.target === 1 && "font-semibold text-critical")}>
                {l.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
