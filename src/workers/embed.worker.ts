import { serveRpc, workerScopeTransport, type WorkerScope } from "@/workers/rpc";
import { embedHandlers } from "@/workers/embedHandlers";

// Worker osadzeń (plan rozbudowy, Faza 9): model e5 w ONNX Runtime poza wątkiem UI.
serveRpc(embedHandlers, workerScopeTransport(self as unknown as WorkerScope));
