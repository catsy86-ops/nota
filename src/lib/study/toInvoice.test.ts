import { describe, expect, it } from "vitest";
import type { Job } from "./jobs";
import { jobsToInvoice } from "./toInvoice";

const item = { id: "q1", kind: "labor" as const, name: "Robota", qty: 1, unit: "usł.", price: 100, order: 0 };
const job = (status: Job["status"], statusAt: number, items = [item]): Job => ({ status, statusAt, created: 1, items });

describe("jobsToInvoice", () => {
  it("zrobione bez faktury, najdłużej czekające pierwsze", () => {
    const jobs = new Map([["b", job("done", 20)], ["a", job("done", 10)], ["c", job("booked", 5)], ["d", job("paid", 5)]]);
    expect(jobsToInvoice(jobs, new Set()).map((r) => r.siteId)).toEqual(["a", "b"]);
  });

  it("pomija zlecenia z fakturą", () => {
    const jobs = new Map([["a", job("done", 1)], ["b", job("done", 2)]]);
    expect(jobsToInvoice(jobs, new Set(["a"])).map((r) => r.siteId)).toEqual(["b"]);
  });

  it("zlecenie bez pozycji wyceny nie trafia na listę", () => {
    expect(jobsToInvoice(new Map([["a", job("done", 1, [])]]), new Set())).toEqual([]);
  });
});
