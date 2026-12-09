import { neededInNextKlausur, SEMESTERS, semesterPoints, type GradeCourse, type Semester } from "./grades";

/**
 * Fachhochschulreife, schulischer Teil (§ 32 GOSTV Brandenburg) – Abgang nach zwei aufeinanderfolgenden Halbjahren.
 *
 * Angerechnet werden 15 Halbjahreskurse aus den gewählten zwei Halbjahren:
 * - die 4 Leistungskurs-Kurse in doppelter Wertung, zusammen mindestens 40 Punkte,
 * - dazu 11 weitere Kurse; Pflicht sind je 2 Kurse Deutsch, Mathematik, einer Fremdsprache, einer Naturwissenschaft
 *   (Biologie, Chemie, Physik – Informatik zählt nicht) und einer Gesellschaftswissenschaft,
 * - mindestens 9 der 15 Kurse mit je 5 Punkten, darunter mindestens 2 LK-Kurse,
 * - Kurse mit 0 Punkten zählen nicht.
 * Gesamtpunkte 95–285, die Note steht in Anlage 3; hier linear geschätzt (95 → 4,0, 285 → 1,0) und so beschriftet.
 *
 * Rein (ohne Datenbank), damit die Was-wäre-wenn-Rechnung auch im Browser läuft.
 */

export const AREAS = ["de", "ma", "fs", "nw", "gw", "other"] as const;
export type Area = (typeof AREAS)[number];
export const AREA_LABEL: Record<Area, string> = {
  de: "Deutsch",
  ma: "Mathematik",
  fs: "Fremdsprache",
  nw: "Naturwissenschaft",
  gw: "Gesellschaftswissenschaft",
  other: "Sonstige",
};
export const REQUIRED: Area[] = ["de", "ma", "fs", "nw", "gw"];
export const FHR_COURSES = 15;
export const FHR_MIN_TOTAL = 95;
export const FHR_MAX_TOTAL = 285;

/** Fachbereich aus dem Fachnamen raten; in der App pro Kurs änderbar. */
export function guessArea(subject: string): Area {
  const s = subject.toLowerCase();
  if (/informatik/.test(s)) return "other";
  if (/^deutsch|\bdeutsch\b/.test(s)) return "de";
  if (/mathe/.test(s)) return "ma";
  if (/englisch|franz|spanisch|latein|russisch|polnisch|italienisch|chinesisch|japanisch|^en\b|^fr\b|^es\b/.test(s)) return "fs";
  if (/bio|chemie|physik|^ch\b|^ph\b/.test(s)) return "nw";
  if (/geschichte|politi|^pb\b|geograf|geograph|erdkunde|wirtschaft|sozial|philosoph|psycholog|recht/.test(s)) return "gw";
  return "other";
}

export type FhrCourse = Pick<GradeCourse, "id" | "subject" | "kind" | "grades" | "klausurWeight" | "overrides"> & {
  /** null = aus dem Namen raten */
  area: Area | null;
  /** false = nicht anrechenbar (z. B. Sport oder Seminarkurs, falls die Schule das so festlegt) */
  countable: boolean;
};

/** Angenommene Halbjahrespunkte, Schlüssel `${kursId}:${Halbjahr}` */
export type Assume = Record<string, number>;
export const assumeKey = (courseId: number, semester: Semester) => `${courseId}:${semester}`;

/** Annahmen in der Adresse: `?a=5.Q2.3,2.Q2.6` */
export function parseAssume(raw: string | undefined): Assume {
  const out: Assume = {};
  for (const part of (raw ?? "").split(",")) {
    const m = part.match(/^(\d+)\.(Q[1-4])\.(\d{1,2})$/);
    if (m && Number(m[3]) <= 15) out[assumeKey(Number(m[1]), m[2] as Semester)] = Number(m[3]);
  }
  return out;
}
export const serializeAssume = (a: Assume) =>
  Object.entries(a)
    .map(([k, v]) => `${k.replace(":", ".")}.${v}`)
    .join(",");

export type FhrSource = "official" | "grades" | "estimate" | "assumed";
export type FhrResult = {
  courseId: number;
  subject: string;
  lk: boolean;
  area: Area;
  countable: boolean;
  semester: Semester;
  /** null = noch gar keine Daten */
  points: number | null;
  source: FhrSource | null;
  selected: boolean;
  why: "lk" | "pflicht" | "auffuellen" | null;
};

export type FhrCheck = { id: "lk" | "five" | "count" | "pflicht" | "total"; label: string; ok: boolean; tight: boolean; detail: string };
export type FhrLever = { courseId: number; subject: string; semester: Semester; target: number; text: string; priority: number };

