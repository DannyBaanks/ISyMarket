export const COVER_ART: Readonly<Record<"shop" | "coffee" | "garden" | "tacos" | "orbit", string>>;
export function printKey(theme: string, subject?: string): string;
export function paperPrint(theme: string, subject?: string, choice?: string): string;
export function storefrontCss(theme: string): string;
