import { dateDmy } from "@/lib/dateFormat";
import type { PressureTest } from "./pressureTest";
import { testVerdict } from "./pressureTest";
import { slopePercent } from "./slope";

/**
 * Język dokumentu dla klienta (krok 56a planu języków): aplikacja zostaje po polsku, a protokół wychodzi po polsku,
 * niemiecku albo angielsku. Kluczem jest polski tekst, jak w gettext, więc fabryczne nazwy (etapy, punkty, lista przed
 * odbiorem) tłumaczą się bez zmiany danych, a nazwa zmieniona przez użytkownika nie trafia w słownik i zostaje po polsku.
 * Słowa niemieckie są robocze do poprawek osoby znającej tamtejsze odbiory (`docs/plan-jezyki-2026-12-29.md`).
 */
export type DocLang = "pl" | "de" | "en";
export const DOC_LANGS: readonly DocLang[] = ["pl", "de", "en"];
export const DOC_LANG_LABEL: Record<DocLang, string> = { pl: "Polski", de: "Niemiecki", en: "Angielski" };

const isDocLang = (v: unknown): v is DocLang => DOC_LANGS.includes(v as DocLang);
/** Język z karty budowy; brak albo język z nowszej wersji = polski. */
export const docLangOf = (site: { docLang?: string } | null | undefined): DocLang => (isDocLang(site?.docLang) ? site.docLang : "pl");

