import type { UiNode } from "@oh-my-pi/pi-tui/node";
import { alternatives, exact, mapChanged, phrase, type DisplayRule, type Translate } from "./display";

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function props(node: UiNode | undefined): Readonly<Record<string, unknown>> | undefined {
  return node?.props() as Readonly<Record<string, unknown>> | undefined;
}

function term(node: UiNode | undefined): Record<string, unknown> | undefined {
  return object(props(node)?.term);
}

function toolTerm(path: readonly UiNode[], role: string): Record<string, unknown> | undefined {
  return term(path.findLast(node => props(node)?.role === role));
}

function span(value: unknown, index: number): Record<string, unknown> | undefined {
  return Array.isArray(value) ? object(value[index]) : undefined;
}

// Adjacent subject spans may contain the very same words as the labels.
function atSpans(...entries: readonly (readonly [number, Translate])[]): Translate {
  return value => {
    if (!Array.isArray(value)) return value;
    let next: unknown[] | undefined;
    for (const [index, translate] of entries) {
      const original = value[index];
      if (original === undefined) continue;
      const run = [original];
      const changed = translate(run);
      if (Array.isArray(changed) && changed !== run) (next ??= value.slice())[index] = changed[0];
    }
    return next ?? value;
  };
}

function mapItems(translate: Translate): Translate {
  return value => Array.isArray(value) ? mapChanged<unknown>(value, translate) : value;
}

function badges(entries: Readonly<Record<string, string>>): Translate {
  const translate = exact(entries);
  return mapItems(value => {
    const badge = object(value);
    if (!badge || typeof badge.text !== "string") return value;
    const text = translate(badge.text);
    return text === badge.text ? value : { ...badge, text };
  });
}

function keyLabels(entries: Readonly<Record<string, string>>, metricName = false): Translate {
  const translate = exact(entries);
  return mapItems(value => {
    const item = object(value);
    if (!item || (metricName && span(item.v, 0)?.s === "accent num")) return value;
    const k = translate(item.k);
    return k === item.k ? value : { ...item, k };
  });
}

const ask = "omp.tool.ask";
const memory = /^omp\.tool\.(?:retain|recall|reflect)$/u;
const goal = "omp.tool.goal";
const debug = "omp.tool.debug";
const github = "omp.tool.github";
const gitlab = "omp.tool.gitlab";
const forge = /^omp\.tool\.(?:github|gitlab)$/u;
const resolve = /^omp\.tool\.(?:resolve|reject)$/u;
const submit = "omp.tool.yield";
const vibe = /^omp\.tool\.vibe_(?:spawn|send|wait|kill|list)$/u;
const todo = "omp.tool.todo";
const task = "omp.tool.task";
const wait = "omp.tool.wait";

const memoryTitle = exact({ Retain: "기억 저장", Recall: "기억 검색", Reflect: "기억 분석" });
const memoryRetained = alternatives(
  phrase(/^(\d+) memor(?:y|ies) stored$/u, "기억 $1개 저장"),
  phrase(/^(\d+) memor(?:y|ies) queued$/u, "기억 $1개 저장 대기"),
);
const memoryFound = alternatives(exact({ "no matches": "일치하는 기억 없음" }), phrase(/^(\d+) found$/u, "$1개 찾음"));

const goalActions = exact({ set: "설정", check: "확인", complete: "완료", pause: "일시 중지", resume: "재개", drop: "포기" });
const goalStates = exact({ active: "진행 중", complete: "완료", paused: "일시 중지", "budget-limited": "예산 한도 도달", dropped: "포기", "no active goal": "진행 중인 목표 없음" });
const tokenCount = "(\\d+(?:\\.\\d+)?[KM]?)";
const goalDuration = "(\\d+s|\\d+m\\d+s|\\d+h\\d+m)";
const goalUsage = alternatives(
  phrase(new RegExp(`^${tokenCount} / ${tokenCount} tokens \\(${tokenCount} left\\) · ${goalDuration} elapsed$`, "u"), "$1 / $2 토큰 (남은 토큰 $3) · $4 경과"),
  phrase(new RegExp(`^${tokenCount} / ${tokenCount} tokens \\(${tokenCount} left\\)$`, "u"), "$1 / $2 토큰 (남은 토큰 $3)"),
  phrase(new RegExp(`^${tokenCount} tokens · ${goalDuration} elapsed$`, "u"), "$1 토큰 · $2 경과"),
  phrase(new RegExp(`^${tokenCount} tokens$`, "u"), "$1 토큰"),
);

