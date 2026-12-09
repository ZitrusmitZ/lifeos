"use client";

import { Minus, Plus, RotateCcw, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { setCourseFhrAction, setFhrSemesterAction } from "@/app/actions";
import { AREA_LABEL, AREAS, assumeKey, fhrStatus, guessArea, serializeAssume, type Area, type Assume, type FhrCourse, type FhrResult } from "@/lib/fhr";
import type { Semester } from "@/lib/grades";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { FhrSummary } from "./fhr-summary";
import { Segmented } from "./ios/segmented";
import { Button } from "./ui/button";
import { WidgetCard } from "./widget-card";

const SOURCE_LABEL: Record<NonNullable<FhrResult["source"]>, string> = { official: "Zeugnis", grades: "aus Noten", estimate: "geschätzt", assumed: "Annahme" };

function Stepper({ r, onChange, onClear }: { r: FhrResult; onChange: (v: number) => void; onClear: () => void }) {
  const p = r.points;
  return (
    <div className={cn("rounded-[12px] p-2", r.selected ? "bg-muted" : "bg-muted/40")}>
      <div className="flex items-center justify-between text-caption1 text-muted-foreground">
        <span className="font-semibold">{r.semester}</span>
        <span className={cn(r.source === "assumed" && "font-semibold text-tint-text")}>{r.source ? SOURCE_LABEL[r.source] : "keine Daten"}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-1">
        <button type="button" className="flex size-9 items-center justify-center rounded-full bg-card active:opacity-60" aria-label={`${r.subject} ${r.semester} weniger`} onClick={() => onChange(Math.max(0, (p ?? 0) - 1))}>
          <Minus className="size-4" aria-hidden />
        </button>
        <span className={cn("font-heading text-title2 font-bold tabular-nums", p !== null && p < 1 && "text-critical", p !== null && p >= 1 && p < 5 && "text-warning")}>{p ?? "–"}</span>
        <button type="button" className="flex size-9 items-center justify-center rounded-full bg-card active:opacity-60" aria-label={`${r.subject} ${r.semester} mehr`} onClick={() => onChange(Math.min(15, (p ?? 0) + 1))}>
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
      <div className="mt-1 flex min-h-5 items-center justify-between text-caption2">
        <span className="text-muted-foreground">{r.selected ? (r.lk ? "zählt doppelt" : "angerechnet") : "nicht angerechnet"}</span>
        {r.source === "assumed" ? (
          <button type="button" onClick={onClear} className="flex items-center gap-0.5 text-tint-text" aria-label={`Annahme ${r.subject} ${r.semester} entfernen`}>
            <X className="size-3" aria-hidden /> echt
          </button>
        ) : null}
      </div>
    </div>
  );
}

function CourseMeta({ c }: { c: FhrCourse }) {
  const [meta, setMeta] = useOptimistic({ area: c.area, countable: c.countable });
  const [, start] = useTransition();
  const save = (next: { area: Area | null; countable: boolean }) =>
    start(async () => {
      setMeta(next);
      await setCourseFhrAction(c.id, next.area, next.countable);
    });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-footnote">
      <label className="flex items-center gap-1 text-muted-foreground">
        Bereich
        <select
          value={meta.area ?? ""}
          onChange={(e) => save({ ...meta, area: e.target.value ? (e.target.value as Area) : null })}
          className="min-h-9 rounded-[8px] bg-muted px-2 text-foreground"
        >
          <option value="">automatisch ({AREA_LABEL[guessArea(c.subject)]})</option>
          {AREAS.map((a) => (
            <option key={a} value={a}>
              {AREA_LABEL[a]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-h-9 items-center gap-1.5 text-muted-foreground">
        <input type="checkbox" checked={meta.countable} onChange={(e) => save({ ...meta, countable: e.target.checked })} className="size-4 accent-tint" />
        anrechenbar
      </label>
    </div>
  );
}

export function FhrSimulator({ courses, semesters, initialAssume }: { courses: FhrCourse[]; semesters: [Semester, Semester]; initialAssume: Assume }) {
  const router = useRouter();
  const pathname = usePathname();
  const [assume, setAssume] = useState<Assume>(initialAssume);
  const [first, setFirst] = useOptimistic(semesters[0]);
  const [, start] = useTransition();
  const status = useMemo(() => fhrStatus(courses, semesters, assume), [courses, semesters, assume]);

  const update = (next: Assume) => {
    setAssume(next);
    const q = serializeAssume(next);
    router.replace(q ? `${pathname}?a=${q}` : pathname, { scroll: false });
  };
  const set = (r: FhrResult, v: number) => {
    haptic();
    update({ ...assume, [assumeKey(r.courseId, r.semester)]: v });
  };
  const clear = (r: FhrResult) => {
    const next = { ...assume };
    delete next[assumeKey(r.courseId, r.semester)];
    update(next);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:items-start">
      <div className="space-y-4 lg:sticky lg:top-20">
        <WidgetCard title="Ergebnis" footer="Note linear nach Anlage 3 GOSTV geschätzt (95 P. → 4,0, 285 P. → 1,0). Annahmen ändern nichts an deinen echten Noten.">
          <FhrSummary s={status} levers={5} />
        </WidgetCard>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Angerechnete Halbjahre"
            value={first}
            options={[
              { value: "Q1", label: "Q1 + Q2" },
              { value: "Q2", label: "Q2 + Q3" },
              { value: "Q3", label: "Q3 + Q4" },
            ]}
            onChange={(v) =>
              start(async () => {
                setFirst(v);
                await setFhrSemesterAction(v);
              })
            }
            className="w-72"
          />
          {Object.keys(assume).length ? (
            <Button variant="ghost" size="sm" onClick={() => update({})}>
              <RotateCcw aria-hidden /> Annahmen zurücksetzen
            </Button>
          ) : null}
        </div>
      </div>

      <WidgetCard title="Kurse" footer="+/− setzt eine Annahme („Was wäre, wenn …“). Steht in der Adresse, lässt sich also teilen und merken.">
        <ul className="ios-inset-rows -mx-4 -my-2 [--inset:16px]">
          {courses.map((c) => {
            const rs = status.results.filter((r) => r.courseId === c.id);
            return (
              <li key={c.id} className="space-y-2 px-4 py-3">
                <p className="text-body font-semibold">
                  {c.subject} <span className="text-footnote font-normal text-muted-foreground">{c.kind}</span>
                </p>
                <CourseMeta c={c} />
                <div className="grid grid-cols-2 gap-2">
                  {rs.map((r) => (
                    <Stepper key={r.semester} r={r} onChange={(v) => set(r, v)} onClear={() => clear(r)} />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </WidgetCard>
    </div>
  );
}
