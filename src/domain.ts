export type Rules = {
  confirmed: boolean;
  minGapHours?: number;
  windowHours?: number;
  maxDoses?: number;
  maxAmount?: number;
};

export type Medicine = {
  id: string;
  name: string;
  strength: string;
  quantity: number;
  unit: string;
  rules: Rules;
};

export type DoseTime =
  | { kind: "exact"; at: string }
  | { kind: "approximate"; label: string; earliest?: string; latest?: string };

export type Entry = {
  id: string;
  medicineId: string;
  time: DoseTime;
  quantity: number | null;
  unit: string;
  note: string;
  courseId?: string;
  scheduledAt?: string;
};

export type Course = {
  id: string;
  medicineId: string;
  start: string;
  times: string[];
  count: number;
  missed: string[];
};

export type Data = {
  version: 1;
  medicines: Medicine[];
  entries: Entry[];
  courses: Course[];
};

export const emptyData = (): Data => ({ version: 1, medicines: [], entries: [], courses: [] });

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function localInput(date: Date): string {
  return `${localDate(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export const hasRules = (r: Rules) => r.minGapHours !== undefined || r.maxDoses !== undefined || r.maxAmount !== undefined;
export type Timing = { kind: "ready" | "wait" | "blocked" | "log-only"; earliest?: number; reasons: string[] };

/** A missed slot extends the checklist by one; only actual intake counts toward completion. */
export function courseSlots(course: Course): string[] {
  const target = course.count + course.missed.length;
  if (target > 1000) throw new Error("A course cannot have more than 1,000 planned times.");
  const date = new Date(`${course.start}T00:00:00`);
  const slots: string[] = [];
  for (let days = 0; days < 3660 && slots.length < target; days++) {
    const day = localDate(date);
    for (const time of [...course.times].sort()) {
      if (slots.length >= target) break;
      const instant = new Date(`${day}T${time}:00`);
      if (localInput(instant) !== `${day}T${time}`) throw new Error(`The local time ${day} ${time} does not exist. Change the daily times.`);
      slots.push(instant.toISOString());
    }
    date.setDate(date.getDate() + 1);
  }
  if (slots.length !== target) throw new Error("The app could not add all the course times.");
  return slots;
}

/** Arithmetic on the recorded instructions for this medicine only; never clinical advice. */
export function calculate(data: Data, medicine: Medicine, amount: number | null, now: number): Timing {
  const blocked = (reason: string): Timing => ({ kind: "blocked", reasons: [reason] });
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return blocked("Enter the quantity for the next dose.");
  const r = medicine.rules;
  if (!hasRules(r)) return { kind: "log-only", reasons: ["You did not enter label rules."] };
  if (!r.confirmed) return blocked("Check the label rules before the app calculates a time.");
  if ((r.maxDoses !== undefined || r.maxAmount !== undefined) && !r.windowHours) return blocked("Enter the time period from the label.");
  if (r.maxAmount !== undefined && amount > r.maxAmount) return blocked("The quantity for the next dose is more than the label limit.");
  const records = data.entries.filter(e => e.medicineId === medicine.id);
  const horizon = Math.max(r.minGapHours ?? 0, r.windowHours ?? 0) * 3_600_000;
  for (const e of records) {
    if (e.time.kind === "approximate") {
      if (!e.time.latest || Date.parse(e.time.latest) + horizon > now)
        return blocked(`The app cannot use “${e.time.label}” to calculate an exact time. Enter the last possible time for this dose.`);
      continue;
    }
    if (Date.parse(e.time.at) > now) return blocked("A taken dose has a future time. Check the entry.");
  }
  const exact = records.filter((e): e is Entry & { time: { kind: "exact"; at: string } } => e.time.kind === "exact");
  let candidate = now;
  const reasons = new Set<string>();
  for (let pass = 0; pass <= records.length + 3; pass++) {
    let next = candidate;
    if (r.minGapHours && exact.length) {
      const end = Math.max(...exact.map(e => Date.parse(e.time.at))) + r.minGapHours * 3_600_000;
      if (end > candidate) { next = Math.max(next, end); reasons.add(`${r.minGapHours} hour minimum gap`); }
    }
    if (r.windowHours) {
      const windowMs = r.windowHours * 3_600_000;
      const active = exact.filter(e => Date.parse(e.time.at) > candidate - windowMs);
      if (r.maxAmount !== undefined && active.some(e => e.quantity === null || e.unit.trim() !== medicine.unit.trim()))
        return blocked("The app cannot calculate the quantity limit. Check the quantity and unit in past entries.");
      const countExceeded = r.maxDoses !== undefined && active.length + 1 > r.maxDoses;
      const sum = active.reduce((total, e) => total + (e.quantity ?? 0), 0) + amount;
      const amountExceeded = r.maxAmount !== undefined && sum - r.maxAmount > Number.EPSILON * Math.max(sum, r.maxAmount) * 4;
      if (countExceeded || amountExceeded) {
        next = Math.max(next, Math.min(...active.map(e => Date.parse(e.time.at) + windowMs)));
        if (countExceeded) reasons.add(`Limit: ${r.maxDoses} doses in ${r.windowHours} hours`);
        if (amountExceeded) reasons.add(`Limit: ${r.maxAmount} ${medicine.unit} in ${r.windowHours} hours`);
      }
    }
    if (next === candidate) return { kind: candidate > now ? "wait" : "ready", earliest: candidate, reasons: [...reasons] };
    candidate = next;
  }
  return blocked(`The app cannot calculate a time. Check entries from the last ${horizon / 3_600_000} hours.`);
}
