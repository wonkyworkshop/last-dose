import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, ChevronLeft, Download, History, Pill, Plus, Settings2, ShieldCheck, Upload, CircleHelp, X } from "lucide-react";
import { calculate, courseSlots, emptyData, hasRules, localDate, localInput, type Course, type Data, type Entry, type Medicine, type Rules } from "./domain";
import { loadData, parseData, rawStoredData, saveData, STORAGE_KEY } from "./storage";

const uid = () => crypto.randomUUID();
const field = (f: FormData, name: string) => String(f.get(name) ?? "").trim();
const dateTime = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const timeText = (e: Entry) => e.time.kind === "exact" ? dateTime(e.time.at) : e.time.label;
const builtAt = new Date(import.meta.env.VITE_BUILT_AT);
const optionalNumber = (f: FormData, name: string) => field(f, name) ? Number(field(f, name)) : undefined;
function readRules(f: FormData): Rules {
  const rules: Rules = {
    confirmed: f.get("confirmed") === "on", minGapHours: optionalNumber(f, "gap"),
    windowHours: optionalNumber(f, "window"), maxDoses: optionalNumber(f, "maxDoses"), maxAmount: optionalNumber(f, "maxAmount"),
  };
  if ((rules.maxDoses !== undefined || rules.maxAmount !== undefined) && !rules.windowHours)
    throw new Error("Enter a time period for the dose or quantity limit.");
  return rules;
}

function FormShell({ onSubmit, children, submit = "Save" }: { onSubmit: (f: FormData) => void; children: ReactNode; submit?: string }) {
  const [error, setError] = useState("");
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try { onSubmit(new FormData(e.currentTarget)); } catch (err) { setError(err instanceof Error ? err.message : "The app did not save the data."); }
  }
  return <form onSubmit={send}>{children}{error && <p role="alert" className="notice warning">{error}</p>}
    <div className="form-actions"><button className="primary" type="submit"><Check size={18} />{submit}</button></div></form>;
}

function MedicineForm({ medicine, save }: { medicine?: Medicine; save: (m: Medicine) => void }) {
  return <FormShell onSubmit={f => save({
    id: medicine?.id ?? uid(), name: field(f, "name"), strength: field(f, "strength"),
    quantity: Number(field(f, "quantity")), unit: field(f, "unit"), rules: readRules(f),
  })}>
    <label>Medicine name<input autoFocus required name="name" maxLength={150} defaultValue={medicine?.name} /></label>
    <label>Strength on the label <span className="optional">optional</span><input name="strength" placeholder="Example: 200 mg per tablet" defaultValue={medicine?.strength} /></label>
    <div className="form-grid">
      <label>Usual quantity<input required name="quantity" type="number" min=".001" step="any" defaultValue={medicine?.quantity ?? 1} /></label>
      <label>Unit<input required name="unit" placeholder="e.g. tablet, mg, mL" defaultValue={medicine?.unit ?? "tablet"} /></label>
    </div>
    <p className="help">The app uses these values for new entries. A change does not change old entries.</p>
    <fieldset><legend>Label rules <span className="optional">optional</span></legend>
      <p className="help">Enter only limits from your label or your prescriber. Leave the fields empty if you do not know the limits.</p>
      <div className="form-grid">
        <label>Minimum gap (hours)<input name="gap" type="number" min=".01" step="any" defaultValue={medicine?.rules.minGapHours} /></label>
        <label>Time period (hours)<input name="window" type="number" min=".01" step="any" defaultValue={medicine?.rules.windowHours} /></label>
        <label>Maximum doses in this period<input name="maxDoses" type="number" min="1" step="1" defaultValue={medicine?.rules.maxDoses} /></label>
        <label>Maximum quantity in this period<input name="maxAmount" type="number" min=".01" step="any" defaultValue={medicine?.rules.maxAmount} /></label>
      </div>
      <p className="help">Use the same unit for the dose and the quantity limit. The time period starts when you take a dose. It does not start at midnight.</p>
      <label className="check"><input name="confirmed" type="checkbox" defaultChecked={medicine?.rules.confirmed} />I checked these rules against my label.</label>
    </fieldset>
    {medicine && <p className="help">If you change these rules, the app uses them for all entries.</p>}
  </FormShell>;
}

