import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { addCards, createDeck, dayEnd, dueCount, listDecks, newCardsLeft } from "@/lib/flashcards";
import { addGrade, GRADE_KINDS, listGradeCourses, projection, SEMESTERS, semesterPoints, setOverride } from "@/lib/grades";
import { AREAS, assumeKey, type Assume } from "@/lib/fhr";
import { getFhr, setCourseFhr } from "@/lib/fhr-store";
import { createGoal, logMoney, MONEY_KINDS, moneySummary } from "@/lib/money";
import { addApplication, APP_STATUSES, careerSummary, listApplications, SCHULAMT, updateApplication } from "@/lib/career";
import { addTodo, listTodos, PROJECTS, setTodoDone } from "@/lib/todos";
import { readingStats } from "@/lib/books";
import { EVENT_KINDS, listEvents, logRestartEvent, restartSummary } from "@/lib/restart";
import { listHabits, toggleHabit } from "@/lib/habits";
import { healthSeries, METRIC_KEYS, METRICS, upsertHealth, type HealthValues } from "@/lib/health";
import { completeReminder, createReminder, listReminders } from "@/lib/one-off-reminders";
import { getSettings } from "@/lib/settings";
import { resolve } from "@/integrations/core";
import { nextcloud } from "@/integrations/nextcloud";
import { pihole } from "@/integrations/pihole";
import { webwerk } from "@/integrations/webwerk";
import { todaysSessions, toggleSession } from "@/lib/study";
import { addDays, formatTime, lastDays, today, zonedToEpoch } from "@/lib/time";
import { defineTool, type McpServerInfo, type McpToolAnnotations } from "./server";

/**
 * LifeOS als MCP-Server: Habits, Erinnerungen, Karteikarten, Noten, Lernpläne und Gesundheit – lesen und eintragen.
 * Bewusst ohne Löschen: Schreibende Tools legen nur an oder haken ab, und sie sind als nicht read-only markiert,
 * damit Clients wie Claude vorher nachfragen.
 */

export const LIFEOS_SERVER_INFO: McpServerInfo = {
  name: "lifeos",
  version: "1.0.0",
  instructions:
    "Persönliches Dashboard von Luis (Schüler, Oberstufe Brandenburg). Mit `get_overview` starten – das liefert heute offene Habits, " +
    "anstehende Erinnerungen, fällige Karteikarten und Lerneinheiten in einem Aufruf. Zeiten und Tage in Europe/Berlin (YYYY-MM-DD, HH:MM). " +
    "Noten sind Punkte 0–15 (Qualifikationsphase Q1–Q4). Lesezeit und Serie: `get_reading`. Fachhochschulreife (Abgang nach Q2): `get_fhr`, auch mit Was-wäre-wenn. Geld und Sparziele: `get_money`; Praktikums-Bewerbungen: `list_applications`; Projekt-Todos (Tiluvo, Webwerk, …): `list_todos`. Luis führt nebenbei die Webdesign-Firma Webwerk Barnim: Anfragen, Termine und Rechnungen mit `get_webwerk`. Für Stundenplan und Klausuren den Untis-Server nutzen. Löschen ist hier nicht möglich.",
};

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format YYYY-MM-DD");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Format HH:MM");
const tz = () => env().APP_TZ;
const todayStr = () => today(tz());

/** Schreibt etwas Neues an (nicht idempotent): zweimal aufrufen = zwei Einträge. */
const CREATES: McpToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
/** Setzt einen Zustand (idempotent): zweimal aufrufen ändert nichts mehr. */
const SETS: McpToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const READS: McpToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const habitView = (h: ReturnType<typeof listHabits>[number]) => ({
  id: h.id,
  name: `${h.emoji} ${h.name}`,
  rhythm: h.cadence === "interval" ? `alle ${h.intervalDays} Tage` : h.cadence,
  done: h.done,
  status: h.status,
  streak: `${h.streak} ${h.streakUnit}`,
  remind_at: h.remindAt,
});

const reminderView = (r: ReturnType<typeof listReminders>[number]) => ({
  id: r.id,
  title: r.title,
  note: r.note,
  due: `${today(tz(), new Date(r.dueAt))} ${formatTime(new Date(r.dueAt), tz())}`,
  status: r.status,
});

