import { describe, expect, it } from "vitest";
import { saveSubscription, type Sender } from "@/lib/push";
import {
  dayNumber,
  getActiveRun,
  listRuns,
  logRestartEvent,
  longestRun,
  milestoneProgress,
  nextMilestone,
  restartPushMessage,
  restartRun,
  restartSummary,
  runLength,
  runRestartPushes,
  setupRun,
} from "@/lib/restart";
import { setSetting, getSettings } from "@/lib/settings";
import { memoryDb } from "./support/db";

const TZ = "Europe/Berlin";

describe("Neustart – Rechnungen", () => {
  it("zählt den Starttag als Tag 1, auch über die Zeitumstellung", () => {
    expect(dayNumber("2026-12-11", "2026-12-11")).toBe(1);
    expect(dayNumber("2026-12-11", "2026-12-17")).toBe(7);
    expect(dayNumber("2027-03-20", "2027-04-02")).toBe(14); // Sommerzeit am 28.03.
    expect(dayNumber("2026-12-12", "2026-12-09")).toBe(0); // Start liegt in der Zukunft
  });

  it("findet den nächsten Meilenstein und den Fortschritt dahin", () => {
    expect(nextMilestone(0)).toBe(1);
    expect(nextMilestone(1)).toBe(3);
    expect(nextMilestone(7)).toBe(14);
    expect(nextMilestone(730)).toBeNull();
    expect(milestoneProgress(7)).toBe(0);
    expect(milestoneProgress(10)).toBeCloseTo(3 / 7);
  });

  it("misst beendete und laufende Anläufe", () => {
    expect(runLength({ startDay: "2026-12-11", endDay: "2026-12-20" }, "2027-01-10")).toBe(10);
    expect(runLength({ startDay: "2026-12-21", endDay: null }, "2026-12-30")).toBe(10);
    expect(longestRun([{ startDay: "2026-12-11", endDay: "2026-12-30" }, { startDay: "2026-12-31", endDay: null }], "2027-01-02")).toBe(20);
  });

  it("schreibt neutrale Mitteilungen", () => {
    const m = restartPushMessage("milestone", 7);
    expect(m.title).toBe("LifeOS");
    expect(m.body).toContain("Tag 7");
    expect(m.body).toContain("Eine Woche");
  });
});

describe("Neustart – Datenbank", () => {
  it("richtet einen Anlauf ein und ändert ihn, ohne einen zweiten anzulegen", () => {
    const db = memoryDb();
    setupRun(db, "2026-12-12", 300);
    setupRun(db, "2026-12-11", 250);
    expect(listRuns(db)).toHaveLength(1);
    expect(getActiveRun(db)).toMatchObject({ startDay: "2026-12-11", dailyCents: 250 });
  });

  it("zeigt vor dem Start einen Countdown", () => {
    const db = memoryDb();
    setupRun(db, "2026-12-12", 300);
    const s = restartSummary(db, "2026-12-09");
    expect(s.day).toBe(0);
    expect(s.startsIn).toBe(3);
    expect(s.savedCents).toBe(0);
  });

  it("rechnet Tag, Ersparnis und Meilensteine", () => {
    const db = memoryDb();
    setupRun(db, "2026-12-11", 300);
    const s = restartSummary(db, "2026-12-17");
    expect(s.day).toBe(7);
    expect(s.milestoneToday).toBe(true);
    expect(s.nextMilestone).toBe(14);
    expect(s.daysToNext).toBe(7);
    expect(s.savedCents).toBe(2100);
    expect(s.last14.filter((d) => d.clean)).toHaveLength(7);
  });

  it("neu starten behält die längste Serie und den Gesamtbetrag", () => {
    const db = memoryDb();
    setupRun(db, "2026-12-11", 300);
    restartRun(db, "2026-12-21");
    const s = restartSummary(db, "2026-12-23");
    expect(s.day).toBe(3);
    expect(s.longestDays).toBe(10);
    expect(s.attempts).toBe(2);
    expect(s.totalSavedCents).toBe(13 * 300);
    expect(s.last14.find((d) => d.day === "2026-12-20")?.clean).toBe(true);
  });

  it("am Starttag neu starten erzeugt keinen leeren Anlauf", () => {
    const db = memoryDb();
    setupRun(db, "2026-12-11", 300);
    restartRun(db, "2026-12-11");
    expect(listRuns(db)).toHaveLength(1);
  });

  it("protokolliert Verlangen nur mit laufendem Anlauf und begrenzt die Stärke", () => {
    const db = memoryDb();
    expect(logRestartEvent(db, { kind: "craving", intensity: 5, day: "2026-12-12" })).toBeNull();
    setupRun(db, "2026-12-11", 0);
    expect(logRestartEvent(db, { kind: "craving", intensity: 14, day: "2026-12-12" })?.intensity).toBe(10);
    logRestartEvent(db, { kind: "craving", intensity: 4, day: "2026-12-13" });
    const s = restartSummary(db, "2026-12-13");
    expect(s.cravings7).toBe(2);
    expect(s.avgIntensity7).toBe(7);
  });
});

describe("Neustart – Mitteilungen", () => {
  function recorder() {
    const calls: { title: string; body: string }[] = [];
    const send: Sender = async (_s, payload) => void calls.push(JSON.parse(payload));
    return { calls, send };
  }
  const withSub = () => {
    const db = memoryDb();
    saveSubscription(db, { endpoint: "https://web.push.apple.com/x", keys: { p256dh: "k", auth: "a" } }, "iPhone");
    return db;
  };

  it("schickt den Meilenstein genau einmal zur eingestellten Zeit", async () => {
    const db = withSub();
    setupRun(db, "2026-12-11", 0);
    const { calls, send } = recorder();
    await runRestartPushes(db, new Date("2026-12-17T07:59:00+01:00"), TZ, send);
    expect(calls).toHaveLength(0);
    await runRestartPushes(db, new Date("2026-12-17T08:01:00+01:00"), TZ, send);
    await runRestartPushes(db, new Date("2026-12-17T08:02:00+01:00"), TZ, send);
    expect(calls).toHaveLength(1);
    expect(calls[0].title).toBe("LifeOS");
    // Tag 8 ist kein Meilenstein
    await runRestartPushes(db, new Date("2026-12-18T08:01:00+01:00"), TZ, send);
    expect(calls).toHaveLength(1);
  });

  it("Abend-Check-in nur, wenn eingeschaltet und heute noch keiner eingetragen ist", async () => {
    const db = withSub();
    setupRun(db, "2026-12-11", 0);
    const { calls, send } = recorder();
    await runRestartPushes(db, new Date("2026-12-18T20:20:00+01:00"), TZ, send);
    expect(calls).toHaveLength(0);
    setSetting(db, "restart", { ...getSettings(db).restart, checkin: true });
    logRestartEvent(db, { kind: "checkin", day: "2026-12-18" });
    await runRestartPushes(db, new Date("2026-12-18T20:20:00+01:00"), TZ, send);
    expect(calls).toHaveLength(0);
    await runRestartPushes(db, new Date("2026-12-19T20:20:00+01:00"), TZ, send);
    expect(calls).toHaveLength(1);
  });

  it("schweigt vor dem Start", async () => {
    const db = withSub();
    setupRun(db, "2026-12-12", 0);
    const { calls, send } = recorder();
    await runRestartPushes(db, new Date("2026-12-10T08:01:00+01:00"), TZ, send);
    expect(calls).toHaveLength(0);
  });
});
