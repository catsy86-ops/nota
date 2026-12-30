import "@testing-library/jest-dom";
import "fake-indexeddb/auto";
import { afterAll } from "vitest";

// Timer, który przeżyje ostatni test w pliku, odpala po zdjęciu jsdom: „window is not defined” i czerwone CI mimo
// zielonych testów (sonner usuwa dymek 200 ms po zamknięciu, także po odmontowaniu). Po pliku nic już nie czeka.
const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
const tracked = <T extends typeof setTimeout | typeof setInterval>(timer: T): T => new Proxy(timer, {
  apply(target, self, args) {
    const id = Reflect.apply(target, self, args) as ReturnType<typeof setTimeout>;
    pendingTimers.add(id);
    return id;
  },
});
globalThis.setTimeout = tracked(globalThis.setTimeout);
globalThis.setInterval = tracked(globalThis.setInterval);
afterAll(() => {
  pendingTimers.forEach((id) => { clearTimeout(id); clearInterval(id); });
  pendingTimers.clear();
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// jsdom nie ma ResizeObserver; komponenty Radix (np. Checkbox) z niego korzystają.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// jsdom nie ma `Element.scrollBy` (przeglądarki tak); oś dnia przewija się nim do linii „teraz”.
if (typeof Element.prototype.scrollBy !== "function") {
  Element.prototype.scrollBy = function scrollBy(this: Element, opts?: ScrollToOptions | number, y?: number) {
    const top = typeof opts === "number" ? (y ?? 0) : (opts?.top ?? 0);
    this.scrollTop += top;
  } as Element["scrollBy"];
}
