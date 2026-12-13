import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import { emptyData } from "./domain";
import { loadData, saveData } from "./storage";

beforeEach(() => {
  localStorage.clear(); vi.restoreAllMocks();
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
const seed = () => {
  const d = emptyData();
  d.medicines.push({ id: "a", name: "Fictional medicine", strength: "", quantity: 1, unit: "tablet", rules: { confirmed: true, minGapHours: 4 } });
  saveData(d);
};
it("records taken doses, calculates per-medicine next time, reloads and undoes", () => {
  seed();
  const view = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Taken now" }));
  fireEvent.click(screen.getByRole("button", { name: "Save taken dose" }));
  expect(loadData().data.entries).toHaveLength(1);
  expect(screen.getByText(/4 hour minimum gap/)).toBeInTheDocument();
  view.unmount();
  render(<App />);
  expect(screen.getByText(/4 hour minimum gap/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Taken now" }));
  fireEvent.click(screen.getByRole("button", { name: "Save taken dose" }));
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(loadData().data.entries).toHaveLength(1);
});
it("adds a log-only medicine without shared-ingredient or planning controls", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Add your first medicine" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Medicine name"), { target: { value: "Fictional" } });
  expect(within(dialog).queryByText(/shared ingredient/i)).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  expect(screen.getByText("No time to show")).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("button", { name: "Settings / About" }));
  expect(screen.queryByRole("heading", { name: "Shared limits" })).not.toBeInTheDocument();
});
it("does not claim success when browser storage fails", () => {
  seed(); render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Taken now" }));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  fireEvent.click(screen.getByRole("button", { name: "Save taken dose" }));
  expect(screen.getByRole("alert")).toHaveTextContent("The app did not save the data");
  expect(loadData().data.entries).toHaveLength(0);
});
it("shows Help and opens the complete legal notices in a dialog", async () => {
  const noticeText = "React and React DOM\n\nTHE SOFTWARE IS PROVIDED \"AS IS\".";
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(noticeText, { status: 200 }));
  render(<App />);
  const nav = within(screen.getByRole("navigation", { name: "Main navigation" }));
  fireEvent.click(nav.getByRole("button", { name: "Help" }));
  expect(screen.getByRole("heading", { name: "Use a course" })).toBeInTheDocument();
  fireEvent.click(nav.getByRole("button", { name: "Settings / About" }));
  expect(screen.getByText(`v${import.meta.env.VITE_APP_VERSION}`)).toBeInTheDocument();
  expect(screen.getByText("Source commit")).toBeInTheDocument();
  expect(screen.getByText("Build hash")).toBeInTheDocument();
  expect(screen.getByText("Built")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "View notices" }));
  const dialog = screen.getByRole("dialog", { name: "Third-party notices" });
  await waitFor(() => expect(within(dialog).getByText(/THE SOFTWARE IS PROVIDED/)).toBeInTheDocument());
  expect(within(dialog).getByRole("link", { name: "Open the text file" })).toHaveAttribute("href", "./THIRD_PARTY_NOTICES.txt");
  fireEvent.click(within(dialog).getByRole("button", { name: "Close dialog" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
