declare const process: {
  env: Record<string, string | undefined>;
  exit(code?: number): never;
};

declare module "node:fs" {
  export interface Dirent {
    name: string;
    isDirectory(): boolean;
    isFile(): boolean;
  }
  export function existsSync(path: string): boolean;
  export function readdirSync(path: string): string[];
  export function readdirSync(path: string, options: { withFileTypes: true }): Dirent[];
  export function readFileSync(path: string, encoding: "utf-8" | "utf8"): string;
  export function statSync(path: string): { isDirectory(): boolean; size: number };
}

declare module "node:path" {
  const path: {
    resolve(...paths: string[]): string;
    dirname(p: string): string;
    join(...paths: string[]): string;
    relative(from: string, to: string): string;
    extname(p: string): string;
  };
  export default path;
}

declare module "node:url" {
  export function fileURLToPath(url: string): string;
}
