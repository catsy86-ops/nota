export function mavenComponents(text: string): { name: string; group: string; version: string; purl: string }[];
export function vendoredComponents(assets: { committed: unknown[]; copied: unknown[] }): { name: string; version: string; purl: string }[];
