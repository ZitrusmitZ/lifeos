import type { DB } from "./db";

/** Zeilen als einfache Objekte (wie plainRows in db.ts, ohne die Datenbank-Bibliothek in den Browser zu ziehen) */
const plain = <T,>(rows: unknown[]): T[] => rows.map((r) => ({ ...(r as object) }) as T);

/**
 * Praktikum (bezahltes Jahr nach Q2): Bewerbungen als kleine Pipeline. Für die volle Fachhochschulreife muss das
 * Staatliche Schulamt das Praktikum anerkennen – darum je Bewerbung ein eigener Schulamt-Status.
 */

export const APP_STATUSES = ["idee", "beworben", "gespraech", "zusage", "absage"] as const;
export type AppStatus = (typeof APP_STATUSES)[number];
export const APP_STATUS_LABEL: Record<AppStatus, string> = { idee: "Idee", beworben: "Beworben", gespraech: "Gespräch", zusage: "Zusage", absage: "Absage" };
export const SCHULAMT = ["offen", "angefragt", "anerkannt"] as const;
export type Schulamt = (typeof SCHULAMT)[number];
export const SCHULAMT_LABEL: Record<Schulamt, string> = { offen: "Schulamt offen", angefragt: "Schulamt angefragt", anerkannt: "Schulamt ✓" };

export type Application = {
  id: number;
  company: string;
  role: string | null;
  status: AppStatus;
  nextStep: string | null;
  nextDay: string | null;
  schulamt: Schulamt;
  url: string | null;
  note: string | null;
  updatedAt: number;
};

/** Grober Zeitplan fürs Praktikumsjahr (aus dem Lebensplan, ohne persönliche Daten). */
export const CAREER_MILESTONES = [
  { day: "2027-01-31", label: "Firmenliste steht (mind. 10)" },
  { day: "2027-03-15", label: "Erste Bewerbungen raus" },
  { day: "2027-04-30", label: "Zusage + Schulamt angefragt" },
] as const;

/** Nächster Schritt in der Pipeline; Zusage und Absage sind Endpunkte. */
export function nextStatus(s: AppStatus): AppStatus | null {
  return s === "idee" ? "beworben" : s === "beworben" ? "gespraech" : s === "gespraech" ? "zusage" : null;
}

export type CareerSummary = {
  counts: Record<AppStatus, number>;
  /** offene Bewerbungen mit Termin, früheste zuerst */
  upcoming: Application[];
  nextMilestone: (typeof CAREER_MILESTONES)[number] | null;
  hasOffer: boolean;
  offerRecognized: boolean;
};

export function careerSummary(apps: Application[], today: string): CareerSummary {
  const counts = Object.fromEntries(APP_STATUSES.map((s) => [s, apps.filter((a) => a.status === s).length])) as Record<AppStatus, number>;
  return {
    counts,
    upcoming: apps
      .filter((a) => a.nextDay && a.status !== "absage")
      .sort((a, b) => (a.nextDay ?? "").localeCompare(b.nextDay ?? ""))
      .slice(0, 5),
    nextMilestone: CAREER_MILESTONES.find((m) => m.day >= today) ?? null,
    hasOffer: counts.zusage > 0,
    offerRecognized: apps.some((a) => a.status === "zusage" && a.schulamt === "anerkannt"),
  };
}

const COLS = "id, company, role, status, next_step AS nextStep, next_day AS nextDay, schulamt, url, note, updated_at AS updatedAt";

export function listApplications(db: DB): Application[] {
  return plain<Application>(
    db
      .prepare(
        `SELECT ${COLS} FROM applications ORDER BY CASE status WHEN 'gespraech' THEN 0 WHEN 'beworben' THEN 1 WHEN 'idee' THEN 2 WHEN 'zusage' THEN 3 ELSE 4 END, COALESCE(next_day, '9999'), id`,
      )
      .all(),
  );
}

export type ApplicationInput = Partial<Omit<Application, "id" | "updatedAt">>;

export function addApplication(db: DB, a: ApplicationInput & { company: string }, now = Date.now()): number {
  return Number(
    db
      .prepare(
        "INSERT INTO applications (company, role, status, next_step, next_day, schulamt, url, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        a.company.trim().slice(0, 80),
        a.role?.trim().slice(0, 80) || null,
        a.status ?? "idee",
        a.nextStep?.trim().slice(0, 120) || null,
        a.nextDay ?? null,
        a.schulamt ?? "offen",
        a.url?.trim() || null,
        a.note?.trim().slice(0, 500) || null,
        now,
        now,
      ).lastInsertRowid,
  );
}

const FIELDS: Record<keyof ApplicationInput, string> = {
  company: "company",
  role: "role",
  status: "status",
  nextStep: "next_step",
  nextDay: "next_day",
  schulamt: "schulamt",
  url: "url",
  note: "note",
};

export function updateApplication(db: DB, id: number, patch: ApplicationInput, now = Date.now()): boolean {
  const keys = (Object.keys(patch) as (keyof ApplicationInput)[]).filter((k) => patch[k] !== undefined && k in FIELDS);
  if (!keys.length) return Boolean(db.prepare("SELECT 1 FROM applications WHERE id = ?").get(id));
  const res = db
    .prepare(`UPDATE applications SET ${keys.map((k) => `${FIELDS[k]} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
    .run(...keys.map((k) => (typeof patch[k] === "string" ? (patch[k] as string).trim() || null : (patch[k] ?? null))), now, id);
  return Number(res.changes) === 1;
}
