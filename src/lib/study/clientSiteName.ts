/** Nazwa zlecenia dla klienta: bez dopisku „(kopia)”, który „Duplikuj wycenę” dodaje na użytek wykonawcy (krok 2.10). */
export const clientSiteName = (name: string): string => name.replace(/ \(kopia(?: \d+)?\)$/, "") || name;
