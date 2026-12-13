import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyData } from "./domain";
import { loadData, parseData, saveData, STORAGE_KEY } from "./storage";

beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });
const medicine = { id: "a", name: "Fictional", strength: "", quantity: 1, unit: "tablet", rules: { confirmed: true, minGapHours: 4 } };
describe("local v1 persistence", () => {
  it("starts empty and persists a v1 log", () => {
    expect(loadData().data).toEqual(emptyData());
    const d = { ...emptyData(), medicines: [medicine] };
    saveData(d);
    expect(loadData()).toEqual({ data: d });
  });
  it("rejects an incompatible older layout rather than counting plans as taken", () => {
    const old = {
      version: 1, medicines: [{ ...medicine, ingredient: "legacy", sharedLimitId: "shared" }],
      sharedLimits: [{ id: "shared", name: "old", unit: "tablet", rules: { confirmed: true } }], courses: [],
      entries: [
        { id: "taken", medicineId: "a", status: "taken", time: { kind: "exact", at: "2026-01-01T10:00:00Z" }, quantity: 1, unit: "tablet", note: "" },
        { id: "planned", medicineId: "a", status: "planned", time: { kind: "exact", at: "2026-01-02T10:00:00Z" }, quantity: 1, unit: "tablet", note: "" },
      ],
    };
    localStorage.setItem("last-dose:v1", JSON.stringify(old));
    expect(loadData().error).toMatch(/did not replace/);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(old));
  });
  it("rejects broken, dangling, duplicate and invalid-rule backups", () => {
    expect(() => parseData("{}")).toThrow();
    const d = { ...emptyData(), medicines: [medicine] };
    expect(() => parseData(JSON.stringify({ ...d, medicines: [medicine, medicine] }))).toThrow();
    expect(() => parseData(JSON.stringify({ ...d, entries: [{ id: "e", medicineId: "missing", time: { kind: "exact", at: "nope" }, quantity: 1, unit: "tablet", note: "" }] }))).toThrow();
    expect(() => parseData(JSON.stringify({ ...d, medicines: [{ ...medicine, rules: { confirmed: true, maxDoses: 2 } }] }))).toThrow();
  });
  it("validates linked course intake and rejects a dose recorded on a missed slot", () => {
    const d = { ...emptyData(), medicines: [medicine] };
    const at = new Date("2026-06-10T08:00:00").toISOString();
    d.courses.push({ id: "c", medicineId: "a", start: "2026-06-10", times: ["08:00"], count: 1, missed: [] });
    d.entries.push({ id: "e", medicineId: "a", courseId: "c", scheduledAt: at,
      time: { kind: "exact", at }, quantity: 1, unit: "tablet", note: "" });
    expect(parseData(JSON.stringify(d))).toEqual(d);
    d.courses[0].missed = [at];
    expect(() => parseData(JSON.stringify(d))).toThrow();
    d.entries = [];
    expect(parseData(JSON.stringify(d))).toEqual(d);
    d.courses[0].missed = [new Date("2026-06-09T08:00:00").toISOString()];
    expect(() => parseData(JSON.stringify(d))).toThrow();
  });
  it("protects unreadable data and failed writes", () => {
    localStorage.setItem(STORAGE_KEY, "{broken");
    expect(loadData().error).toMatch(/did not replace/);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    expect(() => saveData(emptyData())).toThrow(/full/);
  });
});
