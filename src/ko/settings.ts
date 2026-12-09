import type { AnyUiMetadata, SubmenuOption } from "@oh-my-pi/pi-coding-agent/config/settings-defs";
import type { UiNode } from "@oh-my-pi/pi-tui/node";
import { computed } from "@oh-my-pi/pi-tui";
import { definePainter, defineRolePainter, type Painter, painterFor, rolePainterRegistrations } from "@oh-my-pi/pi-tui/term/paint";
import { truncate, visibleWidth } from "@oh-my-pi/pi-tui/text/width";
import type { Theme } from "@oh-my-pi/pi-tui/theme/contract";
import type { TspPrefsControl, TspPrefsProps, TspPrefsRow, TspPrefsSection } from "@oh-my-pi/pi-wire";
import { exact, mapChanged, rewrite, type Translate } from "./display";
import appearance from "./settings-appearance.json";
import models from "./settings-models.json";
import tools from "./settings-tools.json";
import workflow from "./settings-workflow.json";
import revised from "./settings-revised.json";

interface ChoiceCopy { label: string; detail?: string }
interface SettingCopy { label: string; description: string; warning?: string; options?: Readonly<Record<string, ChoiceCopy>> }
const catalog: Readonly<Record<string, SettingCopy>> = { ...appearance, ...models, ...tools, ...workflow };

// These descriptions interpolate the active key style. Capture from the source
// getter so a theme or platform change does not freeze the displayed binding.
export const keyRules: Readonly<Record<string, readonly [RegExp, ...string[]]>> = {
  "tui.screen": [/triple-click a line\. (.+?)\+drag \(Option\+drag in iTerm2\) bypasses omp selection$/u, "⇧"],
  "tui.codexResetFireworks": [/overlay that remains until (.+)$/u, "⎋"],
  "tui.mouse": [/Native text selection becomes (.+?)\+drag while on/u, "⇧"],
  "tui.vimMode": [/^Modal prompt editing\. (.+?) leaves Insert mode;/u, "⎋"],
  "composer.recallClearedDrafts": [/^Keep drafts cleared with (.+?) in local (.+?) history until exit;/u, "⌃C", "↑/↓"],
  doubleEscapeAction: [/^What pressing (.+?) twice with an empty editor does:/u, "⎋"],
  "input.confirmExit": [/^What (.+?) on an empty editor does before quitting:/u, "⌃D"],
  "input.confirmClear": [/^What (.+?) on a non-empty prompt does before clearing it:/u, "⌃C"],
  "input.confirmInterrupt": [/^(.+?) on a running main-agent turn asks before stopping it;/u, "⎋"],
  "spelling.autocomplete": [/as inline hints: (.+?) accepts with a space, (.+?) without$/u, "⇥", "→"],
  "composer.predictions": [/empty composer; (.+?) or (.+?) inserts it without sending\./u, "⇥", "→"],
  "composer.predictionAlternatives": [/after inserting one, press (.+?) again to pick another\./u, "⇥"],
  "retry.waitForUsageReset": [/Waits are abortable \((.+?)\) but also hold subagents/u, "⎋"],
};

// Newer omp releases reworded these descriptions; keyed by the host's English text so the
// catalog keeps translating the earlier wording.
const revisedDescriptions: Readonly<Record<string, string>> = revised;
const revisedText = new Set(Object.values(revisedDescriptions));

// Option details reach the prefs control already localized by the metadata getter.
function localizeDetail(original: string | undefined, korean: string | undefined): string | undefined {
  if (!original || revisedText.has(original)) return original;
  return Object.hasOwn(revisedDescriptions, original) ? revisedDescriptions[original] : korean ?? original;
}

function localizeDescription(id: string, original: string, korean: string): string {
  const rule = keyRules[id];
  if (!rule) return localizeDetail(original, korean)!;
  const [pattern, ...slots] = rule;
  const match = pattern.exec(original);
  if (!match) return original;
  let text = korean;
  for (let i = 0; i < slots.length; i++) text = text.replace(slots[i]!, () => match[i + 1]!);
  return text;
}

