import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import { NewSiteDialog } from "./NewSiteDialog";
import { addClient } from "@/lib/clients/store";
import { saveSiteCard, setSite } from "@/lib/study/store";
import { tradePrefsStore } from "@/lib/study/tradePrefs";
import { yjsStore } from "@/lib/yjsStore";

beforeEach(async () => {
  localStorage.clear();
  await yjsStore.resetForTests();
});
afterEach(() => cleanup());

const open = () => render(<NewSiteDialog open onOpenChange={() => {}} dir={[]} onCreated={() => {}} initialJob />);

describe("NewSiteDialog: bieżąca branża", () => {
  const createElectric = () => {
    render(<NewSiteDialog open onOpenChange={() => {}} dir={[]} onCreated={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Elektryk" }));
    fireEvent.change(screen.getByLabelText("Nazwa budowy"), { target: { value: "Klonowa 3" } });
    fireEvent.click(screen.getByRole("button", { name: "Utwórz budowę" }));
  };

  it("nowa budowa przestawia branżę, gdy żadna budowa nie jest wybrana, a przy wybranej nie", () => {
    tradePrefsStore.set({ on: ["hydraulik", "elektryk"], def: "hydraulik" });
    createElectric();
    expect(tradePrefsStore.get().def).toBe("elektryk");

    cleanup();
    saveSiteCard("a", { name: "Lipowa 5", address: "", investor: "", trade: "hydraulik" });
    setSite("Lipowa 5");
    expect(tradePrefsStore.get().def).toBe("hydraulik");
    createElectric();
    expect(tradePrefsStore.get().def).toBe("hydraulik");
  });
});

describe("NewSiteDialog: klient z kartoteki (2.1)", () => {
  it("telefon i adres klienta wchodzą po wyjściu z pola, a nie przy pisaniu krótszej nazwy", () => {
    addClient({ name: "Jan", phone: "111 111 111", address1: "Krótka 1" });
    addClient({ name: "Jan Kowalski", phone: "222 222 222", address1: "Długa 2" });
    open();
    const client = screen.getByLabelText("Klient", { exact: true });
    const phone = screen.getByLabelText("Telefon") as HTMLInputElement;
    const address = screen.getByLabelText("Adres", { exact: true }) as HTMLInputElement;

    // Pisanie „Jan” przechodzi przez nazwę krótszego klienta — nic nie może się uzupełnić.
    fireEvent.change(client, { target: { value: "Jan" } });
    fireEvent.change(client, { target: { value: "Jan Kowalski" } });
    expect(phone.value).toBe("");
    expect(address.value).toBe("");

    fireEvent.blur(client);
    expect(phone.value).toBe("222 222 222");
    expect(address.value).toBe("Długa 2");
  });

  it("wyjście z pola nie nadpisuje już wpisanego telefonu i adresu, a nieznana nazwa nic nie zmienia", () => {
    addClient({ name: "Jan Kowalski", phone: "222 222 222", address1: "Długa 2" });
    open();
    const client = screen.getByLabelText("Klient", { exact: true });
    const phone = screen.getByLabelText("Telefon") as HTMLInputElement;
    fireEvent.change(phone, { target: { value: "600 000 000" } });
    fireEvent.change(client, { target: { value: "Jan Kowalski" } });
    fireEvent.blur(client);
    expect(phone.value).toBe("600 000 000");
    expect((screen.getByLabelText("Adres", { exact: true }) as HTMLInputElement).value).toBe("Długa 2");

    fireEvent.change(client, { target: { value: "Ktoś Obcy" } });
    fireEvent.blur(client);
    expect(phone.value).toBe("600 000 000");
  });

  it.each([["Ktoś Nowy", 1, 0], ["", 0, 1]])("po założeniu zlecenia jest jeden dymek (klient „%s”)", (name, asks, confirms) => {
    toastMock.mockClear();
    toastMock.success.mockClear();
    open();
    fireEvent.change(screen.getByLabelText("Nazwa zlecenia"), { target: { value: "Kran" } });
    fireEvent.change(screen.getByLabelText("Klient", { exact: true }), { target: { value: name } });
    fireEvent.click(screen.getByRole("button", { name: "Utwórz zlecenie" }));
    expect(toastMock).toHaveBeenCalledTimes(asks);
    expect(toastMock.success).toHaveBeenCalledTimes(confirms);
  });

  it("4.7: pole szablonu tylko, gdy jest z czego kopiować", () => {
    const { rerender } = render(<NewSiteDialog open onOpenChange={() => {}} dir={[]} onCreated={() => {}} />);
    expect(screen.queryByLabelText("Jak poprzednia budowa")).toBeNull();
    rerender(<NewSiteDialog open onOpenChange={() => {}} dir={[{ id: "l", name: "Lipowa 5" } as never]} onCreated={() => {}} />);
    expect(screen.getByLabelText("Jak poprzednia budowa")).toBeTruthy();
  });
});