const DE = {
  // Nagłówki i strony
  "Protokół odbioru instalacji wodno-kanalizacyjnej": "Abnahmeprotokoll Sanitärinstallation",
  "Protokół odbioru częściowego instalacji wodno-kanalizacyjnej": "Teilabnahmeprotokoll Sanitärinstallation",
  "Protokół odbioru instalacji wod-kan": "Abnahmeprotokoll Sanitärinstallation",
  "Protokół odbioru częściowego instalacji wod-kan": "Teilabnahmeprotokoll Sanitärinstallation",
  "Protokół odbioru instalacji elektrycznej": "Abnahmeprotokoll Elektroinstallation",
  "Protokół odbioru częściowego instalacji elektrycznej": "Teilabnahmeprotokoll Elektroinstallation",
  "Protokół odbioru": "Abnahmeprotokoll",
  "Zakres odbioru": "Umfang der Abnahme",
  "Adres": "Adresse",
  "Inwestor": "Auftraggeber",
  "inwestor": "Auftraggeber",
  "Wykonawca": "Auftragnehmer",
  "Okres prac": "Ausführungszeitraum",
  "Data protokołu": "Datum des Protokolls",
  "Zakres prac (etapy)": "Leistungsumfang (Bauabschnitte)",
  "Punkty": "Anschlüsse",
  "gotowe": "fertig",
  "do zrobienia": "noch offen",
  "Lista kontrolna przed odbiorem": "Checkliste vor der Abnahme",
  "sprawdzone": "geprüft",
  "nie sprawdzone": "nicht geprüft",
  "Punkty — przed zakryciem i po montażu": "Anschlüsse — vor dem Verschließen und nach der Montage",
  "przed zakryciem": "vor dem Verschließen",
  "po montażu": "nach der Montage",
  "wymiary": "Maße",
  "Próby szczelności": "Dichtheitsprüfungen",
  "Brak protokołów prób w dzienniku.": "Keine Prüfprotokolle vorhanden.",
  "Odczyty": "Messwerte",
  "Spadki rur (pomiar orientacyjny z telefonu)": "Rohrgefälle (Richtwert, mit dem Smartphone gemessen)",
  "Spadek": "Gefälle",
  "Czujnik telefonu myli się o ok. 0,1–0,2°; pomiar nie zastępuje poziomicy.": "Der Sensor des Smartphones hat eine Abweichung von ca. 0,1–0,2°. Die Messung ersetzt keine Wasserwaage.",
  "Uwagi": "Offene Mängel",
  "Uwagi (otwarte problemy)": "Offene Mängel",
  "Brak uwag — wszystkie zgłoszone problemy rozwiązane.": "Keine offenen Mängel — alle gemeldeten Probleme sind behoben.",
  "bez opisu": "ohne Beschreibung",
  "odpowiedzialny": "verantwortlich",
  "termin": "Frist",
  "po naprawie": "nach der Mängelbeseitigung",
  "Zdjęcia": "Fotos",
  "Zdjęcie": "Foto",
  "Zdjęcie z budowy": "Foto von der Baustelle",
  "Dokumentacja zdjęciowa": "Fotodokumentation",
  "Pozostałe": "Weitere",
  "więcej — w paczce ZIP budowy.": "weitere Fotos auf Anfrage.",
  "Podpisy": "Unterschriften",
  "Podpis": "Unterschrift",
  "data i podpis": "Datum und Unterschrift",
  "Odbiór podpisał": "Abnahme unterschrieben von",
  "treść zmieniono po podpisie": "Inhalt nach der Unterschrift geändert",
  "obraz podpisu niedostępny": "Unterschrift nicht als Bild verfügbar",
  "bez imienia": "ohne Namen",
  "Podpisał": "Unterschrieben von",
  "Data": "Datum",
  "Strona": "Seite",
  "z": "von",
  "zdjęcia nie udało się wczytać": "Foto konnte nicht geladen werden",
  "Odcisk dokumentu": "Dokument-Fingerabdruck",

  // Protokół próby szczelności
  "Protokół z próby szczelności instalacji wodociągowej": "Protokoll der Dichtheitsprüfung – Trinkwasserinstallation",
  "Protokół z próby szczelności instalacji centralnego ogrzewania": "Protokoll der Dichtheitsprüfung – Heizungsinstallation",
  "Protokół z próby szczelności instalacji kanalizacyjnej": "Protokoll der Dichtheitsprüfung – Abwasserinstallation",
  "Protokół z próby szczelności instalacji gazowej": "Protokoll der Dichtheitsprüfung – Gasinstallation",
  "Data próby": "Datum der Prüfung",
  "Medium próby": "Prüfmedium",
  "Przebieg próby": "Prüfungsverlauf",
  "Ciśnienie początkowe": "Anfangsdruck",
  "Ciśnienie końcowe": "Enddruck",
  "Czas próby": "Prüfdauer",
  "Czas obserwacji": "Beobachtungsdauer",
  "Spadek ciśnienia": "Druckabfall",
  "Wynik": "Ergebnis",
  "Wynik próby": "Prüfergebnis",
  "instalacja szczelna": "Die Installation ist dicht",
  "instalacja nieszczelna": "Die Installation ist undicht",
  "Manometr": "Manometer",
  "Uwagi do próby": "Bemerkungen",
  "Inwestor / kierownik": "Auftraggeber / Bauleiter",
  "Formularz bez obliczeń: aplikacja nie ocenia próby instalacji gazowej. Wynik wpisuje i potwierdza podpisem osoba z uprawnieniami.":
    "Formular ohne Berechnung: Die App bewertet die Prüfung der Gasinstallation nicht. Das Ergebnis wird von einer dazu berechtigten Fachkraft eingetragen und mit Unterschrift bestätigt.",
  "Próba szczelności": "Dichtheitsprüfung",
  "Próba na zalanie": "Dichtheitsprüfung mit Wasserfüllung",
  "powietrze": "Luft",
  "woda": "Wasser",
  "woda (zalanie)": "Wasser (Füllung)",
  "kanalizacja": "Abwasser",
  "spadek": "Druckabfall",
  "szczelna": "dicht",
  "nieszczelna": "undicht",
  "wynik wpisuje osoba z uprawnieniami": "Ergebnis trägt eine berechtigte Fachkraft ein",
  "wynik do wpisania": "Ergebnis noch einzutragen",

  // Etapy i kroki
  "Kanalizacja podposadzkowa": "Grundleitungen unter der Bodenplatte",
  "Rozprowadzenie wody": "Trinkwasserleitungen",
  "Piony i podejścia kanalizacji": "Fallleitungen und Abwasseranschlüsse",
  "Zakrycie instalacji": "Verschließen der Installation",
  "Biały montaż": "Fertigmontage",
  "Odbiór": "Abnahme",
  "Trasowanie": "Anzeichnen der Leitungswege",
  "Bruzdy i puszki": "Schlitze und Dosen",
  "Kable": "Leitungsverlegung",
  "Zdjęcia przed zakryciem": "Fotos vor dem Verschließen",
  "Rozdzielnica": "Verteiler",
  "Osprzęt": "Schalter und Steckdosen",
  "Pomiary": "Messungen",
  "podejście": "Rohinstallation",
  "próba": "Dichtheitsprüfung",
  "biały montaż": "Fertigmontage",
  "kabel": "Leitung verlegt",
  "osprzęt": "Gerät montiert",
  "pomiar": "Messung",

  // Lista przed odbiorem
  "Zawory odcinające opisane": "Absperrventile beschriftet",
  "Syfony zalane wodą": "Siphons mit Wasser gefüllt",
  "Baterie bez przecieków": "Armaturen ohne Leckagen",
  "Izolacje rur kompletne": "Rohrdämmung vollständig",
  "Zdjęcia wszystkich punktów": "Fotos aller Anschlüsse vorhanden",
  "Instrukcje i karty gwarancyjne przekazane": "Bedienungsanleitungen und Garantieunterlagen übergeben",
  "Obwody opisane w rozdzielnicy": "Stromkreise im Verteiler beschriftet",
  "Gniazda i oświetlenie sprawdzone": "Steckdosen und Beleuchtung geprüft",
  "Pomiary zapisane i podpisane": "Messungen protokolliert und unterschrieben",
  "Zdjęcia sprzed zakrycia przekazane": "Fotos vor dem Verschließen übergeben",

  // Punkty
  "Z": "KW",
  "C": "WW",
  "K": "AW",
  "Umywalka": "Waschtisch",
  "WC (stelaż)": "WC mit Vorwandelement",
  "WC kompakt": "Stand-WC mit Spülkasten",
  "Prysznic": "Dusche",
  "Wanna": "Badewanne",
  "Odpływ liniowy": "Duschrinne",
  "Pralka": "Waschmaschine",
  "Zlew": "Spüle",
  "Zmywarka": "Geschirrspüler",
  "Zawór ogrodowy": "Außenwasserhahn",
  "Kocioł": "Heizkessel",
  "Inny": "Sonstiges",
  "Gniazdo": "Steckdose",
  "Gniazdo podwójne": "Doppelsteckdose",
  "Gniazdo IP44": "Steckdose IP44",
  "Włącznik": "Lichtschalter",
  "Włącznik schodowy": "Wechselschalter",
  "Oświetlenie": "Beleuchtung",
  "Siła 400 V": "Drehstromanschluss 400 V",
  "Płyta": "Kochfeld",
  "Ładowarka auta": "Wallbox",
  "Internet": "Netzwerkdose",
  "Domofon": "Türsprechanlage",
  "Czujnik ruchu": "Bewegungsmelder",
  "Rolety": "Rollläden",

  // Pomieszczenia i podpisy zdjęć
  "Łazienka": "Bad",
  "Kuchnia": "Küche",
  "Pokój": "Zimmer",
  "Kotłownia": "Heizungsraum",
  "Przed zakryciem": "Vor dem Verschließen",
} as const;