function EntryForm({ medicine, data, entry, courseId, scheduledAt, quantity, takenNow, save }: { medicine: Medicine; data: Data; entry?: Entry; courseId?: string; scheduledAt?: string; quantity?: number; takenNow?: boolean; save: (e: Entry) => void }) {
  const [approximate, setApproximate] = useState(entry?.time.kind === "approximate");
  const [unknown, setUnknown] = useState(entry ? entry.quantity === null : false);
  const exactTime = entry?.time.kind === "exact" ? localInput(new Date(entry.time.at)) : localInput(new Date());
  const available = data.courses.filter(c => c.medicineId === medicine.id)
    .map(c => ({ course: c, slot: courseSlots(c).find(at => !c.missed.includes(at)
      && !data.entries.some(e => e.courseId === c.id && e.scheduledAt === at)) }))
    .filter((item): item is { course: Course; slot: string } => !!item.slot);
  return <FormShell submit={entry ? "Save entry" : "Save taken dose"} onSubmit={f => {
    let time: Entry["time"];
    if (approximate) {
      const earliest = field(f, "earliest"), latest = field(f, "latest");
      if (earliest && latest && earliest > latest) throw new Error("The first possible time must be before the last possible time.");
      if ((earliest && new Date(earliest).getTime() > Date.now()) || (latest && new Date(latest).getTime() > Date.now()))
        throw new Error("A taken dose cannot have a future time.");
      time = { kind: "approximate", label: field(f, "approximate"),
        earliest: earliest ? new Date(earliest).toISOString() : undefined,
        latest: latest ? new Date(latest).toISOString() : undefined };
    } else {
      const input = field(f, "at"), date = new Date(input);
      if (localInput(date) !== input) throw new Error("This local time does not exist. Check the date and time.");
      if (date.getTime() > Date.now()) throw new Error("A taken dose cannot have a future time.");
      time = { kind: "exact", at: input === exactTime && takenNow ? new Date().toISOString()
        : input === exactTime && entry?.time.kind === "exact" ? entry.time.at : date.toISOString() };
    }
    const selected = field(f, "courseSlot");
    const association = available.find(item => `${item.course.id}|${item.slot}` === selected);
    save({ id: entry?.id ?? uid(), medicineId: medicine.id,
      courseId: entry?.courseId ?? courseId ?? association?.course.id,
      scheduledAt: entry?.scheduledAt ?? scheduledAt ?? association?.slot, time,
      quantity: unknown ? null : Number(field(f, "quantity")), unit: field(f, "unit"), note: field(f, "note") });
  }}>
    <p className="notice"><strong>{medicine.name}</strong>{medicine.strength ? ` · ${medicine.strength}` : ""}<br />Record the dose that you took.{(courseId || entry?.courseId) && " This dose counts toward your course."}</p>
    {!courseId && !entry && available.length > 0 && <label>Count toward course <span className="optional">optional</span>
      <select name="courseSlot"><option value="">Not part of a course</option>
        {available.map(({ course, slot }) => <option key={course.id} value={`${course.id}|${slot}`}>Course starting {course.start} · slot {dateTime(slot)}</option>)}
      </select><span className="help">Select a time only if this dose is part of the course. Enter the time that you took the dose below.</span></label>}
    <label className="check"><input type="checkbox" checked={approximate} onChange={e => setApproximate(e.target.checked)} />I do not know the exact time</label>
    {approximate
      ? <><label>Time as you remember it<input required name="approximate" placeholder="Example: yesterday morning" defaultValue={entry?.time.kind === "approximate" ? entry.time.label : ""} /></label>
        <div className="form-grid">
          <label>First possible time <span className="optional">optional</span><input type="datetime-local" name="earliest" defaultValue={entry?.time.kind === "approximate" && entry.time.earliest ? localInput(new Date(entry.time.earliest)) : ""} /></label>
          <label>Last possible time <span className="optional">optional</span><input type="datetime-local" name="latest" defaultValue={entry?.time.kind === "approximate" && entry.time.latest ? localInput(new Date(entry.time.latest)) : ""} /></label>
        </div><p className="help">Enter only times that you know. If you do not know the last possible time, the app cannot show an exact next time.</p></>
      : <label>Date and time (your local time)<input required type="datetime-local" name="at" defaultValue={exactTime} /></label>}
    <label className="check"><input type="checkbox" checked={unknown} onChange={e => setUnknown(e.target.checked)} />I do not know the quantity</label>
    <div className="form-grid">
      <label>Quantity<input name="quantity" type="number" required={!unknown} disabled={unknown} min=".001" step="any" defaultValue={entry?.quantity ?? quantity ?? medicine.quantity} /></label>
      <label>Unit<input required name="unit" defaultValue={entry?.unit ?? medicine.unit} /></label>
    </div>
    <label>Note <span className="optional">optional</span><textarea name="note" rows={2} defaultValue={entry?.note} /></label>
    {takenNow && <p className="help">If you do not change the time, the app saves the time when you select Save taken dose.</p>}
  </FormShell>;
}

