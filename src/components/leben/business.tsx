"use client";

import { ArrowRight, Check, Plus, Trash2, X } from "lucide-react";
import { useActionState, useOptimistic, useRef, useState, useTransition } from "react";
import { addApplicationAction, addTodoAction, advanceApplicationAction, deleteTodoAction, setApplicationAction, toggleTodoAction, type FormState } from "@/app/actions";
import { Sheet } from "@/components/ios/sheet";
import { SwipeRow } from "@/components/ios/swipe-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { APP_STATUS_LABEL, nextStatus, SCHULAMT, SCHULAMT_LABEL, type Application } from "@/lib/career";
import { haptic } from "@/lib/haptics";
import type { Project, Todo } from "@/lib/todos";
import { cn } from "@/lib/utils";

const shortDay = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;

export function ApplicationItem({ a, today }: { a: Application; today: string }) {
  const [pending, start] = useTransition();
  const next = nextStatus(a.status);
  const overdue = a.nextDay !== null && a.nextDay < today && a.status !== "zusage" && a.status !== "absage";
  const cycleSchulamt = () => {
    const i = SCHULAMT.indexOf(a.schulamt);
    start(() => setApplicationAction(a.id, { schulamt: SCHULAMT[(i + 1) % SCHULAMT.length] }));
  };
  return (
    <SwipeRow
      leading={next ? { label: APP_STATUS_LABEL[next], icon: ArrowRight, tone: "bg-good", onAction: () => start(() => advanceApplicationAction(a.id)) } : undefined}
      trailing={a.status !== "absage" ? [{ label: "Absage", icon: X, tone: "bg-critical", onAction: () => start(() => setApplicationAction(a.id, { status: "absage" })) }] : []}
    >
      <div className={cn("space-y-1.5 bg-card px-4 py-3", pending && "opacity-60")}>
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 text-body font-semibold">
            {a.url ? (
              <a href={a.url} target="_blank" rel="noreferrer" className="text-tint-text">
                {a.company}
              </a>
            ) : (
              a.company
            )}
            {a.role ? <span className="block text-footnote font-normal text-muted-foreground">{a.role}</span> : null}
          </p>
          <button
            type="button"
            onClick={cycleSchulamt}
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-caption1 font-medium",
              a.schulamt === "anerkannt" ? "bg-good/12 text-good" : a.schulamt === "angefragt" ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground",
            )}
            aria-label={`${SCHULAMT_LABEL[a.schulamt]} – tippen zum Ändern`}
          >
            {SCHULAMT_LABEL[a.schulamt]}
          </button>
        </div>
        {a.nextStep || a.nextDay ? (
          <p className={cn("text-footnote", overdue ? "text-critical" : "text-muted-foreground")}>
            {a.nextDay ? `${shortDay(a.nextDay)} · ` : ""}
            {a.nextStep ?? "nächster Schritt"}
          </p>
        ) : null}
        {next ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => (haptic(), start(() => advanceApplicationAction(a.id)))} className="desktop:inline-flex hidden">
            <ArrowRight aria-hidden /> {APP_STATUS_LABEL[next]}
          </Button>
        ) : null}
      </div>
    </SwipeRow>
  );
}

export function AddApplicationSheet() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await addApplicationAction(prev, fd);
    if (r?.ok) {
      haptic();
      setOpen(false);
    }
    return r;
  }, null);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> Firma
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Neue Firma">
        <form action={action} className="space-y-3">
          <Input name="company" placeholder="Firma" required maxLength={80} autoFocus />
          <Input name="role" placeholder="Stelle, z. B. Praktikum Webentwicklung" maxLength={80} />
          <Input name="url" type="url" placeholder="Link zur Stelle (optional)" />
          <div className="grid grid-cols-[1fr_10rem] gap-2">
            <Input name="nextStep" placeholder="Nächster Schritt" maxLength={120} />
            <Input name="nextDay" type="date" aria-label="Bis wann" className="tabular-nums" />
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>
              Anlegen
            </Button>
            {state && !state.ok ? <p className="text-subhead text-critical">{state.message}</p> : null}
          </div>
        </form>
      </Sheet>
    </>
  );
}

export function TodoList({ project, todos, today }: { project: Project; todos: Todo[]; today: string }) {
  const [, start] = useTransition();
  const [list, apply] = useOptimistic(todos, (cur: Todo[], change: { id: number; done?: boolean; remove?: boolean }) =>
    change.remove ? cur.filter((t) => t.id !== change.id) : cur.map((t) => (t.id === change.id ? { ...t, doneAt: change.done ? Date.now() : null } : t)),
  );
  const form = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await addTodoAction(prev, fd);
    if (r?.ok) form.current?.reset();
    return r;
  }, null);
  return (
    <div className="space-y-3">
      {list.length ? (
        <ul className="ios-inset-rows -mx-4 [--inset:52px]">
          {list.map((t) => (
            <li key={t.id}>
              <SwipeRow trailing={[{ label: "Löschen", icon: Trash2, tone: "bg-critical", onAction: () => start(async () => (apply({ id: t.id, remove: true }), await deleteTodoAction(t.id))) }]}>
                <div className="flex min-h-12 items-center gap-3 bg-card px-4 py-2">
                  <button
                    type="button"
                    aria-label={`„${t.title}“ ${t.doneAt ? "wieder öffnen" : "erledigt"}`}
                    onClick={() => {
                      haptic();
                      start(async () => {
                        apply({ id: t.id, done: !t.doneAt });
                        await toggleTodoAction(t.id, !t.doneAt);
                      });
                    }}
                    className={cn("grid size-6 shrink-0 place-items-center rounded-full ring-2", t.doneAt ? "bg-good text-white ring-good" : "ring-muted-foreground/50")}
                  >
                    {t.doneAt ? <Check className="size-4" aria-hidden /> : null}
                  </button>
                  <span className={cn("min-w-0 flex-1 text-body", t.doneAt && "text-muted-foreground line-through")}>{t.title}</span>
                  {t.dueDay ? (
                    <span className={cn("text-footnote tabular-nums", !t.doneAt && t.dueDay < today ? "text-critical" : "text-muted-foreground")}>{shortDay(t.dueDay)}</span>
                  ) : null}
                </div>
              </SwipeRow>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-subhead text-muted-foreground">Nichts offen.</p>
      )}
      <form ref={form} action={action} className="flex gap-2">
        <input type="hidden" name="project" value={project} />
        <Input name="title" placeholder="Neues Todo" required maxLength={160} aria-label="Neues Todo" className="flex-1" />
        <Input name="dueDay" type="date" aria-label="Fällig am" className="w-[9.5rem] tabular-nums" />
        <Button type="submit" size="icon" disabled={pending} aria-label="Hinzufügen">
          <Plus aria-hidden />
        </Button>
      </form>
      {state && !state.ok ? <p className="text-subhead text-critical">{state.message}</p> : null}
    </div>
  );
}
