"use client";

import { LifeBuoy, Phone, RotateCcw, Waves } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import { logRestartEventAction, restartNowAction, setupRestartAction, type FormState } from "@/app/actions";
import { Sheet } from "@/components/ios/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const SOS_SECONDS = 10 * 60;
const STEPS = ["Ein großes Glas Wasser trinken", "Raus an die Luft oder 20 Liegestütze", "Einer Person schreiben", "Ort wechseln (anderer Raum, anderes Zimmer)", "Musik an, Handy weglegen"];

function mmss(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Atemkreis: 4 s ein, 4 s halten, 6 s aus. */
function Breathing() {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((v) => (v + 1) % 14), 1000);
    return () => clearInterval(id);
  }, []);
  const phase = t < 4 ? "Einatmen" : t < 8 ? "Halten" : "Ausatmen";
  const scale = t < 4 ? 0.6 + (t / 4) * 0.4 : t < 8 ? 1 : 1 - ((t - 8) / 6) * 0.4;
  return (
    <div className="flex flex-col items-center gap-2 py-2" aria-live="polite">
      <div
        className="size-28 rounded-full transition-transform duration-1000 ease-linear motion-reduce:transition-none"
        style={{ background: "color-mix(in oklch, var(--cat-leben) 35%, transparent)", transform: `scale(${scale})` }}
        aria-hidden
      />
      <p className="text-headline">{phase}</p>
    </div>
  );
}

function CravingLog({ kind, onDone }: { kind: "craving" | "sos" | "checkin"; onDone?: () => void }) {
  const [intensity, setIntensity] = useState(5);
  const [note, setNote] = useState("");
  const [state, setState] = useState<FormState>(null);
  const [pending, start] = useTransition();
  const label = kind === "checkin" ? "Wie stark war das Verlangen heute?" : "Wie stark ist das Verlangen gerade?";
  return (
    <div className="space-y-3">
      <label className="block space-y-2">
        <span className="flex justify-between text-subhead">
          {label}
          <span className="font-semibold tabular-nums">{intensity} / 10</span>
        </span>
        <input type="range" min={1} max={10} value={intensity} onChange={(e) => setIntensity(Number(e.target.value))} className="w-full accent-[var(--cat-leben)]" />
      </label>
      <Input placeholder="Auslöser oder Notiz (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      <div className="flex items-center gap-3">
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await logRestartEventAction({ kind, intensity, note: note || null });
              setState(r);
              if (r?.ok) {
                haptic();
                setNote("");
                onDone?.();
              }
            })
          }
        >
          Eintragen
        </Button>
        {state ? <p className={cn("text-subhead", state.ok ? "text-muted-foreground" : "text-critical")}>{state.message}</p> : null}
      </div>
    </div>
  );
}