export function localizeSettingMetadata(id: string, original: AnyUiMetadata): AnyUiMetadata {
  if (!Object.hasOwn(catalog, id)) return original;
  const copy = catalog[id]!;
  const options = original.options;
  let localizedOptions = options;
  if (options && options !== "runtime" && copy.options) {
    localizedOptions = mapChanged(options, (option: SubmenuOption) => {
      const entry = copy.options?.[option.value];
      if (!entry) return option;
      const description = localizeDetail(option.description, entry.detail);
      return entry.label === option.label && description === option.description ? option : { ...option, label: entry.label, description };
    });
  }
  const warning = original.warning && (copy.warning ?? original.warning);
  return {
    ...original, label: copy.label, description: localizeDescription(id, original.description, copy.description),
    ...(warning !== original.warning ? { warning } : {}), ...(localizedOptions !== options ? { options: localizedOptions } : {}),
  };
}

const pages: Readonly<Record<string, readonly [english: string, korean: string]>> = {
  appearance: ["Appearance", "모양"], model: ["Model", "모델"], interaction: ["Interaction", "상호작용"],
  context: ["Context", "컨텍스트"], memory: ["Memory", "메모리"], files: ["Files", "파일"], shell: ["Shell", "셸"],
  tools: ["Tools", "도구"], tasks: ["Tasks", "작업"], providers: ["Providers", "공급자"], plugins: ["Installed", "설치됨"],
};
const group = exact({
  General: "일반", Theme: "테마", Composer: "입력창", "Status Line": "상태 표시줄", Display: "화면 표시", Images: "이미지",
  Thinking: "추론", Sampling: "샘플링", Prompt: "프롬프트", "Retry & Fallback": "재시도 및 대체", Advisor: "자문 모델",
  Prewalk: "Prewalk", Vision: "이미지 인식", Input: "입력", Approvals: "승인", Notifications: "알림", Speech: "음성",
  Collab: "협업", Stream: "스트림", "Magic Keywords": "특수 키워드", "Startup & Updates": "시작 및 업데이트", Power: "전원",
  Agent: "에이전트", Git: "Git", Skills: "스킬", Compaction: "압축", "Rules (TTSR)": "규칙(TTSR)", Experimental: "실험적 기능",
  "Auto-Learn": "자동 학습", Editing: "편집", Reading: "읽기", "Read Summaries": "읽기 요약", LSP: "LSP",
  Bash: "Bash", "Eval & Runtimes": "Eval 및 런타임", "Available Tools": "사용 가능한 도구",
  "Grep & Browser": "Grep 및 브라우저", Find: "검색", Computer: "컴퓨터", Disassembler: "디스어셈블러", GitHub: "GitHub",
  "Output Limits": "출력 제한", Execution: "실행", "Discovery & MCP": "검색 및 MCP", Extensions: "확장", Developer: "개발자",
  Modes: "모드", Subagents: "서브에이전트", Isolation: "격리", "Commands & Skills": "명령 및 스킬", Services: "서비스",
  "Tiny Model": "소형 모델", Protocol: "프로토콜", Timeouts: "시간 제한", Privacy: "개인정보 보호", Installed: "설치된 플러그인",
});
const lead = exact({
  "Theme, composer, status line and how the transcript renders.": "테마, 입력창, 상태 표시줄, 대화 기록 표시 방식을 설정합니다.",
  "Thinking, sampling, the system prompt, retries and the helper models.": "추론, 샘플링, 시스템 프롬프트, 재시도, 보조 모델을 설정합니다.",
  "Input, approvals, notifications, speech and what happens at startup.": "입력, 승인, 알림, 음성, 시작 시 동작을 설정합니다.",
  "What the model sees, and when and how the conversation compacts.": "모델에 제공하는 정보와 대화 압축 시점 및 방식을 설정합니다.",
  "What omp remembers across sessions and where it keeps it.": "omp가 세션 간에 기억하는 내용과 저장 위치를 설정합니다.",
  "How files are read, summarized and edited, and the language servers.": "파일 읽기, 요약, 편집 방식과 언어 서버를 설정합니다.",
  "The bash tool and the eval runtimes.": "bash 도구와 eval 런타임을 설정합니다.",
  "Which tools the model has, their limits and the external integrations.": "모델이 사용할 도구, 사용 한도, 외부 연동을 설정합니다.",
  "Modes, subagents, isolation and custom commands.": "모드, 서브에이전트, 격리, 사용자 지정 명령을 설정합니다.",
  "Services, provider protocols, timeouts and privacy.": "서비스, 공급자 프로토콜, 시간 제한, 개인정보 보호를 설정합니다.",
  "Loading installed plugins…": "설치된 플러그인 불러오는 중…",
  "Plugins installed for you and this project. Configure one to turn it or its features on and off.": "사용자 또는 이 프로젝트에 설치된 플러그인입니다. 각 플러그인을 설정해 플러그인 자체나 개별 기능을 켜거나 끌 수 있습니다.",
  "No plugins installed. Install one with omp plugin install <package>, or <name>@<marketplace>.": "설치된 플러그인이 없습니다. omp plugin install <package> 또는 omp plugin install <name>@<marketplace>로 설치합니다.",
  "Turn the plugin and its features on and off, and change its settings.": "플러그인과 기능을 켜거나 끄고, 설정을 바꿉니다.",
});
const pluginEnabledHint = exact({
  "Enable or disable this plugin; running sessions keep it until restart": "플러그인을 켜거나 끕니다. 실행 중인 세션은 재시작할 때까지 기존 상태를 유지합니다.",
  "Enable or disable this marketplace plugin; running sessions keep it until restart": "마켓플레이스 플러그인을 켜거나 끕니다. 실행 중인 세션은 재시작할 때까지 기존 상태를 유지합니다."
});
const envNote = / (Unset, it falls back to (\$[A-Z0-9_]+)\.|(\$[A-Z0-9_]+) overrides this setting while it is set\.)$/u;