function cardsDue(): { due: number; decks: { id: number; title: string; due: number; total: number }[] } {
  const now = Date.now();
  const end = dayEnd(now, tz());
  const left = newCardsLeft(db(), now, tz(), getSettings(db()).newCardsPerDay);
  const decks = listDecks(db(), now, end, left).map((d) => ({ id: d.id, title: d.title, due: d.due, total: d.total }));
  return { due: dueCount(db(), now, end, left), decks };
}

export const lifeosTools = [
  defineTool({
    name: "get_overview",
    description:
      "Überblick für heute in einem Aufruf: offene und erledigte Habits, anstehende Erinnerungen, fällige Karteikarten, heutige Lerneinheiten und – falls verbunden – der Stand von Luis' Firma Webwerk (Details: get_webwerk). Erster Aufruf für Fragen wie „Was steht heute an?“.",
    input: z.object({}),
    annotations: READS,
    async run() {
      const day = todayStr();
      const habits = listHabits(db(), day, 1).map(habitView);
      const ww = await resolve(webwerk, undefined);
      return {
        today: day,
        habits: { open: habits.filter((h) => !h.done), done: habits.filter((h) => h.done).map((h) => h.name) },
        reminders: listReminders(db()).map(reminderView),
        flashcards: cardsDue(),
        study_sessions: todaysSessions(db(), day).map((s) => ({ id: s.id, plan: s.planTitle, topic: s.topic, minutes: s.minutes, done: s.done, overdue: s.overdue })),
        ...(ww.status === "ok"
          ? {
              webwerk: {
                todo: ww.data.todo,
                new_inquiries: ww.data.inquiries.length,
                urgent_inquiries: ww.data.inquiries.filter((i) => i.urgent).length,
                overdue_invoices: ww.data.overdue.length,
                appointments_today: ww.data.appointments.filter((a) => a.startsAt.startsWith(day)).map((a) => `${a.startsAt.slice(11)} ${a.title}`),
              },
            }
          : {}),
      };
    },
  }),

  // ─── Habits ──────────────────────────────────────────────────────────
  defineTool({
    name: "list_habits",
    description: "Alle aktiven Gewohnheiten mit Rhythmus, Stand im aktuellen Zeitraum (Tag/Woche/Monat), Serie und Erinnerungszeit.",
    input: z.object({ day: isoDay.optional().describe("Stichtag, Standard heute") }),
    annotations: READS,
    async run({ day }) {
      return listHabits(db(), day ?? todayStr(), 1).map(habitView);
    },
  }),
  defineTool({
    name: "set_habit_done",
    description:
      "Gewohnheit für einen Tag abhaken (done=true) oder das Häkchen zurücknehmen (done=false). Idempotent: ist sie schon im gewünschten Zustand, passiert nichts. ID aus list_habits oder get_overview.",
    input: z.object({
      habit_id: z.number().int().positive(),
      done: z.boolean().default(true),
      day: isoDay.optional().describe("Standard heute"),
    }),
    annotations: SETS,
    async run({ habit_id, done, day }) {
      const d = day ?? todayStr();
      const h = listHabits(db(), d, 1).find((x) => x.id === habit_id);
      if (!h) throw new Error(`Keine aktive Gewohnheit mit ID ${habit_id} – list_habits zeigt die gültigen IDs.`);
      if (h.done !== done) toggleHabit(db(), habit_id, d);
      const after = listHabits(db(), d, 1).find((x) => x.id === habit_id)!;
      return { changed: h.done !== done, habit: habitView(after) };
    },
  }),

  // ─── Erinnerungen ────────────────────────────────────────────────────
  defineTool({
    name: "list_reminders",
    description: "Offene Erinnerungen sowie gesendete/verpasste der letzten 24 Stunden, nach Zeit sortiert.",
    input: z.object({}),
    annotations: READS,
    async run() {
      return listReminders(db()).map(reminderView);
    },
  }),
  defineTool({
    name: "create_reminder",
    description: "Einmalige Erinnerung anlegen; sie kommt als Push aufs iPhone/iPad. Zeit in Europe/Berlin.",
    input: z.object({
      title: z.string().trim().min(1).max(120).describe("z. B. „Mathe-Hausaufgabe abgeben“"),
      day: isoDay,
      time: hhmm,
      note: z.string().trim().max(300).optional(),
    }),
    annotations: CREATES,
    async run({ title, day, time, note }) {
      const dueAt = zonedToEpoch(day, time, tz());
      if (dueAt < Date.now() - 60_000) throw new Error(`${day} ${time} liegt in der Vergangenheit – bitte einen späteren Zeitpunkt wählen.`);
      const id = createReminder(db(), { title, note: note ?? null, dueAt });
      return { id, title, due: `${day} ${time}` };
    },
  }),
  defineTool({
    name: "complete_reminder",
    description: "Erinnerung als erledigt markieren (verschwindet von „Heute“). Idempotent.",
    input: z.object({ reminder_id: z.number().int().positive() }),
    annotations: SETS,
    async run({ reminder_id }) {
      const exists = db().prepare("SELECT 1 FROM reminders WHERE id = ?").get(reminder_id);
      if (!exists) throw new Error(`Keine Erinnerung mit ID ${reminder_id} – list_reminders zeigt die gültigen IDs.`);
      completeReminder(db(), reminder_id);
      return { id: reminder_id, status: "erledigt" };
    },
  }),

  // ─── Karteikarten ────────────────────────────────────────────────────
  defineTool({
    name: "list_flashcard_decks",
    description: "Karteikarten-Stapel mit Kartenzahl und heute fälligen Karten (inkl. Tageslimit für neue Karten).",
    input: z.object({}),
    annotations: READS,
    async run() {
      return cardsDue();
    },
  }),
  defineTool({
    name: "add_flashcards",
    description:
      "Karteikarten zu einem bestehenden Stapel (deck_id) hinzufügen oder einen neuen Stapel anlegen (deck_title). Vorderseite = Frage, Rückseite = knappe Antwort. Neue Karten werden per FSRS geplant.",
    input: z
      .object({
        deck_id: z.number().int().positive().optional(),
        deck_title: z.string().trim().min(1).max(120).optional().describe("Titel für einen neuen Stapel"),
        subject: z.string().trim().max(60).optional().describe("Fach des neuen Stapels, z. B. „Biologie“"),
        cards: z
          .array(z.object({ front: z.string().trim().min(1).max(1000), back: z.string().trim().min(1).max(2000), section: z.string().trim().max(120).optional() }))
          .min(1)
          .max(100),
      })
      .refine((v) => Boolean(v.deck_id) !== Boolean(v.deck_title), "Entweder deck_id (bestehender Stapel) oder deck_title (neuer Stapel) angeben"),
    annotations: CREATES,
    async run({ deck_id, deck_title, subject, cards }) {
      let deckId = deck_id;
      if (deckId) {
        if (!db().prepare("SELECT 1 FROM flashcard_decks WHERE id = ?").get(deckId)) throw new Error(`Kein Stapel mit ID ${deckId} – list_flashcard_decks zeigt die gültigen IDs.`);
      } else {
        deckId = createDeck(db(), { title: deck_title!, subject: subject ?? null });
      }
      const added = addCards(db(), deckId, cards);
      return { deck_id: deckId, added };
    },
  }),

  // ─── Noten ───────────────────────────────────────────────────────────
  defineTool({
    name: "get_fhr",
    description:
      "Fachhochschulreife (schulischer Teil, § 32 GOSTV Brandenburg, Abgang nach zwei Halbjahren): angerechnete Kurse, Regeln mit Ampel " +
      "(LK ≥ 40 doppelt, 9 Kurse ≥ 5 davon 2 LK, 15 Kurse ohne 0 Punkte, Pflichtbereiche, ≥ 95 Punkte), Gesamtpunkte, geschätzte Note und Hebel. " +
      "Mit `assume` lassen sich Halbjahrespunkte durchspielen (Was-wäre-wenn), ohne etwas zu speichern.",
    input: z.object({
      assume: z
        .array(z.object({ course_id: z.number().int().positive(), semester: z.enum(SEMESTERS), points: z.number().int().min(0).max(15) }))
        .optional()
        .describe("Angenommene Halbjahrespunkte, z. B. [{course_id: 5, semester: 'Q2', points: 6}]"),
    }),
    annotations: READS,
    async run({ assume }) {
      const a: Assume = Object.fromEntries((assume ?? []).map((x) => [assumeKey(x.course_id, x.semester), x.points]));
      const s = getFhr(db(), a);
      return {
        semesters: s.semesters,
        level: s.level,
        total: s.total,
        lk_points_doubled: s.lkPoints,
        note_estimate: s.note,
        estimated: s.estimated,
        assumed: s.assumed,
        checks: s.checks.map((c) => ({ rule: c.label, ok: c.ok, tight: c.tight, detail: c.detail })),
        courses: s.results.map((r) => ({
          course_id: r.courseId,
          course: r.subject,
          lk: r.lk,
          area: r.area,
          countable: r.countable,
          semester: r.semester,
          points: r.points,
          source: r.source,
          counted: r.selected,
        })),
        levers: s.levers.map((l) => l.text),
        url: "/noten/fhr",
      };
    },
  }),
  defineTool({
    name: "set_course_area",
    description:
      "FHR-Fachbereich eines Kurses festlegen (de, ma, fs = Fremdsprache, nw = Naturwissenschaft, gw = Gesellschaftswissenschaft, other) " +
      "oder `null` für automatisch; `countable: false`, wenn der Kurs nicht angerechnet werden darf.",
    input: z.object({
      course_id: z.number().int().positive(),
      area: z.enum(AREAS).nullable().optional(),
      countable: z.boolean().optional(),
    }),
    annotations: SETS,
    async run({ course_id, area, countable }) {
      if (area === undefined && countable === undefined) throw new Error("area oder countable angeben.");
      if (!setCourseFhr(db(), course_id, { area, countable })) throw new Error(`Kurs ${course_id} gibt es nicht (get_grades listet die Kurse).`);
      return { course_id, area: area ?? null, countable: countable ?? null, saved: true };
    },
  }),
  defineTool({
    name: "set_semester_points",
    description: "Offizielle Halbjahrespunkte (Zeugnis) für einen Kurs eintragen; sie ersetzen die Rechnung aus Einzelnoten. `points: null` nimmt den Eintrag zurück.",
    input: z.object({
      course_id: z.number().int().positive(),
      semester: z.enum(SEMESTERS),
      points: z.number().int().min(0).max(15).nullable(),
    }),
    annotations: SETS,
    async run({ course_id, semester, points }) {
      if (!listGradeCourses(db()).some((c) => c.id === course_id)) throw new Error(`Kurs ${course_id} gibt es nicht (get_grades listet die Kurse).`);
      setOverride(db(), course_id, semester, points);
      return { course_id, semester, points, saved: true };
    },
  }),
  defineTool({
    name: "get_grades",
    description: "Kurse der Qualifikationsphase mit Halbjahrespunkten (Q1–Q4), Zielpunkten und Abitur-Hochrechnung (Block I/II, Durchschnittsnote).",
    input: z.object({}),
    annotations: READS,
    async run() {
      const courses = listGradeCourses(db());
      const p = projection(courses);
      return {
        current_semester: getSettings(db()).gradeSemester,
        courses: courses.map((c) => ({
          id: c.id,
          course: `${c.subject} (${c.kind})`,
          target: c.target,
          semesters: Object.fromEntries(SEMESTERS.map((s) => [s, semesterPoints(c, s)?.points ?? null])),
          grades: c.grades.map((g) => ({ semester: g.semester, kind: g.kind, points: g.points, label: g.label, day: g.day })),
        })),
        projection: { block_i: p.blockI, block_ii: p.blockII, total: p.total, abi_note: p.note, estimated: p.estimated, under_5: p.under5 },
      };
    },
  }),
  defineTool({
    name: "add_grade",
    description: "Note (0–15 Punkte) in einem Kurs eintragen. Kurs per course_id oder Fachname (z. B. „Mathe“, „Informatik LK“). Halbjahr standardmäßig das aktuelle.",
    input: z
      .object({
        course_id: z.number().int().positive().optional(),
        course: z.string().trim().min(2).max(60).optional(),
        points: z.number().int().min(0).max(15),
        kind: z.enum(GRADE_KINDS).default("klausur"),
        semester: z.enum(SEMESTERS).optional(),
        label: z.string().trim().max(80).optional().describe("z. B. „Klausur Analysis“"),
        day: isoDay.optional(),
      })
      .refine((v) => v.course_id || v.course, "course_id oder course angeben"),
    annotations: CREATES,
    async run({ course_id, course, points, kind, semester, label, day }) {
      const courses = listGradeCourses(db());
      let target = course_id ? courses.find((c) => c.id === course_id) : undefined;
      if (!target && course) {
        const q = course.toLowerCase();
        const kindHint = q.match(/\b(lk|gk)\b/)?.[1]?.toUpperCase();
        const matches = courses.filter((c) => {
          const s = c.subject.toLowerCase();
          return (s.startsWith(q.replace(/\b(lk|gk)\b/, "").trim().slice(0, 4)) || q.startsWith(s.slice(0, 4))) && (!kindHint || c.kind === kindHint);
        });
        if (matches.length > 1) throw new Error(`„${course}“ ist mehrdeutig: ${matches.map((c) => `${c.subject} ${c.kind} (id ${c.id})`).join(", ")} – bitte course_id angeben.`);
        target = matches[0];
      }
      if (!target) throw new Error(`Kurs nicht gefunden – get_grades zeigt alle Kurse mit ID.`);
      const s = semester ?? getSettings(db()).gradeSemester;
      const id = addGrade(db(), { courseId: target.id, semester: s, kind, points, label: label ?? null, day: day ?? todayStr() });
      const after = listGradeCourses(db()).find((c) => c.id === target.id)!;
      return { id, course: `${target.subject} (${target.kind})`, semester: s, semester_points_now: semesterPoints(after, s)?.points ?? null };
    },
  }),

  // ─── Lernen ──────────────────────────────────────────────────────────
  defineTool({
    name: "list_study_sessions",
    description: "Lerneinheiten aus den KI-Lernplänen für heute (inkl. liegengebliebener der letzten Tage) mit Thema, Aufgaben und Minuten.",
    input: z.object({}),
    annotations: READS,
    async run() {
      return todaysSessions(db(), todayStr()).map((s) => ({ id: s.id, plan: s.planTitle, day: s.day, topic: s.topic, tasks: s.tasks, minutes: s.minutes, done: s.done, overdue: s.overdue }));
    },
  }),
  defineTool({
    name: "set_study_session_done",
    description: "Lerneinheit als erledigt (done=true) oder wieder offen (done=false) markieren. Idempotent.",
    input: z.object({ session_id: z.number().int().positive(), done: z.boolean().default(true) }),
    annotations: SETS,
    async run({ session_id, done }) {
      const row = db().prepare("SELECT done FROM study_sessions WHERE id = ?").get(session_id) as { done: number } | undefined;
      if (!row) throw new Error(`Keine Lerneinheit mit ID ${session_id} – list_study_sessions zeigt die gültigen IDs.`);
      if (Boolean(row.done) !== done) toggleSession(db(), session_id);
      return { id: session_id, done };
    },
  }),

  // ─── Gesundheit ──────────────────────────────────────────────────────
  defineTool({
    name: "get_health",
    description: `Gesundheitswerte der letzten Tage (${METRIC_KEYS.map((k) => `${k} = ${METRICS[k].label}`).join(", ")}); fehlende Tage sind null.`,
    input: z.object({ days: z.number().int().min(1).max(90).default(7) }),
    annotations: READS,
    async run({ days }) {
      const range = lastDays(todayStr(), days);
      const series = healthSeries(db(), range);
      return range.map((day, i) => ({ day, ...Object.fromEntries(METRIC_KEYS.map((k) => [k, series[k][i]])) }));
    },
  }),
  // ─── Lesen ───────────────────────────────────────────────────────────
  defineTool({
    name: "get_reading",
    description:
      "Lesen (EPUB-Bibliothek): heute gelesene Minuten gegen das Tagesziel, Serie in Tagen, letzte 7 Tage und das zuletzt gelesene Buch " +
      "mit Fortschritt. `url` öffnet das Buch an der letzten Stelle (relativ zu LifeOS).",
    input: z.object({}),
    annotations: READS,
    async run() {
      const s = readingStats(db(), todayStr());
      return {
        today_minutes: s.todayMinutes,
        goal_minutes: s.goalMinutes,
        goal_reached: s.done,
        streak_days: s.streak,
        week: s.week,
        last_book: s.last ? { title: s.last.title, author: s.last.author, percent: Math.round(s.last.percent), url: `/lesen/${s.last.id}` } : null,
      };
    },
  }),
  defineTool({
    name: "log_health",
    description: "Gesundheitswerte für einen Tag eintragen oder überschreiben (z. B. Stimmung 1–5, Schlaf in Stunden). Nur angegebene Werte werden geändert.",
    input: z.object({
      day: isoDay.optional().describe("Standard heute"),
      steps: z.number().int().min(0).optional(),
      sleep: z.number().min(0).max(24).optional().describe("Stunden, z. B. 7.5"),
      workout: z.number().min(0).optional().describe("Minuten"),
      energy: z.number().min(0).optional().describe("Aktivkalorien kcal"),
      heart: z.number().min(0).optional().describe("Ruhepuls bpm"),
      mood: z.number().int().min(1).max(5).optional(),
    }),
    annotations: SETS,
    async run({ day, ...values }) {
      const v = Object.fromEntries(Object.entries(values).filter(([, x]) => x !== undefined)) as HealthValues;
      if (!Object.keys(v).length) throw new Error("Mindestens einen Wert angeben (steps, sleep, workout, energy, heart, mood).");
      const d = day ?? todayStr();
      return { day: d, saved: upsertHealth(db(), d, v, "manual") };
    },
  }),

  // ─── Neustart (Tage-Zähler) ──────────────────────────────────────────
  // Bewusst nicht in get_overview: nur auf ausdrückliche Frage. Kein Zurücksetzen per MCP (nur in der App).
  defineTool({
    name: "get_restart",
    description:
      "Neustart-Zähler (persönliches Vorhaben von Luis): aktueller Tag N, nächster Meilenstein, frei gewordenes Geld, längste Serie, " +
      "Verlangen-Einträge der letzten 7 Tage und die letzten Einträge. Nur aufrufen, wenn Luis danach fragt; vertraulich behandeln.",
    input: z.object({}),
    annotations: READS,
    async run() {
      const day = todayStr();
      const s = restartSummary(db(), day);
      if (!s.run) return { set_up: false, hint: "Noch kein Startdatum – in LifeOS unter Leben → Neustart festlegen." };
      return {
        set_up: true,
        start_day: s.run.startDay,
        day: s.day,
        starts_in_days: s.startsIn,
        milestone_today: s.milestoneToday,
        next_milestone: s.nextMilestone,
        days_to_next: s.daysToNext,
        saved_eur: s.savedCents / 100,
        total_saved_eur: s.totalSavedCents / 100,
        longest_days: s.longestDays,
        attempts: s.attempts,
        cravings_7d: s.cravings7,
        avg_intensity_7d: s.avgIntensity7,
        recent: listEvents(db(), addDays(day, -14), 10).map((e) => ({ day: e.day, kind: e.kind, intensity: e.intensity, note: e.note })),
      };
    },
  }),
  defineTool({
    name: "log_restart_event",
    description:
      "Eintrag zum Neustart-Zähler: `craving` (Verlangen, Stärke 1–10), `sos` (akuter Moment), `checkin` (Abend-Check-in) oder `note`. " +
      "Setzt den Zähler nie zurück.",
    input: z.object({
      kind: z.enum(EVENT_KINDS),
      intensity: z.number().int().min(1).max(10).optional().describe("Stärke 1–10"),
      note: z.string().max(500).optional(),
    }),
    annotations: CREATES,
    async run({ kind, intensity, note }) {
      const e = logRestartEvent(db(), { kind, intensity: intensity ?? null, note: note ?? null, day: todayStr() });
      if (!e) throw new Error("Noch kein Startdatum – erst in LifeOS unter Leben → Neustart festlegen.");
      return { id: e.id, day: e.day, kind: e.kind };
    },
  }),

  // ─── Geld ────────────────────────────────────────────────────────────
  defineTool({
    name: "get_money",
    description: "Geld: Kontostand, davon frei (nicht für Ziele zurückgelegt), Einnahmen/Ausgaben im Monat, Sparziele mit Fortschritt und nötiger Monatsrate, letzte Einträge. Beträge in Euro.",
    input: z.object({}),
    annotations: READS,
    async run() {
      const m = moneySummary(db(), todayStr());
      const eur = (c: number | null) => (c === null ? null : c / 100);
      return {
        balance_eur: eur(m.balanceCents),
        free_eur: eur(m.freeCents),
        month_in_eur: eur(m.monthInCents),
        month_out_eur: eur(m.monthOutCents),
        goals: m.goals.map((g) => ({
          id: g.id,
          goal: `${g.emoji} ${g.title}`,
          target_eur: eur(g.targetCents),
          saved_eur: eur(g.savedCents),
          due: g.dueDay,
          days_left: g.daysLeft,
          per_month_eur: eur(g.monthlyCents),
        })),
        recent: m.recent.slice(0, 10).map((e) => ({ day: e.day, kind: e.kind, eur: eur(e.cents), goal: e.goal, note: e.note })),
      };
    },
  }),
  defineTool({
    name: "log_money",
    description:
      "Geld eintragen: `in` (Einnahme), `out` (Ausgabe), `balance` (Kontostand abgleichen – setzt den Stand neu) oder `save` (für ein Sparziel zurücklegen, braucht goal_id). Betrag in Euro.",
    input: z.object({
      kind: z.enum(MONEY_KINDS),
      eur: z.number().min(-100000).max(100000),
      goal_id: z.number().int().positive().optional(),
      note: z.string().max(200).optional(),
      day: isoDay.optional().describe("Standard heute"),
    }),
    annotations: CREATES,
    async run({ kind, eur, goal_id, note, day }) {
      const id = logMoney(db(), { kind, cents: Math.round(eur * 100), goalId: goal_id ?? null, note: note ?? null, day: day ?? todayStr() });
      return { id, saved: true };
    },
  }),
  defineTool({
    name: "create_savings_goal",
    description: "Sparziel anlegen, z. B. eine Reise: Name, Zielbetrag in Euro, optional Termin (YYYY-MM-DD) und Emoji.",
    input: z.object({
      title: z.string().min(1).max(60),
      target_eur: z.number().positive().max(1000000),
      due: isoDay.optional(),
      emoji: z.string().max(8).optional(),
    }),
    annotations: CREATES,
    async run({ title, target_eur, due, emoji }) {
      return { id: createGoal(db(), { title, targetCents: Math.round(target_eur * 100), dueDay: due ?? null, emoji }) };
    },
  }),

  // ─── Praktikum & Todos ───────────────────────────────────────────────
  defineTool({
    name: "list_applications",
    description:
      "Praktikums-Bewerbungen (bezahltes Praktikumsjahr nach Q2) mit Status (idee → beworben → gespraech → zusage | absage), nächstem Schritt, " +
      "Schulamt-Anerkennung (offen/angefragt/anerkannt) und Zeitplan-Meilensteinen.",
    input: z.object({}),
    annotations: READS,
    async run() {
      const apps = listApplications(db());
      const s = careerSummary(apps, todayStr());
      return {
        counts: s.counts,
        next_milestone: s.nextMilestone,
        offer_recognized_by_schulamt: s.offerRecognized,
        applications: apps.map((a) => ({ id: a.id, company: a.company, role: a.role, status: a.status, next_step: a.nextStep, next_day: a.nextDay, schulamt: a.schulamt, url: a.url })),
      };
    },
  }),
  defineTool({
    name: "add_application",
    description: "Firma für das Praktikum eintragen (Status Standard `idee`).",
    input: z.object({
      company: z.string().min(1).max(80),
      role: z.string().max(80).optional(),
      status: z.enum(APP_STATUSES).optional(),
      next_step: z.string().max(120).optional(),
      next_day: isoDay.optional(),
      url: z.string().url().optional(),
      note: z.string().max(500).optional(),
    }),
    annotations: CREATES,
    async run(a) {
      return {
        id: addApplication(db(), { company: a.company, role: a.role, status: a.status, nextStep: a.next_step, nextDay: a.next_day, url: a.url, note: a.note }),
      };
    },
  }),
  defineTool({
    name: "update_application",
    description: "Bewerbung ändern: Status, nächster Schritt mit Datum, Schulamt-Anerkennung oder Notiz. Nur angegebene Felder ändern sich.",
    input: z.object({
      id: z.number().int().positive(),
      status: z.enum(APP_STATUSES).optional(),
      next_step: z.string().max(120).optional(),
      next_day: isoDay.optional(),
      schulamt: z.enum(SCHULAMT).optional(),
      note: z.string().max(500).optional(),
    }),
    annotations: SETS,
    async run({ id, status, next_step, next_day, schulamt, note }) {
      if (!updateApplication(db(), id, { status, nextStep: next_step, nextDay: next_day, schulamt, note })) throw new Error(`Bewerbung ${id} gibt es nicht.`);
      return { id, saved: true };
    },
  }),
  defineTool({
    name: "list_todos",
    description: "Projekt-Todos (tiluvo, webwerk, praktikum, leben): offene nach Termin, dazu die in den letzten 14 Tagen erledigten.",
    input: z.object({ project: z.enum(PROJECTS).optional() }),
    annotations: READS,
    async run({ project }) {
      return listTodos(db(), project).map((t) => ({ id: t.id, project: t.project, title: t.title, due: t.dueDay, done: t.doneAt !== null }));
    },
  }),
  defineTool({
    name: "add_todo",
    description: "Todo zu einem Projekt anlegen (tiluvo, webwerk, praktikum, leben), optional mit Fälligkeit.",
    input: z.object({ project: z.enum(PROJECTS), title: z.string().min(1).max(160), due: isoDay.optional() }),
    annotations: CREATES,
    async run({ project, title, due }) {
      return { id: addTodo(db(), { project, title, dueDay: due ?? null }) };
    },
  }),
  defineTool({
    name: "set_todo_done",
    description: "Todo abhaken oder wieder öffnen.",
    input: z.object({ id: z.number().int().positive(), done: z.boolean().default(true) }),
    annotations: SETS,
    async run({ id, done }) {
      if (!setTodoDone(db(), id, done)) throw new Error(`Todo ${id} gibt es nicht (list_todos).`);
      return { id, done };
    },
  }),

  // ─── Homeserver ──────────────────────────────────────────────────────
  defineTool({
    name: "get_homeserver_status",
    description:
      "Pi-hole (Werbeblocker an/aus, geblockte Anfragen heute, Top-geblockte Domains) und Nextcloud (belegter/freier Speicher, zuletzt geänderte Dateien). Nur lesen – Steuern geht in LifeOS unter /server.",
    input: z.object({}),
    annotations: READS,
    async run() {
      const [p, c] = await Promise.all([resolve(pihole, undefined), resolve(nextcloud, undefined)]);
      return {
        pihole:
          p.status === "ok"
            ? { blocking: p.data.blocking, today: p.data.summary, top_blocked: p.data.topBlocked.slice(0, 5) }
            : { status: p.status, message: p.status === "error" ? p.message : p.hint },
        nextcloud:
          c.status === "ok"
            ? {
                version: c.data.status.version,
                used_bytes: c.data.quota.usedBytes,
                free_bytes: c.data.info?.freeBytes ?? null,
                recent_files: c.data.recent.slice(0, 5).map(({ name, path, modifiedAt }) => ({ name, path, modified: modifiedAt })),
              }
            : { status: c.status, message: c.status === "error" ? c.message : c.hint },
      };
    },
  }),

  // ─── Webwerk Cockpit ─────────────────────────────────────────────────
  defineTool({
    name: "get_webwerk",
    description:
      "Webwerk Barnim (Luis' Webdesign-Firma) aus dem Cockpit: wie viel heute zu tun ist, neue Kundenanfragen, nächste Termine, überfällige Rechnungen, Umsatz und offene Beträge im Monat, Websites online. Nur lesen – Bearbeiten geht im Cockpit (Links in href).",
    input: z.object({}),
    annotations: READS,
    async run() {
      const r = await resolve(webwerk, undefined);
      if (r.status !== "ok") return { status: r.status, message: r.status === "error" ? r.message : r.hint };
      // generatedAt ist die Uhrzeit im Cockpit; zählt hier nur, wann LifeOS zuletzt abgefragt hat
      const data: Partial<typeof r.data> = { ...r.data };
      delete data.generatedAt;
      return { ...data, fetched_at: new Date(r.fetchedAt).toISOString(), stale: r.stale };
    },
  }),
];
