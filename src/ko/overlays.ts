import type { UiNode } from "@oh-my-pi/pi-tui/node";
import { alternatives, exact, mapChanged, phrase, type DisplayRule, type Translate } from "./display";

type Fields = DisplayRule["fields"];
type Copy = Readonly<Record<string, string>>;

function record(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fields(value: unknown, translations: Fields): unknown {
  if (!record(value)) return value;
  let next: Record<string, unknown> | undefined;
  for (const [key, translate] of Object.entries(translations)) {
    const before = value[key];
    const after = translate(before);
    if (before !== after) (next ??= { ...value })[key] = after;
  }
  return next ?? value;
}

function entries(value: unknown, translate: Translate): unknown {
  return Array.isArray(value) ? mapChanged<unknown>(value, translate) : value;
}

function itemFields(match: (item: Readonly<Record<string, unknown>>) => boolean, translations: Fields): Translate {
  return value => entries(value, item => record(item) && match(item) ? fields(item, translations) : item);
}

function byId(id: string | RegExp, translations: Fields): Translate {
  return itemFields(item => typeof item.id === "string" && (typeof id === "string" ? item.id === id : id.test(item.id)), translations);
}

const actions = (copy: Copy): Translate => byId(/./u, { label: exact(copy) });
const textFields = (translate: Translate): Fields => ({ text: translate, spans: translate });
const text = (role: string, copy: Copy): DisplayRule => ({ kind: "text", role, fields: textFields(exact(copy)) });
const inside = (within: string, translate: Translate, key?: string): DisplayRule => ({
  kind: "text", within, ...(key === undefined ? {} : { key }), fields: textFields(translate),
});

// `term` is retained on UiNode but stripped before props reach Tern (native/reconcile.ts).
function sourceTerm(node: UiNode, field: "look" | "role" | "title", expected: string): boolean {
  const { term } = node.props() as { readonly term?: unknown };
  return record(term) && term[field] === expected;
}

// For mixed spans, the renderer fixes the position of its own copy.
function spanAt(index: number, translate: Translate): Translate {
  return value => {
    if (!Array.isArray(value)) return value;
    const run: unknown = value[index];
    if (!record(run) || typeof run.t !== "string") return value;
    const t = translate(run.t);
    if (t === run.t) return value;
    const next = value.slice();
    next[index] = { ...run, t };
    return next;
  };
}

function picker(field: "look" | "role" | "title", expected: string, translations: Fields, key?: string): DisplayRule {
  return {
    kind: "picker", ...(key === undefined ? {} : { key }),
    when: node => sourceTerm(node, field, expected), fields: translations,
  };
}

// ActionButton in panels/common.tsx renders a button with a source key from its id.
function button(within: string, key: string | RegExp, copy: Copy, titles: Copy = copy): DisplayRule {
  return {
    kind: "button", role: "omp.btn", within, key,
    fields: {
      text: exact(copy),
      title: value => {
        if (typeof value !== "string") return value;
        const end = value.indexOf("  ");
        const name = end < 0 ? value : value.slice(0, end);
        return Object.hasOwn(titles, name) ? titles[name]! + (end < 0 ? "" : value.slice(end)) : value;
      },
    },
  };
}

const close = { Close: "닫기" };
const cancel = { Cancel: "취소" };
const save = { Save: "저장" };
const select = { Select: "선택", ...close };
const closeCancel = { ...close, ...cancel };
const modelKinds = {
  All: "전체", Chat: "대화", Kinds: "유형", Tiny: "초소형", Image: "이미지", Search: "검색", Judge: "평가",
  Embedding: "임베딩", Rerank: "재순위 지정", Video: "동영상",
};
const modelHubSubtitle = alternatives(exact({
  "Applying model…": "모델 적용 중…", "New fallback chain — pick the model it protects": "새 대체 모델 체인에 적용할 모델을 선택합니다.",
  "Assigning ": "모델 지정 · ", "Adding fallback for ": "대체 모델 추가 · ", "Replacing fallback of ": "대체 모델 교체 · ",
  "Off for this account · ": "이 계정에서 꺼짐 · ", "On · ": "켜짐 · ", "Preset ": "프리셋 ",
  "--models scope": "--models 범위", " · --models scope": " · --models 범위",
  "Cleared roles fall back to auto-selection": "모델 지정이 해제된 역할은 자동으로 모델을 선택합니다.",
  " · Cleared roles fall back to auto-selection": " · 모델 지정이 해제된 역할은 자동으로 모델을 선택합니다.",
}), phrase(/^(.+) · refreshing model list…$/su, "$1 · 모델 목록 새로 고치는 중…"));
const modelHubAccess = spanAt(1, phrase(/^F6 manages access at (.+)$/su, "F6으로 $1에서 접근 권한을 관리합니다."));
const modelOrdersForHub = exact({ Recent: "최근", "Kind roles": "유형별 역할", "Chat roles": "대화 역할", "Model fallback chains": "대체 모델 체인" });
const modelBadges = exact({ new: "신규", beta: "베타", recommended: "추천", current: "현재", reasoning: "추론", vision: "이미지 인식" });
const modelOrders = itemFields(item => item.group === "rest" || item.group === "recent" || item.group === "kind" || item.group === "chat" || item.group === "chains", {
  label: exact({ All: "전체", Matches: "검색 결과", Recent: "최근", "All models": "모든 모델", "Kind roles": "유형별 역할", "Chat roles": "대화 역할", "Model fallback chains": "대체 모델 체인" }),
});
const modelRoleItems = (value: unknown): unknown => entries(value, item => {
  if (!record(item)) return item;
  switch (item.id) {
    case "newRole": return fields(item, { label: exact({ "New role…": "새 역할…" }) });
    case "newFallback": return fields(item, { label: exact({ "New fallback chain…": "새 대체 모델 체인…" }) });
  }
  if (typeof item.id !== "string") return item;
  if (item.id.startsWith("chain:")) return fields(item, { detail: exact({ "fallback chain": "대체 모델 체인" }) });
  if (item.id.startsWith("fallback:")) return fields(item, { detail: phrase(/^fallback (\d+)$/u, "대체 모델 $1") });
  return item;
});

const pickerRules: readonly DisplayRule[] = [
  // pickers/model-picker.tsx is mounted directly as a Tern layer by SelectorController.
  picker("look", "omp.model-picker", {
    title: exact({ "Switch model": "모델 전환" }),
    noun: exact({ models: "모델", roles: "역할" }),
    placeholder: exact({ "Search Task models…": "Task 모델 검색…", "Search, @ for roles…": "모델 검색, 역할은 @…" }),
    empty: alternatives(exact({ "No models available": "사용 가능한 모델이 없습니다." }), phrase(/^No quick roles in the (.+) cycle$/su, "$1 순환 목록에 빠른 전환 역할이 없습니다.")),
    order: modelOrders,
    actions: byId("task", { label: exact({ "Task / Main": "Task / 메인" }) }),
    level: value => fields(value, {
      label: exact({ Thinking: "추론" }),
      steps: byId(/^(?:auto|off|minimal|low|medium|high|xhigh|max)$/u, {
        label: exact({ Auto: "자동", Off: "끔", Min: "최소", Low: "낮음", Med: "중간", High: "높음", XHigh: "매우 높음", Max: "최대" }),
      }),
    }),
  }),
  { kind: "text", role: "omp.picker.title", key: "frontier-head", fields: { text: exact({ Frontier: "성능 대비 비용" }) } },
  // pickers/model-hub.tsx and model-hub-state.ts. Provider scopes and model names are data.
  picker("role", "omp.model-hub", {
    title: exact({ Models: "모델" }),
    noun: exact({ models: "모델", roles: "역할" }),
    placeholder: exact({ "Search models…": "모델 검색…" }),
    subtitle: value => {
      if (!Array.isArray(value)) return modelHubSubtitle(value);
      const first: unknown = value[0];
      if (!record(first) || first.s === "error") return value;
      const translated = spanAt(0, modelHubSubtitle)(value);
      if (first.t === "Preset ") return spanAt(2, modelHubSubtitle)(translated);
      return first.t === "On · " || first.t === "Off for this account · " ? modelHubAccess(translated) : translated;
    },
    empty: alternatives(exact({ "No models available in this scope": "이 범위에 사용 가능한 모델이 없습니다." }), phrase(/^No models from (.+) yet$/su, "$1에서 제공하는 모델이 아직 없습니다.")),
    tabs: byId(/^(?:all|chat|kind|tiny|image|search|judge|embedding|rerank|video)$/u, { label: exact(modelKinds) }),
    scopes: value => entries(value, item => {
      if (!record(item)) return item;
      if (item.id === "roles" || item.id === "all" || item.id === "recent") {
        return fields(item, { label: exact({ Roles: "역할", "All models": "모든 모델", Recent: "최근" }) });
      }
      return fields(item, {
        group: exact({ "Not signed in": "로그인 필요", Providers: "공급자" }), disabled: alternatives(
          exact({ "Sign in with /login": "/login으로 로그인합니다.", "Add an API key in config to sign in": "설정에 API 키를 추가해 로그인합니다." }),
          phrase(/^Set ([A-Z_][A-Z0-9_]*(?: or [A-Z_][A-Z0-9_]*)*) to sign in$/u, "$1 환경 변수를 설정해 로그인합니다."),
        )
      });
    }),
    columns: byId(/^(?:model|thinking)$/u, { head: exact({ Model: "모델", Thinking: "추론" }) }),
    order: itemFields(item => item.group === "recent" || item.group === "kind" || item.group === "chat" || item.group === "chains", { label: modelOrdersForHub }),
    actions: actions({
      ...closeCancel, "Clear search": "검색어 지우기", "Compaction limit": "압축 한도", "Pick model": "모델 선택",
      "Add fallback": "대체 모델 추가", Clear: "지우기", Thinking: "추론", "Leave cycle": "순환 목록에서 제거",
      "Add to cycle": "순환 목록에 추가", "New role": "새 역할", "Save preset": "프리셋 저장", "Next preset": "다음 프리셋",
      Replace: "교체", "Add another": "추가", Remove: "제거", Earlier: "앞으로", Later: "뒤로", "Clear chain": "체인 지우기",
      "Accept compaction point": "압축 시점 승인", "Set compaction point": "압축 시점 설정", "Create role": "역할 만들기",
      Apply: "적용", "Save to scope": "이 범위에 저장", "Assign / clear": "지정 / 해제", Keep: "유지", "Refresh provider": "공급자 새로 고침",
      "Manage access": "접근 관리", "Set icon": "아이콘 설정", "Pick fallback": "대체 모델 선택", "Pick protected model": "보호할 모델 선택", Assign: "지정",
      "New fallback chain": "새 대체 모델 체인", "Log in": "로그인", "Assign role": "역할 지정",
    }),
  }),
  {
    kind: "picker", when: node => {
      const props = node.props();
      return sourceTerm(node, "role", "omp.model-hub") && "noun" in props && props.noun === "roles";
    }, fields: { items: modelRoleItems }
  },
  { kind: "badge", when: (node, path) => node.props().title === undefined && path.some(parent => sourceTerm(parent, "role", "omp.model-hub") || sourceTerm(parent, "look", "omp.model-picker")), fields: { text: modelBadges } },
  { kind: "text", when: (node, path) => node.props().title === "Copy model id" && path.some(parent => sourceTerm(parent, "role", "omp.model-hub")), fields: { title: exact({ "Copy model id": "모델 ID 복사" }) } },
  // pickers/session-selector.tsx. Session labels, project headings, excerpts and their hit offsets are separate.
  {
    kind: "picker", role: "omp.picker.sessions",
    fields: {
      noun: exact({ sessions: "세션" }),
      placeholder: alternatives(exact({ "Search all sessions…": "모든 세션 검색…", "Search sessions…": "세션 검색…" }), phrase(/^Search sessions in (.+)…$/su, "$1에서 세션 검색…")),
      empty: exact({ "No sessions yet": "세션이 없습니다.", "No sessions in this folder yet": "이 폴더에 세션이 없습니다." }),
      message: alternatives(exact({ "Loading all projects…": "모든 프로젝트 불러오는 중…" }), phrase(/^Error: (.*)$/su, "오류: $1")),
      actions: actions({ ...close, Resume: "이어서 열기", Delete: "삭제", Rename: "이름 변경", Unpin: "고정 해제", Pin: "고정", "This folder": "이 폴더", "All projects": "모든 프로젝트" }),
      confirm: value => record(value) && value.act === "delete-confirm" ? fields(value, {
        label: exact({ Delete: "삭제" }),
        text: phrase(/^Delete “(.*)”\? This removes the session file\.$/su, "‘$1’을 삭제할까요? 세션 파일을 삭제합니다."),
      }) : value,
      items: value => entries(value, item => fields(item, {
        badges: badges => entries(badges, badge => fields(badge, {
          text: exact({ Interrupted: "중단됨", Error: "오류", Aborted: "취소됨", Fork: "분기" }),
          title: phrase(/^Forked from “(.*)”$/su, "‘$1’에서 분기했습니다."),
        })),
      })),
    },
  },
  { kind: "card", role: "omp.overlay.sessions", fields: { head: alternatives(exact({ "Resume Session": "세션 이어서 열기" }), phrase(/^Resume Session \((.+)\)$/su, "세션 이어서 열기 ($1)")) } },
  { kind: "card", role: "omp.overlay", within: "omp.overlay.sessions", fields: { head: exact({ "Rename Session": "세션 이름 변경" }) } },
  inside("omp.overlay.sessions", exact({ "Rename session": "세션 이름 변경", delete: "삭제", rename: "이름 변경", pin: "고정", select: "선택", "all projects": "모든 프로젝트", cancel: "취소" })),
  { kind: "tabs", key: "scope", within: "omp.overlay.sessions", fields: { items: byId(/^(?:folder|all)$/u, { label: exact({ "Current folder": "현재 폴더", "All projects": "모든 프로젝트" }) }) } },
  // pickers/history-search.tsx and tree-selector.tsx. Never project the query or entry labels.
  picker("look", "omp.history", {
    title: exact({ History: "기록" }), noun: exact({ prompts: "프롬프트" }),
    placeholder: exact({ "Search prompts…": "프롬프트 검색…" }), empty: exact({ "No history yet": "기록이 없습니다." }),
    actions: actions({ Insert: "삽입", ...close }),
  }, "picker"),
  picker("look", "omp.tree", {
    title: exact({ "Session tree": "세션 트리" }), noun: exact({ entries: "항목" }), placeholder: exact({ "Search entries…": "항목 검색…" }),
    empty: alternatives(exact({ "No entries found": "항목이 없습니다.", " to clear the search": " 키로 검색어를 지웁니다.", " to show all, ": " 키로 전체 항목을 표시하고, ", " for default": " 키로 기본 필터를 적용합니다." }),
      phrase(/^No entries match search "(.*)"\. Press $/su, "‘$1’에 일치하는 항목이 없습니다. "),
      phrase(/^(\d+) entries hidden by the current filter (.+)\. Press $/su, "현재 필터($2)가 항목 $1개를 숨겼습니다. ")),
    tabs: byId(/^(?:default|no-tools|user-only|labeled-only|all)$/u, { label: exact({ Default: "기본", "No tools": "도구 제외", "User only": "사용자만", Labeled: "라벨 있음", All: "전체" }) }),
    actions: actions({ ...closeCancel, "Save label": "라벨 저장", Switch: "전환", "Summarize & switch": "요약 후 전환", Label: "라벨", Filter: "필터" }),
  }, "picker"),
  picker("role", "omp.copy", {
    subtitle: exact({ "Pick what to put on the clipboard": "클립보드에 복사할 항목을 선택합니다." }),
    empty: exact({ "Nothing to copy": "복사할 내용이 없습니다." }),
    actions: actions({ Copy: "복사", "Open link": "링크 열기", "Earlier turns": "이전 대화 차례", ...close }),
  }),
  { kind: "section", key: "whole", role: /^omp\.picker\.block(?:\.focused)?$/u, fields: { head: exact({ "Whole message": "전체 메시지" }) } },
  // pickers/oauth-selector.tsx is also the interactive provider setup entry point.
  {
    kind: "picker", key: "picker", when: node => sourceTerm(node, "look", "omp.oauth") && (
      sourceTerm(node, "title", "Select provider to login") || sourceTerm(node, "title", "Select provider to logout")
    ), fields: { title: exact({ "Sign in": "로그인", "Sign out": "로그아웃" }) }
  },
  picker("look", "omp.oauth", {
    noun: exact({ providers: "공급자" }),
    placeholder: exact({ "Search providers…": "공급자 검색…" }),
    subtitle: exact({ "Choose how to connect": "연결 방법을 선택합니다.", "Pick a provider": "공급자를 선택합니다.", "Remove stored credentials": "저장된 인증 정보를 제거합니다.", "You can connect more than one.": "여러 공급자에 연결할 수 있습니다." }),
    empty: exact({ "No sign-in methods available": "사용 가능한 로그인 방법이 없습니다.", "No stored provider credentials to log out": "로그아웃할 공급자 인증 정보가 없습니다." }),
    actions: actions({ ...closeCancel, "Sign in": "로그인", "Sign out": "로그아웃", Continue: "계속", Back: "뒤로", Skip: "건너뛰기" }),
  }, "picker"),
  // Built-in SelectSheet call sites have terminal titles unique to each selector.
  picker("title", "Queue Mode", {
    title: exact({ "Queue mode": "대기열 모드" }),
    subtitle: exact({ "How messages you send while omp works are delivered": "omp가 작업 중일 때 보낸 메시지를 전달하는 방식을 설정합니다." }),
    items: byId(/^(?:one-at-a-time|all)$/u, {
      label: exact({ "One at a time": "하나씩", "All at once": "한꺼번에" }),
      detail: exact({ "Each queued message gets its own turn": "대기 중인 메시지를 하나씩 보냅니다.", "Queued messages are sent together in one turn": "대기 중인 메시지를 한 차례에 함께 보냅니다." }),
    }), actions: actions(select),
  }, "picker"),
  picker("title", "Show Images", {
    title: exact({ "Show images": "이미지 표시" }),
    items: byId(/^(?:yes|no)$/u, { label: exact({ Yes: "예", No: "아니요" }), detail: exact({ "Show images inline in terminal": "터미널에 이미지를 바로 표시합니다.", "Show text placeholder instead": "텍스트로 이미지 자리를 표시합니다." }) }),
    actions: actions(select),
  }, "picker"),
  picker("title", "Theme", { title: exact({ Theme: "테마" }), actions: actions(select) }, "picker"),
  picker("title", "Thinking Level", {
    title: exact({ "Thinking level": "추론 수준" }), actions: actions(select),
    items: byId(/^(?:auto|off|minimal|low|medium|high|xhigh|max)$/u, {
      label: exact({ auto: "자동", off: "끔", min: "최소", low: "낮음", medium: "중간", high: "높음", xhigh: "매우 높음", max: "최대" }),
      detail: exact({
        "Auto-detect per prompt": "프롬프트마다 자동으로 감지합니다.", "No reasoning": "추론을 사용하지 않습니다.",
        "Very brief reasoning (~1k tokens)": "아주 짧게 추론합니다 (약 1k 토큰).", "Light reasoning (~2k tokens)": "가볍게 추론합니다 (약 2k 토큰).",
        "Moderate reasoning (~8k tokens)": "적당히 추론합니다 (약 8k 토큰).", "Deep reasoning (~16k tokens)": "깊게 추론합니다 (약 16k 토큰).",
        "Extended reasoning (~32k tokens)": "추론을 확장합니다 (약 32k 토큰).", "Maximum reasoning the model supports": "모델이 지원하는 최대 수준으로 추론합니다.",
      }),
    }),
  }, "picker"),
  picker("title", "Spend a saved rate-limit reset", {
    title: exact({ "Rate-limit resets": "사용량 한도 초기화" }),
    subtitle: exact({ "Spend a saved reset to refresh an account's rate limit now": "저장한 초기화 횟수를 사용해 지금 계정의 사용량 한도를 초기화합니다." }),
    empty: exact({ "No provider accounts with saved resets": "저장한 초기화 횟수가 있는 공급자 계정이 없습니다." }),
    actions: actions({ "Spend reset": "초기화 사용", ...close }),
    confirm: value => record(value) && value.act === "confirm" ? fields(value, { label: exact({ Spend: "사용" }) }) : value,
  }, "picker"),
  {
    kind: "picker", key: "picker", when: node => {
      const { term } = node.props() as { readonly term?: unknown };
      return record(term) && typeof term.title === "string" && /^Select a .+ account for this session$/su.test(term.title);
    }, fields: {
      title: phrase(/^(.+) account$/su, "$1 계정"),
      subtitle: exact({ "Pin the account this session sends its requests with": "이 세션에서 요청을 보낼 계정을 고정합니다." }),
      actions: actions(select),
    }
  },
  {
    kind: "picker", key: "picker", when: node => {
      const { term } = node.props() as { readonly term?: unknown };
      return record(term) && typeof term.title === "string" && /^Select .+ account to log out$/su.test(term.title);
    }, fields: {
      title: phrase(/^(.+) accounts$/su, "$1 계정"),
      subtitle: exact({ "Sign out here or disconnect on all devices": "이 기기에서 로그아웃하거나 모든 기기의 연결을 해제합니다.", "Pick the account to sign out": "로그아웃할 계정을 선택합니다." }),
      empty: exact({ "No stored accounts to log out": "로그아웃할 계정이 없습니다." }),
      actions: actions({ "Sign out": "로그아웃", "Sign out on this device": "이 기기에서 로그아웃", ...close }),
    }
  },
  picker("look", "omp.hook", { empty: exact({ "No matching options": "일치하는 선택지가 없습니다." }) }),
  // overlays/plugins/selector.tsx. The empty sentinel is separate from every marketplace record.
  picker("look", "plugins", {
    title: exact({ Plugins: "플러그인" }), noun: exact({ plugins: "플러그인" }), actions: actions({ Install: "설치", ...close }),
    items: byId("__empty__", {
      label: exact({ "No plugins available": "사용 가능한 플러그인이 없습니다." }),
      detail: exact({ "Add a marketplace first: /marketplace add <source>": "먼저 마켓플레이스를 추가합니다. /marketplace add <source>", "Configured marketplaces have no plugins": "설정된 마켓플레이스에 플러그인이 없습니다." }),
    }),
  }, "picker"),
];

const btw = "omp.overlay.btwHistory";
const jobs = "omp.overlay.jobs";
const move = "omp.dialog.move";
const planSave = "omp.overlay.planSave";
const mcp = "omp.overlay.mcpAdd";

const panelRules: readonly DisplayRule[] = [
  // panels/agent-transcript-viewer.tsx. The agent id uses its own run.
  { kind: "card", role: "omp.hub.transcript", fields: { head: spanAt(0, exact({ "Agent Hub": "에이전트 허브" })) } },
  { kind: "button", role: "omp.btn", key: "esc-close", within: "omp.hub.transcript", fields: { aria: exact(close), title: exact({ "Close  esc": "닫기  esc" }) } },
  // panels/btw-history-panel.tsx and btw-note.tsx
  { kind: "overlay", role: btw, fields: { head: exact({ "BTW history": "별도 질문 기록" }) } },
  text("omp.btw.pending", { "Thinking…": "생각 중…", "No answer text.": "답변 텍스트가 없습니다." }),
  { kind: "text", role: "omp.btw.note", within: btw, fields: { spans: exact({ "Not resumed in this view.": "이 화면에서 이어지지 않았습니다." }) } },
  text("omp.btw.copied", { "✓ Copied": "✓ 복사됨" }),
  text("omp.btw.empty.title", { "No side questions yet": "별도 질문이 아직 없습니다." }),
  text("omp.btw.empty.hint", { "Ask one with ": "별도 질문은 다음 명령을 사용합니다. " }),
  { kind: "input", within: "omp.btw.composer", fields: { placeholder: exact({ "Ask about this answer…": "이 답변에 대해 질문…" }), prompt: exact({ "Follow up: ": "추가 질문: " }) } },
  button(btw, /^(?:discard|send|stop|inject|branch|copy-answer|close|follow-up)$/u, {
    ...closeCancel, "Sending…": "보내는 중…", Send: "보내기", "Stop answer": "답변 중지", "Inject into main": "메인 대화에 추가",
    "Branch to chat": "새 대화로 분기", "Copy again": "다시 복사", "Copy answer": "답변 복사", "Follow up": "추가 질문",
  }),
  { kind: "row", role: "omp.btw.note.folded", fields: { title: exact({ "Show this side answer": "별도 답변 보기" }) } },
  { kind: "icon", role: "omp.btw.note.tool", key: /^(?:copy|fold)$/u, fields: { title: exact({ "Copy answer": "답변 복사", "Fold to one line": "한 줄로 접기" }) } },
  // pickers/jobs-panel.tsx
  { kind: "overlay", role: jobs, fields: { head: exact({ "Background jobs": "백그라운드 작업" }) } },
  text("omp.jobs.empty.title", { "No background jobs": "백그라운드 작업이 없습니다." }),
  text("omp.jobs.empty.note", { "Commands and subagent tasks started in the background show up here while they run.": "백그라운드에서 시작한 명령과 서브에이전트 작업이 실행되는 동안 여기에 표시됩니다." }),
  { kind: "text", role: "omp.jobs.summary", fields: { text: phrase(/^(\d+) running · (\d+) recent$/u, "실행 중 $1개 · 최근 $2개") } },
  { kind: "elapsed", role: "omp.jobs.age", fields: { title: exact({ "Running for": "실행 경과 시간", "Ran for": "실행 시간" }) } },
  text("omp.jobs.state", { " Running": " 실행 중", " Done": " 완료", " Failed": " 실패", " Cancelled": " 취소됨" }),
  text("omp.jobs.nooutput", { "Binary data": "바이너리 데이터", "No output yet": "아직 출력이 없습니다.", "No output": "출력이 없습니다." }),
  { kind: "menu", within: "omp.jobs.source", key: "sources", fields: { title: exact({ "Output source": "출력 소스" }) } },
  { kind: "button", within: "omp.jobs.source", role: "omp.app.qbtn", key: "follow", fields: { text: exact({ "Follow live": "실시간 보기" }), title: exact({ "Show what the command writes now": "명령이 지금 쓰는 출력을 표시합니다." }) } },
  { kind: "text", role: "omp.jobs.follow", fields: { text: exact({ Following: "실시간 표시 중" }), title: exact({ "Shows what the command writes now; click a step of the command to show its output": "명령이 지금 쓰는 출력을 표시합니다. 특정 단계의 출력을 보려면 해당 단계를 선택합니다." }) } },
  { kind: "kv", role: "omp.jobs.facts", fields: { items: value => entries(value, item => fields(item, { k: exact({ Agent: "에이전트", Directory: "디렉터리", "Full output": "전체 출력" }) })) } },
  button(jobs, "close", close),
  button("omp.jobs.detail", "cancel", { "Cancel job": "작업 취소" }),
  // pickers/link-browser.tsx, rewind-selector.tsx and provider-icon-selector.tsx
  { kind: "card", role: "omp.overlay.linkBrowser", fields: { head: exact({ "Extension links": "확장 링크" }) } },
  inside("omp.overlay.linkBrowser", exact({ "Pick an extension link anywhere in the transcript": "대화 기록에서 확장 링크를 선택합니다." }), "note"),
  { kind: "list", key: "links", within: "omp.overlay.linkBrowser", fields: { empty: exact({ "No extension links": "확장 링크가 없습니다." }) } },
  inside("omp.rewind.earlier", exact({ "load earlier turns": "이전 대화 차례 불러오기" })),
  text("omp.rewind.here", { "Rewind to here": "여기까지 되돌리기", "Continue from here": "여기에서 계속" }),
  { kind: "text", role: "omp.rewind.empty", fields: { spans: phrase(/^No turns match "(.*)"$/su, "‘$1’에 일치하는 대화 차례가 없습니다.") } },
  { kind: "input", within: "omp.rewind.bar", fields: { prompt: exact({ "filter: ": "필터: " }), placeholder: exact({ "words…": "단어…" }) } },
  inside("omp.rewind.bar", exact({ Rewind: "되돌리기", step: "차례 이동", "user turns": "사용자 차례", branches: "분기", filter: "필터", "earlier turns": "이전 대화 차례" })),
  button("omp.rewind.bar", /^(?:cancel|rewind)$/u, { ...cancel, "Show all": "전체 표시", "Rewind here": "여기까지 되돌리기" }),
  { kind: "overlay", role: "omp.provider-icon", fields: { head: exact({ "Provider icon": "공급자 아이콘" }) } },
  {
    kind: "button", within: "omp.provider-icon", key: /^(?:choose|cancel|save)$/u, fields: {
      text: exact({ ...cancel, ...save, "Choose your own picture": "내 이미지 선택" }),
      disabled: exact({ "Nothing changed": "변경 사항이 없습니다.", "Reading the picture…": "이미지 읽는 중…" }),
    }
  },
  inside("omp.provider-icon", exact({ Icons: "아이콘", Logos: "로고" }), "label"),
  inside("omp.provider-icon.tile", exact({ unreadable: "읽을 수 없음" }), "mark"),
  {
    kind: "picker", key: "picker", when: node => {
      const props = node.props();
      return props.title === "Choose a picture" && "placeholder" in props && props.placeholder === "Type or drop a path…";
    }, fields: {
      title: exact({ "Choose a picture": "이미지 선택" }), placeholder: exact({ "Type or drop a path…": "경로 입력 또는 끌어 놓기…" }),
      empty: exact({ "No folders or pictures here": "이 위치에 폴더나 이미지가 없습니다." }),
      actions: actions(select),
    }
  },
  // panels/annotation-review.tsx. The overlay head's first run comes from the renderer.
  { kind: "overlay", role: /^omp\.overlay\.(?:annotateText|codeReview)$/u, fields: { head: spanAt(0, exact({ "Annotate text": "텍스트에 주석 달기", "Code review": "코드 검토" })) } },
  { kind: "list", role: /^omp\.review\.(?:text|diff|files)$/u, fields: { empty: exact({ "This text is empty": "텍스트가 비어 있습니다.", "Nothing to review": "검토할 내용이 없습니다.", "No files": "파일이 없습니다." }) } },
  { kind: "text", role: "omp.review.count", fields: { spans: phrase(/^(\d+) notes?$/u, "메모 $1개") } },
  inside("omp.review.composer", exact({ "Edit which note?": "편집할 메모 선택", "Note on ": "메모 대상: ", "Edit note on ": "메모 편집 대상: " }), "caption"),
  { kind: "editor", key: "input", within: "omp.review.composer", fields: { placeholder: exact({ "Write a note…": "메모 작성…" }) } },
  button("omp.overlay.annotateText", /^(?:close|discard|paste|review)$/u, { ...cancel, "Confirm discard": "버리기 확인", Discard: "버리기", "Paste into prompt": "프롬프트에 붙여넣기", "Review with LLM": "LLM으로 검토" }),
  button("omp.overlay.codeReview", /^(?:close|discard|paste|review)$/u, { ...cancel, "Confirm discard": "버리기 확인", Discard: "버리기", "Paste into prompt": "프롬프트에 붙여넣기", "Review with LLM": "LLM으로 검토" }),
  // panels/plan-review.tsx and plan-save.tsx. Plan headings and model choices are supplied separately.
  { kind: "button", within: "omp.plan.approve", key: "main", fields: { text: exact({ Refine: "다듬기", Approve: "승인" }) } },
  { kind: "menu", within: "omp.plan.approve", key: "more", fields: { title: exact({ "Approve options": "승인 옵션" }) } },
  { kind: "menu", role: "omp.plan.model", fields: { title: exact({ "Model that executes the plan": "계획을 실행할 모델" }) } },
  button("omp.plan.dock", /^(?:save|cancel)$/u, { ...save, ...cancel }),
  inside("omp.plan.feedback", exact({ "Note on ": "메모 대상: " }), "annotateHead"),
  { kind: "overlay", role: planSave, fields: { head: exact({ "Save plan": "계획 저장" }) } },
  { kind: "input", within: planSave, fields: { prompt: exact({ "Path: ": "경로: " }) } },
  inside(planSave, exact({ "Empty saves to ": "비워 두면 다음 위치에 저장합니다. " }), "default"),
  button(planSave, /^(?:save|cancel)$/u, { ...save, ...cancel }),
  // panels/move-overlay.tsx, hook-dialogs.tsx and login-dialog.tsx
  { kind: "card", role: move, fields: { head: exact({ "Move to directory": "디렉터리 이동" }) } },
  { kind: "input", within: move, fields: { prompt: exact({ "Path: ": "경로: " }) } },
  { kind: "list", within: move, fields: { empty: exact({ "No matching directories": "일치하는 디렉터리가 없습니다." }) } },
  inside(move, exact({ "Type to filter": "입력하여 필터링" })),
  button(move, /^(?:accept|cancel|confirm)$/u, { ...cancel, Accept: "선택", Confirm: "확인" }),
  { kind: "row", role: "omp.hook-input.timer", fields: { title: exact({ "Cancels when the time runs out; typing restarts it": "시간이 지나면 취소합니다. 입력하면 타이머가 다시 시작합니다." }) } },
  button("omp.overlay.hook-input", /^(?:cancel|submit)$/u, { ...cancel, Submit: "제출" }),
  button("omp.overlay.hook-editor", /^(?:cancel|submit|external)$/u, { ...cancel, Submit: "제출", "Open in editor": "편집기에서 열기" }, { ...cancel, Submit: "제출", "Edit in your external editor": "외부 편집기에서 편집" }),
  text("omp.login.lead", {
    "Enter this code on the sign-in page to connect your account.": "로그인 페이지에서 이 코드를 입력해 계정을 연결합니다.",
    "Continue in your browser. If it didn't open, open or copy the link below.": "브라우저에서 계속합니다. 브라우저가 열리지 않았다면 아래 링크를 열거나 복사합니다.",
  }),
  { kind: "row", role: "omp.login.code", fields: { title: exact({ "Copy code": "코드 복사" }) } },
  { kind: "text", role: "omp.login.shortcut", fields: { spans: spanAt(0, exact({ "On this machine  ": "이 기기에서  " })) } },
  button("omp.overlay.login", /^(?:copyLink|cancel|submit)$/u, { ...cancel, Copy: "복사", Continue: "계속" }, { ...cancel, "Copy the sign-in link": "로그인 링크 복사", Continue: "계속" }),
  {
    kind: "button", role: "omp.btn", within: "omp.overlay.login", key: "openLink", fields: {
      text: exact({ "Open sign-in page": "로그인 페이지 열기" }), title: phrase(/^Open (.+) in your browser$/su, "브라우저에서 $1 열기"),
    }
  },
  inside("omp.login.waiting", exact({ "Waiting for you to finish in the browser…": "브라우저에서 완료하기를 기다리는 중…" })),
  // panels/pause-screen.tsx, codex-reset-fireworks.tsx and pty-console.tsx
  { kind: "overlay", role: "omp.overlay.pause", fields: { head: exact({ Paused: "일시 정지됨" }) } },
  { kind: "elapsed", role: "omp.pause.clock", fields: { title: exact({ "Paused for": "일시 정지 시간" }) } },
  text("omp.pause.settlement", { "Paused — ready to suspend": "일시 정지됨 · 중단할 수 있습니다.", "Pausing — waiting for work to settle": "일시 정지 중 · 작업이 끝나기를 기다립니다." }),
  { kind: "text", role: "omp.pause.unsettled-turn-count", fields: { spans: phrase(/^Unsettled turns: (\d+)$/u, "끝나지 않은 대화 차례: $1") } },
  { kind: "text", role: "omp.pause.unfinished-job-count", fields: { spans: phrase(/^Unfinished jobs: (\d+)$/u, "끝나지 않은 작업: $1") } },
  inside("omp.pause.fact", exact({
    "Every agent holds": "모든 에이전트 대기", "Main agent, subagents and advisor stop at their next step.": "메인 에이전트, 서브에이전트, 어드바이저가 다음 단계에서 멈춥니다.",
    "Running calls finish": "진행 중인 호출 완료", "A reply or tool already under way completes; nothing new starts.": "진행 중인 답변과 도구 호출을 완료한 뒤 대기합니다.",
    "Queued messages wait": "대기열 메시지 보류", "Steering and follow-ups already queued send after you resume.": "재개하면 대기열에 있는 진행 중 지시와 후속 메시지를 보냅니다.",
    "The repo is yours": "저장소 편집 가능", "Edit files freely, then tell the agent what changed.": "파일을 편집한 뒤 변경 사항을 에이전트에 알립니다.",
  })),
  button("omp.overlay.pause", "resume", { Resume: "재개" }),
  { kind: "shimmer", within: "omp.overlay.fireworks", fields: { text: exact({ "OpenAI reset": "OpenAI 한도 초기화", "Saved reset": "초기화 횟수 저장" }) } },
  inside("omp.overlay.fireworks", alternatives(exact({ "Weekly usage cleared early": "주간 사용량이 일찍 초기화되었습니다." }),
    phrase(/^New reset banked · (\d+) available$/u, "초기화 횟수가 추가되었습니다. · $1회 사용 가능"),
    phrase(/^(\d+) resets banked · (\d+) available$/u, "초기화 횟수 $1회 추가 · $2회 사용 가능"))),
  button("omp.overlay.fireworks", "close", close),
  { kind: "overlay", role: "omp.overlay.console", fields: { head: exact({ Console: "콘솔" }) } },
  inside("omp.overlay.console", exact({ "Input forwarded to PTY": "입력을 PTY에 전달합니다.", "Session finished": "세션이 끝났습니다." })),
  button("omp.overlay.console", "kill", { "Force kill": "강제 종료" }),
  // panels/session-info.tsx and usage-dashboard.tsx
  { kind: "overlay", role: "omp.overlay.sessionInfo", fields: { head: exact({ "Session info": "세션 정보" }) } },
  text("omp.info.label", { File: "파일", Local: "로컬" }),
  inside("omp.info.contextHead", exact({ "Context window": "컨텍스트 창" })),
  { kind: "row", role: "omp.info.copy", fields: { title: alternatives(exact({ "Copy session ID": "세션 ID 복사" }), phrase(/^Copy (.+)$/su, "$1 복사")) } },
  button("omp.overlay.sessionInfo", "close", close),
  { kind: "overlay", role: "omp.overlay.usage", fields: { head: exact({ Usage: "사용량" }) } },
  text("omp.usage.section.title", { Activity: "활동", Quotas: "사용 한도" }),
  text("omp.usage.stat.label", { "Tightest quota": "가장 빠듯한 한도", "Past year": "지난 1년", "Last 30 days": "지난 30일", "Busiest day": "활동이 가장 많았던 날", "Session AI Credits": "세션 AI 크레딧" }),
  text("omp.usage.stat.sub", { "Every quota untouched": "사용한 한도가 없습니다.", "No quotas reported": "보고된 한도가 없습니다.", "History unavailable": "기록을 볼 수 없습니다.", "Loading…": "불러오는 중…", "No activity yet": "아직 활동이 없습니다.", "Reported this session": "이 세션에서 보고된 사용량" }),
  text("omp.usage.footnote.k", { Untouched: "사용 내역 없음", "No usage data": "사용량 데이터 없음", "No quotas reported": "보고된 한도 없음" }),
  text("omp.usage.empty.title", { "No usage yet": "아직 사용 내역이 없습니다." }),
  text("omp.usage.empty.body", { "Quotas show here once a signed-in provider reports usage, and the calendar fills in as you work.": "로그인한 공급자가 사용량을 보고하면 여기에 한도를 표시하고, 작업을 진행하면 달력에 활동을 표시합니다." }),
  text("omp.usage.none", { "No quotas reported": "보고된 한도가 없습니다.", "No usage data available.": "표시할 사용량 데이터가 없습니다.", "Nothing used on any quota yet.": "아직 사용한 한도가 없습니다.", "Usage history unavailable.": "사용량 기록을 볼 수 없습니다." }),
  { kind: "table", role: "omp.usage.limits", fields: { cols: byId(/^(?:limit|account|left|reset)$/u, { head: exact({ Limit: "한도", Account: "계정", Left: "남은 한도", Resets: "초기화" }) }) } },
  { kind: "spinner", key: "loading", within: "omp.usage.activity", fields: { label: exact({ "Loading usage history…": "사용량 기록 불러오는 중…" }) } },
  { kind: "spinner", within: "omp.usage.head", fields: { label: exact({ "Refreshing…": "새로 고치는 중…" }) } },
  button("omp.overlay.usage", /^(?:refresh|close)$/u, { ...close, Refresh: "새로 고침" }),
  {
    kind: "text", role: "omp.usage.more", fields: {
      spans: phrase(/^(\d+) more in Details$/u, "세부 정보에서 $1개 더 보기"),
      title: phrase(/^Details lists every quota per account(  .+)$/u, "세부 정보에서 계정별 한도 모두 보기$1"),
    }
  },
  {
    kind: "text", role: "omp.usage.provider.meta", fields: {
      spans: alternatives(phrase(/^(\d+) resets? banked$/u, "초기화 $1회 보관"), phrase(/^(.+): no usage data$/su, "$1: 사용량 데이터 없음")),
      title: alternatives(
        phrase(/^(\d+) resets? banked((?: · .*)?)$/su, "초기화 $1회 보관$2"),
        phrase(/^Daybreak access · (.*)$/su, "Daybreak 이용 가능 · $1"),
        phrase(/^(.+): no usage data$/su, "$1: 사용량 데이터 없음"),
      ),
    }
  },
  {
    kind: "text", role: "omp.usage.section.meta", within: "omp.usage.quotas", fields: {
      spans: alternatives(phrase(/^(\d+) providers? · (\d+) accounts$/u, "공급자 $1곳 · 계정 $2개"), phrase(/^(\d+) providers?$/u, "공급자 $1곳")),
      title: exact({ "Each quota shows the mean across a provider's accounts; it resets with the fullest one": "공급자별 모든 계정의 평균을 표시합니다. 사용량이 가장 높은 계정의 초기화 시점이 적용됩니다." }),
    }
  },
  {
    kind: "kv", within: "omp.model-browser.detail", fields: {
      items: value => entries(value, entry => fields(entry, {
        k: exact({
          Context: "컨텍스트", "Compacts at": "압축 시점", "Max output": "최대 출력", Price: "가격", Speed: "속도", Intelligence: "지능", Input: "입력", Reasoning: "추론",
        })
      }))
    }
  },
  { kind: "section", within: "omp.model-browser.detail", fields: { head: exact({ Roles: "역할" }) } },
  { kind: "text", within: "omp.model-browser.detail", fields: { title: exact({ "Copy model id": "모델 ID 복사" }) } },
  // Pickers and overlays built by agents-hub.tsx, agent-hub.tsx and extensions-dashboard.tsx.
  picker("role", "omp.agents", {
    noun: exact({ agents: "에이전트" }),
    scopes: byId(/^(?:all|source:(?:project|user|bundled))$/u, {
      label: exact({ "All agents": "모든 에이전트", Project: "프로젝트", User: "사용자", Bundled: "기본 제공" }),
      group: exact({ Source: "출처" }),
      disabled: exact({ "No project agents": "프로젝트 에이전트가 없습니다.", "No user agents": "사용자 에이전트가 없습니다.", "No bundled agents": "기본 제공 에이전트가 없습니다." }),
    }),
    columns: byId(/^(?:model|prewalk|advisor|source)$/u, { head: exact({ Model: "모델", Prewalk: "사전 탐색", Advisor: "어드바이저", Source: "출처" }) }),
    items: value => entries(value, item => {
      if (!record(item)) return item;
      if (item.id === "new" && item.icon === "plus") return fields(item, { label: exact({ "New agent…": "새 에이전트…" }) });
      return fields(item, { disabled: exact({ "Disabled · space to enable": "사용 안 함 · space로 켜기" }) });
    }),
    title: exact({ Agents: "에이전트" }), placeholder: exact({ "Search agents…": "에이전트 검색…" }),
    actions: actions({ Apply: "적용", Open: "열기", Back: "뒤로", ...cancel, Configure: "구성", Create: "만들기", Toggle: "전환", Model: "모델", "New agent": "새 에이전트", Reload: "다시 불러오기" }),
  }),
  picker("role", "omp.hub", {
    noun: exact({ agents: "에이전트", events: "이벤트" }),
    subtitle: exact({ "No usage reported yet": "보고된 사용량이 아직 없습니다." }),
    tabs: byId(/^(?:agents|activity)$/u, { label: exact({ Agents: "에이전트", Activity: "활동" }) }),
    scopes: byId(/^(?:all|running|done|parked|errors|responses|tools)$/u, {
      label: exact({ All: "전체", Running: "실행 중", Done: "완료", Parked: "대기 중", Errors: "오류", Responses: "답변", Tools: "도구" }),
      group: exact({ Show: "표시" }),
    }),
    columns: byId(/^(?:cost|time|req|tools|tok|ctx|agent|at)$/u, { head: exact({ Cost: "비용", Time: "시간", Req: "요청", Tools: "도구", Tok: "토큰", Ctx: "컨텍스트", Agent: "에이전트" }) }),
    title: exact({ Agents: "에이전트" }), placeholder: exact({ "Search activity…": "활동 검색…", "Filter agents…": "에이전트 필터링…" }),
    empty: exact({ "No agent activity recorded yet": "아직 기록된 에이전트 활동이 없습니다." }),
    actions: byId(/^(?:open|follow|filter|revive|kill|view)$/u, { label: exact({ "Open transcript": "대화 기록 열기", Follow: "따라가기", Search: "검색", Revive: "다시 시작", Kill: "종료", "By parent": "상위 에이전트별", Filter: "필터" }) }),
  }),
  { kind: "section", role: "omp.agents.prompt", fields: { head: exact({ "System prompt": "시스템 프롬프트" }) } },
  { kind: "section", role: "omp.hub.activity", fields: { head: exact({ "Recent activity": "최근 활동" }) } },
  inside("omp.hub.activity", exact({ "No response or tool activity yet": "아직 답변이나 도구 활동이 없습니다." })),
  { kind: "row", role: "omp.hub.activity.row", fields: { title: exact({ "Open in transcript": "대화 기록에서 열기" }) } },
  picker("role", "omp.extensions", {
    noun: exact({ extensions: "확장" }),
    scopes: value => entries(value, item => record(item) && item.id === "all" ? fields(item, { label: exact({ All: "전체" }) }) : fields(item, {
      group: exact({ Providers: "공급자" }), disabled: exact({ "No extensions": "확장이 없습니다." }),
    })),
    actions: byId(/^(?:toggle|expand|close)$/u, { label: exact({ Toggle: "전환", Collapse: "접기", Expand: "펼치기", ...close }), disabled: exact({ "Select an extension": "확장을 선택합니다." }) }),
    title: exact({ "Extension Control Center": "확장 관리 센터" }), placeholder: exact({ "Search extensions…": "확장 검색…" }),
    empty: exact({ "No extensions found for this provider.": "이 공급자의 확장이 없습니다." }),
  }),
  // panels/cleanse-panel.tsx, omfg-panel.tsx, stats-notice.tsx and error-banner.tsx.
  { kind: "spinner", within: "omp.cleanse.head", fields: { label: exact({ Repairing: "복구 중" }) } },
  text("omp.cleanse.verdict", { "Diagnostics remain": "해결되지 않은 진단이 있습니다.", "No runnable checker": "실행할 수 있는 검사기가 없습니다." }),
  {
    kind: "text", within: "omp.overlay.omfg", fields: {
      spans: value => {
        if (!Array.isArray(value)) return value;
        const first: unknown = value[0];
        return record(first) && first.s === "muted" ? spanAt(0, exact({ "Generating TTSR rule…": "TTSR 규칙 생성 중…", "Rule was not saved.": "규칙을 저장하지 않았습니다.", "Could not create rule.": "규칙을 만들지 못했습니다." }))(value) : value;
      }
    }
  },
  button("omp.statsNotice", "open", { "Open dashboard ↗": "대시보드 열기 ↗" }),
  button("omp.errorBanner", "dismiss", { Dismiss: "닫기" }),
  button("omp.errorBanner", "details", { Less: "접기", Details: "자세히" }),
  // panels/context-viewer.tsx and command-views.tsx
  { kind: "overlay", role: "omp.overlay.report", key: "report", when: node => node.children().some(child => child.props().role === "omp.context"), fields: { head: spanAt(0, exact({ Context: "컨텍스트" })) } },
  { kind: "text", role: "omp.context.used", fields: { spans: spanAt(1, phrase(/^ of ([\d,.]+) tokens · ([\d.]+%)$/u, " / $1 토큰 · $2")) } },
  {
    kind: "text", role: "omp.context.room", fields: {
      text: alternatives(
        phrase(/^([\d,.]+) free$/u, "$1 남음"),
        phrase(/^Past auto-compaction at ([\d.]+%)$/u, "자동 압축 기준 $1 초과"),
        phrase(/^([\d,.]+) left before auto-compaction at ([\d.]+%)$/u, "자동 압축 기준 $2까지 $1 남음"),
      )
    }
  },
  { kind: "meter", key: "bar", within: "omp.context", fields: { aria: exact({ "Context usage by category": "분류별 컨텍스트 사용량" }) } },
  button("omp.context", /^(?:back|close)$/u, { Back: "뒤로", ...close }),
  button("omp.overlay.report", "close", close),
  // panels/spotlight-sheet.tsx and the two view previews
  { kind: "text", role: "omp.spotlight.more", fields: { text: exact({ "fewer ▾": "접기 ▾" }) } },
  {
    kind: "text", role: "omp.spotlight.clip", fields: {
      spans: alternatives(
        phrase(/^not shown: past the first ([\d,.]+) lines$/u, "처음 $1줄을 넘어 표시하지 않습니다."),
        phrase(/^([\d,.]+) of ([\d,.]+) lines shown$/u, "전체 $2줄 중 $1줄 표시"),
      )
    }
  },
  { kind: "text", within: "omp.spotlight.notes", when: (node, path) => path.at(-2)?.children()[0] === node, fields: { spans: exact({ "notes the model would have seen": "모델에 표시될 메모", "notes the model saw": "모델에 표시된 메모" }) } },
  button("omp.overlay.spotlight", "close", close),
  { kind: "editor", within: "omp.preview.composer-shape", fields: { placeholder: exact({ "Ask anything, edit files, run tools": "질문하거나 파일을 편집하고 도구를 실행합니다." }) } },
  { kind: "text", within: "omp.preview.composer-shape", when: (node, path) => path.at(-2)?.children()[0] === node, fields: { spans: exact({ "Preview:": "미리 보기:" }) } },
  { kind: "spinner", within: "omp.preview.snapcompact-shape", fields: { label: exact({ "rendering sample…": "예시 렌더링 중…" }) } },
  inside("omp.preview.snapcompact-shape", exact({ "(sample render failed)": "(예시 렌더링 실패)" })),
];

// panels/mcp-add-wizard.tsx and mcp-add-wizard-model.ts
const mcpRules: readonly DisplayRule[] = [
  { kind: "overlay", role: mcp, fields: { head: exact({ "Add MCP server": "MCP 서버 추가" }) } },
  text("omp.mcpAdd.title", {
    "Name the server": "서버 이름", "How does omp reach it?": "서버 연결 방식", "Server URL": "서버 URL",
    Command: "명령", Arguments: "인수", Scopes: "접근 범위",
    "How does it authenticate?": "인증 방식", "Sign-in cancelled": "로그인 취소됨", "Sign-in failed": "로그인 실패",
    "Authorization URL": "인가 URL", "Token URL": "토큰 URL", "Client ID": "클라이언트 ID", "Client secret": "클라이언트 보안 비밀",
    "API key": "API 키", "Where does the key go?": "키 전달 방식", "Environment variable": "환경 변수", "Header name": "헤더 이름",
    "Where should it live?": "저장 위치", "Trying the connection": "연결 시도 중", "Couldn't connect": "연결 실패",
    "Sign-in isn't available": "로그인할 수 없습니다.", "OAuth settings incomplete": "OAuth 설정 미완료", "Sign in to continue": "계속하려면 로그인",
    "Checking the server": "서버 확인 중", "Review and save": "검토 후 저장",
  }),
  text("omp.mcpAdd.tag", { Optional: "선택 사항" }),
  inside("omp.mcpAdd.phase", exact({ Name: "이름", Transport: "전송 방식", Connection: "연결", Auth: "인증", Scope: "범위", Review: "검토" })),
  { kind: "col", role: "omp.mcpAdd.phase", fields: { title: exact({ "Auth · not needed": "인증 · 불필요" }) } },
  {
    kind: "kv", role: "omp.mcpAdd.summary", fields: {
      items: value => entries(value, row => {
        if (!record(row) || typeof row.k !== "string") return row;
        let summary: Translate | undefined;
        switch (row.k) {
          case "Transport": summary = spanAt(0, exact({ "Local command  ": "로컬 명령  ", "Remote server  ": "원격 서버  ", "Server-sent events  ": "서버 전송 이벤트  " })); break;
          case "Auth": summary = alternatives(exact({ "OAuth, signed in": "OAuth, 로그인됨" }), spanAt(0, exact({ "API key in ": "API 키 전달 환경 변수: ", "API key in header ": "API 키 전달 헤더: ", None: "없음" }))); break;
          case "Saved in": summary = spanAt(0, exact({ "Every project  ": "모든 프로젝트  ", "This project  ": "이 프로젝트  " })); break;
        }
        return fields(row, {
          k: exact({ Name: "이름", Transport: "전송 방식", Command: "명령", Arguments: "인수", Auth: "인증", "Saved in": "저장 위치" }),
          ...(summary ? { v: summary } : {}),
        });
      })
    }
  },
  {
    kind: "text", role: "omp.mcpAdd.lead", fields: {
      text: alternatives(exact({
        "A unique name: it labels the server in /mcp and prefixes its tools.": "/mcp의 서버 이름과 도구 이름의 접두사로 사용할 고유한 이름입니다.",
        "The program omp starts for this server.": "omp가 이 서버를 위해 시작할 프로그램입니다.",
        "The browser sign-in stopped before it finished.": "브라우저 로그인이 완료되기 전에 중단되었습니다.",
        "The provider didn't finish signing you in.": "공급자가 로그인을 완료하지 못했습니다.",
        "The provider's OAuth authorize endpoint.": "공급자의 OAuth 인가 엔드포인트입니다.",
        "The endpoint that exchanges the authorization code for a token.": "인가 코드를 토큰으로 교환하는 엔드포인트입니다.",
        "The ID of the OAuth app registered with the provider.": "공급자에 등록한 OAuth 앱의 ID입니다.",
        "Leave it empty for PKCE-only flows.": "PKCE만 사용하는 경우 비워 둡니다.",
        "What omp may access, separated by spaces. Sign-in starts next.": "omp에 허용할 접근 범위를 공백으로 구분합니다. 다음 단계에서 로그인합니다.",
        "Paste the key or token. Start with ! to run a command that prints it, e.g. a password manager.": "키나 토큰을 붙여넣습니다. !로 시작하면 비밀번호 관리자처럼 키나 토큰을 출력하는 명령을 실행합니다.",
        "How the server expects to receive it.": "서버가 키를 받는 방식입니다.", "The variable the server reads its key from.": "서버가 키를 읽을 환경 변수입니다.",
        "The HTTP header that carries the key.": "키를 전달할 HTTP 헤더입니다.", "Saved for you everywhere, or only in this project's config.": "모든 프로젝트에 적용하거나 이 프로젝트의 설정에만 저장합니다.",
        "Next, choose where to save it.": "다음 단계에서 저장 위치를 선택합니다.",
        "Approve access in your browser. If it didn't open, copy the link from the chat.": "브라우저에서 접근을 승인합니다. 브라우저가 열리지 않았다면 대화에서 링크를 복사합니다.",
        "omp connects to the server as soon as it is saved.": "저장하면 omp가 서버에 바로 연결합니다.",
      }), phrase(/^Pick how (.+) talks to omp\.$/su, "$1 서버가 omp와 통신하는 방식을 선택합니다."),
        phrase(/^Passed to (.+), separated by spaces\. omp tries the connection next\.$/su, "$1에 전달할 인수를 공백으로 구분합니다. 다음 단계에서 omp가 연결을 시도합니다."),
        phrase(/^Where (.+) listens\. omp tries the connection next\.$/su, "$1 서버의 수신 주소입니다. 다음 단계에서 omp가 연결을 시도합니다."))
    }
  },
  {
    kind: "item", within: "omp.mcpAdd.choices", fields: {
      label: exact({ "Local command": "로컬 명령", "Remote server": "원격 서버", "Server-sent events": "서버 전송 이벤트", "Sign in with OAuth": "OAuth로 로그인", "API key or token": "API 키 또는 토큰", "Try again": "다시 시도", "Edit OAuth settings": "OAuth 설정 편집", "Environment variable": "환경 변수", "HTTP header": "HTTP 헤더", "Every project": "모든 프로젝트", "This project": "이 프로젝트" }),
      detail: exact({ "omp starts it on this machine": "omp가 이 기기에서 시작합니다.", "Streamable HTTP endpoint": "스트리밍을 지원하는 HTTP 엔드포인트", "Older HTTP servers": "이전 방식의 HTTP 서버", "Opens your browser": "브라우저를 엽니다.", "Paste it, or run a command that prints it": "붙여넣거나 값을 출력하는 명령을 실행합니다.", "Opens the browser again": "브라우저를 다시 엽니다.", "Endpoints, client and scopes": "엔드포인트, 클라이언트, 접근 범위", "Set when the server starts": "서버를 시작할 때 설정합니다.", "Sent with every request": "모든 요청과 함께 전송합니다." }),
    }
  },
  text("omp.mcpAdd.note", { "Letters, numbers, dash, underscore, dot and colon": "문자, 숫자, 대시, 밑줄, 마침표, 콜론을 사용합니다.", "Starts with http:// or https://": "http:// 또는 https://로 시작합니다." }),
  {
    kind: "text", within: "omp.mcpAdd.status", fields: {
      text: exact({
        "No sign-in needed": "로그인할 필요가 없습니다.", "Adding the server anyway…": "서버 추가 중…",
        "OAuth login cannot start without a host OAuth handler.": "호스트에 OAuth 처리기가 있어야 OAuth 로그인을 시작할 수 있습니다.",
        "Authorization and token URLs are required.": "인가 URL과 토큰 URL이 필요합니다.",
        "Waiting for the browser…": "브라우저 응답 대기 중…", "Signed in": "로그인됨", "Waiting for the server to answer…": "서버 응답 대기 중…",
        "The server didn't answer; omp saves it anyway": "서버 응답이 없지만 omp가 설정을 저장합니다.", "The server answers": "서버가 응답합니다.",
      }),
      spans: spanAt(0, exact({ "Connecting to ": "연결 중: ", "Waiting for ": "응답 대기 중: " })),
    }
  },
  button(mcp, /^(?:cancel|back|next)$/u, { ...cancel, Continue: "계속", "Save server": "서버 저장", Back: "뒤로", "Stop waiting": "대기 중지" }),
];

// The raw SSE window declares this dedicated role on its fullscreen page.
const rawSsePage: NonNullable<DisplayRule["when"]> = (_node, path) => path.some(node => {
  const { page } = node.props() as { readonly page?: unknown };
  return node.kind === "overlay" && record(page) && page.role === "omp.debug";
});

const appRules: readonly DisplayRule[] = [
  // ui/forms/field.tsx. Lists own their empty state while their options remain supplied data.
  { kind: "list", key: "list", within: "omp.select", fields: { empty: exact({ "No matching items": "일치하는 항목이 없습니다.", "No items": "항목이 없습니다." }) } },
  inside("omp.select", alternatives(exact({ "Type to search": "입력하여 검색" }), phrase(/^Search: (.*)$/su, "검색: $1")), "status"),
  picker("look", "omp.form.select", { noun: exact({ options: "선택지" }), actions: actions(select) }),
  // ui/forms/html-form shares `omp.ask.card` with the structured ask dialog; `term.look` disambiguates it.
  { kind: "item", key: "other", within: "omp.ask.options", fields: { label: spanAt(0, exact({ "Other: ": "기타: ", "Other…": "기타…" })) } },
  { kind: "row", role: "omp.ask.fold", fields: { title: exact({ "Answer this question": "이 질문에 답하기" }) } },
  { kind: "input", within: "omp.ask.open", when: (_node, path) => path.some(node => sourceTerm(node, "look", "omp.html-form")), fields: { placeholder: exact({ "type your own": "직접 입력" }) } },
  {
    ...button("omp.ask.card", /^(?:cancel|save-note|note|submit)$/u, { ...cancel, ...save, Keep: "유지", Note: "메모", Submit: "제출" }, { ...cancel, ...save, Keep: "유지", Submit: "제출", "Add a note to the highlighted answer": "선택한 답변에 메모 추가" }),
    when: (_node, path) => path.some(node => sourceTerm(node, "look", "omp.html-form") || sourceTerm(node, "look", "omp.swipe-deck"))
  },
  {
    kind: "text", role: "omp.ask.summary", when: (_node, path) => path.some(node => sourceTerm(node, "look", "omp.html-form")), fields: {
      spans: phrase(/^Submits these answers in (\d+)s$/u, "$1초 후 이 답변을 제출합니다."),
    }
  },
  { kind: "text", key: "skip", role: "omp.swipe.stamp", fields: { text: exact({ Skip: "건너뛰기" }) } },
  text("omp.swipe.done.title", { "That's every card": "모든 카드 확인 완료" }),
  { kind: "text", within: "omp.swipe.done", role: "omp.ask.text", fields: { spans: phrase(/^(.+) sends your answers · ↺ changes the last one$/su, "$1 답변 제출 · ↺ 마지막 답변 변경") } },
  { kind: "button", within: "omp.swipe.buttons", role: "omp.btn", key: /^(?:undo|skip|yes|no)$/u, fields: { disabled: exact({ "Every card is decided": "모든 카드를 선택했습니다.", "Nothing to undo yet": "실행 취소할 선택이 없습니다." }) } },
  button("omp.swipe.buttons", /^(?:undo|skip)$/u, {}, { Undo: "실행 취소", Skip: "건너뛰기" }),
  // ui/setup/wizard.tsx. Providers also open this wizard inside an existing session.
  text("omp.setup.brand.label", { Setup: "설정" }),
  text("omp.setup.step.label", { Providers: "공급자", Model: "모델", Theme: "테마", Glyphs: "글리프", Composer: "입력창", Updates: "업데이트" }),
  text("omp.setup.outro.title", { "You're all set": "설정 완료" }),
  text("omp.setup.outro.status", { "Starting omp…": "omp 시작 중…" }),
  button("omp.setup.head", "exit", { "Exit setup": "설정 종료" }),
  {
    kind: "picker", role: "omp.setup.sheet", when: node => sourceTerm(node, "title", "Select provider to login"), fields: {
      title: exact({ "Sign in to your providers": "공급자에 로그인" }),
      strip: value => fields(value, {
        label: label => {
          const status = spanAt(0, alternatives(phrase(/^Signed in to (.+)\.$/su, "$1에 로그인했습니다."), phrase(/^Couldn't sign in to (.+?): (.*)$/su, "$1 로그인 실패: $2")))(label);
          return spanAt(1, exact({ " Add another provider or continue.": " 공급자를 추가하거나 계속합니다." }))(status);
        }
      }),
    }
  },
  {
    kind: "item", within: "omp.setup.updates", key: /^(?:auto|notify)$/u, fields: {
      label: exact({ "1 Update automatically": "1 자동 업데이트", "2 Notify me": "2 알림 받기" }),
      detail: exact({ "Installs in the background; the next launch runs it": "백그라운드에서 설치하고 다음 시작부터 적용합니다.", "Show a notice on startup; run omp update yourself": "시작할 때 알림을 표시합니다. 직접 omp update를 실행합니다." }),
    }
  },
  inside("omp.setup.updates", exact({ "Updates install through whatever installed omp: the standalone binary, Homebrew, mise, bun, or npm. Change this later in /settings.": "독립 실행 바이너리, Homebrew, mise, bun, npm 중 omp를 설치한 방식으로 업데이트합니다. 나중에 /settings에서 변경할 수 있습니다." })),
  {
    kind: "item", within: "omp.setup.theme", key: /^(?:auto|theme:titanium|theme:light|colorblind|ansi|browse)$/u, fields: {
      label: exact({ "Match terminal": "터미널에 맞춤", "Colorblind colors": "색각 보정", "ANSI-safe": "ANSI 호환", "Browse all…": "모두 보기…" }),
      detail: exact({ "Titanium in dark terminals, Light in light terminals": "어두운 터미널에는 Titanium, 밝은 터미널에는 Light를 적용합니다.", "Default dark theme": "기본 어두운 테마", "Default light theme": "기본 밝은 테마", "Adjust red/green contrast": "빨강과 초록의 대비를 조정합니다.", "ASCII glyphs with the dark terminal theme": "어두운 터미널 테마에서 ASCII 글리프를 사용합니다.", "Show every built-in and custom theme": "모든 내장 테마와 사용자 지정 테마를 표시합니다." }),
    }
  },
  // ui/setup/scenes/model.tsx is used when the model scene mounts in SetupWizard.
  {
    kind: "picker", role: "omp.setup.sheet", within: "omp.setup", fields: {
      title: exact({ "Choose your default model": "기본 모델 선택" }), placeholder: exact({ "Search models…": "모델 검색…" }),
      empty: exact({ "No models yet. Skip this step and run /login to sign in to a provider.": "아직 모델이 없습니다. 이 단계를 건너뛰고 /login으로 공급자에 로그인합니다." }),
      actions: actions({ ...select, Skip: "건너뛰기", Back: "뒤로", Continue: "계속" }),
    }
  },
  // ui/apps/live-visualizer/live-visualizer.tsx
  { kind: "spinner", key: "working", within: "omp.app.live", fields: { label: exact({ working: "응답 준비 중" }) } },
  inside("omp.app.live.phase", exact({ connecting: "연결 중", listening: "듣는 중", speaking: "답변 중", muted: "음소거됨", error: "오류" })),
  button("omp.app.live", "mute", { Mute: "음소거", Unmute: "음소거 해제" }),
  button("omp.app.live", "end", { "End call": "통화 종료" }),
  // ui/apps/log-viewer/log-viewer.tsx
  picker("role", "omp.app.logs", {
    title: exact({ "Recent logs": "최근 로그" }), noun: exact({ entries: "항목" }), placeholder: exact({ "Filter logs…": "로그 필터링…" }),
    empty: exact({ "No matching log entries": "일치하는 로그 항목이 없습니다.", "No log entries": "로그 항목이 없습니다." }),
    actions: byId(/^(?:copy|all|pid|older|close)$/u, {
      label: exact({ Copy: "복사", "Select all": "모두 선택", "This process": "현재 프로세스", "Load older": "이전 로그 불러오기", ...close }),
      disabled: exact({ "Log history limit reached": "로그 기록 한도에 도달했습니다.", "No older log entries": "이전 로그 항목이 없습니다." }),
    }),
  }),
  // ui/apps/raw-sse/raw-sse.tsx. The stream itself is an ansi node and is outside these rules.
  { kind: "text", role: "omp.app.title", when: rawSsePage, fields: { text: exact({ "Raw provider stream": "공급자 원본 스트림" }) } },
  { kind: "text", role: "omp.app.empty-title", when: rawSsePage, fields: { text: exact({ "No raw SSE frames captured yet": "아직 수집한 원본 SSE 프레임이 없습니다." }) } },
  { ...inside("omp.app.empty", exact({ "HTTP SSE providers populate this view while a model response is streaming.": "HTTP SSE 공급자가 모델 응답을 스트리밍할 때 이 화면에 프레임을 표시합니다." })), when: rawSsePage },
  // ui/apps/protocol-probe/protocol-probe.tsx. Each run retains its styling and sample offsets.
  {
    kind: "text", when: (_node, path) => path.some(node => sourceTerm(node, "role", "omp.app.probe")), fields: {
      spans: exact({
        "Terminal Protocol Test": "터미널 프로토콜 테스트", "Styling (SGR)": "스타일 (SGR)", "Hyperlinks (OSC 8)": "하이퍼링크 (OSC 8)", "Text sizing (OSC 66)": "글자 크기 (OSC 66)",
        supported: "지원함", unsupported: "지원하지 않음", "  (enable via the tui.textSizing setting on a Kitty terminal)": "  (Kitty 터미널에서 tui.textSizing 설정을 켭니다.)",
        Graphics: "그래픽", "Kitty graphics": "Kitty 그래픽", "iTerm2 inline images": "iTerm2 인라인 이미지", "none — text fallback": "지원하지 않아 텍스트로 표시합니다.",
        Notification: "알림", "suppressed (PI_NOTIFICATIONS)": "알림을 끕니다 (PI_NOTIFICATIONS)", "sent — check your desktop / titlebar": "알림을 보냈습니다. 데스크톱이나 제목 표시줄을 확인합니다.",
      })
    }
  },
  // The shell inspector emits these fixed rows only when there is no command presentation.
  { kind: "canvas", when: node => sourceTerm(node, "role", "omp.app.shell"), fields: { lines: value => entries(value, exact({ "No complete bash command available": "완료된 bash 명령이 없습니다.", "Escape closes": "Escape 닫기" })) } },
  button("omp.debug.bar", "copy-raw", { "Copy raw": "원본 복사" }),
  button("omp.debug.bar", "close", close),
  // ui/apps/autoresearch/dashboard.tsx. Only the fixed caption at run position one may follow a project name.
  {
    kind: "overlay", role: "omp.overlay.autoresearch", fields: {
      head: value => {
        if (!Array.isArray(value)) return value;
        const index = value.length === 1 ? 0 : 1;
        const run: unknown = value[index];
        if (!record(run) || typeof run.t !== "string") return value;
        const t = exact({ Autoresearch: "자동 연구", " · Autoresearch": " · 자동 연구" })(run.t);
        if (t === run.t) return value;
        const translated = value.slice();
        translated[index] = { ...run, t };
        return translated;
      }
    }
  },
  { kind: "spinner", within: "omp.autoresearch.running", fields: { label: exact({ Running: "실행 중" }) } },
  text("omp.autoresearch.empty.title", { "Waiting for the first log": "첫 실행 기록 대기 중", "Measuring the baseline": "기준값 측정 중", "No baseline yet": "기준값이 없습니다.", "No experiments logged yet": "기록한 실험이 없습니다." }),
  text("omp.autoresearch.empty.detail", {
    "Log the finished run to set this segment's baseline.": "완료된 실행을 기록해 이 구간의 기준값을 설정합니다.", "Every later run is compared with this first one.": "이후 실행을 모두 첫 실행과 비교합니다.",
    "Run the benchmark once and log it as the baseline. Every later run is compared with it.": "벤치마크를 한 번 실행하고 기준값으로 기록합니다. 이후 실행을 모두 기준값과 비교합니다.",
    "Turn autoresearch mode on to start measuring.": "자동 연구 모드를 켜면 측정을 시작합니다.",
  }),
  text("omp.autoresearch.next", { "Log it with ": "다음 실행 전에 ", " before the next run": "으로 기록합니다." }),
  text("omp.autoresearch.stat.k", { Best: "최고", Baseline: "기준값", Confidence: "신뢰도", Runs: "실행 횟수" }),
  { kind: "table", role: "omp.autoresearch.runs", fields: { cols: byId(/^(?:status|change|commit|description)$/u, { head: exact({ Outcome: "결과", "vs baseline": "기준값 대비", Commit: "커밋", Change: "변경" }) }) } },
  button("omp.app.autoresearch", "close", close),
];

// The rewind action toast has an explicit action. Other status messages share a role with extension notifications.
const notificationRules: readonly DisplayRule[] = [
  {
    kind: "toast", role: "omp.toast.status", when: node => {
      const props = node.props();
      return "action" in props && props.action === "undo";
    }, fields: {
      label: exact({ Undo: "실행 취소" }),
      text: alternatives(exact({ "Rewound to selected point in a new session": "새 세션에서 선택한 지점으로 되돌렸습니다." }),
        phrase(/^Rewound (\d+) turns? in a new session$/u, "새 세션에서 대화 $1차례를 되돌렸습니다.")),
    }
  },
];

// advisor-config/advisor-config.tsx. Inherited model names and instruction previews are data.
const advisorChoiceFields: Fields = {
  options: value => entries(value, option => fields(option, {
    label: exact({ inherit: "상속", off: "끔", strict: "모두 대기", turn: "차례마다", "agent-end": "에이전트 종료 시" }),
    detail: alternatives(exact({
      "Never wait for this advisor's backlog.": "이 어드바이저의 밀린 검토를 기다리지 않습니다.",
      "Wait for all of this advisor's scheduled reviews; no wall-clock cap.": "이 어드바이저가 예약된 모든 검토를 끝낼 때까지 기다립니다. 시간 제한이 없습니다.",
    }), phrase(/^Wait until fewer than (\d+) scheduled reviews remain \(30s cap\)\.$/u, "예약된 검토가 $1개 미만이 될 때까지 기다립니다 (최대 30초).")),
  }))
};
const advisorInterval = exact({ "Review every Nth eligible update; skipped updates join the next review.": "검토할 수 있는 업데이트를 N개마다 검토합니다. 건너뛴 업데이트는 다음 검토에 포함합니다." });
const advisorLabel = exact({
  "Dropped while loading": "불러오는 중 제외됨", Enabled: "사용", Name: "이름", Model: "모델", "Review mode": "검토 모드",
  "Review interval": "검토 간격", "Sync backlog": "밀린 검토 처리", Tools: "도구", Instructions: "지시문", "Delete this advisor": "이 어드바이저 삭제",
  "Save & apply": "저장 후 적용", "Add advisor": "어드바이저 추가", Scope: "범위",
});
const advisorHints: Readonly<Record<string, Translate>> = {
  toggleEnabled: exact({ "Run this advisor alongside the session.": "세션과 함께 이 어드바이저를 실행합니다." }),
  model: phrase(/^Uses the advisor role default \((.*)\)\.$/su, "어드바이저 역할의 기본값($1)을 사용합니다."),
  reviewMode: exact({ "turn reviews every primary turn; agent-end reviews only final yields.": "turn은 메인 대화의 모든 차례를 검토합니다. agent-end는 에이전트의 최종 결과만 검토합니다." }),
  reviewInterval: advisorInterval,
  syncBacklog: phrase(/^Catch-up policy; inherit follows advisor\.syncBacklog \(currently (.*)\)\.$/su, "밀린 검토를 처리하는 방식입니다. inherit는 advisor.syncBacklog를 따릅니다 (현재 $1)."),
  tools: exact({ "None means no tools; read, grep and glob are the default.": "도구를 선택하지 않으면 사용할 수 없습니다. 기본 도구는 read, grep, glob입니다." }),
  save: exact({ "Write this file and reload the live advisors without a restart.": "파일을 저장하고 실행 중인 어드바이저를 다시 불러옵니다." }),
  add: exact({ "Create a new advisor entry, then set its model, tools and instructions.": "어드바이저를 추가한 뒤 모델, 도구, 지시문을 설정합니다." }),
  scope: phrase(/^Editing the (project|user) file\. Switch to the (project|user) file\.$/u, "현재 $1 파일을 편집합니다. $2 파일로 전환합니다."),
};
const advisorActionLabel = alternatives(exact({ "Save to rewrite": "저장하여 다시 쓰기", "Edit…": "편집…", Delete: "삭제", Save: "저장", Add: "추가" }), phrase(/^Open (project|user)$/u, "$1 열기"));
const advisorRules: readonly DisplayRule[] = [
  {
    kind: "prefs", when: node => sourceTerm(node, "role", "omp.advisor-config"), fields: {
      title: exact({ Advisors: "어드바이저", "Advisors · unsaved": "어드바이저 · 저장하지 않음" }),
      lead: exact({ "An advisor watches the session and leaves notes; set its model, tools and instructions here.": "어드바이저는 세션을 살펴보고 메모를 남깁니다. 여기에서 모델, 도구, 지시문을 설정합니다.", "Instructions every advisor gets before its own.": "모든 어드바이저가 개별 지시문보다 먼저 받는 지시문입니다." }),
      pages: value => entries(value, page => {
        if (!record(page)) return page;
        return page.id === "shared" ? fields(page, { label: exact({ "Shared instructions": "공통 지시문" }), group: exact({ "All advisors": "모든 어드바이저" }) }) : fields(page, { group: exact({ Advisors: "어드바이저" }) });
      }),
      sections: value => entries(value, section => {
        if (!record(section)) return section;
        const rows = (value: unknown) => entries(value, row => {
          if (!record(row) || typeof row.id !== "string") return row;
          const hint = Object.hasOwn(advisorHints, row.id) ? advisorHints[row.id] : undefined;
          return fields(row, {
            label: advisorLabel,
            ...(hint ? { hint } : {}),
            ...(row.id === "save" ? { warning: exact({ "Unsaved changes": "저장하지 않은 변경 사항" }) } : {}),
            control: value => {
              if (row.id === "reviewMode" || row.id === "syncBacklog") return fields(value, advisorChoiceFields);
              return record(value) && value.k === "action" && row.id !== "model" ? fields(value, { label: advisorActionLabel }) : value;
            },
          });
        });
        return fields(section, { rows, ...(section.id === "advisor" ? {} : { title: exact({ "Config problems": "설정 문제", "Shared instructions": "공통 지시문" }) }) });
      }),
    }
  },
  {
    kind: "picker", when: node => {
      const props = node.props();
      return "title" in props && props.title === "Advisor model" && "icon" in props && props.icon === "model";
    }, fields: {
      title: exact({ "Advisor model": "어드바이저 모델" }),
      subtitle: phrase(/^(.+) reviews with this model\. Unset, it uses (.+)\.$/su, "$1이 이 모델로 검토합니다. 설정하지 않으면 $2을 사용합니다."),
      noun: exact({ models: "모델" }), placeholder: exact({ "Search models…": "모델 검색…" }),
      empty: exact({ "No models available": "사용할 수 있는 모델이 없습니다." }),
      order: value => entries(value, item => fields(item, { label: exact({ Recent: "최근", Matches: "검색 결과", All: "전체" }) })),
      actions: actions({ "Use for advisor": "어드바이저에 적용", "Clear search": "검색 지우기", Close: "닫기" }),
    }
  },
  { kind: "card", role: "omp.overlay.advisor.interval", fields: { head: phrase(/^Review interval · (.+)$/su, "검토 간격 · $1") } },
  inside("omp.overlay.advisor.interval", advisorInterval),
  button("omp.overlay.advisor.interval", /^(?:field-save|field-cancel)$/u, { ...save, ...cancel }),
  {
    kind: "text", role: "omp.hook-editor.title", within: "omp.prefs.editor", fields: {
      spans: alternatives(exact({ "Shared advisor instructions": "어드바이저 공통 지시문" }), phrase(/^Instructions — (.*)$/su, "지시문 · $1")),
    }
  },
  { kind: "editor", within: "omp.prefs.editor", key: "input", fields: { placeholder: exact({ "Type here": "여기에 입력" }) } },
];

export const overlayRules: readonly DisplayRule[] = [...pickerRules, ...panelRules, ...mcpRules, ...appRules, ...notificationRules, ...advisorRules];
