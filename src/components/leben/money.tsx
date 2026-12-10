"use client";

import { Archive, Plus, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { archiveGoalAction, bookRestartSavingsAction, createGoalAction, deleteMoneyEntryAction, logMoneyAction, type FormState } from "@/app/actions";
import { Segmented } from "@/components/ios/segmented";
import { Sheet } from "@/components/ios/sheet";
import { SwipeRow } from "@/components/ios/swipe-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { haptic } from "@/lib/haptics";
import { euroCents, MONEY_KIND_LABEL, type MoneyKind, type MoneySummary } from "@/lib/money";
import { cn } from "@/lib/utils";

function Status({ state }: { state: FormState }) {
  return state ? <p className={cn("text-subhead", state.ok ? "text-muted-foreground" : "text-critical")}>{state.message}</p> : null;
}

const KINDS: { value: MoneyKind; label: string }[] = [
  { value: "out", label: "Ausgabe" },
  { value: "in", label: "Einnahme" },
  { value: "save", label: "Zurücklegen" },
  { value: "balance", label: "Kontostand" },
];

/** Plus-Knopf: Einnahme, Ausgabe, für ein Ziel zurücklegen oder Kontostand abgleichen. */
export function MoneyEntrySheet({ goals, today }: { goals: { id: number; title: string; emoji: string }[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<MoneyKind>("out");
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await logMoneyAction(prev, fd);
    if (r?.ok) {
      haptic();
      setOpen(false);
    }
    return r;
  }, null);
  return (
    <>
      <Button onClick={() => setOpen(true)} className="w-full">
        <Plus aria-hidden /> Eintragen
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Geld eintragen">
        <form action={action} className="space-y-4">
          <Segmented label="Art" value={kind} options={KINDS} onChange={setKind} />
          <input type="hidden" name="kind" value={kind} />
          <div className="ios-inset-rows -mx-4 border-y border-border [--inset:16px]">
            <label className="flex min-h-11 items-center gap-3 px-4 py-2">
              <span className="flex-1 text-body">{kind === "balance" ? "Kontostand jetzt (€)" : "Betrag (€)"}</span>
              <Input name="amount" inputMode="decimal" required placeholder="0,00" className="w-[8rem] text-right tabular-nums" autoFocus />
            </label>
            {kind === "save" ? (
              <label className="flex min-h-11 items-center gap-3 px-4 py-2">
                <span className="flex-1 text-body">Für</span>
                <select name="goalId" required className="min-h-9 rounded-[8px] bg-muted px-2">
                  {goals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.emoji} {g.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="flex min-h-11 items-center gap-3 px-4 py-2">
              <span className="flex-1 text-body">Datum</span>
              <Input type="date" name="day" defaultValue={today} className="w-[10rem] tabular-nums" />
            </label>
            <label className="flex min-h-11 items-center gap-3 px-4 py-2">
              <Input name="note" placeholder="Notiz, z. B. Taschengeld" maxLength={200} />
            </label>
          </div>
          {kind === "save" && !goals.length ? <p className="text-subhead text-critical">Erst ein Sparziel anlegen.</p> : null}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending || (kind === "save" && !goals.length)}>
              Speichern
            </Button>
            <Status state={state} />
          </div>
        </form>
      </Sheet>
    </>
  );
}

export function GoalForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createGoalAction, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid grid-cols-[3.5rem_1fr] gap-2">
        <Input name="emoji" placeholder="✈️" maxLength={8} aria-label="Emoji" className="text-center" />
        <Input name="title" placeholder="Name, z. B. Reise" required maxLength={60} aria-label="Name" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input name="target" inputMode="decimal" placeholder="Ziel in €" required aria-label="Zielbetrag" className="tabular-nums" />
        <Input type="date" name="dueDay" aria-label="Bis wann" className="tabular-nums" />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending}>
          Ziel anlegen
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function GoalActions({ goalId, restartOpenCents }: { goalId: number; restartOpenCents: number }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {restartOpenCents > 0 ? (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await bookRestartSavingsAction(goalId);
              setMsg(r?.message ?? null);
              haptic();
            })
          }
        >
          🌱 {euroCents(restartOpenCents)} frei geworden – zurücklegen
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(() => archiveGoalAction(goalId))}>
        <Archive aria-hidden /> Archivieren
      </Button>
      {msg ? <span className="text-footnote text-muted-foreground">{msg}</span> : null}
    </div>
  );
}

export function EntryList({ entries }: { entries: MoneySummary["recent"] }) {
  const [, start] = useTransition();
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const rows = entries.filter((e) => !hidden.has(e.id));
  if (!rows.length) return <p className="text-subhead text-muted-foreground">Noch keine Einträge.</p>;
  return (
    <ul className="ios-inset-rows -mx-4 -my-2 [--inset:16px]">
      {rows.map((e) => (
        <li key={e.id}>
          <SwipeRow
            trailing={[
              {
                label: "Löschen",
                icon: Trash2,
                tone: "bg-critical",
                onAction: () => {
                  setHidden((h) => new Set(h).add(e.id));
                  start(() => deleteMoneyEntryAction(e.id));
                },
              },
            ]}
          >
            <div className="flex min-h-12 items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body">{e.note || e.goal || MONEY_KIND_LABEL[e.kind]}</span>
                <span className="block text-footnote text-muted-foreground">
                  {MONEY_KIND_LABEL[e.kind]}
                  {e.kind === "save" && e.goal ? ` · ${e.goal}` : ""} · {e.day.slice(8)}.{e.day.slice(5, 7)}.
                </span>
              </span>
              <span className={cn("text-body font-semibold tabular-nums", e.kind === "in" && "text-good", e.kind === "out" && "text-foreground")}>
                {e.kind === "in" ? "+" : e.kind === "out" ? "−" : e.kind === "balance" ? "= " : ""}
                {euroCents(e.cents)}
              </span>
            </div>
          </SwipeRow>
        </li>
      ))}
    </ul>
  );
}