/** SOS: 10 Minuten durchhalten – Verlangen ebbt meist nach wenigen Minuten ab. */
export function SosSheet({ contacts }: { contacts: { label: string; tel: string }[] }) {
  const [open, setOpen] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [open]);
  const left = Math.max(0, SOS_SECONDS - Math.floor((now - startedAt) / 1000));
  const begin = () => {
    haptic();
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
    setDone(new Set());
    setOpen(true);
  };
  return (
    <>
      <Button size="lg" className="w-full" style={{ background: "var(--cat-leben)", color: "var(--background)" }} onClick={begin}>
        <LifeBuoy aria-hidden /> SOS – Verlangen jetzt
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Durchhalten">
        <div className="space-y-5">
          <div className="text-center">
            <p className="font-heading text-[2.75rem] font-bold tabular-nums">{left ? mmss(left) : "Geschafft 💪"}</p>
            <p className="text-subhead text-muted-foreground">{left ? "Die Welle geht vorbei. Nur diese 10 Minuten." : "Die Welle ist durch. Trag kurz ein, wie es war."}</p>
          </div>
          <Breathing />
          <section>
            <h3 className="mb-1 text-subhead font-semibold">Jetzt tun</h3>
            <ul className="ios-inset-rows -mx-4 border-y border-border [--inset:16px]">
              {STEPS.map((s, i) => (
                <li key={s}>
                  <label className="flex min-h-11 items-center gap-3 px-4 py-2">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--cat-leben)]"
                      checked={done.has(i)}
                      onChange={() => setDone((d) => (d.has(i) ? new Set([...d].filter((x) => x !== i)) : new Set(d).add(i)))}
                    />
                    <span className={cn("text-body", done.has(i) && "text-muted-foreground line-through")}>{s}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
          {contacts.length ? (
            <section className="space-y-2">
              <h3 className="text-subhead font-semibold">Jemanden anrufen</h3>
              {contacts.map((c) => (
                <a key={c.tel} href={`tel:${c.tel}`} className="flex min-h-11 items-center gap-2 rounded-[12px] bg-card px-4 text-body text-tint-text">
                  <Phone className="size-4" aria-hidden /> {c.label}
                </a>
              ))}
            </section>
          ) : (
            <p className="text-footnote text-muted-foreground">Tipp: Unter Einstellungen → Neustart kannst du Menschen eintragen, die du hier direkt anrufen kannst.</p>
          )}
          <section>
            <h3 className="mb-2 text-subhead font-semibold">Eintragen</h3>
            <CravingLog kind="sos" />
          </section>
          <p className="text-footnote text-muted-foreground">
            Geht es dir körperlich schlecht (Herzrasen, Brustschmerz, Atemnot, Krampf)? Sofort <a href="tel:112" className="font-semibold text-tint-text">112</a> anrufen.
          </p>
        </div>
      </Sheet>
    </>
  );
}

export function CravingButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <Waves aria-hidden /> Verlangen eintragen
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Verlangen">
        <CravingLog kind="craving" onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

export function CheckinButton({ done }: { done: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)} disabled={done}>
        {done ? "Check-in erledigt ✓" : "Abend-Check-in"}
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Check-in">
        <CravingLog kind="checkin" onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

/** „Neu starten“: freundlich, ohne Schuld – die längste Serie bleibt stehen. */
export function RestartSheet({ day, longest }: { day: number; longest: number }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="ghost" className="w-full" onClick={() => setOpen(true)}>
        <RotateCcw aria-hidden /> Neu starten
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Neu starten">
        <div className="space-y-4 text-body">
          <p>
            {day > 1 ? `${day} Tage sind ${day} Tage. Die bleiben – ` : ""}deine längste Serie ({longest} {longest === 1 ? "Tag" : "Tage"}) bleibt gespeichert. Ein Neustart ist kein
            Scheitern, sondern Teil des Wegs.
          </p>
          <p className="text-subhead text-muted-foreground">Was hat es ausgelöst? Trag es danach unter „Verlangen“ ein – so erkennst du Muster.</p>
          <Button
            className="w-full"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await restartNowAction();
                haptic();
                setOpen(false);
              })
            }
          >
            Heute wieder mit Tag 1 beginnen
          </Button>
        </div>
      </Sheet>
    </>
  );
}

/** Startdatum + Tagesbetrag festlegen oder ändern. */
export function SetupForm({ startDay, dailyEuro, submitLabel = "Speichern" }: { startDay: string; dailyEuro: string; submitLabel?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(setupRestartAction, null);
  return (
    <form action={action} className="space-y-4">
      <div className="ios-inset-rows -mx-4 border-y border-border [--inset:16px]">
        <label className="flex min-h-11 items-center gap-3 px-4 py-2">
          <span className="flex-1 text-body">Tag 1 ist am</span>
          <Input type="date" name="startDay" defaultValue={startDay} required className="w-[10rem] tabular-nums" />
        </label>
        <label className="flex min-h-11 items-center gap-3 px-4 py-2">
          <span className="flex-1 text-body">Bisher ausgegeben pro Tag (€)</span>
          <Input type="text" inputMode="decimal" name="daily" defaultValue={dailyEuro} placeholder="0" className="w-[6rem] text-right tabular-nums" />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        {state ? <p className={cn("text-subhead", state.ok ? "text-muted-foreground" : "text-critical")}>{state.message}</p> : null}
      </div>
    </form>
  );
}
