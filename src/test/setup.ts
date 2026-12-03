import "@testing-library/jest-dom";
import "fake-indexeddb/auto";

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
