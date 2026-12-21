import type { AnyUiMetadata, SubmenuOption } from "@oh-my-pi/pi-coding-agent/config/settings-defs";
import { isUiNode, type UiNode } from "@oh-my-pi/pi-tui/node";
import { computed, createRoot } from "@oh-my-pi/pi-tui";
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
  Bash: "Bash", "Eval & Runtimes": "Eval 및 런타임", "Available Tools": "사용 가능한 도구", Todos: "할 일",
  "Grep & Browser": "Grep 및 브라우저", Find: "검색", Computer: "컴퓨터", Disassembler: "디스어셈블러", GitHub: "GitHub",
  "Output Limits": "출력 제한", Execution: "실행", "Discovery & MCP": "검색 및 MCP", Extensions: "확장", Developer: "개발자",
  Modes: "모드", Subagents: "서브에이전트", Isolation: "격리", "Commands & Skills": "명령 및 스킬", Services: "서비스",
  "Tiny Model": "소형 모델", Protocol: "프로토콜", Timeouts: "시간 제한", Privacy: "개인정보 보호", Beta: "베타", Installed: "설치된 플러그인",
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
    fallback ? ` 지정하지 않으면 ${fallback} 값을 씁니다.` : ` ${override} 환경 변수가 우선합니다.`);
  const defaultLabel = row.defaultLabel === undefined ? undefined :
    control.k === "switch" ? (row.defaultLabel === "On" ? "켜짐" : row.defaultLabel === "Off" ? "꺼짐" : row.defaultLabel) :
      control.k === "multi" && row.defaultLabel === "none" ? "없음" :
        control.k === "multi" && row.defaultLabel === "default" ? "기본값" :
          control.k === "choice" ? (copy.options?.[row.defaultLabel]?.label ?? row.defaultLabel) : row.defaultLabel;
  return control === row.control && hint === row.hint && defaultLabel === row.defaultLabel ? row : { ...row, control, hint, defaultLabel };
}

const installScope = (scope: string) => scope === "user" ? "사용자" : "프로젝트";
const featureCount = / · (\d+)\/(\d+) features$/u;

function localizePluginRow(row: TspPrefsRow, section: string): TspPrefsRow {
  if (section === "installed" && row.control.k === "action" && row.control.act === "open" && row.control.label === "Configure") {
    const hint = row.hint
      ?.replace(/^(Enabled|Disabled)( · )/u, (_match, state: string, separator: string) => `${state === "Enabled" ? "사용 중" : "사용 안 함"}${separator}`)
      .replace(/ · marketplace · (user|project) · /u, (_, scope) => ` · 마켓플레이스 · ${installScope(scope)} · `)
      .replace(featureCount, " · 기능 $2개 중 $1개 사용");
    const warning = row.warning?.replace(/^Shadowed by the (user|project) install$/u,
      (_, scope) => `${installScope(scope)} 범위에 설치된 플러그인이 우선합니다.`);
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
const composerShapeRole = "omp.preview.composer-shape";
const snapcompactShapeRole = "omp.preview.snapcompact-shape";
const editorRole = "omp.prefs.editor";
const previewStatusRole = "omp.prefs.preview.status";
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
    : text.replace(sampleCaption, "예시(확대) · $1 · 프레임 $2×$3칸 ≈ $4자 ≈ $5토큰")),
};

// Footer and editor hints join "<keys> <phrase>" parts with " · ". The key caps follow the theme
// and may hold a modifier glyph and a key; Tern frames carry them as icon spans of their own,
// which leaves bare phrases in the spans between. The third column fits an 80-column footer of
// long key caps.
const hintPhrases: readonly (readonly [string, string, string?])[] = [
  ["Type to search", "입력해 검색"],
  ["Clear field to unset", "비우면 설정 해제"],
  ["drag selected items to reorder", "선택 항목을 끌어 순서 변경"],
  ["1-9 place", "1-9 위치 지정"],
  ["to change", "변경"],
  ["to jump sections", "섹션 이동", "섹션"],
  ["to switch tabs", "탭 전환", "탭"],
  ["to jump tabs", "탭 이동"],
  ["to exit search", "검색 종료"],
  ["to settings", "설정 목록으로"],
  ["to close", "닫기"],
  ["to select", "선택"],
  ["to go back", "뒤로"],
  ["to save", "저장"],
  ["to cancel", "취소"],
  ["to toggle", "전환"],
  ["to edit provider", "공급자 편집"],
  ["to edit search", "검색어 수정"],
  ["to edit", "편집"],
  ["to configure", "설정"],
  ["move", "이동"],
];
// Key caps are single-space-separated tokens (a chord may hold several modifier glyphs); the
// double space between a dimmed row's label and value never parses as one.
const hintRules = hintPhrases.map(([english, korean, compact]) =>
  [new RegExp(String.raw`^(?:(\S+(?: \S+)*) )?${english}$`, "u"), korean, compact ?? korean] as const);

