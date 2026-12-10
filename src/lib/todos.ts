import type { DB } from "./db";

/** Zeilen als einfache Objekte (wie plainRows in db.ts, ohne die Datenbank-Bibliothek in den Browser zu ziehen) */
const plain = <T,>(rows: unknown[]): T[] => rows.map((r) => ({ ...(r as object) }) as T);

/** Kleine Projekt-Todos (keine Gewohnheiten): Tiluvo, Webwerk, Praktikum und Leben. */

export const PROJECTS = ["tiluvo", "webwerk", "praktikum", "leben"] as const;
export type Project = (typeof PROJECTS)[number];
export const PROJECT_LABEL: Record<Project, string> = { tiluvo: "Tiluvo", webwerk: "Webwerk", praktikum: "Praktikum", leben: "Leben" };

export type Todo = { id: number; project: Project; title: string; dueDay: string | null; doneAt: number | null };

const COLS = "id, project, title, due_day AS dueDay, done_at AS doneAt";

/** Offene zuerst (nach Termin), dann die zuletzt erledigten der letzten 14 Tage. */
export function listTodos(db: DB, project?: Project, now = Date.now()): Todo[] {
  const since = now - 14 * 86_400_000;
  const where = project ? "AND project = ?" : "";
  const args = project ? [since, project] : [since];
  return plain<Todo>(
    db
      .prepare(
        `SELECT ${COLS} FROM todos WHERE (done_at IS NULL OR done_at >= ?) ${where} ORDER BY done_at IS NOT NULL, COALESCE(due_day, '9999'), id`,
      )
      .all(...args),
  );
}

export function addTodo(db: DB, t: { project: Project; title: string; dueDay?: string | null }, now = Date.now()): number {
  return Number(
    db
      .prepare("INSERT INTO todos (project, title, due_day, created_at) VALUES (?, ?, ?, ?)")
      .run(t.project, t.title.trim().slice(0, 160), t.dueDay ?? null, now).lastInsertRowid,
  );
}

export function setTodoDone(db: DB, id: number, done: boolean, now = Date.now()): boolean {
  return Number(db.prepare("UPDATE todos SET done_at = ? WHERE id = ?").run(done ? now : null, id).changes) === 1;
}

export function deleteTodo(db: DB, id: number): void {
  db.prepare("DELETE FROM todos WHERE id = ?").run(id);
}

export function openTodoCounts(db: DB): Record<Project, number> {
  const rows = db.prepare("SELECT project, COUNT(*) AS n FROM todos WHERE done_at IS NULL GROUP BY project").all() as { project: Project; n: number }[];
  return Object.fromEntries(PROJECTS.map((p) => [p, rows.find((r) => r.project === p)?.n ?? 0])) as Record<Project, number>;
}
