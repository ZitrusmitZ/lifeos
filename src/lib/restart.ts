import "server-only";
import { plainRows, type DB } from "./db";
import { daysBetween } from "./habits";
import { countSubscriptions, sendToAll, type PushMessage, type Sender } from "./push";
import { getSettings } from "./settings";
import { addDays, lastDays, localClock } from "./time";

/**
 * Neustart: ein Tage-Zähler für einen persönlichen Neuanfang (z. B. mit etwas aufhören).
 *
 * Datenschutz ist hier Teil der Funktion: Alle Texte bleiben neutral („Neustart“, „Tag N“, „Verlangen“), nichts davon
 * landet in `get_overview`, im Briefing-Push oder in Texten, die an ein Sprachmodell gehen. Die Seiten liegen nur im
 * Tailnet. `tests/restart-privacy.test.ts` hält das fest.
 *
 * Zählweise: Tag 1 ist der Starttag. „Neu starten“ beendet den laufenden Anlauf am Vortag und beginnt heute mit Tag 1;
 * frühere Anläufe bleiben für „längste Serie“ erhalten.
 */

export const MILESTONES = [1, 3, 7, 14, 30, 60, 90, 180, 365, 730] as const;
export const EVENT_KINDS = ["craving", "sos", "checkin", "note"] as const;
export type RestartEventKind = (typeof EVENT_KINDS)[number];

export type RestartRun = { id: number; startDay: string; endDay: string | null; dailyCents: number; createdAt: number };
export type RestartEvent = { id: number; runId: number; at: number; day: string; kind: RestartEventKind; intensity: number | null; note: string | null };

export type RestartSummary = {
  /** null = noch kein Anlauf eingerichtet */
  run: RestartRun | null;
  /** Tag N des laufenden Anlaufs; 0, wenn der Start in der Zukunft liegt */
  day: number;
  /** Tage bis zum Start, wenn er in der Zukunft liegt */
  startsIn: number;
  milestoneToday: boolean;
  nextMilestone: number | null;
  daysToNext: number | null;
  /** Anteil des Wegs vom letzten zum nächsten Meilenstein (0–1) für den Ring */
  progress: number;
  savedCents: number;
  totalSavedCents: number;
  longestDays: number;
  attempts: number;
  /** letzte 14 Tage: im Anlauf? wie viele Verlangen-Einträge? */
  last14: { day: string; clean: boolean; cravings: number }[];
  cravings7: number;
  avgIntensity7: number | null;
};

// ---------- reine Rechnungen ----------

/** Tag N (Starttag = 1). Liegt der Start in der Zukunft, ist das Ergebnis 0. */
export function dayNumber(startDay: string, today: string): number {
  const d = daysBetween(startDay, today);
  return d < 0 ? 0 : d + 1;
}

/** Länge eines Anlaufs in Tagen; ein beendeter zählt bis einschließlich `endDay`. */
export function runLength(run: Pick<RestartRun, "startDay" | "endDay">, today: string): number {
  const end = run.endDay ?? today;
  const d = daysBetween(run.startDay, end);
  return d < 0 ? 0 : d + 1;
}

export function nextMilestone(day: number): number | null {
  return MILESTONES.find((m) => m > day) ?? null;
}

export function milestoneProgress(day: number): number {
  const next = nextMilestone(day);
  if (next === null) return 1;
  const prev = [...MILESTONES].reverse().find((m) => m <= day) ?? 0;
  return Math.min(1, Math.max(0, (day - prev) / (next - prev)));
}

export function longestRun(runs: Pick<RestartRun, "startDay" | "endDay">[], today: string): number {
  return runs.reduce((max, r) => Math.max(max, runLength(r, today)), 0);
}

export function savedCents(run: Pick<RestartRun, "startDay" | "endDay" | "dailyCents">, today: string): number {
  return runLength(run, today) * run.dailyCents;
}

export function milestoneLabel(n: number): string {
  if (n === 1) return "Tag 1 – der Anfang.";
  if (n === 7) return "Eine Woche.";
  if (n === 14) return "Zwei Wochen.";
  if (n === 30) return "Ein Monat.";
  if (n === 60) return "Zwei Monate.";
  if (n === 90) return "Drei Monate.";
  if (n === 180) return "Ein halbes Jahr.";
  if (n === 365) return "Ein ganzes Jahr.";
  if (n === 730) return "Zwei Jahre.";
  return `${n} Tage.`;
}

