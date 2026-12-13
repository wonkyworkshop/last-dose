import { courseSlots, emptyData, type Course, type Data, type Rules } from "./domain";

export const STORAGE_KEY = "last-dose:v1";
const positive = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const text = (x: unknown): x is string => typeof x === "string";
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const instant = (x: unknown): x is string => text(x) && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(x) && Number.isFinite(Date.parse(x));
const day = (x: unknown): x is string => {
  if (!text(x) || !/^\d{4}-\d\d-\d\d$/.test(x)) return false;
  const at = Date.parse(`${x}T00:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === x;
};
function validRules(r: unknown): r is Rules {
  return object(r) && typeof r.confirmed === "boolean"
    && [r.minGapHours, r.windowHours, r.maxDoses, r.maxAmount].every(v => v === undefined || positive(v))
    && (r.maxDoses === undefined || Number.isInteger(r.maxDoses))
    && ((r.maxDoses === undefined && r.maxAmount === undefined) || positive(r.windowHours));
}

export function parseData(raw: string): Data {
  const d: unknown = JSON.parse(raw);
  const fail = (): never => { throw new Error("This is not a valid Last Dose v1 file. The app did not replace your log."); };
  if (!object(d) || d.version !== 1 || !Array.isArray(d.medicines) || !Array.isArray(d.entries)
    || !Array.isArray(d.courses) || d.sharedLimits !== undefined) return fail();
  const medicines = d.medicines as Record<string, unknown>[];
  const entries = d.entries as Record<string, unknown>[];
  const courses = d.courses as Record<string, unknown>[];
  for (const items of [medicines, entries, courses]) {
    if (items.some(x => !object(x) || !text(x.id) || !x.id) || new Set(items.map(x => x.id)).size !== items.length) return fail();
  }
  if (medicines.some(m => !text(m.name) || !m.name.trim() || !text(m.strength)
    || !positive(m.quantity) || !text(m.unit) || !m.unit.trim()
    || !validRules(m.rules) || m.ingredient !== undefined || m.sharedLimitId !== undefined)) return fail();
  if (courses.some(c => !medicines.some(m => m.id === c.medicineId) || !day(c.start)
    || !Number.isInteger(c.count) || !positive(c.count) || c.count > 1000
    || !Array.isArray(c.times) || !c.times.length || new Set(c.times).size !== c.times.length
    || c.times.some(t => !text(t) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))
    || !Array.isArray(c.missed) || new Set(c.missed).size !== c.missed.length
    || c.missed.some(t => !instant(t)) || c.count + c.missed.length > 1000)) return fail();
  for (const course of courses as unknown as Course[]) {
    let slots: string[];
    try { slots = courseSlots(course); } catch { return fail(); }
    if (course.missed.some(at => !slots.includes(at))) return fail();
  }
  if (entries.some(e => !medicines.some(m => m.id === e.medicineId)
    || e.status !== undefined
    || (e.courseId === undefined ? e.scheduledAt !== undefined
      : !text(e.courseId) || !instant(e.scheduledAt)
        || !courses.some(c => c.id === e.courseId && c.medicineId === e.medicineId))
    || (e.quantity !== null && !positive(e.quantity)) || !text(e.unit) || !e.unit.trim() || !text(e.note)
    || !object(e.time) || (e.time.kind === "exact" ? !instant(e.time.at)
      : e.time.kind !== "approximate" || !text(e.time.label) || !e.time.label.trim()
        || (e.time.earliest !== undefined && !instant(e.time.earliest))
        || (e.time.latest !== undefined && !instant(e.time.latest))
        || (instant(e.time.earliest) && instant(e.time.latest) && Date.parse(e.time.earliest) > Date.parse(e.time.latest))))) return fail();
  for (const course of courses as unknown as Course[]) {
    const slots = courseSlots(course), taken = entries.filter(e => e.courseId === course.id);
    if (taken.some(e => !slots.includes(e.scheduledAt as string) || course.missed.includes(e.scheduledAt as string))
      || new Set(taken.map(e => e.scheduledAt)).size !== taken.length) return fail();
  }
  return d as Data;
}

export function loadData(): { data: Data; error?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return { data: raw === null ? emptyData() : parseData(raw) };
  } catch {
    return { data: emptyData(), error: "The app cannot read the saved data. It did not replace the data. Export the raw data before you continue." };
  }
}

export function rawStoredData(): string {
  return localStorage.getItem(STORAGE_KEY) ?? "";
}

export function saveData(data: Data) {
  parseData(JSON.stringify(data));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}
