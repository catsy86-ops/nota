import { describe, expect, it } from "vitest";
import { reliabilityChecks, vendorHint } from "./reliability";

describe("niezawodność alarmów (A2 planu powiadomień)", () => {
  it("trzy kontrole w stałej kolejności, stan z telefonu", () => {
    const checks = reliabilityChecks({ notifications: true, exact: false, battery: false, manufacturer: "Google" });
    expect(checks.map((c) => [c.id, c.ok])).toEqual([["notifications", true], ["exact", false], ["battery", false]]);
    expect(checks[2].hint).toContain("uśpić");
  });

  it("wskazówka producenta po nazwie z Build.MANUFACTURER", () => {
    expect(vendorHint("Xiaomi")?.name).toBe("Xiaomi");
    expect(vendorHint("POCO")?.name).toBe("Xiaomi");
    expect(vendorHint("samsung")?.hint).toContain("uśpionych");
    expect(vendorHint("HONOR")?.name).toBe("Huawei");
    expect(vendorHint("Google")).toBeNull();
  });

  it("bez wtyczki Java (bateria nieznana): dwa wiersze, ostrzeżenie o dokładnych alarmach zostaje", () => {
    const checks = reliabilityChecks({ notifications: true, exact: false, battery: null, manufacturer: "" });
    expect(checks.map((c) => [c.id, c.ok])).toEqual([["notifications", true], ["exact", false]]);
  });
});
