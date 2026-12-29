export const APP_ID: string;
export const CERT_SHA256: string;
export const PERMISSIONS: string[];
export const EXPORTED: string[];
export function parseTree(text: string): { tag: string; attrs: Record<string, string> }[];
export function manifestIssues(text: string): string[];
export function certDigests(text: string): string[];
