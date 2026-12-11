// Declaraciones del módulo de avisos de primera visita (avisos.js, JS servido tal cual).
export declare const CONSENT_VERSION: string;
export declare function readCookies(): { essential: boolean; analytics: boolean; media: boolean };
export declare function hasConsent(): boolean;
export declare function isRealMode(cfg: string | { payments_mode?: string; payments_real?: boolean } | null | undefined): boolean;
export declare function saveCookies(next: { essential?: boolean; analytics?: boolean; media?: boolean }): { essential: boolean; analytics: boolean; media: boolean };
export declare function openLegal(kind: "terms" | "cookies", draft?: { essential?: boolean; analytics?: boolean; media?: boolean }, onSave?: (p: { essential?: boolean; analytics?: boolean; media?: boolean }) => void): void;
export declare function showConsent(onAccept?: () => void, mode?: string): void;
