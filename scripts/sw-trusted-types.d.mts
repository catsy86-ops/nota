export const SW_TT_MARK: string;
export const SW_TT_POLICY: string;
export const WORK_FILES: RegExp[];
export function withDelta(source: string, digests: Record<string, string>): string;
export function withPolicy(source: string): string;
export function withFileLists(source: string, distFiles: string[], revisionOf?: (file: string) => string | null): string;
