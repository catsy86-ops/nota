import { decodeDxf, parseDxf } from "@/lib/plans/dxf/parse";

/**
 * Metody Workera DXF (plan końcowy P6): dekodowanie tekstu i parsowanie poza wątkiem UI. Osobno od pliku Workera,
 * żeby dały się testować w jsdom. Bajty przychodzą jako `Uint8Array`.
 */
export const dxfHandlers = {
  parse: (bytes: Uint8Array) => parseDxf(decodeDxf(bytes)),
};

export type DxfHandlers = typeof dxfHandlers;
