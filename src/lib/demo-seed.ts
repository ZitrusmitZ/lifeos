import type { DB } from "./db";
import { addCards, createDeck, reviewCard } from "./flashcards";
import { weekStart } from "./habits";
import { upsertHealth } from "./health";
import { createGoal, logMoney } from "./money";
import { addApplication } from "./career";
import { addTodo } from "./todos";
import { addDays, lastDays, today } from "./time";

/** Deterministischer Zufall, damit Screenshots reproduzierbar bleiben. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const DEMO_MATERIAL = `# Sortieralgorithmen
Sortierverfahren ordnen die Elemente einer Liste nach einem Schlüssel.

## Bubblesort
Benachbarte Elemente werden verglichen und getauscht, bis keine Vertauschung mehr nötig ist. Laufzeit O(n²).

## Selectionsort
Das kleinste Element des unsortierten Rests wird gesucht und nach vorne getauscht. Laufzeit immer O(n²).

## Quicksort
Ein Pivot-Element teilt die Liste in kleinere und größere Elemente, die rekursiv sortiert werden. Im Mittel O(n log n), im schlechtesten Fall O(n²).

## Mergesort
Die Liste wird halbiert, beide Hälften rekursiv sortiert und anschließend zusammengeführt. Laufzeit O(n log n), stabil.

## Stabilität
Ein Verfahren ist stabil, wenn gleiche Schlüssel ihre ursprüngliche Reihenfolge behalten.`;

const DEMO_CARDS = [
  { front: "Laufzeit von Bubblesort im schlechtesten Fall?", back: "O(n²)" },
  { front: "Wie teilt Quicksort die Liste auf?", back: "Über ein Pivot-Element in kleinere und größere Elemente" },
  { front: "Was bedeutet „stabil“ bei Sortierverfahren?", back: "Gleiche Schlüssel behalten ihre ursprüngliche Reihenfolge" },
  { front: "Welches Verfahren ist immer O(n log n) und stabil?", back: "Mergesort" },
  { front: "Was macht Selectionsort in jedem Schritt?", back: "Das kleinste Element des unsortierten Rests suchen und nach vorne tauschen" },
  { front: "Laufzeit von Quicksort im Mittel?", back: "O(n log n)" },
];

const DEMO_VOCAB = [
  { front: "to deteriorate", back: "sich verschlechtern" },
  { front: "ambiguous", back: "mehrdeutig" },
  { front: "to undermine", back: "untergraben" },
  { front: "inevitable", back: "unvermeidlich" },
];

/** Lernplan für die Demo: Informatik-Klausur in 9 Tagen, vorgestern erledigt, gestern liegengeblieben. */
function seedStudy(db: DB, day: string): void {
  db.exec("DELETE FROM focus_sessions; DELETE FROM flashcard_decks; DELETE FROM study_sessions; DELETE FROM study_plans; DELETE FROM study_materials;");
  const now = Date.now();
  const material = Number(
    db
      .prepare("INSERT INTO study_materials (title, subject, content, created_at) VALUES (?, ?, ?, ?)")
      .run("Sortieralgorithmen", "Informatik", DEMO_MATERIAL, now).lastInsertRowid,
  );
  const plan = Number(
    db
      .prepare("INSERT INTO study_plans (title, subject, exam_day, minutes_per_day, material_ids, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("Informatik", "LK", addDays(day, 9), 45, JSON.stringify([material]), now).lastInsertRowid,
  );
  const topics: [string, string[]][] = [
    ["Überblick: Sortierverfahren", ["Zusammenfassung lesen", "Begriffe Stabilität und Laufzeit klären"]],
    ["Bubblesort und Selectionsort", ["Beide von Hand an einer Liste mit 6 Zahlen durchspielen"]],
    ["Quicksort", ["Pivot-Wahl verstehen", "Rekursion an einem Beispiel aufschreiben"]],
    ["Mergesort", ["Teilen und Zusammenführen skizzieren", "Laufzeit begründen"]],
    ["Wiederholung: Laufzeiten vergleichen", ["Tabelle best/average/worst case ausfüllen", "Karteikarten durchgehen"]],
    ["Übungsaufgaben", ["Zwei alte Klausuraufgaben lösen"]],
    ["Stabilität und Vergleich", ["Beispiele für stabile und instabile Verfahren finden"]],
    ["Generalprobe", ["Probeklausur unter Zeitdruck", "Fehler nacharbeiten"]],
  ];
  const insert = db.prepare("INSERT INTO study_sessions (plan_id, day, topic, tasks, minutes, done) VALUES (?, ?, ?, ?, ?, ?)");
  topics.forEach(([topic, tasks], i) => insert.run(plan, addDays(day, i - 2), topic, JSON.stringify(tasks), i === 7 ? 60 : 45, i === 0 ? 1 : 0));
  const deck = createDeck(db, { title: "Sortieralgorithmen", subject: "Informatik", materialId: material }, now);
  addCards(db, deck, DEMO_CARDS, now);
  // ein Teil schon gelernt: zwei fällig, zwei erst in ein paar Tagen
  const ids = (db.prepare("SELECT id FROM flashcards WHERE deck_id = ? ORDER BY id").all(deck) as { id: number }[]).map((r) => r.id);
  for (const [i, cardId] of ids.slice(0, 4).entries()) reviewCard(db, cardId, 4, now - (i < 2 ? 12 : 1) * 86_400_000);
  // gemessene Lernzeit für „Plan gegen Ist“: heute früh schon zwei Fokus-Sitzungen
  const focus = db.prepare("INSERT INTO focus_sessions (subject, kind, started_at, ended_at, minutes) VALUES (?, ?, ?, ?, ?)");
  focus.run("Informatik", "pomodoro", now - 3 * 3600_000, now - 3 * 3600_000 + 55 * 60_000, 50);
  focus.run("Englisch", "frei", now - 90 * 60_000, now - 70 * 60_000, 20);
  const vocab = createDeck(db, { title: "Englisch Vokabeln", subject: "Englisch" }, now);
  addCards(db, vocab, DEMO_VOCAB, now);
}

/** Noten: Q1 abgeschlossen (Zeugnis), Q2 läuft – Mathe-LK mit Ziel 12. */
function seedGrades(db: DB, day: string): void {
  db.exec("DELETE FROM grade_courses;");
  const courses: [string, "LK" | "GK" | "SK", number | null, number | null, number, [string, number][]][] = [
    // Fach, Kursart, Prüfungsfach, Ziel, Q1-Zeugnis, Noten in Q2
    ["Mathematik", "LK", 1, 12, 11, [["klausur", 10], ["muendlich", 13]]],
    ["Informatik", "LK", 2, 14, 14, [["klausur", 14], ["muendlich", 15], ["sonstig", 13]]],
    ["Deutsch", "GK", 3, null, 9, [["muendlich", 10]]],
    ["Englisch", "GK", 4, null, 10, [["klausur", 11]]],
    ["Geschichte", "GK", 5, null, 8, [["muendlich", 9]]],
    ["Physik", "GK", null, null, 7, [["klausur", 6], ["muendlich", 8]]],
    ["Politische Bildung", "GK", null, null, 6, [["klausur", 4], ["muendlich", 5]]],
    ["Seminarkurs", "SK", null, null, 12, []],
  ];
  courses.forEach(([subject, kind, slot, target, q1, q2], pos) => {
    const id = Number(
      db
        .prepare("INSERT INTO grade_courses (subject, kind, exam_slot, target, position, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(subject, kind, slot, target, pos, Date.now()).lastInsertRowid,
    );
    db.prepare("INSERT INTO grade_overrides (course_id, semester, points) VALUES (?, 'Q1', ?)").run(id, q1);
    q2.forEach(([kindOf, points], i) =>
      db
        .prepare("INSERT INTO grades (course_id, semester, kind, points, label, day, created_at) VALUES (?, 'Q2', ?, ?, ?, ?, ?)")
        .run(id, kindOf, points, kindOf === "klausur" ? "1. Klausur" : null, addDays(day, -20 + i * 6), Date.now()),
    );
  });
  db.prepare("INSERT INTO settings (key, value) VALUES ('gradeSemester', '\"Q2\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
}

/** Drive aufräumen: ein abgeschlossener Lauf mit offenen Fragen und Dateien im Papierkorb. */
function seedDrive(db: DB): void {
  db.exec("DELETE FROM drive_items; DELETE FROM drive_runs;");
  const now = Date.now();
  const DAY = 86_400_000;
  const insert = db.prepare(
    `INSERT INTO drive_items (account, id, name, mime, path, size, modified_at, viewed_at, url, verdict, confidence, reason, source, status, processed_at)
     VALUES ('luis@example.com', ?, ?, ?, ?, ?, ?, NULL, 'https://drive.google.com', ?, ?, ?, ?, ?, ?)`,
  );
  const rows: [string, string, string, string, number | null, number, string, number | null, string, string, string][] = [
    ["d1", "Referat Notizen alt.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Schule/10. Klasse", 48_000, 620, "unklar", 0.55, "Alte Schulnotizen, evtl. noch nützlich", "ki", "offen"],
    ["d2", "IMG_20240713_181502.jpg", "image/jpeg", "", 3_400_000, 450, "unklar", 0.92, "Foto – am Namen nicht beurteilbar", "ki", "offen"],
    ["d3", "Kopie von Stundenplan.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "", 12_000, 800, "unklar", 0.7, "Veralteter Stundenplan?", "ki", "offen"],
    ["d4", "export (3).csv", "text/csv", "Downloads", 2_100, 300, "unklar", 0.8, "Temporärer Export", "ki", "offen"],
    ["t1", "Präsentation Bio.pdf", "application/pdf", "Schule/Bio", 1_200_000, 500, "unnoetig", null, "Doppelt – Original „Präsentation Bio.pdf“ in „Schule“", "regel", "papierkorb"],
    ["t2", "Unbenanntes Dokument", "application/vnd.google-apps.document", "", null, 700, "unnoetig", null, "Unbenannt und nie bearbeitet", "regel", "papierkorb"],
    ["t3", "test123.txt", "text/plain", "", 0, 900, "unnoetig", null, "Leere Datei (0 Byte)", "regel", "papierkorb"],
    ["t4", "minecraft-installer-1.12.exe", "application/x-msdownload", "Downloads", 2_800_000, 1100, "unnoetig", 0.96, "Alte Installationsdatei", "ki", "papierkorb"],
  ];
  for (const [id, name, mime, path, size, ageDays, verdict, confidence, reason, source, status] of rows) {
    insert.run(id, name, mime, path, size, now - ageDays * DAY, verdict, confidence, reason, source, status, now - 2 * 3600_000);
  }
  const summary = { accounts: 1, scanned: 1243, skipped: 0, relevant: 1231, unklar: 4, trashed: 4, notes: [] };
  db.prepare("INSERT INTO drive_runs (started_at, finished_at, summary) VALUES (?, ?, ?)").run(
    now - 2 * 3600_000 - 240_000,
    now - 2 * 3600_000,
    JSON.stringify(summary),
  );
}

const DEMO_HABITS: { name: string; emoji: string; rate: number; cadence?: "weekly" | "interval"; intervalDays?: number }[] = [
  { name: "Lesen (20 min)", emoji: "📚", rate: 0.75 },
  { name: "Sport", emoji: "🏃", rate: 0.6 },
  { name: "Vokabeln", emoji: "🗣️", rate: 0.8 },
  { name: "Kein Handy nach 22 Uhr", emoji: "🌙", rate: 0.55 },
  { name: "2 Liter Wasser", emoji: "💧", rate: 0.85 },
  { name: "Zimmer aufräumen", emoji: "🧹", rate: 0.85, cadence: "weekly" },
  { name: "Pflanzen gießen", emoji: "🪴", rate: 1, cadence: "interval", intervalDays: 3 },
];

/** Neustart-Demo: ein früherer Anlauf (12 Tage) und der laufende bei Tag 23, mit ein paar Verlangen-Einträgen. */
function seedRestart(db: DB, day: string, rand: () => number): void {
  db.exec("DELETE FROM restart_events; DELETE FROM restart_runs;");
  const now = Date.now();
  const start = addDays(day, -22);
  db.prepare("INSERT INTO restart_runs (start_day, end_day, daily_cents, created_at) VALUES (?, ?, 300, ?)").run(addDays(day, -40), addDays(day, -29), now);
  // zwischen den Anläufen eine kurze Pause, dann der laufende Anlauf
  const id = Number(db.prepare("INSERT INTO restart_runs (start_day, daily_cents, created_at) VALUES (?, 300, ?)").run(start, now).lastInsertRowid);
  const log = db.prepare("INSERT INTO restart_events (run_id, at, day, kind, intensity, note) VALUES (?, ?, ?, ?, ?, ?)");
  for (let i = 0; i <= 22; i++) {
    const d = addDays(start, i);
    // anfangs öfter und stärker, mit der Zeit seltener
    if (rand() < 0.8 - i * 0.025) log.run(id, now - (22 - i) * 86_400_000, d, "craving", Math.max(1, Math.round(8 - i * 0.22 + rand() * 2)), i === 2 ? "Nach dem Training, Langeweile" : null);
    if (i < 22 && rand() < 0.7) log.run(id, now - (22 - i) * 86_400_000 + 3_600_000, d, "checkin", Math.max(1, Math.round(6 - i * 0.2)), null);
  }
}

/** Geld, Bewerbungen und Todos für die Leben-Seiten (erfundene Firmen und Beträge). */
function seedMoneyCareer(db: DB, day: string): void {
  db.exec("DELETE FROM money_entries; DELETE FROM savings_goals; DELETE FROM applications; DELETE FROM todos;");
  const now = Date.now();
  const goal = createGoal(db, { title: "Städtereise", emoji: "✈️", targetCents: 60000, dueDay: addDays(day, 100) }, now);
  createGoal(db, { title: "Laptop", emoji: "💻", targetCents: 90000, dueDay: null }, now);
  logMoney(db, { day: addDays(day, -30), kind: "balance", cents: 28000, note: "Abgleich" }, now);
  logMoney(db, { day: addDays(day, -25), kind: "in", cents: 7500, note: "Taschengeld" }, now);
  logMoney(db, { day: addDays(day, -20), kind: "out", cents: 1299, note: "Abo" }, now);
  logMoney(db, { day: addDays(day, -12), kind: "in", cents: 4000, note: "Website-Auftrag" }, now);
  logMoney(db, { day: addDays(day, -10), kind: "save", cents: 15000, goalId: goal }, now);
  logMoney(db, { day: addDays(day, -3), kind: "out", cents: 2450, note: "Gym" }, now);
  addApplication(db, { company: "Pixelwerk Agentur", role: "Praktikum Webentwicklung", status: "gespraech", nextStep: "Probetag", nextDay: addDays(day, 6), schulamt: "angefragt" }, now);
  addApplication(db, { company: "Nordlicht Software", role: "Praktikum Frontend", status: "beworben", nextStep: "Nachfassen", nextDay: addDays(day, 10) }, now);
  addApplication(db, { company: "Hafen Logistik AG", role: "IT-Praktikum", status: "idee", nextStep: "Ansprechpartner finden" }, now);
  addApplication(db, { company: "Startup Quadrat", status: "absage" }, now);
  addTodo(db, { project: "tiluvo", title: "Gesellschaftsvertrag unterschreiben", dueDay: addDays(day, 5) }, now);
  addTodo(db, { project: "tiluvo", title: "Geschäftskonto vergleichen" }, now);
  addTodo(db, { project: "webwerk", title: "Angebot für Bäckerei schicken", dueDay: addDays(day, 2) }, now);
  addTodo(db, { project: "praktikum", title: "Lebenslauf aktualisieren", dueDay: addDays(day, 14) }, now);
  addTodo(db, { project: "leben", title: "Zahnarzttermin machen" }, now);
}

/** Füllt die Demo-Datenbank mit plausiblen Daten der letzten 120 Tage (nur wenn sie leer ist). */
export function seedDemoData(db: DB, day: string = today()): void {
  const { latest } = db.prepare("SELECT MAX(day) AS latest FROM health").get() as { latest: string | null };
  if (latest === day) return;
  const rand = rng(42);
  const days = lastDays(day, 120);

  db.exec("BEGIN");
  try {
    // Demo-Daten sind immer relativ zu heute; veraltete Demo-Daten werden komplett neu erzeugt.
    db.exec("DELETE FROM habit_checks; DELETE FROM habits; DELETE FROM health;");
    DEMO_HABITS.forEach((h, pos) => {
      const res = db
        .prepare("INSERT INTO habits (name, emoji, cadence, interval_days, position, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(h.name, h.emoji, h.cadence ?? "daily", h.intervalDays ?? null, pos, Date.now());
      const id = Number(res.lastInsertRowid);
      const insert = db.prepare("INSERT INTO habit_checks (habit_id, day) VALUES (?, ?)");
      if (h.cadence === "weekly") {
        // samstags aufgeräumt, die laufende Woche ist noch offen
        for (const d of days) if (new Date(`${d}T12:00:00Z`).getUTCDay() === 6 && d < weekStart(day) && rand() < h.rate) insert.run(id, d);
        return;
      }
      if (h.cadence === "interval") {
        // alle 3 Tage gegossen, das letzte Mal vor 2 Tagen → morgen wieder fällig
        for (let d = addDays(day, -2); d >= days[0]; d = addDays(d, -(h.intervalDays ?? 3))) insert.run(id, d);
        return;
      }
      for (const d of days) {
        if (d === day && pos > 1) continue; // ein paar Habits sind heute noch offen
        if (rand() < h.rate) insert.run(id, d);
      }
    });

    seedStudy(db, day);
    seedGrades(db, day);
    seedDrive(db);
    seedRestart(db, day, rand);
    seedMoneyCareer(db, day);

    for (const d of days.slice(-60)) {
      if (d === day) {
        upsertHealth(db, d, { steps: 5230, sleep: 7.4, heart: 58, mood: 4 }, "demo");
        continue;
      }
      const weekend = [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
      upsertHealth(
        db,
        d,
        {
          steps: Math.round(5500 + rand() * 7000 + (weekend ? 1500 : 0)),
          sleep: Math.round((6.2 + rand() * 2.4 + (weekend ? 0.8 : 0)) * 10) / 10,
          workout: rand() < 0.55 ? Math.round(20 + rand() * 60) : 0,
          energy: Math.round(300 + rand() * 450),
          heart: Math.round(55 + rand() * 8),
          mood: Math.min(5, Math.max(2, Math.round(3 + rand() * 2.2))),
        },
        "demo",
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