function localizeControl(control: TspPrefsControl, copy: SettingCopy): TspPrefsControl {
  if (control.k === "action" && control.act === "edit" && control.label === "Edit…") return { ...control, label: "편집…" };
  if (!copy.options) return control;
  if (control.k === "choice" || control.k === "multi") {
    const options = mapChanged(control.options, option => {
      const localized = copy.options?.[option.value];
      if (!localized) return option;
      const detail = localizeDetail(option.detail, localized.detail);
      return option.label === localized.label && option.detail === detail ? option : { ...option, label: localized.label, detail };
    });
    return options === control.options ? control : { ...control, options };
  }
  if (control.k === "number" && control.labels) {
    let labels: Record<string, string> | undefined;
    for (const [value, label] of Object.entries(control.labels)) {
      const localized = copy.options[value === "-1" ? "default" : value]?.label;
      if (localized !== undefined && localized !== label) (labels ??= { ...control.labels })[value] = localized;
    }
    if (labels) return { ...control, labels };
  }
  return control;
}

function localizeRow(row: TspPrefsRow): TspPrefsRow {
  if (!Object.hasOwn(catalog, row.id)) return row;
  const copy = catalog[row.id]!;
  const control = localizeControl(row.control, copy);
  const hint = row.hint?.replace(envNote, (_match, _text, fallback: string | undefined, override: string | undefined) =>
    fallback ? ` 이 설정을 지정하지 않으면 ${fallback} 값을 사용합니다.` : ` 환경 변수 ${override}를 설정하면 이 설정보다 우선합니다.`);
  const defaultLabel = row.defaultLabel === undefined ? undefined :
    control.k === "switch" ? (row.defaultLabel === "On" ? "켜짐" : row.defaultLabel === "Off" ? "꺼짐" : row.defaultLabel) :
      control.k === "multi" && row.defaultLabel === "none" ? "없음" :
        control.k === "multi" && row.defaultLabel === "default" ? "기본값" :
          control.k === "choice" ? (copy.options?.[row.defaultLabel]?.label ?? row.defaultLabel) : row.defaultLabel;
  return control === row.control && hint === row.hint && defaultLabel === row.defaultLabel ? row : { ...row, control, hint, defaultLabel };
}