export type FhrStatus = {
  semesters: [Semester, Semester];
  results: FhrResult[];
  lkPoints: number;
  otherPoints: number;
  total: number;
  /** geschätzte Note nach Anlage 3, null unter 95 Punkten */
  note: number | null;
  checks: FhrCheck[];
  level: "green" | "yellow" | "red";
  /** angerechnete Kurse enthalten Schätzungen (Halbjahr ohne Noten) */
  estimated: boolean;
  /** Was-wäre-wenn-Werte sind eingerechnet */
  assumed: boolean;
  levers: FhrLever[];
};

/** Zwei aufeinanderfolgende Halbjahre, z. B. Q1 → [Q1, Q2]. */
export function fhrSemesters(first: Semester): [Semester, Semester] {
  const i = Math.min(SEMESTERS.indexOf(first), SEMESTERS.length - 2);
  return [SEMESTERS[i], SEMESTERS[i + 1]];
}

/** Halbjahresergebnisse je Kurs: Annahme > Zeugnis > aus Noten > Schätzung aus den übrigen Halbjahren des Kurses. */
export function fhrResults(courses: FhrCourse[], semesters: [Semester, Semester], assume: Assume = {}): FhrResult[] {
  const out: FhrResult[] = [];
  for (const c of courses) {
    const known = new Map<Semester, { points: number; source: FhrSource }>();
    for (const s of SEMESTERS) {
      const a = assume[assumeKey(c.id, s)];
      if (a !== undefined) known.set(s, { points: clampPoints(a), source: "assumed" });
      else {
        const sp = semesterPoints(c, s);
        if (sp) known.set(s, { points: sp.points, source: sp.official ? "official" : "grades" });
      }
    }
    const inRange = semesters.map((s) => known.get(s)).filter((k): k is NonNullable<typeof k> => !!k);
    const basis = inRange.length ? inRange : [...known.values()];
    const estimate = basis.length ? Math.round(basis.reduce((n, k) => n + k.points, 0) / basis.length) : null;
    for (const s of semesters) {
      const k = known.get(s);
      out.push({
        courseId: c.id,
        subject: c.subject,
        lk: c.kind === "LK",
        area: c.area ?? guessArea(c.subject),
        countable: c.countable,
        semester: s,
        points: k ? k.points : estimate,
        source: k ? k.source : estimate === null ? null : "estimate",
        selected: false,
        why: null,
      });
    }
  }
  return out;
}

const clampPoints = (n: number) => Math.min(15, Math.max(0, Math.round(n)));

/** 15 Kurse wählen: alle LK-Kurse, je 2 Pflichtkurse, dann die besten übrigen (ohne 0-Punkte-Kurse). */
export function selectFhr(results: FhrResult[]): FhrResult[] {
  const rs = results.map((r) => ({ ...r, selected: false, why: null as FhrResult["why"] }));
  const best = (a: FhrResult, b: FhrResult) => (b.points ?? -1) - (a.points ?? -1);
  for (const r of rs) if (r.lk) Object.assign(r, { selected: true, why: "lk" });
  const usable = (r: FhrResult) => !r.selected && r.countable && (r.points ?? 0) >= 1;
  for (const area of REQUIRED) {
    const have = rs.filter((r) => r.selected && r.area === area && (r.points ?? 0) >= 1).length;
    rs.filter((r) => usable(r) && r.area === area)
      .sort(best)
      .slice(0, Math.max(0, 2 - have))
      .forEach((r) => Object.assign(r, { selected: true, why: "pflicht" }));
  }
  const left = FHR_COURSES - rs.filter((r) => r.selected).length;
  rs.filter(usable)
    .sort(best)
    .slice(0, Math.max(0, left))
    .forEach((r) => Object.assign(r, { selected: true, why: "auffuellen" }));
  return rs;
}