/** Tekst dokumentu, który ma tłumaczenie; brak wpisu zatrzymuje typecheck, nie wydruk. */
export type DocText = keyof typeof DE;

const EN: Record<DocText, string> = {
  "Protokół odbioru instalacji wodno-kanalizacyjnej": "Plumbing handover certificate",
  "Protokół odbioru częściowego instalacji wodno-kanalizacyjnej": "Plumbing partial handover certificate",
  "Protokół odbioru instalacji wod-kan": "Plumbing handover certificate",
  "Protokół odbioru częściowego instalacji wod-kan": "Plumbing partial handover certificate",
  "Protokół odbioru instalacji elektrycznej": "Electrical handover certificate",
  "Protokół odbioru częściowego instalacji elektrycznej": "Electrical partial handover certificate",
  "Protokół odbioru": "Handover certificate",
  "Zakres odbioru": "Areas handed over",
  "Adres": "Address",
  "Inwestor": "Client",
  "inwestor": "client",
  "Wykonawca": "Contractor",
  "Okres prac": "Work period",
  "Data protokołu": "Certificate date",
  "Zakres prac (etapy)": "Scope of work (stages)",
  "Punkty": "Connection points",
  "gotowe": "complete",
  "do zrobienia": "to do",
  "Lista kontrolna przed odbiorem": "Pre-handover checklist",
  "sprawdzone": "checked",
  "nie sprawdzone": "not checked",
  "Punkty — przed zakryciem i po montażu": "Connection points — before closing up and after fitting",
  "przed zakryciem": "before closing up",
  "po montażu": "after fitting",
  "wymiary": "dimensions",
  "Próby szczelności": "Leak tests",
  "Brak protokołów prób w dzienniku.": "No test records available.",
  "Odczyty": "Readings",
  "Spadki rur (pomiar orientacyjny z telefonu)": "Pipe falls (indicative, measured with a phone)",
  "Spadek": "Fall",
  "Czujnik telefonu myli się o ok. 0,1–0,2°; pomiar nie zastępuje poziomicy.": "The phone sensor is accurate to about 0.1–0.2°. This reading does not replace a spirit level.",
  "Uwagi": "Outstanding defects",
  "Uwagi (otwarte problemy)": "Outstanding defects",
  "Brak uwag — wszystkie zgłoszone problemy rozwiązane.": "No outstanding defects — all reported problems have been resolved.",
  "bez opisu": "no description",
  "odpowiedzialny": "responsible",
  "termin": "due",
  "po naprawie": "after repair",
  "Zdjęcia": "Photos",
  "Zdjęcie": "Photo",
  "Zdjęcie z budowy": "Site photo",
  "Dokumentacja zdjęciowa": "Photo record",
  "Pozostałe": "Other",
  "więcej — w paczce ZIP budowy.": "more photos available on request.",
  "Podpisy": "Signatures",
  "Podpis": "Signature",
  "data i podpis": "date and signature",
  "Odbiór podpisał": "Handover signed by",
  "treść zmieniono po podpisie": "content changed after signing",
  "obraz podpisu niedostępny": "signature image not available",
  "bez imienia": "name not given",
  "Podpisał": "Signed by",
  "Data": "Date",
  "Strona": "Page",
  "z": "of",
  "zdjęcia nie udało się wczytać": "photo could not be loaded",
  "Odcisk dokumentu": "Document fingerprint",

  "Protokół z próby szczelności instalacji wodociągowej": "Leak test certificate – water supply",
  "Protokół z próby szczelności instalacji centralnego ogrzewania": "Leak test certificate – central heating",
  "Protokół z próby szczelności instalacji kanalizacyjnej": "Leak test certificate – drainage",
  "Protokół z próby szczelności instalacji gazowej": "Leak test certificate – gas",
  "Data próby": "Test date",
  "Medium próby": "Test medium",
  "Przebieg próby": "Test details",
  "Ciśnienie początkowe": "Initial pressure",
  "Ciśnienie końcowe": "Final pressure",
  "Czas próby": "Test duration",
  "Czas obserwacji": "Observation time",
  "Spadek ciśnienia": "Pressure drop",
  "Wynik": "Result",
  "Wynik próby": "Test result",
  "instalacja szczelna": "no leaks found",
  "instalacja nieszczelna": "leak found",
  "Manometr": "Pressure gauge",
  "Uwagi do próby": "Notes",
  "Inwestor / kierownik": "Client / site manager",
  "Formularz bez obliczeń: aplikacja nie ocenia próby instalacji gazowej. Wynik wpisuje i potwierdza podpisem osoba z uprawnieniami.":
    "Form without calculations: the app does not assess gas installation tests. The result is entered and signed by a qualified person.",
  "Próba szczelności": "Leak test",
  "Próba na zalanie": "Water fill test",
  "powietrze": "air",
  "woda": "water",
  "woda (zalanie)": "water (fill test)",
  "kanalizacja": "drainage",
  "spadek": "pressure drop",
  "szczelna": "no leaks found",
  "nieszczelna": "leak found",
  "wynik wpisuje osoba z uprawnieniami": "result to be entered by a qualified person",
  "wynik do wpisania": "result to be entered",

  "Kanalizacja podposadzkowa": "Underfloor drainage",
  "Rozprowadzenie wody": "Water pipework",
  "Piony i podejścia kanalizacji": "Soil stacks and waste connections",
  "Zakrycie instalacji": "Closing up walls and floors",
  "Biały montaż": "Second fix",
  "Odbiór": "Handover",
  "Trasowanie": "Marking out cable routes",
  "Bruzdy i puszki": "Chases and back boxes",
  "Kable": "Cabling",
  "Zdjęcia przed zakryciem": "Photos before closing up",
  "Rozdzielnica": "Consumer unit",
  "Osprzęt": "Switches and sockets",
  "Pomiary": "Electrical testing",
  "podejście": "first fix",
  "próba": "leak test",
  "biały montaż": "second fix",
  "kabel": "cable run",
  "osprzęt": "accessory fitted",
  "pomiar": "tested",

  "Zawory odcinające opisane": "Isolation valves labelled",
  "Syfony zalane wodą": "Traps filled with water",
  "Baterie bez przecieków": "Taps free of leaks",
  "Izolacje rur kompletne": "Pipe insulation complete",
  "Zdjęcia wszystkich punktów": "Photos of all connection points taken",
  "Instrukcje i karty gwarancyjne przekazane": "Manuals and warranty documents handed over",
  "Obwody opisane w rozdzielnicy": "Circuits labelled in the consumer unit",
  "Gniazda i oświetlenie sprawdzone": "Sockets and lighting checked",
  "Pomiary zapisane i podpisane": "Test results recorded and signed",
  "Zdjęcia sprzed zakrycia przekazane": "Photos before closing up handed over",

  "Z": "CW",
  "C": "HW",
  "K": "WW",
  "Umywalka": "Washbasin",
  "WC (stelaż)": "Wall-hung WC",
  "WC kompakt": "Close-coupled WC",
  "Prysznic": "Shower",
  "Wanna": "Bath",
  "Odpływ liniowy": "Linear shower drain",
  "Pralka": "Washing machine",
  "Zlew": "Kitchen sink",
  "Zmywarka": "Dishwasher",
  "Zawór ogrodowy": "Outside tap",
  "Kocioł": "Boiler",
  "Inny": "Other",
  "Gniazdo": "Socket",
  "Gniazdo podwójne": "Double socket",
  "Gniazdo IP44": "IP44 socket",
  "Włącznik": "Light switch",
  "Włącznik schodowy": "Two-way switch",
  "Oświetlenie": "Lighting",
  "Siła 400 V": "400 V three-phase supply",
  "Płyta": "Hob",
  "Ładowarka auta": "EV charger",
  "Internet": "Network socket",
  "Domofon": "Door entry phone",
  "Czujnik ruchu": "Motion sensor",
  "Rolety": "Roller shutters",

  "Łazienka": "Bathroom",
  "Kuchnia": "Kitchen",
  "Pokój": "Room",
  "Kotłownia": "Boiler room",
  "Przed zakryciem": "Before closing up",
};

