import { decodeDxf, parseDxf } from "@/lib/plans/dxf/parse";
import type { RpcContext } from "@/workers/rpc";

/**
 * Metody Workera DXF (plan końcowy P6): dekodowanie tekstu i parsowanie poza wątkiem UI. Osobno od pliku Workera,
 * żeby dały się testować w jsdom. Bajty przychodzą jako `Uint8Array`. W Workerze `this` to kontekst RPC z postępem
 * (Fala 0.3); wywołanie w wątku (`parse.call(undefined, …)`) idzie bez postępu.
 */
export const dxfHandlers = {
  parse(this: RpcContext | undefined, bytes: Uint8Array) {
    return parseDxf(decodeDxf(bytes), this?.progress);
  },
};

export type DxfHandlers = typeof dxfHandlers;
