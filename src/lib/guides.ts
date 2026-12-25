import { POWLOKA, SIGNALS } from "@/lib/storage/names";
/**
 * Samouczek (2026-10-30): przewodnik na start z wyborem „co Cię interesuje”, osobny przewodnik
 * Pracy (przy pierwszym wejściu) i jednorazowe podpowiedzi w działach. Czyste dane i stan „widziane”;
 * widok w `components/guide/`.
 */

export type GuideArtId =
  | "welcome" | "style" | "capture"
  | "journal" | "site" | "points" | "material" | "billing"
  | "toggles" | "trades";

export interface GuideStep {
  id: string;
  art: GuideArtId;
  title: string;
  desc: string;
  /** Tekst na telefonie (inne przyciski i gesty); brak = ten sam. */
  phone?: string;
  /** Krótki znacznik na ilustracji, np. „30 dni”. */
  chip?: string;
}

/** Działy do wyboru na pierwszej karcie. Notatki są zawsze. */
export const INTERESTS = [
  { id: "today", label: "Dziś i Terminy" },
  { id: "shifts", label: "Grafik" },
  { id: "work", label: "Praca na budowie" },
] as const;
export type Interest = (typeof INTERESTS)[number]["id"];

/**
 * U15 planu wyglądu (2026-12-13): trzy karty zamiast dziewięciu — działy, styl, gotowe.
 * Opisy działów przeszły do jednorazowych podpowiedzi przy pierwszym wejściu (Dziś, Grafik, przewodnik Pracy).
 */
export const TOUR_STEPS: readonly GuideStep[] = [
  {
    id: "welcome", art: "welcome", title: "Witaj w notkach",
    desc: "Notatki, terminy, grafik i dziennik budowy w jednym zeszycie. Zaznacz, czego używasz.",
  },
  {
    id: "style", art: "style", title: "Wybierz wygląd",
    desc: "Każdy styl ma wersję jasną i ciemną. Pozostałe style są w Ustawieniach, w części Wygląd.",
  },
  {
    id: "ready", art: "capture", title: "Gotowe, pisz",
    desc: "Kliknij pole „Zapisz notatkę…” na górze i pisz. Zapisuje się samo.",
    phone: "Stuknij duży + na dole i pisz. Zapisuje się samo.",
  },
];

/** Style do wyboru na karcie „Wybierz wygląd”: domyślny, jasny do słońca, ciemny i spokojny jasny. */
export const TOUR_SKINS = ["zeszyt", "odblask", "plan", "kafle"] as const;

/** Gdzie szukać wybranych działów — lista na karcie „Gotowe” (kolejność stała). */
const WHERE: Record<Interest, { label: string; desc: string; phone: string }> = {
  today: { label: "Dziś i Terminy", desc: "w panelu po lewej", phone: "na dolnym pasku" },
  shifts: { label: "Grafik", desc: "w panelu po lewej", phone: "w menu „Więcej”" },
  work: { label: "Praca", desc: "w panelu po lewej", phone: "w menu „Więcej”" },
};

export function readyTips(interests: ReadonlySet<Interest>, phone: boolean): { id: Interest; label: string; where: string }[] {
  return INTERESTS.filter((i) => interests.has(i.id)).map((i) => ({ id: i.id, label: WHERE[i.id].label, where: phone ? WHERE[i.id].phone : WHERE[i.id].desc }));
}