// `phrases` is how many phrases a whole hint needs; a run Tern cut between key caps has one.
function translateHint(text: string, room = Number.POSITIVE_INFINITY, phrases = 1): string | undefined {
  const full: string[] = [];
  const compact: string[] = [];
  let found = 0;
  // Odd pieces are the separators; a run cut between key caps may start or end with one.
  for (const [index, piece] of text.split(/(\s*·\s*)/u).entries()) {
    const core = piece.trim();
    const rule = index % 2 === 1 || core === "" ? undefined : hintRules.find(([pattern]) => pattern.test(core));
    if (index % 2 === 0 && core !== "" && !rule) return undefined;
    if (!rule) {
      full.push(piece);
      compact.push(piece);
      continue;
    }
    found++;
    const at = piece.indexOf(core);
    const render = (korean: string) => piece.slice(0, at)
      + core.replace(rule[0], (_match, keys?: string) => (keys ? `${keys.replaceAll("Click", "클릭")} ${korean}` : korean))
      + piece.slice(at + core.length);
    full.push(render(rule[1]));
    compact.push(render(rule[2]));
  }
  if (found < phrases) return undefined;
  const wide = full.join("");
  return visibleWidth(wide) <= room ? wide : compact.join("");
}

// A text node holding a hint. Tern sends each key cap as an icon run of its own, so the runs
// between carry single phrases; otherwise the hint must join at least two phrases. `fixed`
// translates the node's other known copy first.
function hintSpans(fixed: (text: string) => string): Translate {
  return value => {
    const cut = Array.isArray(value) && value.some(span => span && typeof span === "object" && "s" in span
      && typeof span.s === "string" && /(?:^|\s)icon(?:\s|$)/u.test(span.s));
    return rewrite(text => {
      const known = fixed(text);
      return known !== text ? known : translateHint(text, Number.POSITIVE_INFINITY, cut ? 1 : 2) ?? text;
    })(value);
  };
}

