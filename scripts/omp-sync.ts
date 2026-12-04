// Compares the installed omp's English settings and slash command text with the Korean catalog.
//   report    Markdown list of what the installed omp adds or rewords.
//   check     Fails until every item is handled; `--base <rev>` also checks an update PR's scope,
//             package.json and reworded descriptions against that revision; `--omp <version>`
//             pins the expected dev dependency version.
//   snapshot  Records the installed omp's English text in scripts/omp-source.json.
import * as path from "node:path";
import { parseArgs } from "node:util";
import type { AnyUiMetadata } from "@oh-my-pi/pi-coding-agent/config/settings-defs";
import { all } from "@oh-my-pi/pi-coding-agent/config/registry";
import "@oh-my-pi/pi-coding-agent/config/all-settings";
import { BUILTIN_SLASH_COMMAND_DEFS } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import { setKeyHintPlatform } from "@oh-my-pi/pi-tui/theme/keys";
import { keyRules } from "../src/ko/settings";
import { translateSlashText } from "../src/ko/slash-autocomplete";

interface OptionText { label: string; description?: string }
interface SettingText { label: string; description: string; warning?: string; options?: Record<string, OptionText> }
interface Snapshot { omp: string; settings: Record<string, SettingText> }
interface ChoiceCopy { label: string; detail?: string }
interface SettingCopy { label: string; description: string; warning?: string; options?: Record<string, ChoiceCopy> }
type Catalog = Record<string, SettingCopy>;

const root = path.resolve(import.meta.dir, "..");
const snapshotPath = "scripts/omp-source.json";
const revisedPath = "src/ko/settings-revised.json";
const catalogFiles = ["appearance", "models", "tools", "workflow"].map(name => `src/ko/settings-${name}.json`);
const fileForTab: Readonly<Record<string, string>> = {
  interaction: "appearance", appearance: "appearance", providers: "models", model: "models",
  tools: "tools", shell: "tools", context: "workflow", memory: "workflow", files: "workflow", tasks: "workflow",
};
const ompPackages = ["pi-coding-agent", "pi-tui", "pi-utils", "pi-wire"].map(name => `@oh-my-pi/${name}`);
// An update PR may touch only translation data, the snapshot and the release metadata.
const updateScope = /^(?:src\/ko\/[^/]+|scripts\/omp-source\.json|package\.json|bun\.lock|README\.md)$/u;

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2), allowPositionals: true,
  options: { base: { type: "string" }, omp: { type: "string" } },
});
const command = positionals[0];
if (command !== "report" && command !== "check" && command !== "snapshot") {
  console.error("usage: bun scripts/omp-sync.ts <report|check|snapshot> [--base <rev>] [--omp <version>]");
  process.exit(2);
}

const sections = new Map<string, string[]>();
let failures = 0;
function add(section: string, line: string, blocking = true): void {
  const lines = sections.get(section) ?? [];
  lines.push(line);
  sections.set(section, lines);
  if (blocking) failures++;
}
const code = (text: string): string => `\`${text.replaceAll("`", "'")}\``;
const quote = (text: string): string => JSON.stringify(text);

async function readJson<T>(file: string): Promise<T> {
  return await Bun.file(path.join(root, file)).json() as T;
}

async function git(...args: string[]): Promise<string | undefined> {
  const proc = Bun.spawn(["git", ...args], { cwd: root, stdout: "pipe", stderr: "pipe" });
  const [out, status] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  return status === 0 ? out : undefined;
}

async function readJsonAt<T>(rev: string, file: string): Promise<T | undefined> {
  const text = await git("show", `${rev}:${file}`);
  return text === undefined ? undefined : JSON.parse(text) as T;
}

async function catalogAt(rev?: string): Promise<Catalog> {
  const parts = await Promise.all(catalogFiles.map(file => rev ? readJsonAt<Catalog>(rev, file) : readJson<Catalog>(file)));
  return Object.assign({}, ...parts);
}

// Key hints follow the host platform; pin one so a snapshot taken on macOS matches CI.
function englishSettings(): { text: Record<string, SettingText>; tabs: Map<string, string> } {
  setKeyHintPlatform("darwin");
  const text: Record<string, SettingText> = {};
  const tabs = new Map<string, string>();
  for (const setting of [...all()].sort((a, b) => a.id.localeCompare(b.id))) {
    const ui = setting.ui as AnyUiMetadata | undefined;
    if (!ui) continue;
    const entry: SettingText = { label: ui.label, description: ui.description };
    if (ui.warning) entry.warning = ui.warning;
    if (ui.options && ui.options !== "runtime") {
      entry.options = Object.fromEntries(ui.options.map(option => [
        option.value, option.description === undefined ? { label: option.label } : { label: option.label, description: option.description },
      ]));
    }
    text[setting.id] = entry;
    tabs.set(setting.id, ui.tab);
  }
  return { text, tabs };
}

