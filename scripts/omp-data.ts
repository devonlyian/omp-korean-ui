// Files and shapes shared by omp-sync.ts and omp-update.ts. Reads JSON from the working tree or,
// given a revision, from git without checking it out.
import * as path from "node:path";

export interface OptionText { label: string; description?: string }
export interface SettingText { label: string; description: string; warning?: string; options?: Record<string, OptionText> }
// English text of the omp release the translations were last checked against; `slash` maps
// `/command` and `/command subcommand` to their descriptions.
export interface Snapshot { omp: string; settings: Record<string, SettingText>; slash: Record<string, string> }
export interface ChoiceCopy { label: string; detail?: string }
export interface SettingCopy { label: string; description: string; warning?: string; options?: Record<string, ChoiceCopy> }
export type Catalog = Record<string, SettingCopy>;
export interface PackageJson { version: string; devDependencies: Record<string, string>;[key: string]: unknown }

export const root = path.resolve(import.meta.dir, "..");
export const snapshotPath = "scripts/omp-source.json";
export const revisedPath = "src/ko/settings-revised.json";
export const catalogFiles = ["appearance", "models", "tools", "workflow"].map(name => `src/ko/settings-${name}.json`);
export const ompPackages = ["pi-coding-agent", "pi-tui", "pi-utils", "pi-wire"].map(name => `@oh-my-pi/${name}`);

export async function git(...args: string[]): Promise<string | undefined> {
  const proc = Bun.spawn(["git", ...args], { cwd: root, stdout: "pipe", stderr: "pipe" });
  const [out, status] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  return status === 0 ? out : undefined;
}

// Without a revision, reads the working tree. Missing files read as undefined.
export async function readJsonAt<T>(rev: string | undefined, file: string): Promise<T | undefined> {
  if (rev === undefined) {
    const handle = Bun.file(path.join(root, file));
    return await handle.exists() ? await handle.json() as T : undefined;
  }
  const text = await git("show", `${rev}:${file}`);
  return text === undefined ? undefined : JSON.parse(text) as T;
}

export async function catalogAt(rev?: string): Promise<Catalog> {
  const parts = await Promise.all(catalogFiles.map(file => readJsonAt<Catalog>(rev, file)));
  return Object.assign({}, ...parts);
}
