export declare function mountPrefix(href: string): string;
export declare function isInternalRoute(pathname: string, prefix?: string): boolean;
export interface DestinationOptions {
  href?: string;
  prefix?: string;
}
export declare function internalDestination(dest: string | null | undefined, opts?: DestinationOptions): string | null;