/** Note nach Anlage 3, linear geschätzt (95 → 4,0, 285 → 1,0), auf eine Nachkommastelle. */
export function fhrNote(total: number): number | null {
  if (total < FHR_MIN_TOTAL) return null;
  const t = Math.min(FHR_MAX_TOTAL, total);
  return Math.round((4 - ((t - FHR_MIN_TOTAL) * 3) / (FHR_MAX_TOTAL - FHR_MIN_TOTAL)) * 10) / 10;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function fhrStatus(courses: FhrCourse[], semesters: [Semester, Semester], assume: Assume = {}): FhrStatus {
  const results = selectFhr(fhrResults(courses, semesters, assume));
  const sel = results.filter((r) => r.selected);
  const pts = (r: FhrResult) => r.points ?? 0;
  const lk = sel.filter((r) => r.lk);
  const lkPoints = lk.reduce((n, r) => n + pts(r), 0) * 2;
  const otherPoints = sel.filter((r) => !r.lk).reduce((n, r) => n + pts(r), 0);
  const total = lkPoints + otherPoints;
  const counted = sel.filter((r) => pts(r) >= 1);
  const five = sel.filter((r) => pts(r) >= 5);
  const fiveLk = five.filter((r) => r.lk).length;
  const missing = REQUIRED.filter((a) => sel.filter((r) => r.area === a && pts(r) >= 1).length < 2);
  const weakPflicht = sel.filter((r) => r.why === "pflicht" && pts(r) <= 2);

  const checks: FhrCheck[] = [
    {
      id: "lk",
      label: "Leistungskurse ≥ 40 Punkte (doppelt)",
      ok: lk.length >= 4 && lkPoints >= 40,
      tight: lkPoints < 46,
      detail: lk.length < 4 ? `Nur ${plural(lk.length, "LK-Kurs", "LK-Kurse")} eingetragen – es braucht 4` : `${lkPoints} von mind. 40`,
    },
    {
      id: "five",
      label: "≥ 9 Kurse mit 5 Punkten, davon ≥ 2 LK",
      ok: five.length >= 9 && fiveLk >= 2,
      tight: five.length <= 10,
      detail: `${five.length} Kurse mit 5+ (${fiveLk} LK)`,
    },
    {
      id: "count",
      label: "15 Kurse anrechenbar (ohne 0 Punkte)",
      ok: counted.length >= FHR_COURSES,
      tight: false,
      detail: `${counted.length} von 15`,
    },
    {
      id: "pflicht",
      label: "Je 2 Kurse De, Ma, Fremdsprache, Naturwiss., Gesellschaftswiss.",
      ok: missing.length === 0,
      tight: weakPflicht.length > 0,
      detail: missing.length
        ? `Fehlt: ${missing.map((a) => AREA_LABEL[a]).join(", ")}`
        : weakPflicht.length
          ? `Knapp: ${weakPflicht.map((r) => `${r.subject} ${r.semester} (${pts(r)} P.)`).join(", ")}`
          : "Alle Pflichtbereiche abgedeckt",
    },
    {
      id: "total",
      label: "Gesamt ≥ 95 Punkte",
      ok: total >= FHR_MIN_TOTAL,
      tight: total < FHR_MIN_TOTAL + 15,
      detail: `${total} von 285`,
    },
  ];

  const estimated = sel.some((r) => r.source === "estimate" || r.source === null);
  const assumed = results.some((r) => r.source === "assumed");
  const level = checks.some((c) => !c.ok) ? "red" : checks.some((c) => c.tight) || estimated ? "yellow" : "green";
  return {
    semesters,
    results,
    lkPoints,
    otherPoints,
    total,
    note: fhrNote(total),
    checks,
    level,
    estimated,
    assumed,
    levers: fhrLevers(courses, results),
  };
}

/**
 * Hebel: Halbjahre, die noch offen sind (kein Zeugnis), mit Zielpunkten – zuerst Pflichtkurse auf mindestens 1 Punkt,
 * dann LK-Kurse und übrige Kurse auf 5 Punkte. Rechnet mit „nächste Klausur“ aus `grades.ts`.
 */
export function fhrLevers(courses: FhrCourse[], results: FhrResult[], limit = 5): FhrLever[] {
  const byId = new Map(courses.map((c) => [c.id, c]));
  const levers: FhrLever[] = [];
  for (const r of results) {
    const c = byId.get(r.courseId);
    if (!c || r.source === "official" || r.source === "assumed" || !r.countable) continue;
    const p = r.points ?? 0;
    const target = REQUIRED.includes(r.area) && p < 1 ? 1 : p < 5 ? 5 : null;
    if (target === null) continue;
    const need = neededInNextKlausur(c, r.semester, target);
    const text =
      need.status === "braucht"
        ? `${r.subject} ${r.semester}: nächste Klausur ≥ ${need.points} P. → ${target} P.`
        : need.status === "sicher"
          ? `${r.subject} ${r.semester}: ${target} P. schon sicher`
          : `${r.subject} ${r.semester}: ${target} P. per Klausur nicht mehr drin – mündlich/sonstige Leistungen nutzen`;
    if (need.status === "sicher") continue;
    const priority = target === 1 ? 0 : r.lk ? 1 : REQUIRED.includes(r.area) ? 2 : 3;
    levers.push({ courseId: r.courseId, subject: r.subject, semester: r.semester, target, text, priority });
  }
  return levers.sort((a, b) => a.priority - b.priority).slice(0, limit);
}
