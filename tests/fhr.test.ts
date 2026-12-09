import { describe, expect, it } from "vitest";
import { assumeKey, fhrNote, fhrSemesters, fhrStatus, guessArea, type FhrCourse } from "@/lib/fhr";
import type { Grade, Semester } from "@/lib/grades";

let gid = 0;
const g = (semester: Semester, kind: Grade["kind"], points: number): Grade => ({ id: ++gid, courseId: 0, semester, kind, points, weight: 1, label: null, day: "2026-12-01" });

/** Verfremdete Fixture in der Art eines Q1-Zeugnisses: Q1 offiziell, Q2 noch leer, Bio-Klausur 0 Punkte. */
function fixture(overrides: Partial<Record<string, Partial<FhrCourse>>> = {}): FhrCourse[] {
  const c = (id: number, subject: string, kind: "LK" | "GK" | "SK", q1: number | null, grades: Grade[] = []): FhrCourse => ({
    id,
    subject,
    kind,
    klausurWeight: 0.5,
    grades,
    overrides: q1 === null ? {} : { Q1: q1 },
    area: null,
    countable: true,
    ...overrides[subject],
  });
  return [
    c(1, "Informatik", "LK", 11),
    c(2, "Mathematik", "LK", 5),
    c(3, "Deutsch", "GK", 6),
    c(4, "Englisch", "GK", 4),
    c(5, "Biologie", "GK", null, [g("Q1", "klausur", 0)]),
    c(6, "Geschichte", "GK", 4),
    c(7, "Politische Bildung", "GK", 5),
    c(8, "Seminarkurs", "SK", 8),
    c(9, "Musik", "GK", 7),
    c(10, "Sport", "GK", 9),
  ];
}
const SEM = fhrSemesters("Q1");

describe("FHR – Grundlagen", () => {
  it("rät den Fachbereich, Informatik ist keine Naturwissenschaft", () => {
    expect(guessArea("Informatik")).toBe("other");
    expect(guessArea("Biologie")).toBe("nw");
    expect(guessArea("Physik")).toBe("nw");
    expect(guessArea("Englisch")).toBe("fs");
    expect(guessArea("Politische Bildung")).toBe("gw");
    expect(guessArea("PB")).toBe("gw");
    expect(guessArea("Mathematik")).toBe("ma");
    expect(guessArea("Deutsch")).toBe("de");
    expect(guessArea("Sport")).toBe("other");
  });

  it("nimmt zwei aufeinanderfolgende Halbjahre", () => {
    expect(fhrSemesters("Q1")).toEqual(["Q1", "Q2"]);
    expect(fhrSemesters("Q4")).toEqual(["Q3", "Q4"]);
  });

  it("schätzt die Note nach Anlage 3 an den Grenzen exakt", () => {
    expect(fhrNote(94)).toBeNull();
    expect(fhrNote(95)).toBe(4);
    expect(fhrNote(285)).toBe(1);
    expect(fhrNote(190)).toBe(2.5);
  });
});