function CourseForm({ data, course, save }: { data: Data; course?: Course; save: (course: Course) => void }) {
  return <FormShell submit={course ? "Save course" : "Create course"} onSubmit={f => {
    const times = field(f, "times").split(",").map(t => t.trim()).sort();
    if (times.some(t => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) || new Set(times).size !== times.length)
      throw new Error("Enter different times in 24-hour format. Separate the times with commas. Example: 08:00, 20:00.");
    const next: Course = {
      id: course?.id ?? uid(), medicineId: field(f, "medicine"), start: field(f, "start"),
      times, count: Number(field(f, "count")), missed: course?.missed ?? [],
    };
    courseSlots(next);
    save(next);
  }}>
    <label>Medicine<select name="medicine" defaultValue={course?.medicineId ?? data.medicines[0]?.id}>
      {data.medicines.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
    <label>Start date<input required type="date" name="start" defaultValue={course?.start ?? localDate(new Date())} /></label>
    <label>Daily times (24-hour format, separated by commas)<input required name="times" placeholder="08:00, 20:00" defaultValue={course?.times.join(", ")} /></label>
    <label>Number of doses to complete<input required name="count" type="number" min="1" max="1000" step="1" defaultValue={course?.count} /></label>
    <p className="notice">A planned time is not a taken dose. If you mark a time as missed, the app adds a new time at the end of the course. Ask your prescriber what to do if you miss a dose. Do not take two doses together unless your prescriber tells you to do this.</p>
  </FormShell>;
}

function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const previous = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea, button")?.focus();
    return () => { dialog.close(); previous.current?.focus(); };
  }, []);
  return <dialog ref={ref} onCancel={close} aria-labelledby="dialog-title" onKeyDown={e => {
    if (e.key !== "Tab") return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled)"))
      .filter(item => item.getClientRects().length > 0);
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="dialog-head"><h2 id="dialog-title">{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><X /></button></div>
    {children}</dialog>;
}

function ThirdPartyNotices() {
  const [notices, setNotices] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("./THIRD_PARTY_NOTICES.txt", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Could not load notices.");
        return response.text();
      })
      .then(setNotices)
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  return <div className="notices-content">
    <p>Last Dose uses these third-party parts:</p>
    <ul><li>Workbench design and React: MIT License.</li><li>Lucide icons: ISC License and MIT License.</li><li>IBM Plex Sans font: SIL Open Font License 1.1.</li></ul>
    <p>The full license text is below. The legal text is shown without changes.</p>
    {error ? <p role="alert">The notices did not load. Open the text file below.</p>
      : notices === null ? <p role="status">The notices are loading.</p>
      : <pre className="license-text">{notices}</pre>}
    <a href="./THIRD_PARTY_NOTICES.txt">Open the text file</a>
  </div>;
}

type Editor = { kind: "medicine"; medicine?: Medicine } | { kind: "course"; course?: Course } | { kind: "entry"; medicine: Medicine; entry?: Entry; courseId?: string; scheduledAt?: string; quantity?: number; takenNow?: boolean };
type Page = "today" | "timeline" | "medicines" | "help" | "settings";