/** Przewodnik Pracy: od wpisu do rozliczenia, w kolejności dnia na budowie. */
export const WORK_STEPS: GuideStep[] = [
  {
    id: "journal", art: "journal", chip: "+ Wpis", title: "Wpis z budowy",
    desc: "„+ Wpis” otwiera arkusz: rodzaj (zrobione, problem, notatka), tekst albo dyktowanie, zdjęcia, kształtki i rury. Zestawy dodają typowy materiał jednym stuknięciem.",
    phone: "Stuknij + na dole: rodzaj (zrobione, problem, notatka), tekst albo dyktowanie, zdjęcia, kształtki i rury. Zestawy dodają typowy materiał jednym stuknięciem.",
  },
  {
    id: "site", art: "site", chip: "Wchodzę", title: "Karta budowy",
    desc: "Kliknij nazwę budowy w dzienniku. Na górze liczniki: etapy, punkty, braki i to, co trzeba zamówić. „Wchodzę” i „Wychodzę” liczą czas na budowie.",
    phone: "Stuknij nazwę budowy w dzienniku. Na górze liczniki: etapy, punkty, braki i to, co trzeba zamówić. „Wchodzę” i „Wychodzę” liczą czas na budowie.",
  },
  {
    id: "points", art: "points", chip: "Z C K", title: "Punkty w pomieszczeniach",
    desc: "W panelu „Punkty” dodaj łazienkę albo kuchnię z gotowego szablonu. Każdy punkt ma trzy kroki: podejście, próba, biały montaż. Zdjęcie punktu trafia do protokołu odbioru.",
  },
  {
    id: "material", art: "material", chip: "braki", title: "Materiał i zamówienia",
    desc: "Braki zapisane we wpisach zbierają się w karcie budowy. Z nich zrobisz zamówienie do hurtowni, wysłane jako tekst.",
  },
  {
    id: "billing", art: "billing", chip: "zł", title: "Rozliczenie i raport",
    desc: "Panel „Rozliczenie”: godziny, od punktu albo ryczałt, zaliczki i „Zostało do zapłaty”. „Raport” wysyła szefowi podsumowanie dnia albo tygodnia.",
  },
];

/** Jak przełączać branże Pracy: włączenie, nowa budowa, zmiana w karcie, dwie naraz, wyłączenie. */
export const TRADE_STEPS: readonly GuideStep[] = [
  {
    id: "trade-switch", art: "trades", title: "Przełącz obok tytułu",
    desc: "W Pracy kliknij nazwę branży obok tytułu i wybierz drugą. Ekran przejdzie na ostatnią budowę tej branży, a nowe budowy też ją dostaną. Wybór budowy innej branży przełącza ją sam.",
    phone: "W Pracy stuknij nazwę branży obok tytułu i wybierz drugą. Ekran przejdzie na ostatnią budowę tej branży, a nowe budowy też ją dostaną. Wybór budowy innej branży przełącza ją sam.",
  },
  {
    id: "trade-new", art: "trades", chip: "nowa", title: "Branża nowej budowy",
    desc: "Nowa budowa dostaje bieżącą branżę. Inną wybierzesz w oknie „Nowa budowa”, a etapy, punkty, materiał, listy i dokumenty ustawią się same.",
  },
  {
    id: "trade-change", art: "site", chip: "Papiery", title: "Zmiana branży budowy",
    desc: "Otwórz kartę budowy, wejdź w „Papiery” i na dole wybierz „Branża”. Zrobione i własne etapy, punkty, materiał i wpisy zostają. „Cofnij” przywraca poprzednią listę etapów.",
  },
  {
    id: "trade-mix", art: "points", chip: "+ etapy", title: "Dwie branże na jednej budowie",
    desc: "Remont z wodą i prądem: pod etapami kliknij „Etapy: Elektryk” albo „Etapy: Hydraulik”, a kroki drugiej branży dojdą do listy. Jej punkty są na końcu listy „Dodaj punkt”.",
    phone: "Remont z wodą i prądem: pod etapami stuknij „Etapy: Elektryk” albo „Etapy: Hydraulik”, a kroki drugiej branży dojdą do listy. Jej punkty są na końcu listy „Dodaj punkt”.",
  },
  {
    id: "trade-off", art: "toggles", chip: "jedna", title: "Jedna branża, bez pytań",
    desc: "Wyłącz w Ustawieniach tę, której nie używasz. Nowa budowa przestanie pytać o branżę, a budowy i wpisy zostaną. Bez Hydraulika chowa się też Nauka, postęp zostaje.",
  },
];

// ── Stan „widziane” ───────────────────────────────────────────────────────────────────────────

