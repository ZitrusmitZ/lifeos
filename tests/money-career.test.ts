import { describe, expect, it } from "vitest";
import { addApplication, careerSummary, listApplications, nextStatus, updateApplication } from "@/lib/career";
import { archiveGoal, balanceOf, createGoal, goalProgress, logMoney, moneySummary, parseEuro } from "@/lib/money";
import { addTodo, listTodos, openTodoCounts, setTodoDone } from "@/lib/todos";
import { memoryDb } from "./support/db";

describe("Geld – Rechnungen", () => {
  it("liest Beträge wie man sie tippt", () => {
    expect(parseEuro("12,50")).toBe(1250);
    expect(parseEuro("12.5")).toBe(1250);
    expect(parseEuro("1.250,00 €")).toBe(125000);
    expect(parseEuro("330")).toBe(33000);
    expect(parseEuro("")).toBeNull();
    expect(parseEuro("abc")).toBeNull();
  });

  it("Kontostand: Abgleich setzt neu, danach laufen Ein- und Ausgaben weiter, Zurücklegen ändert nichts", () => {
    expect(balanceOf([])).toBeNull();
    expect(
      balanceOf([
        { day: "2026-12-01", kind: "in", cents: 5000 },
        { day: "2026-12-09", kind: "balance", cents: 33000 },
        { day: "2026-12-10", kind: "in", cents: 7500 },
        { day: "2026-12-11", kind: "out", cents: 1200 },
        { day: "2026-12-11", kind: "save", cents: 10000 },
      ]),
    ).toBe(39300);
  });

  it("Sparziel: Fortschritt und Monatsrate bis zum Termin", () => {
    const g = { id: 1, title: "Reise", emoji: "✈️", targetCents: 60000, dueDay: "2027-03-22", archived: false };
    const p = goalProgress(g, 15000, "2026-12-09");
    expect(p.progress).toBe(0.25);
    expect(p.leftCents).toBe(45000);
    expect(p.daysLeft).toBe(103);
    expect(p.monthlyCents).toBe(11300); // 450 € auf 4 Monate, auf volle Euro aufgerundet
    expect(goalProgress(g, 60000, "2026-12-09").monthlyCents).toBe(0);
    expect(goalProgress({ ...g, dueDay: null }, 0, "2026-12-09").monthlyCents).toBeNull();
  });
});

describe("Geld – Datenbank", () => {
  it("bucht, reserviert für Ziele und rechnet „frei“", () => {
    const db = memoryDb();
    const goal = createGoal(db, { title: "Reise", targetCents: 60000, dueDay: "2027-03-22" });
    logMoney(db, { day: "2026-12-09", kind: "balance", cents: 33000 });
    logMoney(db, { day: "2026-12-10", kind: "in", cents: 7500, note: "Taschengeld" });
    logMoney(db, { day: "2026-12-10", kind: "save", cents: 20000, goalId: goal });
    const s = moneySummary(db, "2026-12-12");
    expect(s.balanceCents).toBe(40500);
    expect(s.freeCents).toBe(20500);
    expect(s.monthInCents).toBe(7500);
    expect(s.goals[0]).toMatchObject({ savedCents: 20000, leftCents: 40000 });
    expect(s.recent[0]).toMatchObject({ kind: "save", goal: "🎯 Reise" });
    expect(() => logMoney(db, { day: "2026-12-10", kind: "save", cents: 100 })).toThrow();
    expect(() => logMoney(db, { day: "2026-12-10", kind: "out", cents: 0 })).toThrow();
    archiveGoal(db, goal);
    expect(moneySummary(db, "2026-12-12").goals).toHaveLength(0);
  });
});

describe("Praktikum", () => {
  it("Pipeline: weiter bis Zusage, Absage ist Endpunkt", () => {
    expect(nextStatus("idee")).toBe("beworben");
    expect(nextStatus("gespraech")).toBe("zusage");
    expect(nextStatus("zusage")).toBeNull();
    expect(nextStatus("absage")).toBeNull();
  });

  it("zählt, sortiert Termine und merkt sich die Schulamt-Anerkennung", () => {
    const db = memoryDb();
    const a = addApplication(db, { company: "Agentur A", nextStep: "Mail schicken", nextDay: "2027-01-20" });
    addApplication(db, { company: "Startup B", status: "beworben", nextDay: "2027-01-10" });
    addApplication(db, { company: "Konzern C", status: "absage", nextDay: "2027-01-01" });
    expect(updateApplication(db, a, { status: "zusage", schulamt: "anerkannt" })).toBe(true);
    expect(updateApplication(db, 999, { status: "zusage" })).toBe(false);
    const s = careerSummary(listApplications(db), "2026-12-09");
    expect(s.counts).toMatchObject({ zusage: 1, beworben: 1, absage: 1, idee: 0 });
    expect(s.upcoming.map((x) => x.company)).toEqual(["Startup B", "Agentur A"]);
    expect(s.offerRecognized).toBe(true);
    expect(s.nextMilestone?.day).toBe("2027-01-31");
  });
});

describe("Todos", () => {
  it("offen zuerst nach Termin, erledigte bleiben 14 Tage sichtbar", () => {
    const db = memoryDb();
    const now = Date.parse("2026-12-09T12:00:00Z");
    addTodo(db, { project: "tiluvo", title: "Vertrag unterschreiben", dueDay: "2026-12-20" }, now);
    const b = addTodo(db, { project: "tiluvo", title: "Konto eröffnen", dueDay: "2026-12-15" }, now);
    const c = addTodo(db, { project: "webwerk", title: "Angebot schicken" }, now);
    setTodoDone(db, c, true, now - 20 * 86_400_000);
    expect(listTodos(db, "tiluvo", now).map((t) => t.title)).toEqual(["Konto eröffnen", "Vertrag unterschreiben"]);
    expect(listTodos(db, undefined, now)).toHaveLength(2);
    setTodoDone(db, b, true, now);
    expect(listTodos(db, "tiluvo", now).at(-1)?.title).toBe("Konto eröffnen");
    expect(openTodoCounts(db)).toMatchObject({ tiluvo: 1, webwerk: 0 });
  });
});