/** Mitteilungstexte: Titel immer „LifeOS“, Inhalt ohne Hinweis darauf, worum es geht. */
export function restartPushMessage(kind: "milestone" | "checkin", day: number): PushMessage {
  if (kind === "milestone") return { title: "LifeOS", body: `🌱 Tag ${day} – ${milestoneLabel(day)} Stark.`, url: "/leben/neustart", tag: "neustart" };
  return { title: "LifeOS", body: `🌱 Tag ${day}. Kurzer Abend-Check-in (10 Sekunden).`, url: "/leben/neustart", tag: "neustart" };
}

export const formatEuroCents = (cents: number) => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: cents % 100 ? 2 : 0 });

// ---------- Datenbank ----------

const RUN_COLS = "id, start_day AS startDay, end_day AS endDay, daily_cents AS dailyCents, created_at AS createdAt";
const EVENT_COLS = "id, run_id AS runId, at, day, kind, intensity, note";

export function listRuns(db: DB): RestartRun[] {
  return plainRows<RestartRun>(db.prepare(`SELECT ${RUN_COLS} FROM restart_runs ORDER BY start_day, id`).all());
}

export function getActiveRun(db: DB): RestartRun | null {
  const row = db.prepare(`SELECT ${RUN_COLS} FROM restart_runs WHERE end_day IS NULL ORDER BY id DESC LIMIT 1`).get();
  return row ? ({ ...(row as object) } as RestartRun) : null;
}

/** Laufenden Anlauf einrichten oder Startdatum/Tagesbetrag ändern (kein neuer Anlauf). */
export function setupRun(db: DB, startDay: string, dailyCents: number, now = Date.now()): RestartRun {
  const active = getActiveRun(db);
  if (active) {
    db.prepare("UPDATE restart_runs SET start_day = ?, daily_cents = ? WHERE id = ?").run(startDay, dailyCents, active.id);
  } else {
    db.prepare("INSERT INTO restart_runs (start_day, daily_cents, created_at) VALUES (?, ?, ?)").run(startDay, dailyCents, now);
  }
  return getActiveRun(db)!;
}

/** „Neu starten“: laufenden Anlauf am Vortag beenden, heute mit Tag 1 beginnen. Gleicher Tagesbetrag. */
export function restartRun(db: DB, today: string, now = Date.now()): RestartRun {
  const active = getActiveRun(db);
  const daily = active?.dailyCents ?? 0;
  if (active) {
    if (active.startDay >= today) {
      // am Starttag (oder davor) neu starten: kein leerer Anlauf in der Statistik, nur das Datum setzen
      db.prepare("UPDATE restart_runs SET start_day = ? WHERE id = ?").run(today, active.id);
      return getActiveRun(db)!;
    }
    db.prepare("UPDATE restart_runs SET end_day = ? WHERE id = ?").run(addDays(today, -1), active.id);
  }
  db.prepare("INSERT INTO restart_runs (start_day, daily_cents, created_at) VALUES (?, ?, ?)").run(today, daily, now);
  return getActiveRun(db)!;
}

export function logRestartEvent(
  db: DB,
  input: { kind: RestartEventKind; intensity?: number | null; note?: string | null; day: string; at?: number },
): RestartEvent | null {
  const run = getActiveRun(db);
  if (!run) return null;
  const intensity = input.intensity == null ? null : Math.min(10, Math.max(1, Math.round(input.intensity)));
  const note = input.note?.trim().slice(0, 500) || null;
  const res = db
    .prepare("INSERT INTO restart_events (run_id, at, day, kind, intensity, note) VALUES (?, ?, ?, ?, ?, ?)")
    .run(run.id, input.at ?? Date.now(), input.day, input.kind, intensity, note);
  const row = db.prepare(`SELECT ${EVENT_COLS} FROM restart_events WHERE id = ?`).get(Number(res.lastInsertRowid));
  return { ...(row as object) } as RestartEvent;
}

