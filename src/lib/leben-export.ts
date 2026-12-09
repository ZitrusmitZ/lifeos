import { APP_STATUS_LABEL, careerSummary, listApplications, SCHULAMT_LABEL } from "./career";
import type { DB } from "./db";
import { AREA_LABEL } from "./fhr";
import { getFhr } from "./fhr-store";
import { euroCents, moneySummary } from "./money";
import { listTodos } from "./todos";

/**
 * Markdown-Blöcke für ~/Leben/PLAN.md (scripts/leben-sync.mjs ersetzt nur den Text zwischen
 * `<!-- lifeos:<name>:start -->` und `<!-- lifeos:<name>:end -->`). Fakten kommen aus LifeOS, Fließtext bleibt im Markdown.
 * Der Neustart-Zähler ist bewusst nicht dabei.
 */

export const EXPORT_BLOCKS = ["fhr", "geld", "praktikum", "tiluvo"] as const;
export type ExportBlock = (typeof EXPORT_BLOCKS)[number];

const de = (day: string) => `${day.slice(8)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
const stamp = (day: string) => `_Automatisch aus LifeOS, Stand ${de(day)} – Änderungen bitte in LifeOS, nicht hier._`;

export function renderBlocks(db: DB, today: string): Record<ExportBlock, string> {
  const fhr = getFhr(db);
  const level = fhr.level === "green" ? "🟢 auf Kurs" : fhr.level === "yellow" ? "🟡 erreichbar, im Blick behalten" : "🔴 gefährdet";
  const fhrLines = [
    `**Fachhochschulreife (${fhr.semesters.join(" + ")}): ${level}** · ${fhr.total} von 285 Punkten · Note geschätzt ${fhr.note === null ? "–" : fhr.note.toLocaleString("de-DE", { minimumFractionDigits: 1 })}${fhr.estimated ? " (offene Halbjahre geschätzt)" : ""}`,
    "",
    ...fhr.checks.map((c) => `- ${c.ok ? (c.tight ? "⚠️" : "✅") : "❌"} ${c.label}: ${c.detail}`),
    ...(fhr.levers.length ? ["", "**Hebel:**", ...fhr.levers.slice(0, 4).map((l) => `- ${l.text}`)] : []),
    ...(fhr.results.some((r) => r.area === "nw" && r.selected)
      ? []
      : ["", `Hinweis: Kein Kurs aus dem Bereich ${AREA_LABEL.nw} angerechnet.`]),
  ];

  const m = moneySummary(db, today);
  const geldLines = [
    m.balanceCents === null ? "Noch kein Kontostand in LifeOS." : `**Kontostand:** ${euroCents(m.balanceCents)}${m.freeCents !== null && m.freeCents !== m.balanceCents ? ` (frei: ${euroCents(m.freeCents)})` : ""}`,
    ...(m.goals.length
      ? [
          "",
          "| Ziel | Gespart | Ziel | Bis | Pro Monat |",
          "|---|---|---|---|---|",
          ...m.goals.map(
            (g) =>
              `| ${g.emoji} ${g.title} | ${euroCents(g.savedCents)} (${Math.round(g.progress * 100)} %) | ${euroCents(g.targetCents)} | ${g.dueDay ? de(g.dueDay) : "–"} | ${g.monthlyCents === null ? "–" : euroCents(g.monthlyCents)} |`,
          ),
        ]
      : []),
  ];

  const apps = listApplications(db);
  const cs = careerSummary(apps, today);
  const praktikumLines = [
    `**Bewerbungen:** ${(["idee", "beworben", "gespraech", "zusage", "absage"] as const).map((s) => `${APP_STATUS_LABEL[s]} ${cs.counts[s]}`).join(" · ")}`,
    ...(cs.nextMilestone ? ["", `**Nächster Meilenstein:** ${de(cs.nextMilestone.day)} – ${cs.nextMilestone.label}`] : []),
    ...(apps.filter((a) => a.status !== "absage").length
      ? [
          "",
          ...apps
            .filter((a) => a.status !== "absage")
            .map((a) => `- **${a.company}**${a.role ? ` (${a.role})` : ""} – ${APP_STATUS_LABEL[a.status]}, ${SCHULAMT_LABEL[a.schulamt]}${a.nextStep ? ` · ${a.nextStep}${a.nextDay ? ` bis ${de(a.nextDay)}` : ""}` : ""}`),
        ]
      : []),
    ...listTodos(db, "praktikum")
      .filter((t) => !t.doneAt)
      .map((t) => `- [ ] ${t.title}${t.dueDay ? ` (bis ${de(t.dueDay)})` : ""}`),
  ].filter((l, i, all) => l !== "" || (i > 0 && all[i - 1] !== ""));

  const tiluvo = listTodos(db, "tiluvo");
  const tiluvoLines = tiluvo.length
    ? tiluvo.map((t) => `- [${t.doneAt ? "x" : " "}] ${t.title}${t.dueDay && !t.doneAt ? ` (bis ${de(t.dueDay)})` : ""}`)
    : ["Keine Tiluvo-Todos in LifeOS."];

  const wrap = (lines: string[]) => [...lines, "", stamp(today)].join("\n").trim();
  return { fhr: wrap(fhrLines), geld: wrap(geldLines), praktikum: wrap(praktikumLines), tiluvo: wrap(tiluvoLines) };
}