function describeNew(id: string, setting: SettingText, tab: string): string {
  const file = fileForTab[tab] ? `src/ko/settings-${fileForTab[tab]}.json` : `새 탭 ${code(tab)}: 파일을 정하세요`;
  const lines = [`- ${code(id)} → ${file}`, `  - label: ${quote(setting.label)}`, `  - description: ${quote(setting.description)}`];
  if (setting.warning) lines.push(`  - warning: ${quote(setting.warning)}`);
  for (const [value, option] of Object.entries(setting.options ?? {})) {
    lines.push(`  - option ${code(value)}: ${quote(option.label)}${option.description ? ` — ${quote(option.description)}` : ""}`);
  }
  return lines.join("\n");
}

function reworded(id: string, field: string, before: string | undefined, after: string | undefined): void {
  if (before === after) return;
  add("영어 문구 변경", `- ${code(id)} ${field}\n  - 이전: ${quote(before ?? "(없음)")}\n  - 현재: ${quote(after ?? "(없음)")}`);
}

async function compareSettings(english: Record<string, SettingText>, tabs: Map<string, string>): Promise<void> {
  const catalog = await catalogAt();
  const snapshot = await readJson<Snapshot>(snapshotPath).catch(() => undefined);
  for (const [id, setting] of Object.entries(english)) {
    const copy = catalog[id];
    if (!copy) {
      add("새 설정", describeNew(id, setting, tabs.get(id) ?? "?"));
      continue;
    }
    if (setting.warning && !copy.warning) add("번역이 없는 경고", `- ${code(id)}: ${quote(setting.warning)}`);
    for (const [value, option] of Object.entries(setting.options ?? {})) {
      if (copy.options?.[value]) continue;
      add("번역이 없는 선택지", `- ${code(id)} ${code(value)}: ${quote(option.label)}${option.description ? ` — ${quote(option.description)}` : ""}`);
    }
    const rule = keyRules[id];
    if (rule && !rule[0].test(setting.description)) {
      add("키 규칙 불일치", `- ${code(id)}: \`keyRules\`의 ${code(String(rule[0]))}가 현재 설명과 맞지 않습니다: ${quote(setting.description)}`);
    }
    const before = snapshot?.settings[id];
    if (!before) continue;
    reworded(id, "label", before.label, setting.label);
    reworded(id, "description", before.description, setting.description);
    reworded(id, "warning", before.warning, setting.warning);
    for (const value of new Set([...Object.keys(before.options ?? {}), ...Object.keys(setting.options ?? {})])) {
      reworded(id, `option ${value} label`, before.options?.[value]?.label, setting.options?.[value]?.label);
      reworded(id, `option ${value} description`, before.options?.[value]?.description, setting.options?.[value]?.description);
    }
  }
  for (const id of Object.keys(catalog)) {
    if (!english[id]) add("omp에 없는 번역 (정보)", `- ${code(id)}`, false);
  }
  if (!snapshot) {
    add("스냅샷", `- ${code(snapshotPath)}가 없습니다. \`bun scripts/omp-sync.ts snapshot\`을 실행하세요.`);
  } else if (JSON.stringify(snapshot.settings) !== JSON.stringify(english) && !sections.has("영어 문구 변경")) {
    add("스냅샷", `- ${code(snapshotPath)}가 설치된 omp와 다릅니다. 항목을 반영한 뒤 \`bun scripts/omp-sync.ts snapshot\`을 실행하세요.`);
  }
}

function compareSlashCommands(): void {
  for (const command of BUILTIN_SLASH_COMMAND_DEFS) {
    const texts: [string, string][] = [[`/${command.name}`, command.description]];
    for (const sub of command.subcommands ?? []) texts.push([`/${command.name} ${sub.name}`, sub.description]);
    for (const [name, text] of texts) {
      if (translateSlashText(text) === text) add("번역이 없는 슬래시 명령", `- ${code(name)}: ${quote(text)}`);
    }
  }
}

