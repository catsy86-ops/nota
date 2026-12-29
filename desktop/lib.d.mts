interface Area { x: number; y: number; width: number; height: number }
export const SCHEME: string;
export const HOST: string;
export const ORIGIN: string;
export function contentType(file: string): string;
export function fileFor(root: string, pathname: string): string | null;
export function securityHeaders(vercel: unknown): Record<string, string>;
export function isExternal(url: string): boolean;
export function isOwn(url: string): boolean;
export function mayUse(permission: string, origin: string): boolean;
export function visibleBounds(saved: Partial<Area> | null, areas: Area[]): Area | null;