export function listEvents(db: DB, sinceDay: string, limit = 50): RestartEvent[] {
  return plainRows<RestartEvent>(db.prepare(`SELECT ${EVENT_COLS} FROM restart_events WHERE day >= ? ORDER BY at DESC LIMIT ?`).all(sinceDay, limit));
}

export function restartSummary(db: DB, today: string): RestartSummary {
  const runs = listRuns(db);
  const run = runs.findLast((r) => r.endDay === null) ?? null;
  const day = run ? dayNumber(run.startDay, today) : 0;
  const startsIn = run && day === 0 ? daysBetween(today, run.startDay) : 0;
  const next = run ? nextMilestone(day) : null;
  const days14 = lastDays(today, 14);
  const events = listEvents(db, days14[0], 500);
  const inAnyRun = (d: string) => runs.some((r) => r.startDay <= d && (r.endDay ?? today) >= d);
  const week = new Set(lastDays(today, 7));
  const cravings7 = events.filter((e) => e.kind === "craving" && week.has(e.day));
  const intensities = cravings7.map((e) => e.intensity).filter((v): v is number => v !== null);
  return {
    run,
    day,
    startsIn,
    milestoneToday: day > 0 && (MILESTONES as readonly number[]).includes(day),
    nextMilestone: next,
    daysToNext: next === null ? null : next - day,
    progress: run ? milestoneProgress(day) : 0,
    savedCents: run ? savedCents(run, today) : 0,
    totalSavedCents: runs.reduce((sum, r) => sum + savedCents(r, today), 0),
    longestDays: longestRun(runs, today),
    attempts: runs.length,
    last14: days14.map((d) => ({ day: d, clean: inAnyRun(d), cravings: events.filter((e) => e.day === d && e.kind === "craving").length })),
    cravings7: cravings7.length,
    avgIntensity7: intensities.length ? Math.round((intensities.reduce((a, b) => a + b, 0) / intensities.length) * 10) / 10 : null,
  };
}

// ---------- Mitteilungen (aus der minütlichen Schleife in reminders.ts) ----------

const CATCH_UP_MINUTES = 180;
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const dueAt = (hhmm: string, at: string) => minutes(hhmm) - minutes(at) >= 0 && minutes(hhmm) - minutes(at) <= CATCH_UP_MINUTES;

/** Genau einmal pro Tag und Art vormerken – auch wenn zwei Prozesse gleichzeitig prüfen. */
export function claimRestartPush(db: DB, day: string, kind: string, at: number): boolean {
  const res = db.prepare("INSERT INTO restart_pushes (day, kind, pushed_at) VALUES (?, ?, ?) ON CONFLICT(day, kind) DO NOTHING").run(day, kind, at);
  return Number(res.changes) === 1;
}

export async function runRestartPushes(db: DB, now: Date, tz: string, send?: Sender): Promise<{ sent: number }> {
  const { restart } = getSettings(db);
  if (!restart.push && !restart.checkin) return { sent: 0 };
  const { day, hhmm } = localClock(now, tz);
  const summary = restartSummary(db, day);
  if (!summary.run || summary.day === 0) return { sent: 0 };
  if (!countSubscriptions(db)) return { sent: 0 };
  let sent = 0;
  const fire = async (kind: "milestone" | "checkin") => {
    if (!claimRestartPush(db, day, kind, now.getTime())) return;
    const r = await sendToAll(db, restartPushMessage(kind, summary.day), send);
    sent += r.sent;
    if (r.failed) console.warn(`[neustart] ${r.failed} fehlgeschlagen (${r.errors.join(", ")})`);
  };
  if (restart.push && summary.milestoneToday && dueAt(hhmm, restart.milestoneTime)) await fire("milestone");
  if (restart.checkin && dueAt(hhmm, restart.checkinTime)) {
    const checkedIn = db.prepare("SELECT 1 FROM restart_events WHERE day = ? AND kind = 'checkin' LIMIT 1").get(day);
    if (!checkedIn) await fire("checkin");
  }
  db.prepare("DELETE FROM restart_pushes WHERE day < date(?, '-14 days')").run(day);
  return { sent };
}