function MedicineCard({ medicine: m, data, now, open }: { medicine: Medicine; data: Data; now: number; open: (e: Editor) => void }) {
  const entries = data.entries;
  const [amount, setAmount] = useState(String(m.quantity));
  useEffect(() => setAmount(String(m.quantity)), [m.quantity]);
  const timing = calculate(data, m, amount ? Number(amount) : null, now);
  const doses = entries.filter(e => e.medicineId === m.id);
  const exact = doses.filter((e): e is Entry & { time: { kind: "exact"; at: string } } => e.time.kind === "exact")
    .sort((a, b) => Date.parse(b.time.at) - Date.parse(a.time.at));
  const today = exact.filter(e => localDate(new Date(e.time.at)) === localDate(new Date()));
  return <article className="medicine-card">
    <div className="card-heading"><div className="medicine-icon"><Pill /></div><div><h2>{m.name}</h2><p>{m.strength || "No strength entered"} · Usual dose: {m.quantity} {m.unit}</p></div>
      <button className="icon-button" aria-label={`Edit ${m.name}`} onClick={() => open({ kind: "medicine", medicine: m })}><Settings2 size={20} /></button></div>
    <div className="last-dose"><span className="label">Last dose with a known time</span>
      <strong>{exact[0] ? timeText(exact[0]) : "No dose has a known time"}</strong>
      {exact[0] && <span>{exact[0].quantity ?? "Quantity not known"} {exact[0].unit}</span>}
      {doses.some(e => e.time.kind === "approximate") && <span className="uncertain">Some doses have no exact time. See Timeline.</span>}
    </div>
    <div className={`timing ${timing.kind}`}><div className="status-heading"><span>Next time from your label rules</span></div>
      <strong>{timing.kind === "ready" ? "Now, by your label rules" : timing.earliest ? dateTime(new Date(timing.earliest).toISOString()) : timing.kind === "log-only" ? "No time to show" : "Check the data"}</strong>
      <p>{timing.reasons.length ? timing.reasons.join(" · ") : "The time meets the rules that you entered. This does not mean that a dose is safe."}</p>
    </div>
    <label className="proposed">Quantity for the next dose <span><input aria-label={`Quantity for the next dose of ${m.name}`} type="number" min=".001" step="any" value={amount} onChange={e => setAmount(e.target.value)} /> {m.unit}</span></label>
    <div className="card-actions"><button className="primary" onClick={() => open({ kind: "entry", medicine: m, quantity: Number(amount) || m.quantity, takenNow: true })}><Check size={19} />Taken now</button>
      <button className="secondary" onClick={() => open({ kind: "entry", medicine: m, quantity: Number(amount) || m.quantity })}><History size={18} />Log earlier</button></div>
    <p className="card-foot">Doses with a known time today: {today.length}.</p>
  </article>;
}

