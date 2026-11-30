import { alternatives, exact, phrase, type DisplayRule, type Translate } from "./display";
import { welcomeRules } from "./tips";

type Fields = DisplayRule["fields"];

function record(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fieldsOf(fields: Fields): Translate {
  return value => {
    if (!record(value)) return value;
    let next: Record<string, unknown> | undefined;
    for (const [key, translate] of Object.entries(fields)) {
      if (!Object.hasOwn(value, key)) continue;
      const translated = translate(value[key]);
      if (translated !== value[key]) (next ??= { ...value })[key] = translated;
    }
    return next ?? value;
  };
}

function entries(translate: (value: unknown, index: number) => unknown): Translate {
  return value => {
    if (!Array.isArray(value)) return value;
    let next: unknown[] | undefined;
    for (let index = 0; index < value.length; index++) {
      const translated = translate(value[index], index);
      if (translated !== value[index]) (next ??= value.slice())[index] = translated;
    }
    return next ?? value;
  };
}

function lines(translate: Translate): Translate {
  const translateLines = entries(line => translate(line));
  return value => {
    if (typeof value !== "string") return value;
    if (!value.includes("\n")) return translate(value);
    const original = value.split("\n");
    const translated = translateLines(original);
    return translated === original ? value : (translated as readonly string[]).join("\n");
  };
}

function directlyWithin(role: string): NonNullable<DisplayRule["when"]> {
  return (_, path) => path.at(-2)?.props().role === role;
}

function styledSpans(style: string | RegExp | undefined, translate: Translate): Translate {
  const span = fieldsOf({ t: translate });
  return entries(value => {
    if (!record(value) || "href" in value) return value;
    const styled = style instanceof RegExp ? typeof value.s === "string" && style.test(value.s) : value.s === style;
    return styled ? span(value) : value;
  });
}

function actionButton(within: string, key: string, label: Translate, title: Translate): readonly DisplayRule[] {
  return [
    { kind: "button", role: "omp.btn", key, within, fields: { text: label, title } },
    { kind: "row", role: "omp.btn", key, within, fields: { title } },
    { kind: "text", within, withinKey: key, when: directlyWithin("omp.btn"), fields: { text: label } },
  ];
}

const placeholder = alternatives(exact({
  "What are we cooking?": "무엇을 도와드릴까요?",
  "Ask about this…": "이 내용에 관해 질문하세요…",
  "Answer above, or type here to skip the questions": "위에서 답변하거나 여기에 입력해 질문을 건너뜁니다",
}), phrase(/^Message (.+)$/u, "$1에게 메시지 보내기"));
const modeTitle = exact({
  "Runs in your shell": "셸에서 실행합니다",
  "Runs in Python": "Python에서 실행합니다",
  "Asks a /btw side question": "/btw로 별도의 질문을 합니다",
  "Runs in your shell · not sent to the model": "셸에서 실행하며 모델에 보내지 않습니다",
  "Runs in Python · not sent to the model": "Python에서 실행하며 모델에 보내지 않습니다",
  "Asks a /btw side question · not sent to the model": "/btw로 별도의 질문을 하며 모델에 보내지 않습니다",
  "Sending this message skips the questions above": "이 메시지를 보내면 위 질문을 건너뜁니다",
});
const sendTitle = exact({ "Send  ⏎": "보내기  ⏎", "Finish dictation before sending": "음성 입력을 마친 뒤 보내세요" });
const mentionLabel = exact({ Files: "파일", Models: "모델", Chat: "대화", Categories: "범주" });
const mentionEntry = fieldsOf({ label: mentionLabel });
const mentionShortcut = fieldsOf({ label: mentionLabel, detail: exact({
  "Tag a model + thinking effort (or ^)": "모델과 추론 강도 태그하기 (^도 사용 가능)",
  "Tag a live peer or a past conversation": "접속 중인 피어 또는 이전 대화 태그하기",
  "Tag a diff, branch, commit, tag, PR, or issue (or #123)": "diff, 분기, 커밋, 태그, PR, 이슈 태그하기 (#123도 사용 가능)",
  "Tag an MCP resource": "MCP 리소스 태그하기",
  "Tag an SSH host": "SSH 호스트 태그하기",
}) });
const defaultStep = fieldsOf({ label: exact({ default: "기본값" }) });

const composerRules: readonly DisplayRule[] = [
  { kind: "editor", key: "input", within: /^omp\.editor(?:\.(?:bash|python|btw|btw-ask))?$/u, fields: { placeholder } },
  { kind: "row", role: "omp.composer.model", fields: { title: phrase(/^Switch model(  .+)?$/u, "모델 전환$1") } },
  { kind: "effort", role: "omp.composer.model.effort", fields: { title: phrase(/^Thinking effort: (.+)$/u, "추론 강도: $1") } },
  { kind: "row", role: "omp.composer.effort", fields: { title: phrase(/^Thinking effort(  .+)?$/u, "추론 강도$1") } },
  { kind: "rate", role: "omp.composer.rate", fields: { title: exact({ "Generation rate": "생성 속도" }) } },
  {
    kind: "row", role: "omp.composer.dictation",
    fields: { title: exact({
      "Start dictation": "음성 입력 시작", "Cancel dictation": "음성 입력 취소",
      "Stop recording and transcribe": "녹음을 마치고 텍스트로 변환", "Transcribing dictation": "음성을 텍스트로 변환 중",
    }) },
  },
  { kind: "spinner", key: "pending", within: "omp.composer.dictation", fields: { label: exact({ "Starting…": "시작 중…", "Transcribing…": "텍스트로 변환 중…" }) } },
  { kind: "text", key: "label", within: "omp.composer.dictation", fields: { text: exact({ "Recording · Stop": "녹음 중 · 정지" }) } },
  {
    kind: "row", role: "omp.composer.mode", fields: { title: alternatives(modeTitle,
      phrase(/^Asking the side question · back to the chat(  .+)$/u, "별도 질문 · 대화로 돌아가기$1"),
    ) },
  },
  { kind: "text", key: "label", within: "omp.composer.mode", fields: { spans: exact({ "skips ask": "질문 건너뛰기" }) } },
  { kind: "icon", key: "excluded", within: "omp.composer.mode", fields: { title: exact({ "Not sent to the model": "모델에 보내지 않습니다" }) } },
  { kind: "row", role: "omp.composer.focus", fields: { title: phrase(/^Viewing subagent (.+): what you send goes to it$/u, "서브에이전트 $1을 보고 있으며, 메시지는 이 에이전트에 전달됩니다") } },
  { kind: "text", key: "label", within: "omp.composer.focus", fields: { text: exact({ Viewing: "보는 중" }) } },
  { kind: "text", role: "omp.composer.crumb", fields: { title: phrase(/^View (.+)$/u, "$1 보기") } },
  { kind: "row", role: "omp.composer.exit", fields: { title: phrase(/^Back to the main session(  .+)$/u, "기본 세션으로 돌아가기$1") } },
  { kind: "text", key: "label", within: "omp.composer.exit", fields: { text: exact({ main: "기본 세션" }) } },
  { kind: "row", role: "omp.composer.to", fields: { title: phrase(/^Sending to (.+) without leaving this view  ·  (.+) clears it$/u, "현재 화면을 유지하며 $1에게 보냅니다  ·  $2로 수신자를 해제합니다") } },
  {
    kind: "button", key: "clear", within: "omp.composer.to", fields: {
      text: exact({ Main: "기본 세션" }), title: phrase(/^Back to the main session: clear the address(  .+)$/u, "수신자를 해제하고 기본 세션으로 돌아가기$1"),
    },
  },
  {
    kind: "text", role: "omp.composer.skip", fields: {
      text: exact({ "Skip & send": "건너뛰고 보내기" }),
      title: exact({ "Send this message instead of answering the questions  ⏎": "질문에 답하는 대신 이 메시지 보내기  ⏎" }),
    },
  },
  { kind: "text", role: "omp.composer.stop", fields: { text: exact({ Stop: "정지" }), title: exact({ "Stop  esc": "정지  esc" }) } },
  { kind: "text", within: "omp.composer.chip", withinKey: /^paste:\d+$/u, when: directlyWithin("omp.composer.chip"), fields: {
    spans: styledSpans("dim", alternatives(phrase(/^\+(\d+) lines$/u, "+$1줄"), phrase(/^(\d+) chars$/u, "$1자"))),
  } },
  { kind: "kbd", role: "omp.composer.send", fields: { title: sendTitle } },
  { kind: "image", within: "omp.composer.chip", fields: { title: exact({ Annotate: "주석 달기" }) } },
  {
    kind: "picker", role: "omp.mention-picker", fields: {
      placeholder: alternatives(exact({ Search: "검색" }), mentionLabel),
      empty: exact({ "No matching mentions": "일치하는 멘션이 없습니다" }),
      scopes: entries(value => record(value) && /^(?:files|models|chat)$/u.test(String(value.id)) ? mentionEntry(value) : value),
      order: entries(value => record(value) && /^(?:files|models|chat|categories)$/u.test(String(value.group)) ? mentionEntry(value) : value),
      items: entries(value => record(value) && /^(?:ns:(?:models|chat|git|mcp|ssh))$/u.test(String(value.id)) ? mentionShortcut(value) : value),
      level: fieldsOf({
        label: exact({ Thinking: "추론" }),
        steps: entries(value => record(value) && value.id === "auto" ? defaultStep(value) : value),
      }),
    },
  },
  { kind: "list", key: "list", within: "omp.autocomplete", fields: { empty: exact({ "No items": "항목이 없습니다" }) } },
];

const approval = "omp.editor.ask.approval";
const ask = "omp.ask.card";
const approve = exact({ Approve: "승인", "Approve Once": "한 번 승인" });
const deny = exact({ Deny: "거부" });
const editor = "omp.overlay.hook-editor";
const approvalAndAskRules: readonly DisplayRule[] = [
  {
    kind: "text", role: "omp.approval.title", within: approval,
    fields: { text: alternatives(exact({ "Tool approval": "도구 승인" }), phrase(/^Allow tool: (.+)$/u, "도구 허용: $1")) },
  },
  ...actionButton(approval, "deny", deny, phrase(/^Deny this call(  .+)$/u, "이 호출 거부$1")),
  ...actionButton(approval, "approve", approve, phrase(/^Approve this call(  .+)$/u, "이 호출 승인$1")),
  ...actionButton(approval, "expand", exact({ Less: "간단히", Details: "세부 정보" }), alternatives(
    phrase(/^Summarize this call(  .+)$/u, "이 호출 간단히 보기$1"),
    phrase(/^Show every detail of this call(  .+)$/u, "이 호출의 세부 정보 모두 보기$1"),
  )),
  { kind: "item", role: "omp.approval.choice", key: "deny", within: approval, fields: { label: deny } },
  { kind: "item", role: "omp.approval.choice", key: "once", within: approval, fields: { label: approve } },
  { kind: "item", role: "omp.approval.choice", key: "remember", within: approval, fields: { label: phrase(/^(.+) Remember across sessions$/u, "$1 다른 세션에도 적용") } },
  { kind: "item", role: "omp.approval.choice", key: "session", within: approval, fields: { label: phrase(/^Approve (.+) for this session$/u, "이 세션에서 $1 승인") } },
  {
    kind: "item", role: "omp.approval.choice", key: /^grant\d+$/u, within: approval,
    fields: { label: alternatives(exact({ Approve: "승인", "Approve File": "파일 승인", "Always Approve": "항상 승인", "Always Approve File": "파일 항상 승인" }),
      phrase(/^Approve Directory: (.+)$/u, "디렉터리 승인: $1"),
      phrase(/^Always Approve Directory: (.+)$/u, "디렉터리 항상 승인: $1"),
    ) },
  },
  { kind: "text", role: "omp.ask.card.tag", within: ask, fields: { spans: exact({ ask: "질문" }) } },
  { kind: "text", role: "omp.ask.card.progress", within: ask, fields: { spans: phrase(/^(\d+) of (\d+) answered$/u, "$2개 중 $1개 답변") } },
  { kind: "col", role: "omp.ask.fold", within: ask, fields: { title: exact({ "Answer this question": "이 질문에 답하기" }) } },
  { kind: "button", role: "omp.ask.pill.more", within: ask, fields: { title: exact({ "Show every option": "모든 선택지 보기" }) } },
  {
    kind: "item", role: /^omp\.ask\.other(?:\.check)?$/u, key: "other", within: ask,
    fields: {
      label: exact({ "Other…": "기타…" }),
      detail: styledSpans(undefined, exact({ "Type your own answer": "답변을 직접 입력합니다" })),
    },
  },
  { kind: "item", role: /^omp\.ask\.(?:check|option)$/u, within: ask, fields: { value: exact({ Recommended: "추천" }) } },
  {
    kind: "text", role: "omp.ask.skip", within: ask, fields: { spans: alternatives(
      phrase(/^(.+ )Sending your message skips these questions$/u, "$1이 메시지를 보내면 질문을 건너뜁니다"),
      phrase(/^(.+ )Sending your message skips these questions · (.+) answers them$/u, "$1이 메시지를 보내면 질문을 건너뜁니다 · $2로 답변합니다"),
    ) },
  },
  ...actionButton(ask, "note", exact({ Note: "메모" }), exact({ "Add a note to the highlighted answer  n": "선택한 답변에 메모 추가  n" })),
  ...actionButton(ask, "cancel", exact({ Cancel: "취소" }), exact({ "Cancel without answering": "답변 없이 취소" })),
  ...actionButton(ask, "submit", exact({ Submit: "제출" }), exact({ "Submit the answers": "답변 제출" })),
  {
    kind: "text", role: "omp.hook-editor.eyebrow", key: "eyebrow", within: editor,
    fields: { spans: alternatives(exact({ "Custom answer": "직접 답변" }), phrase(/^Note for (.+)$/u, "$1에 대한 메모")) },
  },
  { kind: "editor", key: "input", within: "omp.hook-editor.line", fields: { placeholder: exact({ "Type your answer": "답변을 입력하세요" }) } },
  ...actionButton(editor, "external", exact({ "Open in editor": "편집기에서 열기" }), phrase(/^Edit in your external editor(  .+)$/u, "외부 편집기에서 편집$1")),
  ...actionButton(editor, "cancel", exact({ Cancel: "취소" }), phrase(/^Cancel(  .+)$/u, "취소$1")),
  ...actionButton(editor, "submit", exact({ Submit: "제출" }), phrase(/^Submit  (.+) · New line  (.+)$/u, "제출  $1 · 줄바꿈  $2")),
];

const contextTitle = alternatives(exact({
  "Context usage unknown": "컨텍스트 사용량을 알 수 없습니다",
  "No context window": "컨텍스트 창이 없습니다",
  "Compaction summary in progress": "압축 요약을 만드는 중입니다",
  "Compaction summary ready": "압축 요약을 사용할 수 있습니다",
}),
  phrase(/^Context (\d+)% used$/u, "컨텍스트 $1% 사용"),
  phrase(/^([\w.,]+) of ([\w.,]+) tokens$/u, "토큰 $2개 중 $1개 사용"),
  phrase(/^Auto-compact at (\d+)%$/u, "$1%에서 자동 압축"),
  phrase(/^Compaction summary starts at (\d+)%$/u, "$1%에서 압축 요약 시작"),
);
const contextMark = fieldsOf({ title: contextTitle });
const cacheLine = alternatives(exact({
  "Not cached": "캐시 없음",
  "Not cached — expired": "캐시 없음 — 만료",
  "Not cached — omp's refresh found the entry gone": "캐시 없음 — omp가 갱신 중 캐시 항목이 사라진 것을 확인했습니다",
  "Not cached — tool set changed": "캐시 없음 — 도구 구성이 바뀌었습니다",
  "Not cached — system prompt changed": "캐시 없음 — 시스템 프롬프트가 바뀌었습니다",
  "Not cached — cache retention setting changed": "캐시 없음 — 캐시 보존 설정이 바뀌었습니다",
  "Not cached — context was compacted": "캐시 없음 — 컨텍스트를 압축했습니다",
  "Cached, no expiry": "캐시됨, 만료 없음",
  "Likely cached, no expiry": "캐시된 것으로 추정, 만료 없음",
}),
  phrase(/^Not cached — model changed: (.+)$/u, "캐시 없음 — 모델 변경: $1"),
  phrase(/^Not cached — thinking level changed: (.+)$/u, "캐시 없음 — 추론 강도 변경: $1"),
  phrase(/^Cached until (.+)$/u, "$1까지 캐시됨"),
  phrase(/^Likely cached until (.+)$/u, "$1까지 캐시된 것으로 추정"),
  phrase(/^Next message reads (~[\w.,]+) from cache$/u, "다음 메시지가 캐시에서 $1개를 읽습니다"),
  phrase(/^Next message re-sends up to (~[\w.,]+)$/u, "다음 메시지가 최대 $1개를 다시 보냅니다"),
  phrase(/^Next message re-sends (~[\w.,]+)$/u, "다음 메시지가 $1개를 다시 보냅니다"),
);
const cacheEntry = fieldsOf({ p: fieldsOf({ text: cacheLine, spans: cacheLine }) });
const cacheCard = fieldsOf({ c: entries(value => record(value) && value.k === "text" ? cacheEntry(value) : value) });
const statusMode = alternatives(exact({ Plan: "계획", "Plan (paused)": "계획 (일시 정지)", Prewalk: "사전 탐색", Goal: "목표" }),
  phrase(/^Goal ([\w.,]+(?:\/[\w.,]+)?)$/u, "목표 $1"),
  phrase(/^Loop: next prompt repeats( .+)?$/u, "반복: 다음 프롬프트를 반복합니다$1"),
  phrase(/^Loop paused( .+)?$/u, "반복 일시 정지$1"),
  phrase(/^Loop running( .+)?$/u, "반복 중$1"),
);
const statusRules: readonly DisplayRule[] = [
  {
    kind: "meter", role: "omp.composer.context", fields: {
      title: lines(contextTitle), marks: entries(value => record(value) && (value.icon === "context.speculation" || value.icon === "context.compaction") ? contextMark(value) : value),
    },
  },
  { kind: "text", role: "omp.composer.usage", fields: { title: phrase(/^Session cost (.+)$/u, "세션 비용 $1") } },
  {
    kind: "seg", role: "omp.composer.cache", key: "cache", fields: {
      title: lines(cacheLine), aria: cacheLine,
      hovercard: value => record(value) && record(value.p) && value.p.role === "omp.composer.cache.card" ? cacheCard(value) : value,
    },
  },
  { kind: "seg", role: /^omp\.(?:composer\.fact|status\.session)$/u, key: "session", fields: { spans: exact({ new: "새 세션" }) } },
  { kind: "seg", role: /^omp\.(?:composer\.fact|status\.mode)$/u, key: "mode", fields: { spans: statusMode } },
  {
    kind: "seg", role: /^omp\.(?:composer\.fact|status\.tree)$/u, key: "tree", fields: {
      spans: phrase(/^(?:(\d+\/\d+ · ))?(\d+) ahead$/u, "$1앞으로 $2턴"),
      title: alternatives(
        phrase(/^Session tree: branch (\d+) of (\d+), (\d+) turns? ahead\nOpen \/tree to move between branches$/u, "세션 트리: $2개 중 $1번째 분기, 앞으로 $3턴\n/tree를 열어 분기 사이를 이동합니다"),
        phrase(/^Session tree: branch (\d+) of (\d+)\nOpen \/tree to move between branches$/u, "세션 트리: $2개 중 $1번째 분기\n/tree를 열어 분기 사이를 이동합니다"),
        phrase(/^Session tree: (\d+) turns? ahead\nOpen \/tree to move between branches$/u, "세션 트리: 앞으로 $1턴\n/tree를 열어 분기 사이를 이동합니다"),
      ),
    },
  },
  {
    kind: "seg", role: /^omp\.(?:composer\.fact|status\.vim)$/u, key: "vim",
    fields: { spans: alternatives(
      styledSpans(/^success(?: dim)?$/u, phrase(/^INSERT( \d+L)?$/u, "삽입$1")),
      styledSpans(/^accent(?: dim)?$/u, alternatives(phrase(/^NORMAL( \d+L)?$/u, "일반$1"), phrase(/^REPLACE( \d+L)?$/u, "바꾸기$1"))),
      styledSpans(/^warning(?: dim)?$/u, alternatives(phrase(/^VISUAL( \d+L)?$/u, "선택$1"), phrase(/^V-LINE( \d+L)?$/u, "줄 선택$1"))),
    ) },
  },
  {
    kind: "seg", role: /^omp\.(?:composer\.fact|status\.collab)$/u, key: "collab", fields: { spans: alternatives(
      phrase(/^collab:(\d+)$/u, "협업:$1"), phrase(/^collab guest:(\d+)$/u, "협업 게스트:$1"),
    ) },
  },
  {
    kind: "seg", role: /^omp\.(?:composer\.fact|status\.stream)$/u, key: "stream", fields: { spans: alternatives(
      exact({ REC: "녹화 중" }), phrase(/^LIVE (\d+)$/u, "라이브 $1"), phrase(/^LIVE (\d+) REC$/u, "라이브 $1 녹화 중"),
    ) },
  },
];

const maintenanceReason: Readonly<Record<string, string>> = {
  "": "",
  "Context overflow detected, ": "컨텍스트 한도 초과 · ",
  "Response incomplete, ": "응답이 완료되지 않음 · ",
  "Idle ": "대기 중 · ",
};
const maintenanceAction: Readonly<Record<string, string>> = {
  "Auto server compaction…": "서버에서 자동 압축 중…",
  "Auto-handoff…": "자동 인계 중…",
  "Auto-shake…": "도구 결과 자동 정리 중…",
  "Auto-snapcompact…": "자동 스냅 압축 중…",
  "Auto context-full maintenance…": "가득 찬 컨텍스트 자동 정리 중…",
};
const maintenance = exact(Object.fromEntries(Object.entries(maintenanceReason).flatMap(([reason, localizedReason]) =>
  Object.entries(maintenanceAction).map(([action, localizedAction]) => [reason + action, localizedReason + localizedAction] as const),
)));

const working = alternatives(exact({
  "Working…": "작업 중…",
  "Compacting context…": "컨텍스트 압축 중…",
  "Auto-compacting context…": "컨텍스트 자동 압축 중…",
  "Compacting context in the background…": "백그라운드에서 컨텍스트 압축 중…",
  "Auto-compacting context in the background…": "백그라운드에서 컨텍스트 자동 압축 중…",
  "Running post-checkout hook…": "post-checkout 훅 실행 중…",
  "Summarizing branch…": "분기 요약 중…",
  "Delivering queued results": "대기 중인 결과를 전달하는 중입니다",
  "Waiting for background work": "백그라운드 작업을 기다리는 중입니다",
}),
  maintenance,
  phrase(/^Retrying · attempt (\d+) of (\d+)( · .+)?$/u, "다시 시도 중 · $1/$2회$3"),
  phrase(/^Creating worktree on (.+)…$/u, "$1에 작업 트리 생성 중…"),
  phrase(/^Waiting for background job ([^;\n]+)$/u, "백그라운드 작업 $1 대기 중"),
  phrase(/^Waiting for agent ([^;\n]+)$/u, "에이전트 $1 대기 중"),
  phrase(/^Waiting for (\d+) background jobs: ([^;\n]+)$/u, "백그라운드 작업 $1개 대기 중: $2"),
  phrase(/^Waiting for (\d+) agents: ([^;\n]+)$/u, "에이전트 $1개 대기 중: $2"),
  phrase(/^Waiting for background job ([^;\n]+); agent (.+)$/u, "백그라운드 작업 $1 · 에이전트 $2 대기 중"),
  phrase(/^Waiting for (\d+) background jobs: ([^;\n]+); agent (.+)$/u, "백그라운드 작업 $1개: $2 · 에이전트 $3 대기 중"),
  phrase(/^Waiting for background job ([^;\n]+); (\d+) agents: (.+)$/u, "백그라운드 작업 $1 · 에이전트 $2개 대기 중: $3"),
  phrase(/^Waiting for (\d+) background jobs: ([^;\n]+); (\d+) agents: (.+)$/u, "백그라운드 작업 $1개: $2 · 에이전트 $3개 대기 중: $4"),
);
const stop = exact({ Stop: "정지", Cancel: "취소" });
const agentsStatus = alternatives(
  phrase(/^No agents running · (\d+) in this session(  .+)?$/u, "실행 중인 에이전트 없음 · 이 세션에 $1개$2"),
  phrase(/^(\d+) agents? running(  .+)?$/u, "에이전트 $1개 실행 중$2"),
);
const jobsStatus = alternatives(
  phrase(/^(\d+) jobs? running$/u, "작업 $1개 실행 중"),
  phrase(/^(\d+) jobs? running(  \/jobs(?:\n[\s\S]+)?)$/u, "작업 $1개 실행 중$2"),
);
const trayCaption = alternatives(
  phrase(/^(\d+) agents?, (\d+) jobs? in the background$/u, "백그라운드에서 에이전트 $1개, 작업 $2개 실행 중"),
  phrase(/^(\d+) agents? in the background$/u, "백그라운드에서 에이전트 $1개 실행 중"),
  phrase(/^(\d+) jobs? in the background$/u, "백그라운드에서 작업 $1개 실행 중"),
  phrase(/^(\d+) agents?, (\d+) jobs? finished$/u, "에이전트 $1개, 작업 $2개 완료"),
  phrase(/^(\d+) agents? finished$/u, "에이전트 $1개 완료"),
  phrase(/^(\d+) jobs? finished$/u, "작업 $1개 완료"),
);
const fleetAction = exact({
  View: "보기", "Stop turn": "턴 중단", Kill: "강제 종료", Fold: "접기", Cancel: "취소", "Re-run": "다시 실행",
  Goto: "이동", Retry: "다시 시도", Result: "결과", Output: "출력", Log: "로그", Open: "열기", Dismiss: "닫기",
});
const trayMenuEntry = fieldsOf({ label: exact({ "Steer…": "방향 조정…", "Stop turn": "턴 중단", Kill: "강제 종료", Cancel: "취소" }) });
const trayActions = fieldsOf({ menu: entries(value => record(value) && /^(?:agent\.steer|tray\.stop|tray\.kill)=/u.test(String(value.id)) ? trayMenuEntry(value) : value) });
const downloadTail = alternatives(
  styledSpans("success", exact({ ready: "준비 완료" })),
  styledSpans("warning", alternatives(exact({ "failed: unknown error": "실패: 알 수 없는 오류" }), phrase(/^failed: (.+)$/u, "실패: $1"))),
  styledSpans(undefined, exact({ "working…": "작업 중…", "downloading…": "다운로드 중…" })),
);
const backgroundCompaction = alternatives(exact({
  "Compacting context in the background": "백그라운드에서 컨텍스트 압축 중",
  "Auto-compacting context in the background": "백그라운드에서 컨텍스트 자동 압축 중",
}),
  phrase(/^Compacting context in the background \((.+) to cancel\)$/u, "백그라운드에서 컨텍스트 압축 중 ($1로 취소)"),
  phrase(/^Auto-compacting context in the background \((.+) to cancel\)$/u, "백그라운드에서 컨텍스트 자동 압축 중 ($1로 취소)"),
);
const dockAndFleetRules: readonly DisplayRule[] = [
  { kind: "text", role: "omp.working.label", fields: { spans: working } },
  { kind: "shimmer", role: "omp.working.label", fields: { spans: working } },
  { kind: "row", role: "omp.working.stop", fields: { title: alternatives(phrase(/^Stop(  .+)$/u, "정지$1"), phrase(/^Cancel(  .+)$/u, "취소$1")) } },
  { kind: "text", within: "omp.working.stop", fields: { text: stop } },
  { kind: "text", within: "omp.hint.retry", fields: { spans: exact({ "to retry": "다시 시도" }) } },
  { kind: "row", role: "omp.queue.item", fields: { title: exact({ Steering: "방향 조정", "After yield": "제어를 반환한 뒤" }) } },
  {
    kind: "badge", role: "omp.queue.count", fields: {
      text: phrase(/^(\d+) queued$/u, "$1개 대기 중"), title: phrase(/^(\d+) messages queued$/u, "메시지 $1개 대기 중"),
    },
  },
  { kind: "row", role: "omp.queue.edit", fields: { title: phrase(/^Edit(  .+)$/u, "편집$1") } },
  { kind: "text", within: "omp.queue.edit", fields: { text: exact({ Edit: "편집" }) } },
  {
    kind: "text", within: "omp.hud.deferred", when: directlyWithin("omp.hud.deferred"), fields: { spans: phrase(
      /^(\d+) command outputs? — shown in full in the transcript when the agent pauses · (.+) to hide$/u,
      "명령 출력 $1개 대기 중 — 에이전트가 일시 정지하면 대화 기록에 전체 출력이 표시됩니다 · $2로 숨기기",
    ) },
  },
  { kind: "text", within: "omp.hud.judge", when: directlyWithin("omp.hud.progress"), fields: {
    spans: styledSpans("warning", phrase(/^ · (\d+) failed$/u, " · $1개 실패")),
  } },
  {
    kind: "text", within: "omp.hud.downloads", when: (node, path) => {
      const parent = path.at(-2);
      return parent?.props().role === "omp.hud.progress" && parent.children().at(-1) === node;
    }, fields: { spans: downloadTail },
  },
  { kind: "text", within: "omp.hud.compaction", withinKey: "run", when: directlyWithin("omp.hud.progress"), fields: { spans: backgroundCompaction } },
  { kind: "row", role: "omp.hud.seg", key: "agents", fields: { aria: agentsStatus, title: agentsStatus } },
  { kind: "row", role: "omp.hud.seg", key: "jobs", fields: { aria: jobsStatus, title: jobsStatus } },
  { kind: "text", role: "omp.tray.caption", fields: { text: trayCaption } },
  { kind: "text", role: "omp.tray.outcome", fields: { spans: exact({ failed: "실패" }) } },
  { kind: "text", role: "omp.tray.done.more", fields: { text: phrase(/^\+(\d+) earlier$/u, "이전 항목 +$1") } },
  { kind: "col", role: "omp.tray.card", fields: { actions: trayActions } },
  { kind: "button", key: /^(?:retry|thread)$/u, within: "omp.tray.acts", fields: { text: fleetAction } },
  { kind: "button", key: /^(?:open|stop|dismiss)$/u, within: "omp.tray.peek.head", fields: { text: fleetAction } },
  { kind: "button", key: "close", within: "omp.tray.peek.head", fields: { title: exact({ Close: "닫기" }), aria: exact({ Close: "닫기" }) } },
  {
    kind: "button", key: /^(?:view|stop|kill|fold|retry|goto)$/u, within: /^omp\.(?:agent|job|fleet\.receipt)\.acts$/u,
    fields: { text: fleetAction },
  },
  { kind: "text", role: "omp.fleet.receipt.verb", fields: { text: exact({ finished: "완료", failed: "실패", stopped: "중단" }) } },
  { kind: "text", role: "omp.fleet.sent.to", fields: { spans: phrase(/^You → (.+):$/u, "나 → $1:") } },
  { kind: "text", within: "omp.hud.todo", fields: { spans: exact({ TODO: "할 일" }) } },
];

const turnMenuEntry = fieldsOf({
  label: exact({
    "Copy reply": "답변 복사", "Copy message": "메시지 복사", "Edit & resend": "편집 후 다시 보내기",
    "Retry turn": "턴 다시 시도", "Rewind to here…": "여기까지 되돌리기…", "Fork from here": "여기서 분기",
  }),
  detail: exact({ "To composer": "입력창으로", "New session": "새 세션" }),
});
const turnActions = fieldsOf({ hold: entries(value => record(value) && /^(?:copy-answer|copy-message|edit-turn|retry-turn|rewind-turn|fork-turn)$/u.test(String(value.id)) ? turnMenuEntry(value) : value) });
const updateBody = phrase(/^ · New version (.+) is available\. Run $/u, " · 새 버전 $1을 사용할 수 있습니다. 실행 명령 ");
const updateTitle = fieldsOf({ t: exact({ "Update available": "업데이트 가능" }) });
const updateDetail = fieldsOf({ t: updateBody });
const updateSpans = entries((value, index) => index === 0 ? updateTitle(value) : index === 1 ? updateDetail(value) : value);
function updateNotice(value: unknown): unknown {
  if (!Array.isArray(value) || value.length !== 3) return value;
  const [title, detail, command] = value;
  if (!record(title) || title.t !== "Update available" || title.s !== "strong" ||
      !record(detail) || updateBody(detail.t) === detail.t ||
      !record(command) || command.t !== "omp update" || command.s !== "code") return value;
  return updateSpans(value);
}

const activityHeader = exact({
  "Background job completed": "백그라운드 작업 완료",
  "Supervised process failed": "관리 프로세스 실패",
  "Supervised process completed": "관리 프로세스 완료",
  "Supervised process output": "관리 프로세스 출력",
  "Background job output": "백그라운드 작업 출력",
  "Tangent dispatched": "별도 작업을 보냈습니다",
  "Tangent finished": "별도 작업 완료",
  "Tangent failed": "별도 작업 실패",
});
const activityLineCount = fieldsOf({ t: phrase(/^(\d+) lines?$/u, "$1줄") });
const activityTask = fieldsOf({ t: phrase(/^task (.+)$/u, "작업 $1") });

function activityNotice(value: unknown): unknown {
  if (!Array.isArray(value) || value.length < 3) return value;
  const [heading, delimiter, firstFact] = value;
  if (!record(heading) || heading.s !== undefined || typeof heading.t !== "string" ||
      !record(delimiter) || !record(firstFact) || typeof firstFact.t !== "string") return value;
  if (delimiter.t !== " · " && !(delimiter.t === " " && firstFact.s === "mono")) return value;
  const title = activityHeader(heading.t);
  if (title === heading.t) return value;
  const next = value.slice();
  next[0] = { ...heading, t: title };
  if (heading.t.startsWith("Tangent ")) next[2] = activityTask(firstFact);
  else if (heading.t.endsWith(" output") && value.length === 5) next[4] = activityLineCount(value[4]);
  return next;
}

const retryLabels = exact({ Retry: "다시 시도", "Copy error": "오류 복사", "Switch model": "모델 전환" });
const thought = alternatives(exact({ Thought: "추론" }), phrase(/^Thought for (.+)$/u, "추론 시간 $1"));
const tokenCount = phrase(/^([\w.,]+) tokens$/u, "토큰 $1개");
const compactionHeading = alternatives(exact({
  Compacted: "압축 완료", "Remote-compacted": "원격 압축 완료", "Soft-compacted": "소프트 압축 완료",
  "Handed-off": "인계 완료", "Snap-compacted": "스냅 압축 완료", Shaken: "도구 결과 정리 완료",
}), phrase(/^([\w.,]+) tokens$/u, "토큰 $1개"));
const advisorLabels = alternatives(exact({ Blocker: "차단 문제", Concern: "우려 사항", Nit: "사소한 지적", Note: "참고" }),
  phrase(/^(\d+) blockers?$/u, "차단 문제 $1개"), phrase(/^(\d+) concerns?$/u, "우려 사항 $1개"),
  phrase(/^(\d+) nits?$/u, "사소한 지적 $1개"), phrase(/^(\d+) notes?$/u, "참고 $1개"),
);
const transcriptRules: readonly DisplayRule[] = [
  { kind: "text", within: "omp.notice.info", fields: { spans: updateNotice } },
  { kind: "icon", within: /^omp\.notice\.(?:warning|error)$/u, fields: { aria: exact({ Warning: "경고", Error: "오류" }) } },
  { kind: "text", within: "omp.status-block", fields: { spans: activityNotice } },
  {
    kind: "toast", role: "omp.toast.status", fields: {
      text: exact({
        "Copied to clipboard": "클립보드에 복사했습니다",
        "No extension links in the transcript": "대화 기록에 확장 링크가 없습니다",
        "Session close cancelled": "세션 닫기를 취소했습니다",
        "Compaction complete": "컨텍스트 압축을 마쳤습니다",
        "Auto-shake completed": "도구 결과를 자동으로 정리했습니다",
        "Auto-handoff completed": "자동 인계를 마쳤습니다",
        "Already at this point": "이미 이 지점에 있습니다",
        "Rewind cancelled": "되돌리기를 취소했습니다",
        "Retrying the turn": "턴을 다시 시도합니다",
        "Rewind undone": "되돌리기를 취소했습니다",
        "Send or clear the draft to retry this turn": "이 턴을 다시 시도하려면 초안을 보내거나 지우세요",
        "That message is no longer on this branch": "이 메시지가 현재 분기에 없습니다",
        "No prompt to resend before this answer": "이 답변 전에 다시 보낼 프롬프트가 없습니다",
        "Nothing to copy yet.": "복사할 내용이 없습니다.",
        "No entries in session": "세션에 항목이 없습니다",
        "Re-answer cancelled": "다시 답변하기를 취소했습니다",
        "Branch summarization cancelled": "분기 요약을 취소했습니다",
        "Navigation cancelled": "이동을 취소했습니다",
        "Navigated to selected point": "선택한 지점으로 이동했습니다",
      }),
    },
  },
  {
    kind: "toast", role: "omp.toast.status", when: node => {
      const props = node.props();
      return "action" in props && props.action === "undo";
    },
    fields: {
      label: exact({ Undo: "실행 취소" }),
      text: alternatives(exact({ "Rewound to selected point in a new session": "새 세션에서 선택한 지점으로 되돌렸습니다" }),
        phrase(/^Rewound (\d+) turns? in a new session$/u, "새 세션에서 $1턴을 되돌렸습니다"),
      ),
    },
  },
  { kind: "row", role: "omp.recap", fields: { title: exact({ "Recap while you were away": "자리를 비운 동안의 요약" }) } },
  { kind: "text", role: "omp.tool.elided", fields: { spans: phrase(/^(\d+) tool calls? elided — no result on this branch$/u, "도구 호출 $1개 생략 — 이 분기에 결과가 없습니다") } },
  { kind: "checklist", role: "omp.notice.todo", fields: { note: phrase(/^reminder (\d+\/\d+)$/u, "알림 $1") } },
  {
    kind: "text", within: "omp.notice.ttsr", withinKey: "head", fields: { spans: alternatives(
      exact({ "Rule applied: ": "적용한 규칙: " }), phrase(/^(\d+) rules applied: $/u, "규칙 $1개 적용: "),
    ) },
  },
  { kind: "text", role: "omp.figure.pending", fields: { spans: exact({ "Drawing SVG…": "SVG 그리는 중…" }) } },
  { kind: "text", within: "omp.mcp.auth-link", fields: { spans: exact({ "Open authorization URL:": "인증 URL 열기" }), title: exact({ "Copy URL": "URL 복사" }) } },
  { kind: "text", within: "omp.advisor.head", when: node => node.props().role === undefined, fields: { spans: advisorLabels } },
  { kind: "icon", within: "omp.advisor.note", fields: { aria: advisorLabels } },
  { kind: "card", role: /^omp\.user(?:\.synthetic)?$/u, fields: { actions: turnActions, head: phrase(/^(.+ · [^\n]+ · )(\d+) lines?$/u, "$1$2줄") } },
  {
    kind: "icon", role: "omp.user.tool", key: "copy", fields: {
      title: exact({ "Copy message": "메시지 복사" }), aria: exact({ "Copy message": "메시지 복사" }),
    },
  },
  {
    kind: "icon", role: "omp.user.tool", key: "edit", fields: {
      title: exact({ "Edit & resend: rewind to before this message and put it in the composer": "편집 후 다시 보내기: 이 메시지 이전으로 되돌리고 입력창에 메시지를 넣습니다" }),
      aria: exact({ "Edit & resend": "편집 후 다시 보내기" }),
    },
  },
  {
    kind: "badge", within: "omp.user.badges", when: node => node.props().role === undefined, fields: {
      text: exact({ steered: "전달됨" }),
      title: exact({ "Delivered into the response that was streaming": "생성 중인 응답에 이 메시지를 전달했습니다" }),
    },
  },
  { kind: "col", role: "omp.assistant", fields: { actions: turnActions } },
  { kind: "badge", role: "omp.assistant.rewound-tag", fields: { text: exact({ "↺ rewound": "↺ 되돌림" }) } },
  { kind: "row", role: "omp.turn.usage", fields: { title: phrase(/^This turn: (.+)$/u, "이번 턴: $1") } },
  { kind: "text", key: "text", within: "omp.turn.usage", fields: { text: phrase(/^(.+) this turn$/u, "이번 턴 $1") } },
  { kind: "icon", role: "omp.turn.copy", fields: { title: exact({ "Copy answer": "답변 복사" }), aria: exact({ "Copy answer": "답변 복사" }) } },
  { kind: "row", key: "head", within: "omp.thinking.live", fields: { title: tokenCount } },
  { kind: "text", within: "omp.thinking.live", withinKey: "head", fields: { spans: exact({ "Thinking…": "추론 중…" }) } },
  { kind: "text", key: "head", within: "omp.thinking", fields: { spans: thought, title: tokenCount } },
  { kind: "section", role: "omp.assistant.recovered", fields: { head: phrase(/^↻ Recovered after (\d+) retr(?:y|ies)$/u, "↻ $1회 다시 시도 후 복구") } },
  { kind: "text", role: "omp.assistant.abort", fields: { spans: alternatives(
    exact({ "Operation aborted": "작업이 중단되었습니다" }),
    phrase(/^Aborted after (\d+) retry attempts?$/u, "$1회 다시 시도한 뒤 중단되었습니다"),
  ) } },
  { kind: "text", within: "omp.error", withinKey: "head", fields: { spans: exact({ "Request failed": "요청 실패" }) } },
  {
    kind: "row", role: "omp.error.action", within: "omp.error", fields: { title: exact({
      "Retry the failed turn": "실패한 턴을 다시 시도합니다", "Copy the error message": "오류 메시지 복사", "Pick another model for this session": "이 세션에서 사용할 다른 모델 선택",
    }) },
  },
  { kind: "text", within: "omp.error.action", fields: { text: retryLabels } },
  { kind: "text", within: "omp.marker.cache-miss", fields: { spans: phrase(/^Cache miss · ([\w.,]+) tokens$/u, "캐시 미스 · 토큰 $1개") } },
  { kind: "text", within: "omp.marker.served-model", fields: { spans: phrase(/^Served (.+) · requested (.+) · via (.+)$/u, "응답 모델 $1 · 요청 모델 $2 · 제공업체 $3") } },
  { kind: "section", role: "omp.compaction", fields: { head: entries(fieldsOf({ t: compactionHeading })) } },
  {
    kind: "text", role: "omp.compaction.caption", fields: { spans: alternatives(
      exact({ "Summary of the earlier conversation": "이전 대화 요약" }),
      phrase(/^Summary · (\d+) snapcompact frames? attached$/u, "요약 · snapcompact 프레임 $1개 첨부"),
    ) },
  },
  { kind: "section", role: "omp.handoff", fields: { head: exact({ "Handed off": "인계 완료" }) } },
  { kind: "section", role: "omp.branch", fields: { head: exact({ "Branch summarized": "분기 요약 완료" }) } },
  { kind: "md", within: "omp.handoff", when: directlyWithin("omp.handoff"), fields: {
    text: phrase(/^\*\*Handoff context\*\*\n\n([\s\S]*)$/u, "**인계 컨텍스트**\n\n$1"),
  } },
  { kind: "md", within: "omp.branch", when: directlyWithin("omp.branch"), fields: {
    text: phrase(/^\*\*Branch summary\*\*\n\n([\s\S]*)$/u, "**분기 요약**\n\n$1"),
  } },
];

export const conversationRules: readonly DisplayRule[] = [
  ...welcomeRules,
  ...composerRules,
  ...approvalAndAskRules,
  ...statusRules,
  ...dockAndFleetRules,
  ...transcriptRules,
];