const debugActions = exact({
  request: "요청", debug: "디버그", launch: "실행", attach: "연결", continue: "계속", pause: "일시 중지",
  "set breakpoint": "중단점 설정", "remove breakpoint": "중단점 제거",
  "set instruction breakpoint": "명령어 중단점 설정", "remove instruction breakpoint": "명령어 중단점 제거",
  "data breakpoint info": "데이터 중단점 정보", "set data breakpoint": "데이터 중단점 설정", "remove data breakpoint": "데이터 중단점 제거",
  "step over": "한 단계씩 실행", "step in": "함수 안으로", "step out": "함수 밖으로", evaluate: "식 평가",
  "stack trace": "스택 추적", threads: "스레드", scopes: "스코프", variables: "변수", disassemble: "디스어셈블",
  "read memory": "메모리 읽기", "write memory": "메모리 쓰기", modules: "모듈", "loaded sources": "로드된 소스",
  "custom request": "사용자 지정 요청", output: "출력", terminate: "종료", sessions: "세션",
});

const githubTitle = exact({
  "GitHub Repo": "GitHub 저장소", "GitHub Issue": "GitHub 이슈", "GitHub File Read": "GitHub 파일 읽기",
  "GitHub PR Create": "GitHub PR 만들기", "GitHub PR Push": "GitHub PR 푸시", "GitHub PR Diff": "GitHub PR 변경 내용",
  "GitHub PR Checkout": "GitHub PR 체크아웃", "GitHub Search Issues": "GitHub 이슈 검색", "GitHub Search PRs": "GitHub PR 검색",
  "GitHub Search Code": "GitHub 코드 검색", "GitHub Search Commits": "GitHub 커밋 검색", "GitHub Search Repos": "GitHub 저장소 검색",
  "GitHub Run Watch": "GitHub 실행 모니터링",
});
const gitlabTitle = exact({
  "GitLab Project": "GitLab 프로젝트", "GitLab File": "GitLab 파일", "GitLab Issue": "GitLab 이슈",
  "GitLab MR Create": "GitLab MR 만들기", "GitLab MR Update": "GitLab MR 수정", "GitLab MR Checkout": "GitLab MR 체크아웃",
  "GitLab MR Push": "GitLab MR 푸시", "GitLab MR Discussions": "GitLab MR 토론", "GitLab MR Note": "GitLab MR 댓글",
  "GitLab MR Resolve": "GitLab MR 토론 해결", "GitLab MR Search": "GitLab MR 검색", "GitLab Issue Search": "GitLab 이슈 검색",
  "GitLab Code Search": "GitLab 코드 검색", "GitLab Commit Search": "GitLab 커밋 검색", "GitLab Project Search": "GitLab 프로젝트 검색",
  "GitLab Pipelines": "GitLab 파이프라인 목록", "GitLab Pipeline": "GitLab 파이프라인", "GitLab Pipeline Watch": "GitLab 파이프라인 모니터링",
  "GitLab Job Log": "GitLab 작업 로그", "GitLab Job Retry": "GitLab 작업 재시도", "GitLab CI Lint": "GitLab CI 검사",
});
const githubSteps = {
  success: "성공", failure: "실패", neutral: "중립", skipped: "건너뜀", cancelled: "취소", "timed out": "시간 초과",
  "action required": "조치 필요", "startup failure": "시작 실패", stale: "만료", queued: "대기 중", pending: "대기 중",
  waiting: "대기 중", requested: "요청됨", "in progress": "진행 중", completed: "완료",
};
const githubStepStatus = exact(githubSteps);
const githubJobStatus = alternatives(...Object.entries(githubSteps).flatMap(([status, label]) => [
  phrase(new RegExp(`^(\\d+/\\d+ #\\d+ [\\s\\S]*) · ${status}$`, "u"), `$1 · ${label}`),
  phrase(new RegExp(`^(#\\d+ [\\s\\S]*) · ${status} · (\\d+/\\d+)$`, "u"), `$1 · ${label} · $2`),
]));
const gitlabPipelineStates = {
  created: "생성됨", waiting_for_resource: "리소스 대기 중", preparing: "준비 중", pending: "대기 중", running: "실행 중",
  success: "성공", failed: "실패", canceled: "취소", skipped: "건너뜀", manual: "수동", scheduled: "예약됨", unknown: "알 수 없음",
};
const gitlabPipelineStatus = alternatives(exact({ ...gitlabPipelineStates, pipeline: "파이프라인" }),
  ...Object.entries(gitlabPipelineStates).map(([status, label]) => phrase(new RegExp(`^([\\s\\S]*) · ${status}$`, "u"), `$1 · ${label}`)),
);
const logUnavailable = alternatives(
  exact({ "log tail unavailable": "로그 마지막 부분을 불러올 수 없습니다" }),
  phrase(/^log tail unavailable: ([\s\S]+)$/u, "로그 마지막 부분을 불러올 수 없습니다 ($1)"),
);
const openThread = exact({ "Open its thread": "스레드 열기" });