export default function App() {
  const [initial] = useState(loadData);
  const [data, setData] = useState(initial.data);
  const [error, setError] = useState(initial.error ?? "");
  const [page, setPage] = useState<Page>("today");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [showNotices, setShowNotices] = useState(false);
  const [undo, setUndo] = useState<Data | null>(null);
  const [message, setMessage] = useState("");
  const [external, setExternal] = useState(false);
  const [visible, setVisible] = useState(60);
  const [now, setNow] = useState(Date.now());
  const [busyImport, setBusyImport] = useState(false);
  const snapshot = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    try {
      snapshot.current = localStorage.getItem(STORAGE_KEY);
    } catch { /* loadData displays read errors */ }
    const changed = (e: StorageEvent) => { if (e.key === STORAGE_KEY || e.key === null) setExternal(true); };
    const refresh = () => setNow(Date.now());
    const tick = window.setInterval(refresh, 15_000);
    window.addEventListener("storage", changed);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(tick); window.removeEventListener("storage", changed); window.removeEventListener("focus", refresh); };
  }, []);
  function commit(next: Data, text: string, isUndo = false) {
    if (initial.error) throw new Error("The app cannot read the saved data. It will not replace this data. Export the raw data first.");
    if (external || localStorage.getItem(STORAGE_KEY) !== snapshot.current) {
      setExternal(true);
      throw new Error("The log changed in another tab. Reload this tab before you save.");
    }
    try { saveData(next); } catch (err) {
      throw new Error(`The app did not save the data. Browser storage can be full or not available. ${err instanceof Error ? err.message : ""}`);
    }
    snapshot.current = JSON.stringify(next);
    setUndo(isUndo ? null : data);
    setData(next); setMessage(text); setError(""); setNow(Date.now()); setEditor(null);
  }
  function safely(fn: () => void) { try { fn(); } catch (err) { setError(err instanceof Error ? err.message : "The app did not save the data."); } }
  function exportData(raw = false) {
    try {
      const content = raw ? rawStoredData() : JSON.stringify(data, null, 2);
      const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = `last-dose${raw ? "-raw" : ""}-${localDate(new Date())}.json`; a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError("The app could not export the saved data."); }
  }
  const nav = [
    { id: "today" as const, label: "Today", icon: <Pill /> },
    { id: "timeline" as const, label: "Timeline", icon: <History /> },
    { id: "medicines" as const, label: "Medicines", icon: <Pill /> },
    { id: "help" as const, label: "Help", icon: <CircleHelp /> },
    { id: "settings" as const, label: "Settings / About", icon: <Settings2 /> },
  ];
  const sorted = [...data.entries].sort((a, b) => {
    if (a.time.kind === "approximate") return b.time.kind === "approximate" ? 0 : -1;
    if (b.time.kind === "approximate") return 1;
    return Date.parse(b.time.at) - Date.parse(a.time.at);
  });
  function markMissed(course: Course, at: string) {
    if (Date.parse(at) > Date.now()) throw new Error("You cannot mark a future time as missed.");
    if (course.missed.includes(at) || data.entries.some(e => e.courseId === course.id && e.scheduledAt === at))
      throw new Error("You already recorded this course time.");
    commit({ ...data, courses: data.courses.map(c => c.id === course.id ? { ...c, missed: [...c.missed, at] } : c) },
      "You marked this time as missed. The app added a new time at the end of the course.");
  }
  function coursePanel(course: Course, showSlots: boolean) {
    const medicine = data.medicines.find(m => m.id === course.medicineId)!;
    const taken = data.entries.filter(e => e.courseId === course.id);
    const hasDecisions = taken.length > 0 || course.missed.length > 0;
    const slots = courseSlots(course);
    const pending = slots.filter(at => !course.missed.includes(at) && !taken.some(e => e.scheduledAt === at));
    const due = pending.filter(at => Date.parse(at) <= now);
    const upcoming = pending.find(at => Date.parse(at) > now);
    return <section className="panel" key={course.id}><div className="section-heading"><h2>{medicine.name} · course</h2><span>{taken.length} / {course.count} taken</span></div>
      <progress aria-label={`Course progress for ${medicine.name}`} max={course.count} value={taken.length} />
      <p>{taken.length >= course.count ? "Course complete" : `${course.count - taken.length} doses left to take`} · {course.missed.length} {course.missed.length === 1 ? "missed time" : "missed times"} · Daily times: {course.times.join(", ")}</p>
      {!hasDecisions && <div className="row-actions"><button className="text-button" onClick={() => setEditor({ kind: "course", course })}>Edit course</button>
        <button className="text-button danger" onClick={() => {
          if (window.confirm("Delete this course? You did not record a dose for it.")) safely(() =>
            commit({ ...data, courses: data.courses.filter(c => c.id !== course.id) }, "Course deleted."));
        }}>Delete course</button></div>}
      {showSlots && taken.length < course.count && <>
        {due.length > 0 && <p className="notice warning">{due.length} {due.length === 1 ? "planned time needs" : "planned times need"} a record. The app does not count a past time as taken or missed until you select an action.</p>}
        {due.slice(0, 5).map(at => <div className="plan-row" key={at}><div><span className="badge planned">No record of a dose</span><strong>{dateTime(at)}</strong><span>Usual dose: {medicine.quantity} {medicine.unit}</span></div>
          <div className="row-actions"><button className="secondary" onClick={() => setEditor({ kind: "entry", medicine, courseId: course.id, scheduledAt: at, takenNow: true })}>Record taken</button>
            <button className="text-button" onClick={() => safely(() => markMissed(course, at))}>Mark missed</button></div></div>)}
        {due.length > 5 && <p className="help">There are {due.length - 5} more past times. Record the first five to see the others.</p>}
        {upcoming && <p className="help">Next planned time: {dateTime(upcoming)}. This is not a record of a taken dose.</p>}
      </>}
    </section>;
  }
  return <div className="app-shell">
    <aside className="sidebar"><a className="brand" href="#today" onClick={() => setPage("today")}><span className="brand-mark"><Pill /></span>Last Dose</a><p className="workshop">A WONKY WORKSHOP TOOL</p>
      <nav aria-label="Main navigation">{nav.map(n => <button key={n.id} className={page === n.id ? "active" : ""} aria-current={page === n.id ? "page" : undefined} onClick={() => setPage(n.id)}>{n.icon}{n.label}</button>)}</nav>
      <div className="sidebar-foot"><ShieldCheck /><strong>Just your record.</strong><p>Stored in this browser.<br />No account. No tracking.</p></div>
    </aside>
    <header className="mobile-topbar"><a href="#today" onClick={() => setPage("today")}><span className="brand-mark"><Pill /></span>Last Dose</a><span>WONKY WORKSHOP</span></header>
    <main className="workspace" id="main"><div className={`page${page === "settings" ? " settings-page" : ""}`}>
      <header className="page-header"><p className="eyebrow">{page === "today" ? new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) : "Your personal record"}</p>
        <div className="header-row"><h1>{page === "settings" ? "Settings & About" : nav.find(n => n.id === page)?.label}</h1>
          {page !== "settings" && page !== "help" && <button className="primary" onClick={() => setEditor({ kind: "medicine" })}><Plus size={19} /><span>Add medicine</span></button>}</div>
        <p className="lede">{page === "today" ? "See what you took. Check the next time from your label rules." : page === "timeline" ? "See the doses that you took." : page === "medicines" ? "See your medicines, label rules, and courses." : page === "help" ? "Find out how to use Last Dose." : "Your log stays in this browser. Save a copy of it."}</p></header>
       <div className="safety-note"><ShieldCheck size={18} /><span>The app shows times from the label rules that you enter. It cannot tell you if a dose is safe. Follow your label or ask your prescriber.</span></div>
       {external && <div className="notice warning" role="alert">The log changed in another tab. The app cannot save new data now. <button className="text-button" onClick={() => location.reload()}>Reload this tab</button></div>}
      {error && <div className="notice warning" role="alert">{error}{initial.error && <button className="secondary" onClick={() => exportData(true)}>Export raw stored data</button>}</div>}
       {message && <div className="toast" role="status"><Check size={18} /><span>{message}</span>{undo && <button className="text-button" onClick={() => safely(() => commit(undo, "The app canceled your last change.", true))}>Undo</button>}<button className="icon-button" aria-label="Close message" onClick={() => setMessage("")}><X size={16} /></button></div>}
      {page === "today" && (!data.medicines.length
         ? <Empty title="Add your first medicine." text="Then you can record what you took and when." action={() => setEditor({ kind: "medicine" })} label="Add your first medicine" />
        : <><div className="section-heading"><h2>Your medicines</h2><span>{data.medicines.length} saved · local time</span></div>
           <div className="medicine-grid">{data.medicines.map(m => <MedicineCard key={m.id} medicine={m} data={data} now={now} open={setEditor} />)}</div>
           {data.courses.filter(c => data.entries.filter(e => e.courseId === c.id).length < c.count).map(c => coursePanel(c, true))}</>)}
      {page === "timeline" && <><div className="filter-bar"><span>{sorted.length} taken {sorted.length === 1 ? "dose" : "doses"}</span></div>
         {!sorted.length ? <Empty title="No doses in the log." text="Go to Today to record a dose." action={() => setPage("today")} label="Go to Today" />
          : <div className="timeline">{sorted.slice(0, visible).map(e => {
            const m = data.medicines.find(x => x.id === e.medicineId)!;
            return <article className="timeline-entry" key={e.id}><div className="timeline-dot" /><div className="entry-body">
               <div className="entry-top"><span className="badge taken">Taken</span><span>{timeText(e)}{e.time.kind === "approximate" ? " · time not exact" : ""}</span></div>
               <h2>{m.name}</h2><p>{e.quantity === null ? "Quantity not known" : `${e.quantity} ${e.unit}`}{e.courseId ? " · Course dose" : ""}</p>
              {e.note && <p className="entry-note">{e.note}</p>}
              <div className="row-actions"><button className="text-button" aria-label={`Edit entry for ${m.name} at ${timeText(e)}`} onClick={() => setEditor({ kind: "entry", medicine: m, entry: e })}>Edit</button>
                <button className="text-button danger" aria-label={`Delete entry for ${m.name} at ${timeText(e)}`} onClick={() => {
                   if (window.confirm("Delete this entry? You can undo this action before you make another change.")) safely(() => commit({ ...data, entries: data.entries.filter(x => x.id !== e.id) }, "Entry deleted."));
                }}>Delete</button></div>
            </div></article>;
          })}</div>}
        {sorted.length > visible && <button className="secondary" onClick={() => setVisible(visible + 60)}>Show more entries</button>}</>}
      {page === "medicines" && <><section className="panel"><h2>Saved medicines</h2>{!data.medicines.length && <p>No medicines yet. Add one using the button above.</p>}
         {data.medicines.map(m => <div className="list-row" key={m.id}><div><strong>{m.name}</strong><span>{m.strength || "No strength entered"} · {m.quantity} {m.unit}</span><span>{hasRules(m.rules) ? m.rules.confirmed ? "You checked the label rules" : "Check the label rules" : "No label rules entered"}</span></div><button className="secondary" onClick={() => setEditor({ kind: "medicine", medicine: m })}>Edit</button></div>)}</section>
         <section className="panel"><div className="section-heading"><h2>Courses</h2><button className="secondary" disabled={!data.medicines.length} onClick={() => setEditor({ kind: "course" })}><Plus size={18} />Add course</button></div>
           <p className="help">Only doses that you took count toward the total. If you miss a dose, ask your prescriber what to do.</p>
          {!data.courses.length && <p>No courses yet.</p>}</section>
        {data.courses.map(c => coursePanel(c, false))}</>}
      {page === "help" && <>
        <section className="panel help-panel"><h2>Record a dose</h2>
          <ol><li>Go to Today. Add a medicine if you do not see it.</li><li>Select <strong>Taken now</strong> after you take a dose. Select <strong>Log earlier</strong> to record a past dose.</li><li>Check the time and quantity. Then save the entry.</li></ol>
          <p>Go to Timeline to change or delete an entry. Select Undo to cancel your last change.</p></section>
        <section className="panel help-panel"><h2>Check the next time</h2>
           <p>Select Edit for a medicine. Copy its limits from the label or from your prescriber. Confirm the limits in the form.</p>
          <p>Today shows the first time that meets those limits. The result uses only doses that you recorded for that medicine.</p>
          <p><strong>WARNING:</strong> The result is not medical advice. The app does not check drug interactions or tell you that a dose is safe. Follow your label or ask your pharmacist or prescriber.</p>
           <p>If you do not know the time or quantity of a dose, the app might not show an exact next time. Change the entry when you know more.</p></section>
        <section className="panel help-panel"><h2>Use a course</h2>
           <ol><li>Go to Medicines. Select Add course.</li><li>Enter the start date, the daily times, and the number of doses that you must take.</li><li>On Today, select Record taken after you take a dose. You can also link a Taken now entry to the course.</li><li>Select Mark missed for a past time when you did not take a dose.</li></ol>
           <p>A missed time does not reduce the number of doses to take. The app adds one time at the end of the course. Only taken doses count toward the total.</p>
          <p><strong>WARNING:</strong> Ask your prescriber what to do if you miss a dose. Do not take two doses together unless your prescriber tells you to do this.</p></section>
        <section className="panel help-panel"><h2>Save your data</h2>
          <p>Go to Settings & About. Select Export JSON backup to save a copy. Keep the file private.</p>
           <p>Use Restore JSON backup to put a copy back in this browser. This action replaces your current log.</p>
          <p>The app does not send your log to a server. If you clear browser data, you can lose your log.</p></section>
      </>}
      {page === "settings" && <>
        <section className="settings-section"><h2>Software information</h2><dl className="build-details">
           <div><dt>Application</dt><dd>Last Dose · Wonky Workshop</dd></div>
           <div><dt>Version</dt><dd>v{import.meta.env.VITE_APP_VERSION}</dd></div>
           <div><dt>Source commit</dt><dd><code title={import.meta.env.VITE_SOURCE_COMMIT}>{import.meta.env.VITE_SOURCE_COMMIT}</code></dd></div>
           <div><dt>Build hash</dt><dd><code title={import.meta.env.VITE_BUILD_HASH}>{import.meta.env.VITE_BUILD_HASH}</code></dd></div>
           <div><dt>Built</dt><dd>{Number.isNaN(builtAt.getTime()) ? "Unknown" : dateTime(builtAt.toISOString())}</dd></div>
            <div><dt>Data format</dt><dd>v{data.version}</dd></div>
           <div><dt>Data location</dt><dd>{initial.error ? "The app cannot read the saved data" : external ? "The log changed in another tab. Reload this tab." : "This browser only. No sync."}</dd></div>
        </dl></section>
         <section className="settings-section"><h2>Your data</h2><div className="settings-copy">
           <p>You do not need an account. The app does not send your medicine data to a server. The app includes its fonts and icons.</p>
           <p>The app saves your log in this browser. It does <strong>not</strong> send the log to your other devices. If you clear browser data, you can lose your log. A person who uses this browser can read the log. The app does not encrypt the data.</p>
           <p>Save a copy of your log frequently. The copy shows your medicine data as text. Keep the copy private.</p>
        </div></section>
         <section className="settings-section"><h2>Save and restore data</h2>
           <div className="setting-row"><div><h3>Save a copy</h3><p>Save your medicines, courses, and taken doses in a JSON file.</p></div><button className="secondary" onClick={() => exportData(!!initial.error)}><Download size={18} />Export JSON backup</button></div>
           <div className="setting-row"><div><h3>Restore a copy</h3><p>This action replaces your log with data from a Last Dose v1 JSON file. Save a copy of your current log first. The file must be smaller than 10 MB.</p></div>
            <label className={`secondary file-button ${busyImport ? "disabled" : ""}`}><Upload size={18} />{busyImport ? "Reading…" : "Restore JSON backup"}<input type="file" accept=".json,application/json" disabled={busyImport} onChange={async e => {
              const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
              setBusyImport(true);
              try {
                 if (file.size > 10_000_000) throw new Error("The file is larger than 10 MB.");
                const imported = parseData(await file.text());
                 if (window.confirm("Replace the current log with this file? Save a copy of the current log first.")) commit(imported, "The app restored the log.");
               } catch (err) { setError(err instanceof Error ? err.message : "The app could not restore the log."); }
              finally { setBusyImport(false); }
            }} /></label></div></section>
         <section className="settings-section"><h2>Delete data</h2><div className="setting-row"><div><h3>Delete the log</h3><p>Delete medicines, courses, and taken doses from this browser. This action does not delete files that you saved.</p></div>
          <button className="secondary danger" disabled={!!initial.error || external || busyImport} onClick={() => {
             if (window.confirm("Delete the log? Save a copy first. You can undo this action before you make another change.")) safely(() => commit(emptyData(), "The app deleted the log."));
          }}>Delete all data</button></div></section>
        <section className="settings-section"><h2>About Last Dose</h2><div className="settings-copy"><p>Last Dose records what you took and when. It uses the label rules that you confirm to calculate a next time. It does not check drug interactions or tell you that a dose is safe.</p></div>
          <div className="setting-row"><div><h3>Third-party notices</h3><p>Read the license information for the software, icons, and font.</p></div><button className="secondary" onClick={() => setShowNotices(true)}>View notices</button></div>
        </section>
      </>}
       <footer className="page-footer">LAST DOSE <span>·</span> WONKY WORKSHOP <span>·</span> Your log stays in this browser.</footer>
    </div></main>
    <nav className="mobile-nav" aria-label="Mobile navigation">{nav.map(n => <button key={n.id} className={page === n.id ? "active" : ""} aria-current={page === n.id ? "page" : undefined} onClick={() => setPage(n.id)}>{n.icon}<span>{n.id === "settings" ? "Settings" : n.label}</span></button>)}</nav>
    {editor && <Modal title={editor.kind === "medicine" ? editor.medicine ? "Edit medicine" : "Add medicine" : editor.kind === "course" ? editor.course ? "Edit prescribed course" : "Add prescribed course" : editor.entry ? "Edit entry" : "Record a dose"} close={() => setEditor(null)}>
      <button className="back-link text-button" onClick={() => setEditor(null)}><ChevronLeft size={16} />Back to your record</button>
      {editor.kind === "medicine"
        ? <MedicineForm medicine={editor.medicine} save={m => commit({ ...data, medicines: [...data.medicines.filter(x => x.id !== m.id), m] }, "Medicine saved.")} />
        : editor.kind === "course"
          ? <CourseForm data={data} course={editor.course} save={c => {
             if (editor.course && (editor.course.missed.length || data.entries.some(e => e.courseId === c.id)))
               throw new Error("You cannot change a course after you record a taken or missed dose.");
            commit({ ...data, courses: [...data.courses.filter(x => x.id !== c.id), c] },
               editor.course ? "The app changed the course." : "The app added the course. It did not record a taken dose.");
          }} />
        : <EntryForm medicine={editor.medicine} data={data} entry={editor.entry} courseId={editor.courseId} scheduledAt={editor.scheduledAt} quantity={editor.quantity} takenNow={editor.takenNow}
          save={e => commit({ ...data, entries: [...data.entries.filter(x => x.id !== e.id), e] }, "Taken dose saved.")} />}
    </Modal>}
    {showNotices && <Modal title="Third-party notices" close={() => setShowNotices(false)}><ThirdPartyNotices /></Modal>}
  </div>;
}
function Empty({ title, text, action, label }: { title: string; text: string; action: () => void; label: string }) {
   return <section className="empty"><div className="empty-icon"><Pill size={36} /></div><p className="eyebrow">Record one dose at a time</p><h2>{title}</h2><p>{text}</p><button className="primary" onClick={action}><Plus size={18} />{label}</button></section>;
}
