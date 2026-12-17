import { serveRpc, workerScopeTransport, type WorkerScope } from "@/workers/rpc";
import { dxfHandlers } from "@/workers/dxfHandlers";

// Worker DXF (plan końcowy P6): parsowanie rysunku poza wątkiem UI.
serveRpc(dxfHandlers, workerScopeTransport(self as unknown as WorkerScope));
