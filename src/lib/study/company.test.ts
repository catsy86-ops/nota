import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { sellerStore, setSeller } from "@/lib/ksef/sellerPrefs";
import { bankAccountStore, companyNameStore, setBankAccount, setCompanyName } from "./companyPrefs";
import { answerCompanyQuestion, companyHeader, ensureCompany, getCompany, saveCompany, useCompanyQuestion } from "./company";

const EMPTY = { name: "", nip: "", address1: "", address2: "" };
beforeEach(() => { setSeller(EMPTY); setCompanyName(""); setBankAccount(""); });

describe("dane firmy (2.6)", () => {
  it("zapis trafia do nazwy na dokumentach, sprzedawcy na fakturze i konta; status VAT zostaje", () => {
    setSeller({ ...EMPTY, vat: "active" });
    saveCompany({ name: "Hydro Jan", nip: "526-025-02-74", address1: "Lipowa 5", address2: "30-001 Kraków", phone: "600 100 200", account: "12 3456" });
    expect(companyNameStore.get()).toBe("Hydro Jan");
    expect(sellerStore.get()).toMatchObject({ name: "Hydro Jan", nip: "5260250274", vat: "active", phone: "600 100 200" });
    expect(bankAccountStore.get()).toBe("12 3456");
    expect(companyHeader()).toBe("Hydro Jan\nNIP: 5260250274   ·   Lipowa 5, 30-001 Kraków   ·   tel. 600 100 200");
  });

  it("starsze dane: nazwa tylko na fakturze wystarcza, a zmiana telefonu nie skraca pełnej nazwy sprzedawcy", () => {
    setSeller({ ...EMPTY, name: "Jan Kowalski Hydraulik" });
    expect(companyHeader()).toBe("Jan Kowalski Hydraulik");
    setCompanyName("Hydro");
    saveCompany({ ...getCompany(), phone: "600" });
    expect(sellerStore.get()).toMatchObject({ name: "Jan Kowalski Hydraulik", phone: "600" });
    expect(companyNameStore.get()).toBe("Hydro");
  });

  it("pytanie: raz, tylko bez nazwy i przy oknie na ekranie; zamknięcie przerywa dokument i pyta następnym razem", async () => {
    expect(await ensureCompany()).toBe("");
    const { result, unmount } = renderHook(() => useCompanyQuestion());
    let doc: Promise<string | null> = Promise.resolve(null);
    act(() => { doc = ensureCompany(); });
    expect(result.current).toBe(true);
    act(() => answerCompanyQuestion("cancel"));
    expect(await doc).toBeNull();
    act(() => { doc = ensureCompany(); });
    act(() => { saveCompany({ ...getCompany(), name: "Hydro" }); answerCompanyQuestion("go"); });
    expect(await doc).toBe("Hydro");
    act(() => setCompanyName(""));
    act(() => setSeller({ ...EMPTY, asked: true }));
    expect(await ensureCompany()).toBe("");
    expect(result.current).toBe(false);
    unmount();
  });
});