const WORDS: Record<Exclude<DocLang, "pl">, Record<DocText, string>> = { de: DE, en: EN };

/** Stały tekst dokumentu w wybranym języku. */
export const docT = (lang: DocLang, text: DocText): string => (lang === "pl" ? text : WORDS[lang][text]);

const known = (lang: Exclude<DocLang, "pl">, text: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(DE, text) ? WORDS[lang][text as DocText] : undefined;

/**
 * Nazwa, którą użytkownik mógł zmienić (etap, pomieszczenie, podpis zdjęcia). Fabryczna się tłumaczy, też z numerem
 * („Łazienka 2”); własna zostaje bez zmian i trafia do `left`, żeby okno pokazało ją przed wysłaniem.
 */
export function docName(lang: DocLang, text: string, left?: Set<string>): string {
  if (lang === "pl" || !text.trim()) return text;
  // Podpis zdjęcia punktu składa się z części: „Łazienka · Umywalka · 58 cm”.
  if (text.includes(" · ")) return text.split(" · ").map((part) => docName(lang, part, left)).join(" · ");
  const whole = known(lang, text);
  if (whole !== undefined) return whole;
  const numbered = /^(.*\S)(\s+\d+)$/.exec(text);
  const base = numbered ? known(lang, numbered[1]) : undefined;
  if (base !== undefined) return `${base}${numbered![2]}`;
  // Same liczby, też z jednostką, nie są po polsku.
  if (/\p{L}/u.test(text) && !/^\d+(?:[.,]\d+)?\s*(?:mm|cm|m|bar)$/.test(text)) left?.add(text);
  return text;
}

const MONTHS: Record<Exclude<DocLang, "pl">, readonly string[]> = {
  de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

/** „14.10.2026”; po angielsku „14 Oct 2026”, bo 09/10/2026 znaczy co innego w Londynie i w Nowym Jorku. */
export function docDate(lang: DocLang, at: number | Date): string {
  if (lang !== "en") return dateDmy(at);
  const d = new Date(at);
  return `${d.getDate()} ${MONTHS.en[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
}

/** Klucz dnia („2026-10-14”) jako data dokumentu. */
export function docDayKey(lang: DocLang, key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return docDate(lang, new Date(y, m - 1, d, 12));
}

/** „5.–23. Oktober 2026” / „5–23 October 2026”; polski okres składa `periodLabel`. */
export function docPeriod(lang: Exclude<DocLang, "pl">, from: number, to: number): string {
  const a = new Date(from), b = new Date(to);
  const day = (d: Date) => `${d.getDate()}${lang === "de" ? "." : ""}`;
  const dayMonth = (d: Date) => `${day(d)} ${MONTHS[lang][d.getMonth()]}`;
  const full = (d: Date) => `${dayMonth(d)} ${d.getFullYear()}`;
  if (a.getFullYear() !== b.getFullYear()) return `${full(a)} – ${full(b)}`;
  if (a.getMonth() !== b.getMonth()) return `${dayMonth(a)} – ${full(b)}`;
  return a.getDate() === b.getDate() ? full(a) : `${day(a)}–${full(b)}`;
}

/** Przecinek dziesiętny w gotowej wartości („5,9 bar”) → kropka po angielsku. */
export const docDecimals = (lang: DocLang, value: string): string => (lang === "en" ? value.replace(/(\d),(\d)/g, "$1.$2") : value);

/** „2 zdj.” / „2 Fotos” / „1 photo”. */
export const docPhotoCount = (lang: DocLang, n: number): string =>
  lang === "pl" ? `${n} zdj.` : lang === "de" ? `${n} ${n === 1 ? "Foto" : "Fotos"}` : `${n} ${n === 1 ? "photo" : "photos"}`;

/** „2,1 % (1,2°)” — jak `slopeLabel`, z odstępem i znakiem dziesiętnym języka dokumentu. */
export function docSlope(lang: Exclude<DocLang, "pl">, deg: number): string {
  const n = (v: number) => docDecimals(lang, String(Math.abs(v)).replace(".", ","));
  return `${n(slopePercent(deg))}${lang === "de" ? " " : ""}% (${n(Math.round(deg * 10) / 10)}°)`;
}

/** Linia próby jak `testLine`, w języku dokumentu. */
export function docTestLine(lang: DocLang, t: PressureTest, system?: string): string {
  const w = (s: DocText) => docT(lang, s);
  const num = (n: number) => docDecimals(lang, String(n).replace(".", ","));
  const parts = [w(t.medium === "sewer" ? "kanalizacja" : t.medium === "air" ? "powietrze" : "woda")];
  if (t.bar !== null) parts.push(`${num(t.bar)} bar`);
  if (t.minutes !== null) parts.push(`${num(t.minutes)} min`);
  if (t.drop !== null && system !== "gaz") parts.push(`${w("spadek")} ${num(t.drop)} bar`);
  const verdict = testVerdict(t, system) ?? (system === "gaz" ? "wynik wpisuje osoba z uprawnieniami" : "wynik do wpisania");
  return `${w(t.medium === "sewer" ? "Próba na zalanie" : "Próba szczelności")} (${parts.join(", ")}): ${w(verdict)}`;
}

/** Napisy, które dokłada sam `PdfWriter`. */
export const docPdfWords = (lang: DocLang) => ({
  signedBy: docT(lang, "Podpisał"), date: docT(lang, "Data"), page: docT(lang, "Strona"), of: docT(lang, "z"),
  photoFailed: docT(lang, "zdjęcia nie udało się wczytać"),
});