// The provider-limits editor the window shows for `providers.maxInFlightRequests`. Its list items
// are labelled with the provider ids themselves, which stay as they are.
const englishLimits = "Max In-Flight Requests";
const limitsLabel = catalog["providers.maxInFlightRequests"]?.label ?? englishLimits;
const editorCopy: Readonly<Record<string, string>> = {
  [englishLimits]: limitsLabel,
  "Select a provider, enter a positive number to cap concurrent LLM requests, or clear it for unlimited.":
    "공급자를 선택해 동시 LLM 요청 수의 상한을 양수로 입력하거나, 비워서 제한을 없앱니다.",
  "Select a provider, enter a positive number to cap concurrent LLM requests, or clear it to remove your limit (a plan limit still applies).":
    "공급자를 선택하고 동시 LLM 요청 한도를 양수로 입력하세요. 비우면 직접 설정한 한도만 해제되고 요금제 한도는 유지됩니다.",
  "Enter a positive number. Decimals round down. Clear the field to make this provider unlimited.":
    "양수를 입력합니다. 소수점 이하는 버리되 최솟값은 1이며, 비우면 이 공급자의 제한을 없앱니다.",
  "Limit must be a positive number.": "제한은 양수여야 합니다.",
  "Type to search": "입력해 검색",
};
const editorText = {
  spans: hintSpans(text => Object.hasOwn(editorCopy, text) ? editorCopy[text]!
    : text.startsWith(`${englishLimits}: `) ? `${limitsLabel}${text.slice(englishLimits.length)}`
      : text.startsWith("Search: ") ? `검색: ${text.slice("Search: ".length)}`
        : text.replace(/^Enter a positive number up to the plan limit of (\d+)\. Decimals round down\. Clear the field to use the plan limit\.$/u,
          "요금제 한도인 $1 이하의 양수를 입력하세요. 소수점 이하는 버리며 최솟값은 1입니다. 비우면 요금제 한도를 적용합니다.")
          .replace(/^The plan allows at most (\d+) concurrent requests?\.$/u, "이 요금제에서는 동시에 최대 $1건까지 요청할 수 있습니다.")),
};
// omp prints the stored limit as is, so a large one reads in exponent notation.
const limitDetail = rewrite(text => {
  if (text === "Unlimited") return "제한 없음";
  if (text === "Make every provider unlimited") return "모든 공급자의 제한 없애기";
  if (text === "Remove every limit you set; plan limits still apply") return "사용자 한도 해제, 요금제 한도 유지";
  return text.replace(/^Plan limit: (\d+)$/u, "요금제 한도: $1")
    .replace(/^Limit: (\d+) \(plan limit\)$/u, "한도: $1 (요금제 상한)")
    .replace(/^Limit: (?=\S)/u, "한도: ");
});
const limitItem = { detail: limitDetail };
const clearAllItem = { label: exact({ "Clear all limits": "모든 제한 지우기" }), detail: limitDetail };
const editorList = { empty: exact({ "No items": "항목 없음" }) };

// Terminal plugin pages are cards whose painter draws `head` and `term.blocks`; their children
// only describe the page to Tern, which shows the window's plugin sections instead.
const pluginRole = "omp.overlay.plugin-settings";
const pluginFieldRole = `${pluginRole}.field`;
const blockCopy = exact({
  "No plugins installed": "설치된 플러그인 없음",
  "Install npm plugins:        omp plugin install <package>": "npm 플러그인 설치:          omp plugin install <package>",
  "Install marketplace plugins: omp plugin install <name>@<marketplace>": "마켓플레이스 플러그인 설치: omp plugin install <name>@<marketplace>",
});

const pluginDetail = rewrite(text => {
  if (text === "[marketplace]") return "[마켓플레이스]";
  return text.replace(/^\[(user|project)\]$/u, (_, scope) => `[${installScope(scope)}]`)
    .replace(/ · shadowed by (user|project)$/u, (_, scope) => ` · ${installScope(scope)} 설치본 우선`)
    .replace(featureCount, " · 기능 $2개 중 $1개 사용");
});

function localizeBlock(block: unknown, head: unknown): unknown {
  if (!block || typeof block !== "object" || !("k" in block)) return block;
  if (block.k === "text" && "spans" in block) {
    // An enum field without a schema description, and the type line of a text field.
    const spans = rewrite(text => text === `Select value for ${String(head)}` ? `${String(head)} 값 선택`
      : text.replace(/^Type: (?=\S+(?: \(.*\))?$)/u, "형식: "))(blockCopy(block.spans));
    return spans === block.spans ? block : { ...block, spans };
  }
  if (block.k === "select" && head === "Plugins" && "options" in block && Array.isArray(block.options)) {
    const options = mapChanged<unknown>(block.options, option => {
      if (!option || typeof option !== "object" || !("detail" in option)) return option;
      const detail = pluginDetail(option.detail);
      return detail === option.detail ? option : { ...option, detail };
    });
    return options === block.options ? block : { ...block, options };
  }
  if (block.k === "settings" && "rows" in block && Array.isArray(block.rows)) {
    const rows = mapChanged<unknown>(block.rows, row => {
      if (!row || typeof row !== "object" || !("id" in row) || row.id !== "__enabled__") return row;
      if (!("label" in row) || row.label !== "Enabled") return row;
      const description = "description" in row && typeof row.description === "string" ? pluginEnabledHint(row.description) : undefined;
      return { ...row, label: "사용", ...(description === undefined ? {} : { description }) };
    });
    return rows === block.rows ? block : { ...block, rows };
  }
  return block;
}

