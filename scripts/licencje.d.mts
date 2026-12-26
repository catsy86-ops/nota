export interface LicensedPackage { name: string; version: string; license: string; url: string; text: string }
export const HEADER: string;
export function collectLicenses(base?: string): LicensedPackage[];
export function licensesText(list: LicensedPackage[]): string;
