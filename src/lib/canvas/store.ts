import { yjsStore } from "@/lib/yjsStore";
import { canvasesDump as dumpOf, mergeCanvasesDump as mergeInto, type CanvasDumpEntry } from "./yCanvas";

/** Sekcja kopii „Kanwy” na dokumencie aplikacji. */
export const canvasesDump = (): CanvasDumpEntry[] => dumpOf(yjsStore.doc);
export const mergeCanvasesDump = (raw: unknown): number => mergeInto(yjsStore.doc, raw);