const pluginCard: Copy = {
  head: exact({ Plugins: "플러그인" }),
  term(value, fields) {
    if (!value || typeof value !== "object" || !("blocks" in value) || !Array.isArray(value.blocks)) return value;
    const blocks = mapChanged<unknown>(value.blocks, block => localizeBlock(block, fields.head));
    return blocks === value.blocks ? value : { ...value, blocks };
  },
};

function isSettingsWindow(node: UiNode): boolean {
  if (node.kind !== "prefs") return false;
  const props = node.props();
  return "title" in props && props.title === "omp settings";
}

type Fields = Readonly<Record<string, unknown>>;
type Copy = Readonly<Record<string, (value: unknown, fields: Fields) => unknown>>;

// `path` runs from the window's child down to `leaf`.
function descendantCopy(leaf: UiNode, path: readonly UiNode[]): Copy | undefined {
  const parent = path.at(-2);
  const parentRole = parent?.props().role;
  const role = leaf.props().role;
  if (leaf.kind === "input" && leaf.key() === "search" && role === "omp.prefs.search") return search;
  if (leaf.kind === "card" && (role === pluginRole || role === pluginFieldRole)) return pluginCard;
  if (parentRole === composerShapeRole) {
    if (leaf.kind === "editor") return composerPrompt;
    return leaf.kind === "text" && parent?.children()[0] === leaf ? previewCaption : undefined;
  }
  if (parentRole === snapcompactShapeRole) {
    if (leaf.kind === "spinner") return sampleLoading;
    return leaf.kind === "text" ? sampleText : undefined;
  }
  if (!path.some(node => node.props().role === editorRole)) return undefined;
  if (leaf.kind === "item") return leaf.key() === "__clear_all" ? clearAllItem : limitItem;
  if (leaf.kind === "list") return editorList;
  return leaf.kind === "text" ? editorText : undefined;
}

export function projectSettingsFields(fields: Fields, path: readonly UiNode[]): Fields {
  const at = path.findLastIndex(isSettingsWindow);
  const leaf = path.at(-1);
  if (at === -1 || !leaf) return fields;
  const copy = leaf === path[at] ? prefs : descendantCopy(leaf, path.slice(at + 1));
  return copy ? projectFields(fields, copy) : fields;
}

// The terminal text editor shows a rejected JSON draft's error; the draft and setting id stay.
const jsonError = /^Invalid (record|array) JSON for (\S+)$/u;
const terminalPrefs: Copy = {
  ...prefs,
  term(value) {
    if (!value || typeof value !== "object") return value;
    const title = "title" in value && value.title === "Settings" ? "omp 설정" : undefined;
    const values = "values" in value && value.values && typeof value.values === "object" ? value.values : undefined;
    const limits = "providers.maxInFlightRequests";
    const shown = values && limits in values && values[limits] === "Unlimited"
      ? { ...values, [limits]: "사용자 한도 없음" } : undefined;
    const error = "error" in value && typeof value.error === "string"
      ? value.error.replace(jsonError, (_match, kind: string, id: string) => `${id}: JSON ${kind === "record" ? "객체를" : "배열을"} 입력하세요.`)
      : undefined;
    if (!shown && title === undefined && (error === undefined || ("error" in value && error === value.error))) return value;
    return { ...value, ...(title === undefined ? {} : { title }), ...(shown && { values: shown }), ...(error === undefined ? {} : { error }) };
  },
};

// Terminal settings windows this plugin projects, and every node below them.
const terminalWindows = new WeakSet<UiNode>();
const terminalNodes = new WeakSet<UiNode>();

// Projections live as long as their node, or until the extension unloads.
const projections = new Set<() => void>();

// Keep the mounted node identity for focus, scrolling, hits and event dispatch.
// Only the renderer-facing snapshots change. The host's source props stay intact. The projection
// lives as long as the node, not as long as the paint that first meets it.
function projectProps(node: UiNode, copy: Copy): void {
  const source = Object.getOwnPropertyDescriptor(node, "props");
  if (!source?.configurable) return;
  const original = node.props;
  const display = createRoot(dispose => {
    const release = () => {
      if (!projections.delete(release)) return;
      dispose();
      if (node.props === display) Object.defineProperty(node, "props", source);
    };
    projections.add(release);
    node.onDispose(release);
    return computed(() => projectFields(original() as Fields, copy));
  });
  Object.defineProperty(node, "props", { configurable: true, value: display });
}

