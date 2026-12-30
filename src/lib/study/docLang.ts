import { dateDm, dateDmy } from "@/lib/dateFormat";
import type { PressureTest } from "./pressureTest";
import { testVerdict } from "./pressureTest";
import { slopePercent } from "./slope";

/**
 * Język dokumentu dla klienta (krok 56a planu języków): aplikacja zostaje po polsku, a protokół, raport, wycena i zamówienie wychodzą
 * po polsku, niemiecku albo angielsku. Kluczem jest polski tekst, jak w gettext, więc fabryczne nazwy (etapy, punkty, lista przed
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
  "Brak uwag.": "Keine offenen Mängel.",
  "Zakres prac z wyceny": "Leistungsumfang laut Angebot",
  "Podpis klienta": "Unterschrift des Kunden",
  "Podpisujesz": "Sie unterschreiben",
  "Imię i nazwisko podpisującego": "Vor- und Nachname",
  "Podpisz palcem nad linią.": "Bitte mit dem Finger über der Linie unterschreiben.",
  "Pole podpisu": "Unterschriftenfeld",
  "Wyczyść": "Löschen",
  "Anuluj": "Abbrechen",
  "Wróć": "Zurück",
  "Zapisz podpis": "Unterschrift speichern",
  "Zapisuję…": "Wird gespeichert…",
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

  // Raport dnia i okresu
  "Raport": "Baustellenbericht",
  "Wszystkie budowy": "Alle Baustellen",
  "Bez budowy": "Ohne Baustelle",
  "bez budowy": "ohne Baustelle",
  "Dzień": "Tag",
  "Praca": "Arbeitszeit",
  "Wpisy": "Einträge",
  "Problemy": "Mängel",
  "Grafik": "Dienstplan",
  "Zrobione": "Erledigt",
  "Problem": "Mangel",
  "Problem otwarty": "Offener Mangel",
  "Problem rozwiązany": "Mangel behoben am",
  "Notatka": "Notiz",
  "Nagranie": "Sprachaufnahme",
  "Wpis": "Eintrag",
  "Sprawdzone punkty listy": "Geprüfte Punkte der Checkliste",
  "etap": "Bauabschnitt",
  "postęp": "Fortschritt",
  "godziny pracy": "Arbeitszeit",
  "braki materiału": "fehlendes Material",
  "otwarte problemy": "offene Mängel",
  "Rozwiązanie": "Lösung",
  "Mapa": "Karte",
  "otwórz w mapach": "in Karten öffnen",
  "suma": "gesamt",
  "Etapy": "Bauabschnitte",
  "Braki materiału": "Fehlendes Material",
  "Do zamówienia": "Zu bestellen",
  "Otwarte problemy": "Offene Mängel",
  "brakuje": "fehlt",
  "zamówione": "bestellt",
  "dostawa": "Lieferung",
  "dostarczone": "geliefert",
  "nierozdz.": "nicht aufget.",
  "dzień na kilku budowach, godziny nierozdzielone": "Tag auf mehreren Baustellen, Stunden nicht aufgeteilt",
  "na tej budowie": "auf dieser Baustelle",
  "Godziny na budowie": "Stunden auf der Baustelle",
  "Godziny na budowach": "Stunden auf den Baustellen",
  "Dniówka": "Tagschicht",
  "Budowa": "Baustelle",
  "Urlop": "Urlaub",
  "L4": "Krank",
  "podpis": "Unterschrift",
  "Odbierający / kierownik": "Abnehmender / Bauleiter",
  "Sporządzono": "Erstellt am",
  "Zdjęcia wpisu": "Fotos zum Eintrag",

  // Zamówienie i materiał
  "Kształtki": "Formstücke",
  "Rury": "Rohre",
  "Osprzęt (materiał)": "Elektroinstallationsmaterial",
  "Przewody": "Kabel und Leitungen",
  "Materiał w sztukach": "Material nach Stück",
  "Materiał w metrach": "Material nach Metern",
  "Zamówienie": "Bestellung",
  "Zamówienie do hurtowni": "Bestellung",
  "Braki": "Fehlendes Material",
  "Na budowę": "Für die Baustelle",
  "Do auta": "Für das Fahrzeug",
  "Nic do zamówienia od ostatniego zamówienia.": "Seit der letzten Bestellung ist nichts zu bestellen.",
  "Puszka 60 głęboka": "Unterputzdose 60 tief",
  "Puszka 60 płytka": "Unterputzdose 60 flach",
  "Puszka podwójna": "Doppeldose",
  "Puszka rozgałęźna": "Abzweigdose",
  "Puszka sufitowa": "Deckendose",
  "Puszka natynkowa": "Aufputzdose",
  "Gniazdo pojedyncze": "Einfachsteckdose",
  "Gniazdo 400 V": "CEE-Steckdose 400 V",
  "Gniazdo RJ45": "Netzwerkdose RJ45",
  "Włącznik pojedynczy": "Ausschalter",
  "Włącznik podwójny": "Serienschalter",
  "Ramka pojedyncza": "Einfachrahmen",
  "Wyłącznik B10": "Leitungsschutzschalter B10",
  "Wyłącznik B16": "Leitungsschutzschalter B16",
  "Wyłącznik B16 3P": "Leitungsschutzschalter B16 3-polig",
  "Wyłącznik różnicowoprądowy 25 A": "Fehlerstrom-Schutzschalter 25 A",
  "Wyłącznik różnicowoprądowy 40 A": "Fehlerstrom-Schutzschalter 40 A",
  "Ogranicznik przepięć": "Überspannungsschutz",
  "Rozłącznik główny": "Hauptschalter",
  "Szyna łączeniowa": "Phasenschiene",
  "Złączka 2-przewodowa": "Verbindungsklemme 2-Leiter",
  "Złączka 3-przewodowa": "Verbindungsklemme 3-Leiter",
  "Złączka 5-przewodowa": "Verbindungsklemme 5-Leiter",
  "Uchwyt przewodu": "Kabelschelle",
  "Skrętka U/UTP kat. 6": "Netzwerkkabel U/UTP Cat. 6",

  // Wycena i potwierdzenie wykonania
  "Wycena": "Angebot",
  "Nr": "Nr.",
  "Data wystawienia": "Ausstellungsdatum",
  "Ważna do": "Gültig bis",
  "Tel.": "Tel.",
  "Miejsce wykonania": "Ausführungsort",
  "Zakres prac": "Leistungsumfang",
  "Pozycje": "Positionen",
  "Brak pozycji wyceny.": "Keine Positionen.",
  "Lp.": "Pos.",
  "Nazwa": "Bezeichnung",
  "Ilość": "Menge",
  "J.m.": "Einheit",
  "Cena": "Preis",
  "Wartość": "Betrag",
  "netto": "netto",
  "brutto": "brutto",
  "Robocizna": "Arbeitsleistung",
  "robocizna": "Arbeitsleistung",
  "Materiał": "Material",
  "materiał": "Material",
  "Suma pozycji": "Zwischensumme",
  "Rabat": "Rabatt",
  "w tym netto": "darin netto",
  "Razem netto": "Summe netto",
  "w tym": "darin",
  "VAT": "MwSt.",
  "Razem brutto do zapłaty": "Gesamtbetrag brutto",
  "Razem": "Gesamtbetrag",
  "Zaliczka przed rozpoczęciem prac": "Anzahlung vor Arbeitsbeginn",
  "Pozostało po zaliczce": "Restbetrag nach Anzahlung",
  "Konto do wpłaty zaliczki": "Bankverbindung für die Anzahlung",
  "Uwagi i warunki": "Hinweise und Bedingungen",
  "Akceptacja wyceny": "Annahme des Angebots",
  "Klient": "Auftraggeber",
  "klient": "Auftraggeber",
  "Potwierdzenie wykonania": "Leistungsbestätigung",
  "Dotyczy wyceny": "Zum Angebot",
  "Wykonane prace": "Ausgeführte Arbeiten",
  "Zakres jak w zleceniu.": "Umfang gemäß Auftrag.",
  "Po uwzględnieniu faktury": "Nach Berücksichtigung der Rechnung",
  "Zapłacono": "Bezahlt",
  "Wpłacono": "Bereits bezahlt",
  "Wpłacono (zaliczka)": "Bereits bezahlt (Anzahlung)",
  "Do zapłaty": "Zu zahlen",
  "Numer konta": "Bankverbindung",
  "Klient potwierdza wykonanie prac.": "Der Auftraggeber bestätigt die Ausführung der Arbeiten.",
  "Uwagi klienta": "Bemerkungen des Auftraggebers",
  "punkt": "Anschluss",
  "Roboty dodatkowe": "Zusatzarbeiten",
  "wg stawki": "nach Stundensatz",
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
  "Brak uwag.": "No outstanding defects.",
  "Zakres prac z wyceny": "Scope of work as quoted",
  "Podpis klienta": "Customer signature",
  "Podpisujesz": "You are signing",
  "Imię i nazwisko podpisującego": "Full name",
  "Podpisz palcem nad linią.": "Please sign with your finger above the line.",
  "Pole podpisu": "Signature field",
  "Wyczyść": "Clear",
  "Anuluj": "Cancel",
  "Wróć": "Back",
  "Zapisz podpis": "Save signature",
  "Zapisuję…": "Saving…",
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

  "Raport": "Site report",
  "Wszystkie budowy": "All sites",
  "Bez budowy": "No site",
  "bez budowy": "no site",
  "Dzień": "Day",
  "Praca": "Work",
  "Wpisy": "Entries",
  "Problemy": "Problems",
  "Grafik": "Schedule",
  "Zrobione": "Done",
  "Problem": "Problem",
  "Problem otwarty": "Open problem",
  "Problem rozwiązany": "Problem resolved",
  "Notatka": "Note",
  "Nagranie": "Recording",
  "Wpis": "Entry",
  "Sprawdzone punkty listy": "Checklist items checked",
  "etap": "stage",
  "postęp": "progress",
  "godziny pracy": "working time",
  "braki materiału": "missing materials",
  "otwarte problemy": "open problems",
  "Rozwiązanie": "Solution",
  "Mapa": "Map",
  "otwórz w mapach": "open in maps",
  "suma": "total",
  "Etapy": "Stages",
  "Braki materiału": "Missing materials",
  "Do zamówienia": "To order",
  "Otwarte problemy": "Open problems",
  "brakuje": "missing",
  "zamówione": "ordered",
  "dostawa": "delivery",
  "dostarczone": "delivered",
  "nierozdz.": "not split",
  "dzień na kilku budowach, godziny nierozdzielone": "day spent on several sites, hours not split",
  "na tej budowie": "on this site",
  "Godziny na budowie": "Hours on site",
  "Godziny na budowach": "Hours on sites",
  "Dniówka": "Day shift",
  "Budowa": "Site",
  "Urlop": "Leave",
  "L4": "Sick leave",
  "podpis": "signature",
  "Odbierający / kierownik": "Client / site manager",
  "Sporządzono": "Prepared on",
  "Zdjęcia wpisu": "Entry photos",

  "Kształtki": "Fittings",
  "Rury": "Pipes",
  "Osprzęt (materiał)": "Electrical accessories",
  "Przewody": "Cables",
  "Materiał w sztukach": "Materials by piece",
  "Materiał w metrach": "Materials by metre",
  "Zamówienie": "Order",
  "Zamówienie do hurtowni": "Order",
  "Braki": "Missing materials",
  "Na budowę": "For site",
  "Do auta": "For the van",
  "Nic do zamówienia od ostatniego zamówienia.": "Nothing to order since the last order.",
  "Puszka 60 głęboka": "Back box 60, deep",
  "Puszka 60 płytka": "Back box 60, shallow",
  "Puszka podwójna": "Double back box",
  "Puszka rozgałęźna": "Junction box",
  "Puszka sufitowa": "Ceiling box",
  "Puszka natynkowa": "Surface-mounted box",
  "Gniazdo pojedyncze": "Single socket",
  "Gniazdo 400 V": "400 V CEE socket",
  "Gniazdo RJ45": "RJ45 socket",
  "Włącznik pojedynczy": "Single switch",
  "Włącznik podwójny": "Double switch",
  "Ramka pojedyncza": "Single frame",
  "Wyłącznik B10": "Circuit breaker B10",
  "Wyłącznik B16": "Circuit breaker B16",
  "Wyłącznik B16 3P": "Circuit breaker B16 3P",
  "Wyłącznik różnicowoprądowy 25 A": "RCD 25 A",
  "Wyłącznik różnicowoprądowy 40 A": "RCD 40 A",
  "Ogranicznik przepięć": "Surge protection device",
  "Rozłącznik główny": "Main switch",
  "Szyna łączeniowa": "Busbar",
  "Złączka 2-przewodowa": "2-way connector",
  "Złączka 3-przewodowa": "3-way connector",
  "Złączka 5-przewodowa": "5-way connector",
  "Uchwyt przewodu": "Cable clip",
  "Skrętka U/UTP kat. 6": "Network cable U/UTP Cat 6",

  "Wycena": "Quote",
  "Nr": "No.",
  "Data wystawienia": "Issue date",
  "Ważna do": "Valid until",
  "Tel.": "Phone",
  "Miejsce wykonania": "Work location",
  "Zakres prac": "Scope of work",
  "Pozycje": "Items",
  "Brak pozycji wyceny.": "No items.",
  "Lp.": "No.",
  "Nazwa": "Description",
  "Ilość": "Quantity",
  "J.m.": "Unit",
  "Cena": "Price",
  "Wartość": "Amount",
  "netto": "net",
  "brutto": "gross",
  "Robocizna": "Labour",
  "robocizna": "labour",
  "Materiał": "Materials",
  "materiał": "materials",
  "Suma pozycji": "Subtotal",
  "Rabat": "Discount",
  "w tym netto": "of which net",
  "Razem netto": "Total net",
  "w tym": "of which",
  "VAT": "VAT",
  "Razem brutto do zapłaty": "Total payable (gross)",
  "Razem": "Total",
  "Zaliczka przed rozpoczęciem prac": "Deposit before work starts",
  "Pozostało po zaliczce": "Balance after deposit",
  "Konto do wpłaty zaliczki": "Bank account for the deposit",
  "Uwagi i warunki": "Notes and terms",
  "Akceptacja wyceny": "Acceptance of quote",
  "Klient": "Client",
  "klient": "client",
  "Potwierdzenie wykonania": "Confirmation of completed work",
  "Dotyczy wyceny": "Quote reference",
  "Wykonane prace": "Completed work",
  "Zakres jak w zleceniu.": "Scope as ordered.",
  "Po uwzględnieniu faktury": "After invoice adjustment",
  "Zapłacono": "Paid",
  "Wpłacono": "Already paid",
  "Wpłacono (zaliczka)": "Already paid (deposit)",
  "Do zapłaty": "Amount due",
  "Numer konta": "Bank account",
  "Klient potwierdza wykonanie prac.": "The client confirms that the work has been completed.",
  "Uwagi klienta": "Client's comments",
  "punkt": "connection point",
  "Roboty dodatkowe": "Additional work",
  "wg stawki": "at hourly rate",
};

const WORDS: Record<Exclude<DocLang, "pl">, Record<DocText, string>> = { de: DE, en: EN };

/** Stały tekst dokumentu w wybranym języku. */
export const docT = (lang: DocLang, text: DocText): string => (lang === "pl" ? text : WORDS[lang][text]);

export const isDocText = (text: string): text is DocText => Object.prototype.hasOwnProperty.call(DE, text);

const known = (lang: Exclude<DocLang, "pl">, text: string): string | undefined =>
  isDocText(text) ? WORDS[lang][text] : undefined;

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

const WEEKDAYS: Record<Exclude<DocLang, "pl">, readonly string[]> = {
  de: ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

/** „14.10.” / „14 Oct” — data bez roku. */
export function docDayMonth(lang: Exclude<DocLang, "pl">, at: number | Date): string {
  const d = new Date(at);
  return lang === "de" ? `${dateDm(d)}.` : `${d.getDate()} ${MONTHS.en[d.getMonth()].slice(0, 3)}`;
}

/** „Mittwoch, 14. Oktober” / „Wednesday, 14 October”. */
export const docWeekday = (lang: Exclude<DocLang, "pl">, d: Date): string =>
  `${WEEKDAYS[lang][d.getDay()]}, ${d.getDate()}${lang === "de" ? "." : ""} ${MONTHS[lang][d.getMonth()]}`;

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
