/** Zakres podpisu częściowego jako tekst. */

/** „Łazienka, Kuchnia” — pomieszczenia z podpisu częściowego; usuniętych nie ma już jak nazwać. */
export const signedRooms = (scope: readonly string[] | undefined, rooms: readonly { id: string; name: string }[]) =>
  rooms.filter((r) => scope?.includes(r.id)).map((r) => r.name).join(", ") || "część budowy";