export function localizeTerminalSettings(root: UiNode): void {
  if (root.kind !== "overlay" || root.key() !== "settings") return;
  const window = root.children().find(isSettingsWindow);
  if (!window || !Object.getOwnPropertyDescriptor(window, "props")?.configurable) return;
  projectProps(window, terminalPrefs);
  terminalWindows.add(window);
}

// What a terminal painter paints below `node` besides its children: the window's page body and
// the editor nodes inside a plugin card. A card paints its blocks rather than its children, and
// the status-line preview paints a line it was handed.
function paintedBelow(node: UiNode, root: boolean): readonly UiNode[] {
  const props = node.props();
  const term = "term" in props && props.term && typeof props.term === "object" ? props.term : undefined;
  if (root) {
    const body = term && "body" in term && isUiNode(term.body) ? term.body : undefined;
    return body ? [...node.children(), body] : node.children();
  }
  if (node.kind === "card" && (props.role === pluginRole || props.role === pluginFieldRole)) {
    if (!term || !("blocks" in term) || !Array.isArray(term.blocks)) return [];
    return term.blocks.flatMap((block: unknown) =>
      block && typeof block === "object" && "node" in block && isUiNode(block.node) ? [block.node] : []);
  }
  return props.role === previewStatusRole ? [] : node.children();
}

// Children mount as rows open, so the window paint projects each new one, as Tern frames would,
// before painting it. `path` runs from the window's child down to `node`.
function localizeDescendants(node: UiNode, path: UiNode[]): void {
  for (const child of paintedBelow(node, path.length === 0)) {
    path.push(child);
    if (!terminalNodes.has(child)) {
      terminalNodes.add(child);
      const copy = descendantCopy(child, path);
      if (copy) projectProps(child, copy);
    }
    localizeDescendants(child, path);
    path.pop();
  }
}

type PaintedCopy = (color: string | undefined, text: string) => string;
const fixedCopy = (entries: Readonly<Record<string, string>>): PaintedCopy => (color, text) =>
  entries[`${color}|${text}`] ?? text;

const matchCount = /^(\d+) match(?:es)?$/u;
// Cells a footer hint may take in the window being painted.
let hintRoom = Number.POSITIVE_INFINITY;

// Each painter's own copy, keyed by the color it paints it in; values never come through these.
const windowNotices = fixedCopy({
  "muted|  Type to search": "  입력해 검색",
  "muted|Preview:": "미리보기:",
  "dim|  No matching settings": "  일치하는 설정 없음",
  "dim|  No settings available": "  설정 없음",
  "muted|  No matches": "  일치 없음",
  "muted|  No items": "  항목 없음",
});
const windowCopy: PaintedCopy = (color, text) => {
  const notice = windowNotices(color, text);
  if (notice !== text || (color !== "dim" && color !== "warning")) return notice;
  // The search banner sizes its field by the English count, so the Korean must not be wider.
  if (matchCount.test(text)) return text.replace(matchCount, "$1건");
  return color === "dim" ? translateHint(text, hintRoom) ?? text : text;
};
const fieldCopy = fixedCopy({ "muted|  Type to search": "  입력해 검색", "muted|  Search: ": "  검색: " });
const composerCopy = fixedCopy({ "muted|Preview:": "미리보기:" });
const snapcompactCopy = fixedCopy({
  "dim|  rendering sample…": "  예시 렌더링 중…",
  "dim|  (sample render failed)": "  예시 렌더링 실패",
  "dim|  (graphic sample needs a Kitty-graphics terminal)": "  (그래픽 예시는 Kitty 그래픽 터미널에서 표시)",
});
const panelNotices = fixedCopy({
  "dim|  No settings available": "  설정 없음",
  "dim|  No matching settings": "  일치하는 설정 없음",
  "dim|  Type to search": "  입력해 검색",
});
const panelCopy: PaintedCopy = (color, text) => {
  const notice = panelNotices(color, text);
  if (notice !== text || color !== "dim") return notice;
  if (text.startsWith("  Search: ")) return `  검색: ${text.slice("  Search: ".length)}`;
  return translateHint(text, Number.POSITIVE_INFINITY, 2) ?? text;
};

