import { describe, expect, it } from "vitest";
import { calculate, courseSlots, emptyData, type Entry, type Medicine } from "./domain";

const now = Date.parse("2026-06-10T12:00:00Z");
const hour = 3_600_000;
const medicine = (id = "a"): Medicine => ({
  id, name: id, strength: "", quantity: 1, unit: "tablet", rules: { confirmed: true, minGapHours: 4 },
});
const entry = (id: string, hoursAgo: number, medicineId = "a"): Entry => ({
  id, medicineId, time: { kind: "exact", at: new Date(now - hoursAgo * hour).toISOString() }, quantity: 1, unit: "tablet", note: "",
});

describe("per-medicine label arithmetic", () => {
  it("uses an elapsed minimum gap and ignores other medicines", () => {
    const m = medicine(), d = { ...emptyData(), medicines: [m, medicine("b")], entries: [entry("a", 2), entry("b", 1, "b")] };
    expect(calculate(d, m, 1, now).earliest).toBe(now + 2 * hour);
    expect(calculate(d, m, 1, now + 2 * hour).kind).toBe("ready");
    expect(calculate({ ...d, entries: [entry("b", 1, "b")] }, m, 1, now).kind).toBe("ready");
  });
  it("uses a rolling open lower boundary and proposed quantity", () => {
    const m = medicine();
    m.rules = { confirmed: true, windowHours: 24, maxAmount: 2, maxDoses: 2 };
    const d = { ...emptyData(), medicines: [m], entries: [entry("a", 24), entry("b", 1)] };
    expect(calculate(d, m, 1, now).kind).toBe("ready");
    expect(calculate(d, m, 2, now).earliest).toBe(now + 23 * hour);
  });
  it("requires confirmed instructions and does not guess uncertain history", () => {
    const m = medicine();
    m.rules.confirmed = false;
    expect(calculate({ ...emptyData(), medicines: [m] }, m, 1, now).kind).toBe("blocked");
    m.rules = { confirmed: false };
    expect(calculate({ ...emptyData(), medicines: [m] }, m, 1, now).kind).toBe("log-only");
    m.rules = { confirmed: true, minGapHours: 4 };
    expect(calculate({ ...emptyData(), medicines: [m], entries: [{ ...entry("a", 1), time: { kind: "approximate" as const, label: "morning" } }] }, m, 1, now).kind).toBe("blocked");
    const bounded = { ...entry("b", 48), time: { kind: "approximate" as const, label: "two days ago", latest: new Date(now - 48 * hour).toISOString() } };
    expect(calculate({ ...emptyData(), medicines: [m], entries: [bounded] }, m, 1, now).kind).toBe("ready");
  });
  it("blocks unknown or incompatible amounts only for amount limits", () => {
    const m = medicine(), e = { ...entry("a", 1), quantity: null };
    expect(calculate({ ...emptyData(), medicines: [m], entries: [e] }, m, 1, now).kind).toBe("wait");
    m.rules = { confirmed: true, maxAmount: 2, windowHours: 24 };
    expect(calculate({ ...emptyData(), medicines: [m], entries: [e] }, m, 1, now).kind).toBe("blocked");
  });
});

describe("course completion", () => {
  it("extends the scheduled slots for each missed dose without reducing the target", () => {
    const course = { id: "c", medicineId: "a", start: "2026-06-10", times: ["08:00"], count: 2, missed: [] as string[] };
    const initial = courseSlots(course);
    expect(initial).toHaveLength(2);
    course.missed = [initial[0]];
    const extended = courseSlots(course);
    expect(extended).toHaveLength(3);
    expect(extended.slice(0, 2)).toEqual(initial);
    expect(extended[2]).toBe(new Date("2026-06-12T08:00:00").toISOString());
    expect(extended.length - course.missed.length).toBe(course.count);
  });
});