function localizePluginRow(row: TspPrefsRow, section: string): TspPrefsRow {
  if (section === "installed" && row.control.k === "action" && row.control.act === "open" && row.control.label === "Configure") {
    const hint = row.hint
      ?.replace(/^(Enabled|Disabled)( · )/u, (_match, state: string, separator: string) => `${state === "Enabled" ? "사용 중" : "사용 안 함"}${separator}`)
      .replace(/( · )(\d+\/\d+) features$/u, "$1사용 중인 기능 $2개");
    const warning = row.warning?.replace(/^Shadowed by the (user|project) install$/u, "$1 범위에 설치된 플러그인이 우선합니다.");
    return { ...row, hint, warning, control: { ...row.control, label: "설정" } };
  }
  if (section === "plugin" && row.id === "__enabled__" && row.label === "Enabled") {
    const hint = row.hint === undefined ? undefined : String(pluginEnabledHint(row.hint));
    return { ...row, label: "사용", hint };
  }
  return row;
}

const localizePages = (value: unknown): unknown => {
  if (!Array.isArray(value)) return value;
  // These entries belong to the built-in SettingsWindow's `prefs.pages`.
  const list: TspPrefsProps["pages"] = value;
  return mapChanged(list, page => {
    const entry = pages[page.id];
    if (!entry || page.label !== entry[0]) return page;
    return { ...page, label: entry[1], ...(page.group === "Plugins" ? { group: "플러그인" } : {}) };
  });
};

function localizeSections(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const sections: readonly TspPrefsSection[] = value;
  return mapChanged(sections, section => {
    const plugin = section.id === "installed" || section.id === "plugin";
    const title = section.id === "plugin" ? section.title : String(group(section.title));
    const rows = mapChanged(section.rows, row => plugin ? localizePluginRow(row, section.id) : localizeRow(row));
    return title === section.title && rows === section.rows ? section : { ...section, title, rows };
  });
}

const prefs = { title: exact({ "omp settings": "omp 설정" }), pages: localizePages, sections: localizeSections, lead };
const search = { placeholder: exact({ "Search settings": "설정 검색" }) };
// The preview composer is one line wide in a terminal, so its prompt stays within the English width.
const previewPrompt = "무엇이든 묻고, 파일 편집·도구 실행";
const englishPrompt = "Ask anything, edit files, run tools";
const composerPrompt = { placeholder: exact({ [englishPrompt]: previewPrompt }) };
const previewCaption = { spans: exact({ "Preview:": "미리보기:" }) };
const sampleLoading = { label: exact({ "rendering sample…": "예시 렌더링 중…" }) };
const sampleCaption = /^Sample \(zoomed\) · (.+) · full frame (\d+)×(\d+) cells ≈ (\S+) chars ≈ (\S+) tokens$/u;
const sampleText = {
  spans: rewrite(text => text === "(sample render failed)"
    ? "예시 렌더링 실패"
    : text.replace(sampleCaption, "예시(확대) · $1 · 전체 프레임 $2×$3칸 ≈ $4자 ≈ $5 토큰")),
};

function isSettingsWindow(node: UiNode): boolean {
  if (node.kind !== "prefs") return false;
  const props = node.props();
  return "title" in props && props.title === "omp settings";
}

type Fields = Readonly<Record<string, unknown>>;

export function projectSettingsFields(fields: Fields, path: readonly UiNode[]): Fields {
  const leaf = path.at(-1);
  const window = path.findLast(isSettingsWindow);
  if (!leaf || !window) return fields;

  const parent = path.at(-2);
  const parentRole = parent?.props().role;
  let copy: Readonly<Record<string, Translate>> | undefined;
  if (leaf === window) copy = prefs;
  else if (leaf.kind === "input" && leaf.key() === "search" && leaf.props().role === "omp.prefs.search") copy = search;
  else if (parentRole === "omp.preview.composer-shape") {
    if (leaf.kind === "editor") copy = composerPrompt;
    else if (leaf.kind === "text" && parent?.children()[0] === leaf) copy = previewCaption;
  } else if (parentRole === "omp.preview.snapcompact-shape") {
    if (leaf.kind === "spinner") copy = sampleLoading;
    else if (leaf.kind === "text") copy = sampleText;
  }
  if (!copy) return fields;
  return projectFields(fields, copy);
}