const resolution = atSpans(
  [0, exact({ Resolve: "처리", "Failed:": "실패:", "Accept:": "승인:", "Discard:": "폐기:" })],
);
const resolutionCall = atSpans(
  [2, exact({ apply: "적용", discard: "폐기" })],
  [4, exact({ "proposed → resolved": "제안 → 적용", "proposed → rejected": "제안 → 폐기" })],
);

const vibeActions = alternatives(
  exact({ spawn: "시작", "send →": "보내기 →", wait: "대기", list: "목록", sessions: "세션", "wait — watching the wall": "대기 — 세션 모니터링" }),
  phrase(/^spawn ([\s\S]+)$/u, "$1 시작"),
  phrase(/^send → ([\s\S]+)$/u, "보내기 → $1"),
  phrase(/^kill ([\s\S]+)$/u, "$1 종료"),
  phrase(/^sessions \((\d+)\)$/u, "세션 ($1)"),
);
const vibeCount = alternatives(
  exact({ " · timed out": " · 시간 초과" }),
  phrase(/^ · (\d+) on air$/u, " · 실행 중 $1개"),
  phrase(/^ · (\d+) settled$/u, " · 종료 $1개"),
  phrase(/^ · (\d+) killed hidden$/u, " · 종료 후 숨김 $1개"),
);
const vibeScreenStates = exact({
  " completed": " 완료", " failed": " 실패", " cancelled": " 취소", " running": " 실행 중",
  " starting": " 시작 중", " idle": " 대기 중", " dead": " 종료",
});

const todoActions: Readonly<Record<string, string>> = {
  init: "초기화", start: "시작", done: "완료", rm: "삭제", drop: "중단", append: "추가", view: "보기", update: "업데이트",
};
const todoOpWord = new RegExp(`^(${Object.keys(todoActions).join("|")})(?= |$)`, "u");
function todoOperation(value: string): string {
  return value.replace(todoOpWord, (_match, action: string) => todoActions[action]!);
}
function todoTargetSource(node: UiNode): readonly string[] | undefined {
  const source = term(node);
  const ops = source?.ops;
  const target = props(node)?.target;
  if (source?.compact !== undefined || !Array.isArray(ops) || !ops.every(op => typeof op === "string") || ops.join(", ") !== target) return undefined;
  const args = object(source?.args);
  const requested = Array.isArray(args?.ops) ? args.ops : [args];
  if (requested.some(input => {
    const action = object(input)?.op;
    return typeof action === "string" && !Object.hasOwn(todoActions, action);
  })) return undefined;
  return ops;
}

