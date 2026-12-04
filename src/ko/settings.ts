import type { AnyUiMetadata, SubmenuOption } from "@oh-my-pi/pi-coding-agent/config/settings-defs";
import type { UiNode } from "@oh-my-pi/pi-tui/node";
import { computed } from "@oh-my-pi/pi-tui";
import type { TspPrefsControl, TspPrefsProps, TspPrefsRow, TspPrefsSection } from "@oh-my-pi/pi-wire";
import { exact, mapChanged, type Translate } from "./display";
import appearance from "./settings-appearance.json";
import models from "./settings-models.json";
import tools from "./settings-tools.json";
import workflow from "./settings-workflow.json";

interface ChoiceCopy { label: string; detail?: string }
interface SettingCopy { label: string; description: string; warning?: string; options?: Readonly<Record<string, ChoiceCopy>> }
const catalog: Readonly<Record<string, SettingCopy>> = { ...appearance, ...models, ...tools, ...workflow };

// These descriptions interpolate the active key style. Capture from the source
// getter so a theme or platform change does not freeze the displayed binding.
const keyRules: Readonly<Record<string, readonly [RegExp, ...string[]]>> = {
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

// These descriptions changed in omp 19.4, 19.4.1 and 19.4.2. Keep matching the wording from the host.
const revisedDescriptions: Readonly<Record<string, string>> = {
  "Cache forge overviews and diffs in ~/.omp/cache/github-cache.db": "Git 호스팅 서비스의 개요와 diff를 `~/.omp/cache/github-cache.db`에 캐시합니다.",
  "Revalidate cached forge overviews after this many seconds; diffs check revisions on every live read": "캐시된 개요를 지정한 초가 지나면 재검증합니다. diff는 원격 조회마다 리비전을 확인합니다.",
  "Maximum age of cached forge rows and retained diff snapshots (seconds; default 7 days)": "Git 호스팅 서비스의 캐시 항목과 diff 스냅샷을 보관하는 최대 시간입니다. 단위는 초이며 기본값은 7일입니다.",
  "Remind the agent about processes its bash calls left running (`cmd &`, `nohup`) when it stops, and kill the `&` ones at session end unless registered as services; off in non-interactive runs (print, RPC, ACP)": "작업이 멈추면 bash가 남긴 프로세스(`cmd &`, `nohup`)를 에이전트에게 알려 줍니다. 세션 종료 시 서비스로 등록되지 않은 `&` 프로세스를 종료합니다. print, RPC, ACP에서는 꺼집니다.",
  "Freeze OMP-owned headless Chromium tabs when a turn settles so animated pages stop burning CPU/GPU while idle. WebKit tabs are not frozen: their pages keep animating until closed or reaped by browser.idleCloseSec. Tabs unfreeze automatically on next use; pass persist:true on open to opt a tab out.": "턴 종료 시 omp의 헤드리스 Chromium 탭을 정지해 CPU/GPU를 절약합니다. 다시 쓰면 자동 재개합니다. `persist:true` 탭은 제외합니다. WebKit은 탭 종료나 `browser.idleCloseSec`까지 계속 재생합니다.",
  "Style of separators between segments. Plain layouts (bottom bar, rule chip) draw the powerline styles as a dot": "상태 표시줄 항목 사이의 구분 기호를 선택합니다. 하단 표시줄과 구분선 칩 같은 일반 레이아웃에서는 Powerline 스타일을 점으로 표시합니다.",
  "Show the agent run state in the terminal title's separator — an animated spinner while working (a static ':' under WSL and VS Code), '>' when it's your turn, '!' when the agent is waiting on you": "터미널 제목의 구분 기호로 에이전트 상태를 표시합니다. 작업 중이면 움직이는 스피너(WSL과 VS Code에서는 고정된 ':'), 사용자 차례면 '>', 에이전트가 사용자 응답을 기다리면 '!'를 표시합니다.",
  "One switch over spinners, shimmer, decorative blink/fade, and the setup and startup splash. Streaming text is unaffected (see Max Frames Per Second). A spinner interval you set still wins": "스피너, 빛나는 효과, 깜빡임, 페이드, 설정 및 시작 화면 애니메이션을 함께 조절합니다. 스트리밍 텍스트 갱신은 ‘최대 초당 프레임 수’에서 조절합니다. 스피너 간격을 직접 지정하면 그 값을 우선합니다.",
  "Spinners at 250 ms, no shimmer, no blink/fade, no setup splash or outro": "스피너 간격을 250 ms로 설정하고 빛나는 효과, 깜빡임, 페이드, 설정 시작 화면과 종료 애니메이션을 끕니다.",
  "Static spinners and title, no shimmer, no blink/fade, no setup splash or outro": "스피너와 제목을 고정해 표시하고 빛나는 효과, 깜빡임, 페이드, 설정 시작 화면과 종료 애니메이션을 끕니다.",
  "Show the full animated setup splash on normal interactive startup without rerunning setup. Quiet Startup and reduced or no Motion still suppress it.": "대화형 시작 시 설정을 다시 실행하지 않고 전체 설정 애니메이션을 표시합니다. ‘시작 안내 숨기기’를 켜거나 ‘애니메이션’을 ‘줄이기’ 또는 ‘끄기’로 설정하면 표시하지 않습니다.",
  "When a Gemini reasoning stream emits many consecutive planning headers without calling a tool, cut the reasoning and continue with a reminder to issue a tool call (requires Loop Guard)": "Gemini 추론 스트림이 도구를 호출하지 않은 채 계획 제목을 여러 번 연달아 내보내면 추론을 끊고 도구를 호출하라는 안내와 함께 이어 갑니다. 반복 감지가 켜져 있어야 합니다.",
  "auto: obfuscate pasted and @s: secrets; on: also scan env vars, secrets.yml, and built-in credential patterns; off: disabled": "자동: 붙여 넣은 비밀 정보와 `@s:` 비밀 정보를 난독화합니다. 켬: 환경 변수, secrets.yml, 내장 자격 증명 패턴도 검사합니다. 끔: 사용하지 않습니다.",
};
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
  Thinking: "추론", Sampling: "샘플링", Prompt: "프롬프트", "Retry & Fallback": "재시도 및 대체", Advisor: "자문",
  Prewalk: "Prewalk", Vision: "이미지 인식", Input: "입력", Approvals: "승인", Notifications: "알림", Speech: "음성",
  Collab: "협업", Stream: "스트림", "Magic Keywords": "특수 키워드", "Startup & Updates": "시작 및 업데이트", Power: "전원",
  Agent: "에이전트", Git: "Git", Skills: "스킬", Compaction: "압축", "Rules (TTSR)": "규칙(TTSR)", Experimental: "실험 기능",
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
  "Plugins installed for you and this project. Configure one to turn it or its features on and off.": "사용자와 이 프로젝트에 설치된 플러그인입니다. 각 플러그인과 기능을 켜거나 끌 수 있습니다.",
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
    fallback ? ` 이 설정이 비어 있으면 ${fallback} 값을 사용합니다.` : ` ${override} 변수가 설정되어 있으면 이 설정보다 우선합니다.`);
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
      .replace(/( · )(\d+\/\d+) features$/u, "$1기능 $2개");
    const warning = row.warning?.replace(/^Shadowed by the (user|project) install$/u, "$1 범위에 설치한 플러그인이 우선합니다.");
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
const composerPrompt = { placeholder: exact({ "Ask anything, edit files, run tools": "질문하거나 파일을 편집하고 도구를 실행합니다." }) };
const previewCaption = { spans: exact({ "Preview:": "미리 보기:" }) };
const sampleLoading = { label: exact({ "rendering sample…": "예시 렌더링 중…" }) };
const sampleFailure = { spans: exact({ "(sample render failed)": "예시 렌더링 실패" }) };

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
    else if (leaf.kind === "text") copy = sampleFailure;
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

export function localizeTerminalSettings(root: UiNode): void {
  if (root.kind !== "overlay" || root.key() !== "settings") return;
  const window = root.children().find(isSettingsWindow);
  if (!window || !Object.getOwnPropertyDescriptor(window, "props")?.configurable) return;

  // Keep the mounted node identity for focus, scrolling, hits and event dispatch.
  // Only the renderer-facing snapshots change. The host's source props stay intact.
  const original = window.props;
  const display = computed(() => projectFields(original() as Fields, terminalPrefs));
  Object.defineProperty(window, "props", { value: display });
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