describe("FHR – Status", () => {
  it("Bio mit 0 Punkten: rot, weil die Naturwissenschaft fehlt", () => {
    const s = fhrStatus(fixture(), SEM);
    expect(s.level).toBe("red");
    const pflicht = s.checks.find((c) => c.id === "pflicht")!;
    expect(pflicht.ok).toBe(false);
    expect(pflicht.detail).toContain("Naturwissenschaft");
    expect(s.levers[0]).toMatchObject({ subject: "Biologie", semester: "Q1", target: 1 });
  });

  it("Was-wäre-wenn Bio Q1 = 3: Pflicht erfüllt, wegen Schätzungen für Q2 gelb", () => {
    const s = fhrStatus(fixture(), SEM, { [assumeKey(5, "Q1")]: 3 });
    expect(s.checks.find((c) => c.id === "pflicht")!.ok).toBe(true);
    expect(s.assumed).toBe(true);
    expect(s.estimated).toBe(true);
    expect(s.level).toBe("yellow");
    expect(s.results.filter((r) => r.selected)).toHaveLength(15);
  });

  it("LK-Grenze: genau 20 Punkte in 4 LK-Kursen reichen, 19 nicht", () => {
    const base = fixture();
    const set = (inf: [number, number], ma: [number, number]) =>
      fhrStatus(base, SEM, {
        [assumeKey(1, "Q1")]: inf[0],
        [assumeKey(1, "Q2")]: inf[1],
        [assumeKey(2, "Q1")]: ma[0],
        [assumeKey(2, "Q2")]: ma[1],
        [assumeKey(5, "Q1")]: 5,
      }).checks.find((c) => c.id === "lk")!;
    expect(set([5, 5], [5, 5])).toMatchObject({ ok: true, detail: "40 von mind. 40" });
    expect(set([5, 5], [5, 4]).ok).toBe(false);
  });

  it("0-Punkte-Kurse zählen nicht, nicht anrechenbare Kurse auch nicht", () => {
    const s = fhrStatus(fixture({ Sport: { countable: false } }), SEM, { [assumeKey(5, "Q1")]: 5 });
    expect(s.results.filter((r) => r.subject === "Sport").every((r) => !r.selected)).toBe(true);
    const zero = fhrStatus(fixture(), SEM, { [assumeKey(5, "Q1")]: 5, [assumeKey(9, "Q1")]: 0, [assumeKey(9, "Q2")]: 0 });
    expect(zero.results.filter((r) => r.subject === "Musik").every((r) => !r.selected)).toBe(true);
  });

  it("alles solide mit Zeugnissen in beiden Halbjahren: grün", () => {
    const courses = fixture().map((c) => ({ ...c, grades: [], overrides: { Q1: 8, Q2: 8 } }));
    const s = fhrStatus(courses, SEM);
    expect(s.level).toBe("green");
    expect(s.total).toBe(4 * 8 * 2 + 11 * 8);
    expect(s.note).toBe(fhrNote(s.total));
  });

  it("Hebel: noch offene Kurse unter 5 Punkten mit nötiger Klausurnote", () => {
    const s = fhrStatus(fixture(), SEM, { [assumeKey(5, "Q1")]: 3 });
    expect(s.levers.some((l) => l.subject === "Englisch" && l.semester === "Q2" && l.text.includes("≥ 5"))).toBe(true);
    // Zeugnisnoten (Q1) sind fest und tauchen nicht als Hebel auf
    expect(s.levers.some((l) => l.semester === "Q1" && l.subject === "Englisch")).toBe(false);
  });
});

describe("FHR – Datenbank", async () => {
  const { memoryDb } = await import("./support/db");
  const { addGradeCourse, setOverride } = await import("@/lib/grades");
  const { getFhr, listFhrCourses, setCourseFhr } = await import("@/lib/fhr-store");

  it("speichert Fachbereich und Anrechenbarkeit und rechnet damit", () => {
    const db = memoryDb();
    const bio = addGradeCourse(db, { subject: "Bio", kind: "GK" });
    const lab = addGradeCourse(db, { subject: "Labor-AG", kind: "GK" });
    setOverride(db, bio, "Q1", 6);
    expect(listFhrCourses(db).find((c) => c.id === lab)).toMatchObject({ area: null, countable: true });
    setCourseFhr(db, lab, { area: "nw", countable: false });
    expect(listFhrCourses(db).find((c) => c.id === lab)).toMatchObject({ area: "nw", countable: false });
    expect(setCourseFhr(db, 999, { area: "de" })).toBe(false);
    const s = getFhr(db);
    expect(s.semesters).toEqual(["Q1", "Q2"]);
    expect(s.results.find((r) => r.courseId === bio && r.semester === "Q2")).toMatchObject({ points: 6, source: "estimate", area: "nw" });
  });
});

describe("FHR – Annahmen in der Adresse", async () => {
  const { parseAssume, serializeAssume } = await import("@/lib/fhr");
  it("liest und schreibt ?a= und ignoriert Unsinn", () => {
    const a = parseAssume("5.Q2.3,2.Q1.12,x.Q9.4,3.Q2.99");
    expect(a).toEqual({ "5:Q2": 3, "2:Q1": 12 });
    expect(parseAssume(serializeAssume(a))).toEqual(a);
    expect(parseAssume(undefined)).toEqual({});
  });
});