function taskFacts(path: readonly UiNode[]): Record<string, unknown> | undefined {
  return object(toolTerm(path, task)?.task);
}
const taskTallyPart = alternatives(
  phrase(/^(\d+) succeeded$/u, "성공 $1개"),
  phrase(/^(\d+) failed$/u, "실패 $1개"),
  phrase(/^(\d+) aborted$/u, "중단 $1개"),
  phrase(/^([\d.,]+[kKmMbB]?) req$/u, "요청 $1회"),
);
function taskTally(source: unknown): unknown {
  if (typeof source !== "string") return source;
  return source.split(" · ").map(part => taskTallyPart(part)).join(" · ");
}

const waitDetail = alternatives(
  exact({ "interrupted by message": "메시지로 대기 중단" }),
  phrase(/^ (\d+) done$/u, " 완료 $1개"),
  phrase(/^ (\d+) failed$/u, " 실패 $1개"),
  phrase(/^ (\d+) cancelled$/u, " 취소 $1개"),
);
const waitHead = atSpans(
  [0, alternatives(
    exact({ Wait: "대기" }),
    phrase(/^(\d+) running agents? — no jobs$/u, "실행 중인 에이전트 $1개 — 작업 없음"),
    phrase(/^(\d+) jobs? settled$/u, "작업 $1개 종료"),
    phrase(/^waiting on (\d+) jobs?$/u, "작업 $1개 대기 중"),
    phrase(/^waiting on (\d+) of (\d+) jobs?$/u, "작업 $2개 중 $1개 대기 중"),
  )],
  ...[1, 2, 3].map(index => [index, waitDetail] as const),
);

