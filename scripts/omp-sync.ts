// Compares the installed omp's English settings and slash command text with the Korean catalog.
//   report    Markdown list of what the installed omp adds or rewords.
//   check     Fails until every item is handled; `--base <rev>` also checks an update PR's scope,
//             package.json and reworded descriptions against that revision; `--omp <version>`
//             pins the expected dev dependency version.
//   snapshot  Records the installed omp's English text in scripts/omp-source.json.
import "./omp-platform";
import * as path from "node:path";
import { parseArgs } from "node:util";
import { visibleWidth, wrap } from "@oh-my-pi/pi-tui/text/width";
import type { AnyUiMetadata } from "@oh-my-pi/pi-coding-agent/config/settings-defs";
import { all } from "@oh-my-pi/pi-coding-agent/config/registry";
import "@oh-my-pi/pi-coding-agent/config/all-settings";
import { BUILTIN_SLASH_COMMAND_DEFS } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import { keyRules } from "../src/ko/settings";
import { shippedCommandText } from "../src/ko/shipped-commands";
import { translateSlashText } from "../src/ko/slash-autocomplete";
import {
  type Catalog, type PackageJson, type SettingText, type Snapshot,
  catalogAt, git, ompPackages, readJsonAt, revisedPath, root, snapshotPath,
} from "./omp-data";

const fileForTab: Readonly<Record<string, string>> = {
  interaction: "appearance", appearance: "appearance", providers: "models", model: "models",
  tools: "tools", shell: "tools", context: "workflow", memory: "workflow", files: "workflow", tasks: "workflow",
};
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

function englishSettings(): { text: Record<string, SettingText>; tabs: Map<string, string> } {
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

async function compareSettings(catalog: Catalog, english: Record<string, SettingText>, tabs: Map<string, string>, slash: Record<string, string>): Promise<void> {
  const snapshot = await readJsonAt<Snapshot>(undefined, snapshotPath);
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
  } else if (JSON.stringify([snapshot.settings, snapshot.slash]) !== JSON.stringify([english, slash]) && !sections.has("영어 문구 변경")) {
    add("스냅샷", `- ${code(snapshotPath)}가 설치된 omp와 다릅니다. 항목을 반영한 뒤 \`bun scripts/omp-sync.ts snapshot\`을 실행하세요.`);
  }
}

// The settings screen at 80 columns: 30-column label columns, 39-column choice details, and the
// selected row's warning and description wrapped to 72 columns and cut after 3 lines.
const layout = { label: 30, detail: 39, width: 72, lines: 3 };

function checkLayout(catalog: Catalog, revised: Readonly<Record<string, string>>, english: Record<string, SettingText>): void {
  const section = "설정 화면 폭 초과";
  const rows = (text: string) => wrap(text, layout.width).length;
  const wide = (text: string, limit: number) => visibleWidth(text) > limit;
  for (const [id, copy] of Object.entries(catalog)) {
    if (wide(copy.label, layout.label)) add(section, `- ${code(id)} label이 ${layout.label}칸을 넘습니다: ${quote(copy.label)}`);
    const lines = rows(copy.description) + (copy.warning ? rows(`⚠ ${copy.warning}`) : 0);
    if (lines > layout.lines) add(section, `- ${code(id)} 설명이 경고 포함 ${lines}줄입니다 (${layout.lines}줄까지): ${quote(copy.description)}`);
    for (const [value, option] of Object.entries(copy.options ?? {})) {
      if (wide(option.label, layout.label)) add(section, `- ${code(id)} ${code(value)} label이 ${layout.label}칸을 넘습니다: ${quote(option.label)}`);
      if (option.detail && wide(option.detail, layout.detail)) {
        add(section, `- ${code(id)} ${code(value)} 설명이 ${layout.detail}칸을 넘습니다: ${quote(option.detail)}`);
      }
    }
  }
  const details = new Set(Object.values(english).flatMap(setting => Object.values(setting.options ?? {}).map(option => option.description)));
  for (const [text, korean] of Object.entries(revised)) {
    if (details.has(text) ? wide(korean, layout.detail) : rows(korean) > layout.lines) {
      add(section, `- ${code(revisedPath)} 번역이 설정 화면에 다 보이지 않습니다: ${quote(korean)}`);
    }
  }
}

function englishSlash(): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const command of BUILTIN_SLASH_COMMAND_DEFS) {
    texts[`/${command.name}`] = command.description;
    for (const sub of command.subcommands ?? []) texts[`/${command.name} ${sub.name}`] = sub.description;
  }
  for (const [name, text] of shippedCommandText()) texts[name] = text;
  return texts;
}

function compareSlashCommands(slash: Record<string, string>): void {
  for (const [name, text] of Object.entries(slash)) {
    if (translateSlashText(text) === text) add("번역이 없는 슬래시 명령", `- ${code(name)}: ${quote(text)}`);
  }
}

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
  const after = (await readJsonAt<PackageJson>(undefined, "package.json"))!;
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
  const revised = (await readJsonAt<Record<string, string>>(undefined, revisedPath))!;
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
const slash = englishSlash();

if (command === "snapshot") {
  const snapshot: Snapshot = { omp: installed, settings: english, slash };
  await Bun.write(path.join(root, snapshotPath), `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`${snapshotPath}: omp ${installed}, settings ${Object.keys(english).length}`);
  process.exit(0);
}

const catalog = await catalogAt();
await compareSettings(catalog, english, tabs, slash);
checkLayout(catalog, (await readJsonAt<Record<string, string>>(undefined, revisedPath))!, english);
compareSlashCommands(slash);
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
