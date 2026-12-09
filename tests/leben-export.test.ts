import { describe, expect, it } from "vitest";
import { applyBlocks } from "../scripts/leben-sync.mjs";
import { checkAccess } from "@/lib/access";
import { addApplication } from "@/lib/career";
import { addGradeCourse, setOverride } from "@/lib/grades";
import { renderBlocks } from "@/lib/leben-export";
import { createGoal, logMoney } from "@/lib/money";
import { logRestartEvent, setupRun } from "@/lib/restart";
import { addTodo } from "@/lib/todos";
import { memoryDb } from "./support/db";

const PLAN = `# Plan

Freier Text von Hand, bleibt.

<!-- lifeos:geld:start -->
alt
<!-- lifeos:geld:end -->

Noch mehr Text.

<!-- lifeos:unbekannt:start -->
bleibt auch
<!-- lifeos:unbekannt:end -->
`;

describe("Leben-Sync", () => {
  it("ersetzt nur bekannte Marker-Bereiche und ist beim zweiten Lauf still", () => {
    const first = applyBlocks(PLAN, { geld: "**Kontostand:** 330 €" });
    expect(first.changed).toEqual(["geld"]);
    expect(first.text).toContain("Freier Text von Hand, bleibt.");
    expect(first.text).toContain("Noch mehr Text.");
    expect(first.text).toContain("bleibt auch");
    expect(first.text).toContain("<!-- lifeos:geld:start -->\n**Kontostand:** 330 €\n<!-- lifeos:geld:end -->");
    expect(first.text).not.toContain("alt");
    const second = applyBlocks(first.text, { geld: "**Kontostand:** 330 €" });
    expect(second.changed).toEqual([]);
    expect(second.text).toBe(first.text);
  });

  it("legt keine neuen Bereiche an", () => {
    const r = applyBlocks("Nur Text", { geld: "x" });
    expect(r).toEqual({ text: "Nur Text", changed: [] });
  });
});

describe("Leben-Export", () => {
  it("rendert FHR, Geld, Praktikum und Tiluvo – ohne den Neustart-Zähler", () => {
    const db = memoryDb();
    const bio = addGradeCourse(db, { subject: "Biologie", kind: "GK" });
    setOverride(db, bio, "Q1", 4);
    const g = createGoal(db, { title: "Reise", targetCents: 60000, dueDay: "2027-03-22", emoji: "✈️" });
    logMoney(db, { day: "2026-12-09", kind: "balance", cents: 33000 });
    logMoney(db, { day: "2026-12-09", kind: "save", cents: 10000, goalId: g, note: "Neustart" });
    addApplication(db, { company: "Agentur A", nextStep: "Anrufen", nextDay: "2027-01-15" });
    addTodo(db, { project: "tiluvo", title: "Vertrag unterschreiben", dueDay: "2026-12-20" });
    setupRun(db, "2026-12-01", 300);
    logRestartEvent(db, { kind: "craving", intensity: 5, day: "2026-12-09", note: "geheim" });

    const b = renderBlocks(db, "2026-12-09");
    expect(b.geld).toMatch(/330\s€/);
    expect(b.geld).toContain("✈️ Reise");
    expect(b.praktikum).toContain("**Agentur A**");
    expect(b.praktikum).toContain("15.01.2027");
    expect(b.tiluvo).toContain("- [ ] Vertrag unterschreiben (bis 20.12.2026)");
    expect(b.fhr).toContain("Fachhochschulreife (Q1 + Q2)");
    for (const text of Object.values(b)) {
      expect(text).toContain("Stand 09.12.2026");
      expect(text).not.toMatch(/neustart|verlangen|geheim|tag \d+/i);
    }
  });

  it("die Export-Route ist nur im Tailnet erreichbar", () => {
    expect(checkAccess("/api/leben/export", null, { demo: false, requireTailscale: true, allowedUsers: [] })).toMatchObject({ allowed: false, status: 401 });
  });
});