/** Przewodnik na start (wartość „1” jak dawniej, starsze dane i testy dalej działają). */
export const TOUR_SEEN_KEY = POWLOKA.tourSeen;
/** Przewodniki działów i podpowiedzi: `{ "work": 1, "shifts-hint": 1 }`. */
export const GUIDES_SEEN_KEY = POWLOKA.guidesSeen;
/** Ustawione w testach, które sprawdzają samo pokazywanie się podpowiedzi. */
const GUIDES_FORCE_KEY = POWLOKA.guidesForce;

/** P0.6 Pracy: trzy podpowiedzi przy pierwszym użyciu (przytrzymanie wpisu, segmenty karty, „Zakończ dzień”). */
export type GuideId = "work" | "today-hint" | "shifts-hint" | "journal-hold-hint" | "card-segments-hint" | "end-day-hint";

function readSeen(): Record<string, unknown> {
  try {
    const v = JSON.parse(localStorage.getItem(GUIDES_SEEN_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function guideSeen(id: GuideId): boolean {
  return readSeen()[id] === 1;
}

export function markGuideSeen(id: GuideId): void {
  try { localStorage.setItem(GUIDES_SEEN_KEY, JSON.stringify({ ...readSeen(), [id]: 1 })); } catch { /* prywatne okno */ }
}

/**
 * Czy pokazać przewodnik działu sam z siebie. Nie w automatycznych testach (`navigator.webdriver`),
 * bo okno zasłoniłoby ekran w setkach testów e2e; testy samouczka ustawiają `GUIDES_FORCE_KEY`.
 */
export function shouldAutoShow(id: GuideId, env: { webdriver: boolean; forced: boolean } = autoEnv()): boolean {
  if (env.webdriver && !env.forced) return false;
  return !guideSeen(id);
}

/**
 * W2.2 planu „Praca w pracy”: miejsce na jednorazową podpowiedź (`OnceHint`) — najwyżej jedna naraz w całej aplikacji.
 * Zajmowane w efekcie, nie w renderze: zakładki Pracy żyją w `<Activity>`, które renderuje ukryte zakładki z wyprzedzeniem.
 */
let hintSlot: GuideId | null = null;
const slotListeners = new Set<() => void>();
const setHintSlot = (next: GuideId | null) => { if (hintSlot === next) return; hintSlot = next; slotListeners.forEach((l) => l()); };
export const getHintSlot = () => hintSlot;
export function subscribeHintSlot(l: () => void): () => void { slotListeners.add(l); return () => { slotListeners.delete(l); }; }
/**
 * Pierwszeństwo przy zajętym miejscu: podpowiedź w oknie leży przed oczami, ta z ekranu pod spodem jest zasłonięta.
 * Brak wpisu = 0. Wyparta podpowiedź czeka do kolejnego wejścia na swój ekran, jak przy zajętym miejscu.
 */
const HINT_PRIORITY: Partial<Record<GuideId, number>> = { "card-segments-hint": 1 };
const priority = (id: GuideId) => HINT_PRIORITY[id] ?? 0;
/** Zajmuje miejsce dla `id`, gdy jest wolne albo zajęte przez podpowiedź o niższym pierwszeństwie; inaczej nic. */
export function claimHintSlot(id: GuideId): void {
  if (hintSlot === null || hintSlot === id || priority(id) > priority(hintSlot)) setHintSlot(id);
}
export function releaseHintSlot(id: GuideId): void { if (hintSlot === id) setHintSlot(null); }
/** Tylko dla testów. */
export function resetHintSlot(): void { setHintSlot(null); }

function autoEnv() {
  let forced = false;
  try { forced = localStorage.getItem(GUIDES_FORCE_KEY) === "1"; } catch { /* brak dostępu */ }
  return { webdriver: typeof navigator !== "undefined" && navigator.webdriver === true, forced };
}

/** Otwiera przewodnik z dowolnego miejsca (menu, karta przewodnika na start). */
export const GUIDE_EVENT = SIGNALS.guide;
export const openGuide = (id: GuideId) => window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: id }));