export const agentToolRules: readonly DisplayRule[] = [
  // ui/tools/ask.tsx. Questions and replies occupy distinct fields and rows.
  { kind: "tool", role: ask, fields: { title: exact({ Ask: "질문" }), meta: mapItems(alternatives(
    phrase(/^(\d+) cards?$/u, "카드 $1개"), phrase(/^(\d+) fields?$/u, "입력란 $1개"), phrase(/^(\d+) questions?$/u, "질문 $1개"),
  )) } },
  { kind: "text", within: ask, when: (node, path) => props(node)?.wrap === undefined && toolTerm(path, ask)?.look === "ask", fields: { spans: exact({ "Waiting for your answer…": "응답을 기다리는 중…" }) } },
  { kind: "text", role: "omp.tool.answer.off", within: ask, fields: { spans: exact({ "(no answer)": "(응답 없음)" }) } },
  { kind: "text", role: "omp.tool.notice", within: ask, fields: { spans: exact({ "auto-selected after timeout — not a user choice": "시간 초과로 자동 선택했습니다. 사용자가 선택한 응답은 아닙니다." }) } },

  // ui/tools/memory.tsx. Recall puts its outcome after the optional query.
  { kind: "tool", role: memory, fields: { title: atSpans([0, memoryTitle]) } },
  { kind: "tool", role: "omp.tool.retain", fields: { title: atSpans([2, memoryRetained]) } },
  { kind: "tool", role: "omp.tool.recall", when: node => term(node)?.result === true && term(node)?.outcome !== undefined && term(node)?.query === undefined, fields: { title: atSpans([2, memoryFound]) } },
  { kind: "tool", role: "omp.tool.recall", when: node => term(node)?.result === true && term(node)?.outcome !== undefined && term(node)?.query !== undefined, fields: { title: atSpans([4, memoryFound]) } },

  // ui/tools/autoresearch.tsx. Tool identifiers, metric names, units and output are data.
  { kind: "tool", role: "omp.tool.log_experiment", when: node => object(term(node)?.args)?.status !== undefined, fields: { title: atSpans([2, exact({ keep: "채택", discard: "폐기", crash: "비정상 종료" })]) } },
  { kind: "badge", within: "omp.tool.log_experiment", fields: { text: exact({ KEEP: "채택", DISCARD: "폐기", CRASH: "비정상 종료" }) } },
  { kind: "kv", within: "omp.tool.log_experiment", fields: { items: keyLabels({ baseline: "기준값", confidence: "신뢰도", deviations: "범위 이탈" }, true) } },
  { kind: "spinner", within: "omp.tool.run_experiment", fields: { label: phrase(/^Running (.*)…$/u, "실행 중 $1…") } },
  { kind: "badge", within: "omp.tool.run_experiment", fields: { text: exact({ TIMEOUT: "시간 초과", CRASH: "비정상 종료", PASS: "통과", FAIL: "실패" }) } },
  { kind: "text", within: "omp.tool.run_experiment", when: node => span(props(node)?.spans, 1)?.s === "path", fields: { spans: atSpans([0, exact({ "Full output: ": "전체 출력: " })]) } },
  { kind: "text", within: "omp.tool.run_experiment", when: node => span(props(node)?.spans, 0)?.s === "error", fields: { spans: phrase(/^exit=(-?\d+)( ?(?:[\d.]+s)?)$/u, "종료 코드 $1$2") } },

  // ui/tools/goal.tsx and debug.tsx.
  { kind: "tool", role: goal, fields: { title: atSpans([0, exact({ Goal: "목표" })], [2, goalActions], [4, alternatives(goalStates, phrase(/^budget (\d+(?:\.\d+)?[KM]?)$/u, "예산 $1"))], [6, phrase(/^budget (\d+(?:\.\d+)?[KM]?)$/u, "예산 $1")]) } },
  { kind: "text", within: goal, when: node => span(props(node)?.spans, 0)?.s === "dim", fields: { spans: goalUsage } },
  { kind: "section", key: "report", within: goal, fields: { head: exact({ Report: "보고서" }) } },
  { kind: "tool", role: debug, fields: { title: atSpans([0, exact({ Debug: "디버그" })], [2, debugActions]) } },
  { kind: "kv", within: debug, fields: { items: keyLabels({ Session: "세션", Adapter: "어댑터", Status: "상태", CWD: "작업 디렉터리", Program: "프로그램", "Stop reason": "중단 이유", Frame: "프레임", "Instruction pointer": "명령어 포인터", Location: "위치", "Exit code": "종료 코드" }) } },
  { kind: "text", within: debug, when: (_node, path) => toolTerm(path, debug)?.output === "", fields: { spans: exact({ "No output": "출력 없음" }) } },

  // ui/tools/github.tsx and gitlab.tsx. Forge output, names and log tails are separate from chrome.
  { kind: "tool", role: github, fields: { title: atSpans([0, githubTitle]) } },
  { kind: "tool", role: gitlab, fields: { title: atSpans([0, gitlabTitle]) } },
  { kind: "tool", role: github, when: node => term(node)?.watch === true && !object(term(node)?.args)?.branch && !object(term(node)?.args)?.run, fields: { title: atSpans([2, exact({ "current HEAD": "현재 HEAD" })]) } },
  { kind: "tool", role: gitlab, when: node => term(node)?.watch === true && !object(term(node)?.args)?.ref && !object(term(node)?.args)?.pipeline && !(typeof object(term(node)?.args)?.mr === "string" && object(term(node)?.args)?.mr), fields: { title: atSpans([2, exact({ "current branch": "현재 브랜치" })]) } },
  { kind: "tool", role: github, when: node => Array.isArray(term(node)?.runs), fields: { title: atSpans([2, alternatives(
    phrase(/^watching run #(\d+|\?) on ([\s\S]*)$/u, "$2 실행 #$1 모니터링 중"),
    phrase(/^watching ([\da-f]{0,12}) on ([\s\S]*)$/iu, "$2의 $1 모니터링 중"),
  )]) } },
  { kind: "tool", role: gitlab, when: node => Array.isArray(term(node)?.runs), fields: { title: atSpans([2, alternatives(
    phrase(/^pipeline #(\d+) on ([\s\S]*) \(([\da-f]{1,12})\)$/iu, "$2 파이프라인 #$1 ($3)"),
    phrase(/^pipeline on ([\s\S]*) \(([\da-f]{1,12})\)$/iu, "$1 파이프라인 ($2)"),
    phrase(/^pipeline #(\d+) on ([\s\S]*)$/u, "$2 파이프라인 #$1"),
    phrase(/^pipeline on ([\s\S]*)$/u, "$1 파이프라인"),
  )]) } },
  { kind: "text", within: github, when: (_node, path) => toolTerm(path, github)?.watch === true, fields: { spans: exact({ "waiting for workflow data...": "워크플로 데이터 대기 중..." }) } },
  { kind: "text", within: gitlab, when: (_node, path) => toolTerm(path, gitlab)?.watch === true, fields: { spans: exact({ "waiting for pipeline data...": "파이프라인 데이터 대기 중..." }) } },
  { kind: "text", within: forge, when: (_node, path) => [github, gitlab].some(role => toolTerm(path, role)?.empty === "no output"), fields: { spans: exact({ "no output": "출력 없음" }) } },
  { kind: "text", role: "omp.tool.error", within: forge, when: (_node, path) => [github, gitlab].some(role => toolTerm(path, role)?.empty === "request failed"), fields: { spans: exact({ "request failed": "요청에 실패했습니다." }) } },
  { kind: "item", key: /^step:\d+$/u, within: github, fields: { value: atSpans([0, githubStepStatus]) } },
  { kind: "section", key: /^job:\d+$/u, within: github, when: node => span(props(node)?.head, 1)?.t === "  ", fields: { head: atSpans([2, githubJobStatus]) } },
  { kind: "section", key: "failed", within: github, fields: { head: exact({ "failed logs": "실패한 작업 로그" }) } },
  { kind: "text", key: /^note:\d+$/u, within: github, withinKey: "failed", fields: { spans: logUnavailable } },
  { kind: "section", within: gitlab, when: node => span(props(node)?.head, 0)?.s === "accent strong", fields: { head: atSpans([0, gitlabPipelineStatus]) } },
  { kind: "text", within: gitlab, when: (_node, path) => span(props(path.at(-2))?.head, 0)?.s === "accent strong", fields: { spans: exact({ "waiting for pipeline jobs...": "파이프라인 작업 대기 중...", "no jobs reported.": "보고된 작업이 없습니다." }) } },
  { kind: "section", within: gitlab, when: node => span(props(node)?.head, 0)?.s === "error strong", fields: { head: exact({ "failed logs": "실패한 작업 로그" }) } },
  { kind: "text", within: gitlab, withinKey: /^log:\d+$/u, when: node => {
    const spans = props(node)?.spans;
    return Array.isArray(spans) && spans.length === 1;
  }, fields: { spans: logUnavailable } },

  // ui/tools/think.tsx, propose.tsx, resolve.tsx and yield.tsx.
  { kind: "tool", role: "omp.tool.think", fields: { title: exact({ Think: "생각" }) } },
  { kind: "tool", role: "omp.tool.propose", fields: { title: atSpans([0, exact({ Propose: "제안" })]) } },
  { kind: "tool", role: "omp.tool.report_issue", fields: { title: atSpans([0, exact({ "Report Tool Issue": "도구 문제 신고" })]) } },
  { kind: "tool", role: resolve, when: node => span(props(node)?.title, 0)?.t === "Resolve", fields: { title: resolutionCall } },
  { kind: "tool", role: resolve, fields: { title: resolution } },
  { kind: "tool", role: submit, fields: { title: exact({ "Submit Result": "결과 제출" }), badges: badges({ "schema overridden": "스키마 재정의" }), meta: mapItems(alternatives(phrase(/^(\d+) items?$/u, "항목 $1개"), phrase(/^(\d+) fields?$/u, "필드 $1개"))) } },
  { kind: "tool", role: submit, when: node => term(node)?.compact === undefined && typeof object(term(node)?.args)?.key === "number", fields: { target: phrase(/^item (\d+)$/u, "항목 $1") } },
  { kind: "text", within: submit, when: node => span(props(node)?.spans, 0)?.s === "dim", fields: { spans: exact({ "Takes the last message as this section": "마지막 메시지를 이 섹션에 사용합니다.", "Ends with the sections submitted earlier, or the last message": "이미 제출한 섹션이나 마지막 메시지로 마무리합니다." }) } },
  { kind: "text", within: submit, when: node => props(node)?.role === undefined, fields: { spans: exact({ "(empty)": "(비어 있음)" }) } },

  // ui/tools/vibe.tsx. The CLI, session and model names use separate slots or preserved captures.
  { kind: "tool", role: vibe, fields: { title: atSpans([2, vibeActions]) } },
  { kind: "tool", role: /^omp\.tool\.vibe_(?:wait|list)$/u, fields: { title: atSpans([3, vibeCount], [4, vibeCount], [5, vibeCount], [6, vibeCount]) } },
  { kind: "tool", role: "omp.tool.vibe_wait", when: node => {
    const sessions = object(term(node)?.args)?.sessions;
    return Array.isArray(sessions) && sessions.length > 0;
  }, fields: { title: atSpans([2, phrase(/^wait on ([\s\S]+)$/u, "$1 대기")]) } },
  { kind: "tool", role: "omp.tool.vibe_wait", when: node => {
    const sessions = object(term(node)?.args)?.sessions;
    return !Array.isArray(sessions) || sessions.length === 0;
  }, fields: { title: atSpans([2, exact({ "wait on running sessions": "실행 중인 세션 대기" })]) } },
  { kind: "tool", role: "omp.tool.vibe_kill", fields: { title: atSpans([4, exact({ "in-flight turn cancelled": "진행 중인 턴을 취소했습니다." })]) } },
  { kind: "tool", role: /^omp\.tool\.vibe_(?:wait|list)$/u, when: node => /^ · \d+ killed hidden$/u.test(String(span(props(node)?.title, 5)?.t ?? "")), fields: { title: atSpans([4, exact({ "no live sessions": "활성 세션 없음" })]) } },
  { kind: "spinner", within: /^omp\.tool\.vibe_(?:spawn|send)$/u, fields: { label: exact({ "booting CLI…": "CLI 시작 중…", "delivering…": "전송 중…" }) } },
  { kind: "text", within: /^omp\.tool\.vibe_(?:spawn|send)$/u, when: node => {
    const style = span(props(node)?.spans, 0)?.s;
    return props(node)?.role === undefined && (style === "success" || style === "warning");
  }, fields: { spans: alternatives(
    exact({ "turn started": "턴 시작", "steered into the running turn": "진행 중인 턴에 메시지를 전달했습니다.", "mid-turn — queued as the next turn": "턴이 진행 중입니다. 다음 턴에 메시지를 전달합니다." }),
    phrase(/^turn started \(job ([^)]+)\)$/u, "턴 시작 (작업 $1)"),
  ) } },
  { kind: "card", role: "omp.vibe.screen", within: vibe, fields: { head: atSpans([1, vibeScreenStates]) } },
  { kind: "text", within: "omp.vibe.screen", when: node => term(node)?.part === "settled", fields: { spans: exact({ "turn completed — result delivered": "턴 완료 · 결과 전달", "turn failed — result delivered": "턴 실패 · 결과 전달", "turn cancelled — result delivered": "턴 취소 · 결과 전달" }) } },

  // ui/tools/todo.tsx and task.tsx. Only call verbs, structural counts and badges are display text.
  { kind: "tool", role: todo, fields: { title: exact({ Todo: "할 일" }) } },
  { kind: "tool", role: todo, when: node => {
    const ops = todoTargetSource(node);
    return !!ops && (ops.length === 1 || ops.some(op => op.includes(", ")));
  }, fields: { target: value => typeof value === "string" ? todoOperation(value) : value } },
  { kind: "tool", role: todo, when: node => {
    const ops = todoTargetSource(node);
    return !!ops && ops.length > 1 && !ops.some(op => op.includes(", "));
  }, fields: { target: value => typeof value === "string" ? value.split(", ").map(todoOperation).join(", ") : value } },
  { kind: "tool", role: task, fields: { title: exact({ Task: "작업 위임" }), badges: badges({ background: "백그라운드" }), meta: mapItems(taskTally) } },
  { kind: "tool", role: task, when: (node, path) => {
    const agent = object(taskFacts(path)?.args)?.agent;
    return term(node)?.compact === undefined && (typeof agent !== "string" || agent.trim() !== props(node)?.target);
  }, fields: { target: phrase(/^(\d+) agents?$/u, "에이전트 $1개") } },
  { kind: "agent", within: task, fields: { badges: badges({ background: "백그라운드", isolated: "격리", "merge failed": "병합 실패", warning: "경고", truncated: "잘림" }) } },
  { kind: "kv", within: task, fields: { items: keyLabels({ Patch: "패치", Branch: "브랜치" }) } },
  { kind: "text", role: "omp.tool.error", within: task, when: (_node, path) => {
    const facts = taskFacts(path);
    return facts?.isError === true && typeof facts.text === "string" && !facts.text.trim() && !Array.isArray(object(facts.details)?.results);
  }, fields: { spans: exact({ "Task failed": "작업에 실패했습니다." }) } },
  { kind: "text", within: task, when: (node, path) => {
    const facts = taskFacts(path);
    return props(path.at(-2))?.role === task && span(props(node)?.spans, 0)?.s === "dim" &&
      facts?.phase === "result" && typeof facts.text === "string" && !facts.text.trim() && Array.isArray(object(facts.details)?.results);
  }, fields: { spans: exact({ "No results": "결과 없음" }) } },
  { kind: "button", key: "view", within: task, withinKey: "omp.agent.acts", fields: { text: exact({ View: "보기" }) } },
  { kind: "button", key: "stop", within: task, withinKey: "omp.agent.acts", fields: { text: exact({ "Stop turn": "턴 중지" }) } },
  { kind: "button", key: "kill", within: task, withinKey: "omp.agent.acts", fields: { text: exact({ Kill: "종료" }) } },
  { kind: "button", key: "fold", within: task, withinKey: "omp.agent.acts", fields: { text: exact({ Fold: "접기" }) } },

  // ui/tools/wait.tsx and jobs/widget.tsx. Tile identity, status values and actions stay on the wire.
  { kind: "tool", role: wait, fields: { title: waitHead } },
  { kind: "text", role: "omp.wait.more", within: wait, fields: { spans: phrase(/^\+(\d+) more jobs? · (\/jobs)$/u, "작업 +$1개 · $2") } },
  { kind: "row", role: "omp.wait.agent", within: wait, fields: { title: openThread } },
  { kind: "badge", within: "omp.wait.agent", fields: { text: exact({ agent: "에이전트", "agent · no turn": "에이전트 · 턴 없음" }) } },
  { kind: "col", role: "omp.job.tile", within: wait, fields: { title: openThread } },
  { kind: "text", role: /^omp\.job\.tile\.(?:lead|stage)$/u, within: wait, when: node => span(props(node)?.spans, 0)?.s === "error", fields: { spans: atSpans([0, phrase(/^exit (-?\d+)$/u, "종료 코드 $1")]) } },
  { kind: "meter", role: "omp.job.tile.ring", within: wait, fields: { title: phrase(/^The agent's own completion estimate: (\d+%)$/u, "에이전트가 추정한 진행률 $1") } },
];
