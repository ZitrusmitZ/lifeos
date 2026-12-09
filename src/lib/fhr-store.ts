import type { DB } from "./db";
import { AREAS, fhrSemesters, fhrStatus, type Area, type Assume, type FhrCourse, type FhrStatus } from "./fhr";
import { listGradeCourses } from "./grades";
import { getSettings } from "./settings";

/** Kurse mit Fachbereich und Anrechenbarkeit für die FHR-Rechnung. */
export function listFhrCourses(db: DB): FhrCourse[] {
  const meta = new Map(
    (db.prepare("SELECT id, area, fhr_countable FROM grade_courses").all() as { id: number; area: string | null; fhr_countable: number }[]).map((r) => [
      r.id,
      { area: (AREAS as readonly string[]).includes(r.area ?? "") ? (r.area as Area) : null, countable: r.fhr_countable !== 0 },
    ]),
  );
  return listGradeCourses(db).map((c) => ({ ...c, area: meta.get(c.id)?.area ?? null, countable: meta.get(c.id)?.countable ?? true }));
}

export function setCourseFhr(db: DB, courseId: number, input: { area?: Area | null; countable?: boolean }): boolean {
  const cur = db.prepare("SELECT area, fhr_countable FROM grade_courses WHERE id = ?").get(courseId) as { area: string | null; fhr_countable: number } | undefined;
  if (!cur) return false;
  db.prepare("UPDATE grade_courses SET area = ?, fhr_countable = ? WHERE id = ?").run(
    input.area === undefined ? cur.area : input.area,
    input.countable === undefined ? cur.fhr_countable : input.countable ? 1 : 0,
    courseId,
  );
  return true;
}

export function getFhr(db: DB, assume: Assume = {}): FhrStatus {
  return fhrStatus(listFhrCourses(db), fhrSemesters(getSettings(db).fhr.firstSemester), assume);
}
