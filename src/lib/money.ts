import type { DB } from "./db";

/** Zeilen als einfache Objekte (wie plainRows in db.ts, ohne die Datenbank-Bibliothek in den Browser zu ziehen) */
const plain = <T,>(rows: unknown[]): T[] => rows.map((r) => ({ ...(r as object) }) as T);

/**
 * Geld: Kontostand als laufende Summe (Einnahmen − Ausgaben, „Kontostand“-Einträge setzen ihn neu) und Sparziele.
 * „Zurücklegen“ (save) ändert den Kontostand nicht, sondern reserviert einen Teil davon für ein Ziel.
 */

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

export const MONEY_KINDS = ["in", "out", "balance", "save"] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number];
export const MONEY_KIND_LABEL: Record<MoneyKind, string> = { in: "Einnahme", out: "Ausgabe", balance: "Kontostand", save: "Zurückgelegt" };

export type MoneyEntry = { id: number; day: string; kind: MoneyKind; cents: number; goalId: number | null; note: string | null };
export type SavingsGoal = { id: number; title: string; emoji: string; targetCents: number; dueDay: string | null; archived: boolean };
export type GoalProgress = SavingsGoal & {
  savedCents: number;
  progress: number;
  leftCents: number;
  daysLeft: number | null;
  /** nötige Rate pro Monat bis zum Termin */
  monthlyCents: number | null;
};
export type MoneySummary = {
  /** null = noch nichts eingetragen */
  balanceCents: number | null;
  /** Kontostand minus alles, was für aktive Ziele zurückgelegt ist */
  freeCents: number | null;
  monthInCents: number;
  monthOutCents: number;
  goals: GoalProgress[];
  recent: (MoneyEntry & { goal: string | null })[];
};

// ---------- rein ----------

export function balanceOf(entries: Pick<MoneyEntry, "day" | "kind" | "cents">[]): number | null {
  if (!entries.length) return null;
  let b = 0;
  for (const e of entries) {
    if (e.kind === "balance") b = e.cents;
    else if (e.kind === "in") b += e.cents;
    else if (e.kind === "out") b -= e.cents;
  }
  return b;
}

export function goalProgress(goal: SavingsGoal, savedCents: number, today: string): GoalProgress {
  const left = Math.max(0, goal.targetCents - savedCents);
  const daysLeft = goal.dueDay ? daysBetween(today, goal.dueDay) : null;
  const months = daysLeft === null ? null : Math.max(1, Math.ceil(daysLeft / 30.44));
  return {
    ...goal,
    savedCents,
    progress: goal.targetCents > 0 ? Math.min(1, Math.max(0, savedCents / goal.targetCents)) : 0,
    leftCents: left,
    daysLeft,
    monthlyCents: months === null || left === 0 ? (left === 0 ? 0 : null) : Math.ceil(left / months / 100) * 100,
  };
}

export const euroCents = (cents: number, digits: 0 | 2 = cents % 100 ? 2 : 0) =>
  (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits });

/** „12,50“, „12.5“, „12“ → 1250; leer/ungültig → null */
export function parseEuro(input: string): number | null {
  const v = input.trim().replace(/\s|€/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

// ---------- Datenbank ----------

const ENTRY_COLS = "e.id, e.day, e.kind, e.cents, e.goal_id AS goalId, e.note";
const GOAL_COLS = "id, title, emoji, target_cents AS targetCents, due_day AS dueDay, archived";

export function listGoals(db: DB, includeArchived = false): SavingsGoal[] {
  return plain<SavingsGoal & { archived: number | boolean }>(
    db.prepare(`SELECT ${GOAL_COLS} FROM savings_goals ${includeArchived ? "" : "WHERE archived = 0"} ORDER BY COALESCE(due_day, '9999'), id`).all(),
  ).map((g) => ({ ...g, archived: Boolean(g.archived) }));
}

export function createGoal(db: DB, g: { title: string; emoji?: string; targetCents: number; dueDay?: string | null }, now = Date.now()): number {
  return Number(
    db
      .prepare("INSERT INTO savings_goals (title, emoji, target_cents, due_day, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(g.title.trim().slice(0, 60), g.emoji || "🎯", g.targetCents, g.dueDay ?? null, now).lastInsertRowid,
  );
}

export function archiveGoal(db: DB, id: number, archived = true): void {
  db.prepare("UPDATE savings_goals SET archived = ? WHERE id = ?").run(archived ? 1 : 0, id);
}

export function logMoney(db: DB, e: { day: string; kind: MoneyKind; cents: number; goalId?: number | null; note?: string | null }, now = Date.now()): number {
  if (e.kind === "save" && !e.goalId) throw new Error("Zurücklegen braucht ein Sparziel.");
  if (e.kind !== "balance" && e.kind !== "save" && e.cents <= 0) throw new Error("Betrag muss größer als 0 sein.");
  return Number(
    db
      .prepare("INSERT INTO money_entries (day, kind, cents, goal_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(e.day, e.kind, e.cents, e.goalId ?? null, e.note?.trim().slice(0, 200) || null, now).lastInsertRowid,
  );
}

export function deleteMoneyEntry(db: DB, id: number): void {
  db.prepare("DELETE FROM money_entries WHERE id = ?").run(id);
}

export function moneySummary(db: DB, today: string): MoneySummary {
  const entries = plain<MoneyEntry>(db.prepare(`SELECT ${ENTRY_COLS} FROM money_entries e ORDER BY e.day, e.id`).all());
  const goals = listGoals(db);
  const saved = new Map<number, number>();
  for (const e of entries) if (e.kind === "save" && e.goalId) saved.set(e.goalId, (saved.get(e.goalId) ?? 0) + e.cents);
  const progress = goals.map((g) => goalProgress(g, saved.get(g.id) ?? 0, today));
  const balance = balanceOf(entries);
  const reserved = progress.reduce((n, g) => n + Math.max(0, g.savedCents), 0);
  const month = today.slice(0, 7);
  const titles = new Map(listGoals(db, true).map((g) => [g.id, `${g.emoji} ${g.title}`]));
  return {
    balanceCents: balance,
    freeCents: balance === null ? null : balance - reserved,
    monthInCents: entries.filter((e) => e.kind === "in" && e.day.startsWith(month)).reduce((n, e) => n + e.cents, 0),
    monthOutCents: entries.filter((e) => e.kind === "out" && e.day.startsWith(month)).reduce((n, e) => n + e.cents, 0),
    goals: progress,
    recent: entries
      .slice(-20)
      .reverse()
      .map((e) => ({ ...e, goal: e.goalId ? (titles.get(e.goalId) ?? null) : null })),
  };
}

/** Schon zurückgelegter Anteil des frei gewordenen Gelds aus dem Neustart (Einträge mit Notiz „Neustart“ seit `sinceDay`). */
export function bookedFromRestart(db: DB, sinceDay: string): number {
  return (db.prepare("SELECT COALESCE(SUM(cents), 0) AS n FROM money_entries WHERE kind = 'save' AND note = 'Neustart' AND day >= ?").get(sinceDay) as { n: number }).n;
}