const terminalPrefs = {
  ...prefs,
  term(value: unknown): unknown {
    if (!value || typeof value !== "object" || !("title" in value) || value.title !== "Settings") return value;
    return { ...value, title: "omp 설정" };
  },
};

// Terminal windows whose props this plugin projects; only these get the painted captions below.
const terminalWindows = new WeakSet<UiNode>();

export function localizeTerminalSettings(root: UiNode): void {
  if (root.kind !== "overlay" || root.key() !== "settings") return;
  const window = root.children().find(isSettingsWindow);
  if (!window || !Object.getOwnPropertyDescriptor(window, "props")?.configurable) return;

  // Keep the mounted node identity for focus, scrolling, hits and event dispatch.
  // Only the renderer-facing snapshots change. The host's source props stay intact.
  const original = window.props;
  const display = computed(() => projectFields(original() as Fields, terminalPrefs));
  Object.defineProperty(window, "props", { value: display });
  terminalWindows.add(window);
}

// The terminal painters draw these themselves rather than reading them from a node, so the
// window's projected props never carry them: translate them as the painter styles them.
const paintedCopy: Readonly<Record<string, string>> = {
  "Preview:": "미리보기:",
  "No matching settings": "일치하는 설정 없음",
  "No settings available": "설정 없음",
  "No matches": "일치 항목 없음",
  "rendering sample…": "예시 렌더링 중…",
  "(sample render failed)": "예시 렌더링 실패",
  "(graphic sample needs a Kitty-graphics terminal)": "(그래픽 예시는 Kitty 그래픽 터미널에서 표시)",
};
// Footer and editor hints join these phrases with " · "; the key caps in front follow the theme.
const hintPhrases: readonly (readonly [RegExp, string])[] = [
  [/^Type to search$/u, "입력해 검색"],
  [/^Clear field to unset$/u, "비우면 설정 해제"],
  [/^drag selected items to reorder$/u, "선택 항목을 끌어 순서 변경"],
  [/^1-9 place$/u, "1-9 위치 지정"],
  [/^(\S+) to change$/u, "$1 변경"],
  [/^(\S+) to jump sections$/u, "$1 섹션 이동"],
  [/^(\S+) to switch tabs$/u, "$1 탭 전환"],
  [/^(\S+) to jump tabs$/u, "$1 탭 이동"],
  [/^(\S+) to exit search$/u, "$1 검색 종료"],
  [/^(\S+) to settings$/u, "$1 설정 목록으로"],
  [/^(\S+) to close$/u, "$1 닫기"],
  [/^(\S+) to select$/u, "$1 선택"],
  [/^(\S+) to go back$/u, "$1 뒤로"],
  [/^(\S+) to save$/u, "$1 저장"],
  [/^(\S+) to cancel$/u, "$1 취소"],
  [/^(\S+) to toggle$/u, "$1 전환"],
  [/^(\S+) move$/u, "$1 이동"],
];
const matchCount = /^(\d+) match(?:es)?$/u;

function paintedText(text: string): string {
  const body = text.trimStart();
  const lead = text.slice(0, text.length - body.length);
  if (Object.hasOwn(paintedCopy, body)) return lead + paintedCopy[body];
  // The search banner sizes its field by the English count, so the Korean must not be wider.
  if (matchCount.test(body)) return lead + body.replace(matchCount, "$1건");
  const parts: string[] = [];
  for (const part of body.split(" · ")) {
    const rule = hintPhrases.find(([pattern]) => pattern.test(part));
    if (!rule) return text;
    parts.push(part.replace(rule[0], rule[1]));
  }
  return lead + parts.join(" · ").replaceAll("Click", "클릭");
}

const paintedThemes = new WeakMap<Theme, Theme>();

function paintedTheme(theme: Theme): Theme {
  const cached = paintedThemes.get(theme);
  if (cached) return cached;
  const methods = new Map<PropertyKey, unknown>();
  // The resolved theme keeps its colors in private fields, so its methods stay bound to it.
  const localized = new Proxy(theme, {
    get(target, key) {
      if (methods.has(key)) return methods.get(key);
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      const method = key === "fg" || key === "style"
        ? (name: string | undefined, text: string) => value.call(target, name, paintedText(text))
        : value.bind(target);
      methods.set(key, method);
      return method;
    },
  });
  paintedThemes.set(theme, localized);
  return localized;
}

