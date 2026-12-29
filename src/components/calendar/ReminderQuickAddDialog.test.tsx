import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReminderQuickAddDialog } from "./ReminderQuickAddDialog";

function setup() {
  const onCreateNote = vi.fn();
  render(
    <ReminderQuickAddDialog open onOpenChange={() => {}} day={new Date(2030, 5, 3)} notes={[]} onCreateNote={onCreateNote} onAttachReminder={vi.fn()} />,
  );
  return onCreateNote;
}

describe("ReminderQuickAddDialog — powtarzanie z wpisu (Fala 2.8)", () => {
  it("„codziennie 9:30 leki” tworzy notatkę z regułą daily i tytułem „leki”", () => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: "codziennie 9:30 leki" } });
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    expect(onCreateNote).toHaveBeenCalledTimes(1);
    const [title, , repeat] = onCreateNote.mock.calls[0];
    expect(title).toBe("leki");
    expect(repeat).toEqual({ kind: "daily" });
  });

  it("„w każdy poniedziałek siłownia” ustawia dzień tygodnia i wypada w poniedziałek", () => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: "w każdy poniedziałek siłownia" } });
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    const [title, at, repeat] = onCreateNote.mock.calls[0];
    expect(title).toBe("siłownia");
    expect(repeat).toEqual({ kind: "weekdays", days: [1] });
    expect(new Date(at).getDay()).toBe(1);
  });

  it.each([
    ["co 10 dni od wykonania filtr wody", "filtr wody", { kind: "afterDone", every: 10 }],
    ["co 10 dni filtr wody", "filtr wody", { kind: "every", every: 10 }],
    ["w pierwszy poniedziałek miesiąca przegląd auta", "przegląd auta", { kind: "nthWeekday", days: [1], nth: 1 }],
  ])("T2: „%s”", (text, title, rule) => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    expect(onCreateNote.mock.calls[0][0]).toBe(title);
    expect(onCreateNote.mock.calls[0][2]).toEqual(rule);
  });

  it.each([
    ["jutro 7.30 dentysta", "dentysta", [7, 30]],
    ["pt o 14.05 odbiór", "odbiór", [14, 5]],
    ["codziennie 7.30 leki", "leki", [7, 30]],
  ])("godzina z kropką: „%s”", (text, title, clock) => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: text } });
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    const at = new Date(onCreateNote.mock.calls[0][1]);
    expect(onCreateNote.mock.calls[0][0]).toBe(title);
    expect([at.getHours(), at.getMinutes()]).toEqual(clock);
  });

  it("kwota po dniu zostaje w tytule („jutro 2.50 zł oddać”)", () => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: "jutro 2.50 zł oddać" } });
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    expect(onCreateNote.mock.calls[0][0]).toBe("2.50 zł oddać");
  });

  it("T1: „Wcześniej” idzie z nowym terminem", () => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: "dentysta" } });
    fireEvent.click(screen.getByRole("button", { name: "1 h" }));
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    expect(onCreateNote.mock.calls[0][5]).toBe(60);
  });

  it("zwykły tytuł bez frazy zostaje bez powtarzania", () => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: "kupić chleb" } });
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    expect(onCreateNote.mock.calls[0][2]).toEqual({ kind: "none" });
  });

  it("po rozpoznaniu „codziennie” można ręcznie wybrać „Nigdy” i reguła z wpisu nie wraca", () => {
    const onCreateNote = setup();
    fireEvent.change(screen.getByPlaceholderText("Co masz do zrobienia?"), { target: { value: "codziennie leki" } });
    const select = screen.getByLabelText("Powtarzanie") as HTMLSelectElement;
    expect(select.value).toBe("daily");
    fireEvent.change(select, { target: { value: "none" } });
    expect((screen.getByLabelText("Powtarzanie") as HTMLSelectElement).value).toBe("none");
    fireEvent.click(screen.getByRole("button", { name: /Utwórz notatkę z terminem/ }));
    expect(onCreateNote.mock.calls[0][2]).toEqual({ kind: "none" });
  });
});