const paintedThemes = new WeakMap<PaintedCopy, WeakMap<Theme, Theme>>();

function paintedTheme(theme: Theme, copy: PaintedCopy): Theme {
  let themes = paintedThemes.get(copy);
  if (!themes) paintedThemes.set(copy, themes = new WeakMap());
  const cached = themes.get(theme);
  if (cached) return cached;
  const methods = new Map<PropertyKey, unknown>();
  // The resolved theme keeps its colors in private fields, so its methods stay bound to it.
  const localized = new Proxy(theme, {
    get(target, key) {
      if (methods.has(key)) return methods.get(key);
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== "function") return value;
      const method = key === "fg" || key === "style"
        ? (name: string | undefined, text: string) => value.call(target, name, copy(name, text))
        : value.bind(target);
      methods.set(key, method);
      return method;
    },
  });
  themes.set(theme, localized);
  return localized;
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
      : truncate(previewPrompt, cells, ellipsis, true);
    return row.slice(0, at) + prompt + row.slice(at + shown + (cut ? ellipsis.length : 0));
  });
}

function localizePainter(
  painter: Painter,
  owns: (node: UiNode) => boolean,
  copy: PaintedCopy,
  rows?: (rows: readonly string[], theme: Theme) => readonly string[],
): Painter {
  return (node, cx) => {
    if (!owns(node)) return painter(node, cx);
    const block = painter(node, Object.create(cx, { theme: { get: () => paintedTheme(cx.theme, copy) } }));
    const next = rows?.(block.rows, cx.theme) ?? block.rows;
    return next === block.rows ? block : { ...block, rows: next };
  };
}

function localizeWindow(painter: Painter): Painter {
  const localized = localizePainter(painter, node => terminalWindows.has(node), windowCopy);
  return (node, cx) => {
    if (!terminalWindows.has(node)) return painter(node, cx);
    localizeDescendants(node, []);
    const room = hintRoom;
    hintRoom = cx.width - 4;
    try {
      return localized(node, cx);
    } finally {
      hintRoom = room;
    }
  };
}

const painted = (kind: UiNode["kind"], role?: string) =>
  painterFor({ kind, props: () => (role ? { role } : {}) } as unknown as UiNode);

export function localizeTerminalPainters(): () => void {
  const restores: (() => void)[] = [];
  const prefs = painted("prefs");
  if (prefs) {
    const localized = localizeWindow(prefs);
    definePainter("prefs", localized);
    restores.push(() => {
      if (painted("prefs") === localized) definePainter("prefs", prefs);
    });
  }
  const owned = (node: UiNode) => terminalNodes.has(node);
  const roles = [
    ["col", "omp.form.field", fieldCopy],
    ["col", composerShapeRole, composerCopy, translatePrompt],
    ["col", snapcompactShapeRole, snapcompactCopy],
    ["card", pluginRole, panelCopy],
    ["card", pluginFieldRole, panelCopy],
  ] as const;
  for (const [kind, role, copy, rows] of roles) {
    if (!rolePainterRegistrations().has(`${kind}|${role}`)) continue;
    const original = painted(kind, role)!;
    const localized = localizePainter(original, owned, copy, rows);
    defineRolePainter(kind, role, localized);
    restores.push(() => {
      if (painted(kind, role) === localized) defineRolePainter(kind, role, original);
    });
  }
  return () => {
    for (const restore of restores) restore();
    for (const release of [...projections]) release();
  };
}

function projectFields(fields: Fields, copy: Copy): Fields {
  let next: Record<string, unknown> | undefined;
  for (const [field, translate] of Object.entries(copy)) {
    if (!Object.hasOwn(fields, field)) continue;
    const before = fields[field];
    const after = translate(before, fields);
    if (after !== before) (next ??= { ...fields })[field] = after;
  }
  return next ?? fields;
}