// Node methods read private state, so a projected node keeps them bound to the real one.
function projectNode(node: UiNode, key: PropertyKey, value: () => unknown): UiNode {
  return new Proxy(node, {
    get(target, name) {
      if (name === key) return value;
      const member: unknown = Reflect.get(target, name, target);
      return typeof member === "function" ? member.bind(target) : member;
    },
  });
}

// The snapcompact preview paints its first child's text as the caption.
function captionedNode(node: UiNode): UiNode {
  return projectNode(node, "children", () => {
    const [caption, ...rest] = node.children();
    if (!caption) return rest;
    return [projectNode(caption, "props", () => projectFields(caption.props() as Fields, sampleText)), ...rest];
  });
}

// The composer-shape preview cuts the prompt to the row with the theme's ellipsis; the Korean
// prompt takes the same cells so the row keeps its frame.
function translatePrompt(rows: readonly string[], theme: Theme): readonly string[] {
  const ellipsis = theme.symbols.ellipsis;
  return mapChanged(rows, row => {
    const at = row.indexOf(englishPrompt.slice(0, 3));
    if (at === -1) return row;
    let shown = 0;
    while (shown < englishPrompt.length && row[at + shown] === englishPrompt[shown]) shown++;
    const cut = shown < englishPrompt.length;
    if (shown < 3 || (cut && !row.startsWith(ellipsis, at + shown))) return row;
    const cells = shown + (cut ? visibleWidth(ellipsis) : 0);
    const prompt = visibleWidth(previewPrompt) <= cells
      ? previewPrompt + " ".repeat(cells - visibleWidth(previewPrompt))
      : truncate(previewPrompt, cells, ellipsis);
    return row.slice(0, at) + prompt + row.slice(at + shown + (cut ? ellipsis.length : 0));
  });
}

function localizePainter(
  painter: Painter,
  owns: (node: UiNode) => boolean,
  node: (node: UiNode) => UiNode = target => target,
  rows?: (rows: readonly string[], theme: Theme) => readonly string[],
): Painter {
  return (target, cx) => {
    if (!owns(target)) return painter(target, cx);
    const block = painter(node(target), Object.create(cx, { theme: { get: () => paintedTheme(cx.theme) } }));
    const next = rows?.(block.rows, cx.theme) ?? block.rows;
    return next === block.rows ? block : { ...block, rows: next };
  };
}

// The settings window, and the previews its composer-shape and snapcompact-shape rows open.
const composerShapeRole = "omp.preview.composer-shape";
const snapcompactShapeRole = "omp.preview.snapcompact-shape";
const painted = (kind: UiNode["kind"], role?: string) =>
  painterFor({ kind, props: () => (role ? { role } : {}) } as unknown as UiNode);

export function localizeTerminalPainters(): () => void {
  const restores: (() => void)[] = [];
  const prefs = painted("prefs");
  if (prefs) {
    const localized = localizePainter(prefs, node => terminalWindows.has(node));
    definePainter("prefs", localized);
    restores.push(() => {
      if (painted("prefs") === localized) definePainter("prefs", prefs);
    });
  }
  const previews = [
    [composerShapeRole, undefined, translatePrompt],
    [snapcompactShapeRole, captionedNode, undefined],
  ] as const;
  for (const [role, node, rows] of previews) {
    if (!rolePainterRegistrations().has(`col|${role}`)) continue;
    const original = painted("col", role)!;
    const localized = localizePainter(original, () => true, node, rows);
    defineRolePainter("col", role, localized);
    restores.push(() => {
      if (painted("col", role) === localized) defineRolePainter("col", role, original);
    });
  }
  return () => {
    for (const restore of restores) restore();
  };
}

function projectFields(fields: Fields, copy: Readonly<Record<string, Translate>>): Fields {
  let next: Record<string, unknown> | undefined;
  for (const [field, translate] of Object.entries(copy)) {
    if (!Object.hasOwn(fields, field)) continue;
    const before = fields[field];
    const after = translate(before);
    if (after !== before) (next ??= { ...fields })[field] = after;
  }
  return next ?? fields;
}