interface PackageJson { version: string; devDependencies: Record<string, string>;[key: string]: unknown }

async function compareBase(base: string, english: Record<string, SettingText>, omp: string | undefined): Promise<void> {
  const section = "업데이트 PR 검사";
  const changed = await git("diff", "--name-only", `${base}...HEAD`);
  if (changed === undefined) {
    add(section, `- ${code(base)}와 비교할 수 없습니다.`);
    return;
  }
  for (const file of changed.split("\n").filter(Boolean)) {
    if (!updateScope.test(file)) add(section, `- 허용되지 않은 파일 변경: ${code(file)}`);
  }

  const before = await readJsonAt<PackageJson>(base, "package.json");
  const after = await readJson<PackageJson>("package.json");
  if (before) {
    const rest = ({ version: _v, devDependencies: _d, ...other }: PackageJson) => JSON.stringify(other);
    if (rest(before) !== rest(after)) add(section, "- package.json에서 `version`과 `devDependencies` 외의 값이 바뀌었습니다.");
    if (Bun.semver.order(after.version, before.version) !== 1) {
      add(section, `- package.json 버전을 ${code(before.version)}보다 올리세요 (현재 ${code(after.version)}).`);
    }
    const names = Object.keys(after.devDependencies).sort().join();
    if (names !== Object.keys(before.devDependencies).sort().join()) add(section, "- devDependencies 목록이 바뀌었습니다.");
  }
  const versions = new Set(ompPackages.map(name => after.devDependencies[name]));
  if (versions.size !== 1) add(section, `- ${ompPackages.join(", ")} 버전이 서로 다릅니다.`);
  if (omp && !versions.has(omp)) add(section, `- omp 의존성을 ${code(omp)}로 올리세요.`);

  // A reworded description needs a Korean entry for the new wording: either a revised entry
  // keyed by it, or a changed catalog translation. Key-rule descriptions are checked above.
  const baseSnapshot = await readJsonAt<Snapshot>(base, snapshotPath);
  if (!baseSnapshot) return;
  const baseCatalog = await catalogAt(base);
  const catalog = await catalogAt();
  const revised = await readJson<Record<string, string>>(revisedPath);
  const handled = (text: string | undefined, beforeCopy: string | undefined, afterCopy: string | undefined) =>
    !text || Object.hasOwn(revised, text) || beforeCopy !== afterCopy;
  for (const [id, setting] of Object.entries(english)) {
    const old = baseSnapshot.settings[id];
    if (!old || !baseCatalog[id]) continue;
    if (!keyRules[id] && old.description !== setting.description &&
      !handled(setting.description, baseCatalog[id].description, catalog[id]?.description)) {
      add(section, `- ${code(id)} 설명이 바뀌었지만 번역이 그대로입니다. ${code(revisedPath)}에 새 문구를 추가하세요.`);
    }
    for (const [value, option] of Object.entries(setting.options ?? {})) {
      const previous = old.options?.[value]?.description;
      if (previous === undefined || previous === option.description) continue;
      if (!handled(option.description, baseCatalog[id].options?.[value]?.detail, catalog[id]?.options?.[value]?.detail)) {
        add(section, `- ${code(id)} 선택지 ${code(value)} 설명이 바뀌었지만 번역이 그대로입니다. ${code(revisedPath)}에 새 문구를 추가하세요.`);
      }
    }
  }
}

const { version: installed } = await Bun.file(path.join(root, "node_modules/@oh-my-pi/pi-coding-agent/package.json")).json() as { version: string };
const { text: english, tabs } = englishSettings();

if (command === "snapshot") {
  const snapshot: Snapshot = { omp: installed, settings: english };
  await Bun.write(path.join(root, snapshotPath), `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`${snapshotPath}: omp ${installed}, settings ${Object.keys(english).length}`);
  process.exit(0);
}

await compareSettings(english, tabs);
compareSlashCommands();
if (command === "check" && values.base) await compareBase(values.base, english, values.omp);

if (sections.size === 0) {
  console.log(`omp ${installed}: 반영할 항목이 없습니다.`);
} else {
  const body = [...sections].map(([title, lines]) => `### ${title} (${lines.length})\n\n${lines.join("\n")}`).join("\n\n");
  console.log(`omp ${installed}\n\n${body}`);
}
if (command === "check" && failures > 0) {
  console.error(`\n반영할 항목 ${failures}개가 남았습니다.`);
  process.exit(1);
}
