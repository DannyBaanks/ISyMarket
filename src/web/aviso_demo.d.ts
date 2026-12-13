// Declaraciones del aviso de privacidad de la demostración (aviso_demo.js, JS servido tal cual).
export declare const DEMO_GUIDE: string;
export declare const DEMO_FOOTER_PAGES: string;
export declare const DEMO_FOOTER_SERVER: string;
export declare const DEMO_RESPONSABLE: string;
export declare const DEMO_DOMICILIO: string;
export declare const DEMO_CORREO: string;
export declare const DEMO_NOTICE_DATE: string;
export interface DemoConfig {
  browser_demo?: boolean;
  payments_mode?: string;
  payments_real?: boolean;
  ai_editor?: { configured?: boolean; provider?: string; model?: string };
  studio_available?: boolean;
  assistant?: unknown;
  video_url?: string | null;
}
export interface DemoInfoRow { t: string; x: string; }
export declare function demoInfoRows(cfg: DemoConfig | null | undefined): DemoInfoRow[];
export type DemoPart = string | { b: string } | { a: string; text: string; ext?: boolean };
export interface DemoBlock {
  t: "h1" | "h2" | "p" | "ul" | "meta" | "foot";
  parts?: DemoPart[];
  items?: DemoPart[][];
}
export declare function demoNoticeBlocks(cfg: DemoConfig | null | undefined, realHref?: string): DemoBlock[];
export declare function demoNoticeText(blocks: DemoBlock[]): string;
export declare function demoNoticeNodes(cfg: DemoConfig | null | undefined, cls?: { meta?: string; foot?: string }, realHref?: string): HTMLElement[];
export declare function demoNoticeDoc(cfg: DemoConfig | null | undefined, realHref?: string): HTMLElement;
export declare function mountPagesDemoNotice(): boolean;
