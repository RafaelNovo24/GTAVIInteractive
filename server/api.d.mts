import type { IncomingMessage, ServerResponse } from "node:http";
export function createApi(dataDir: string): (req: IncomingMessage, res: ServerResponse, path: string) => Promise<void>;
