import type { UiNode } from "@oh-my-pi/pi-tui/node";
import { alternatives, exact, phrase, type DisplayRule, type Translate } from "./display";

type Props = Readonly<Record<string, unknown>>;

function propsOf(value: unknown): Props | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Props : undefined;
}

function entries(translate: (value: unknown, index: number, length: number) => unknown): Translate {
  return value => {
    if (!Array.isArray(value)) return value;
    let next: unknown[] | undefined;
    for (let i = 0; i < value.length; i++) {
      const before: unknown = value[i];
      const after = translate(before, i, value.length);
      if (after !== before) (next ??= value.slice())[i] = after;
    }
    return next ?? value;
  };
}

function plain(translate: Translate): Translate {
  return value => typeof value === "string" ? translate(value) : value;
}

function field(value: unknown, name: string, translate: Translate): unknown {
  const props = propsOf(value);
  const before = props?.[name];
  if (!props || typeof before !== "string") return value;
  const after = translate(before);
  return after !== before ? { ...props, [name]: after } : value;
}

function compose(...translators: readonly Translate[]): Translate {
  return value => translators.reduce((current, translate) => translate(current), value);
}

function spans(style: string | RegExp | undefined, translate: Translate, position?: number): Translate {
  return entries((value, index) => {
    if (position !== undefined && index !== position) return value;
    const span = propsOf(value);
    if (!span || span.href !== undefined || span.fx !== undefined) return value;
    if (style instanceof RegExp ? typeof span.s !== "string" || !style.test(span.s) : span.s !== style) return value;
    return field(span, "t", translate);
  });
}

function badges(text: Translate, title?: Translate): Translate {
  return entries(value => {
    const next = field(value, "text", text);
    return title ? field(next, "title", title) : next;
  });
}

// `term` lives on the source node and is dropped by the native reconciler.
// A nested command card records its delegate in `inner` instead of `look`.
function sourceTerm(path: readonly UiNode[]): Props | undefined {
  for (let i = path.length - 1; i >= 0; i--) {
    const node = path[i]!;
    const props = node.props() as Props;
    if (node.kind === "tool" || props.role === "omp.tool.bash.command-tool") return propsOf(props.term);
  }
  return undefined;
}

function from(...looks: readonly string[]): NonNullable<DisplayRule["when"]> {
  return (_node, path) => {
    const term = sourceTerm(path);
    const look = term?.look === "tool-command" && term.mode === "view" ? term.inner : term?.look;
    return typeof look === "string" && term?.compact === undefined && looks.includes(look);
  };
}

const toolRoots = /^omp\.tool\./u;
const nestedHead = "omp.tool.bash.command-tool.head";
const matchCount = phrase(/^(\d+) match(?:es)?$/u, "일치 $1건");
const fileCount = phrase(/^(\d+) files?$/u, "파일 $1개");
const searchScope = phrase(/^in ([\s\S]+)$/u, "범위 $1");
const truncationBadge = badges(exact({ truncated: "잘림" }));
const runExit = phrase(/^exit (-?\d+)$/u, "종료 코드 $1");
const runState = compose(exact({
  Running: "실행 중", "In background": "백그라운드 실행 중", Done: "완료", Failed: "실패",
  Cancelled: "취소됨", "Timed out": "시간 초과",
}), runExit);
const toolNote = exact({ "timed out": "시간 초과", cancelled: "취소됨" });
const diagnosticCount = phrase(/^(\d+) diagnostics?$/u, "진단 $1건");
const replacementCount = phrase(/^(\d+) replacements?$/u, "치환 $1건");
const webCount = phrase(/^([\s\S]+) · (\d+) sources?$/u, "$1 · 출처 $2개");
const findHitCount = compose(
  phrase(/^(\d+) hits?$/u, "검색 결과 $1건"),
  phrase(/^(\d+) hits? · (\d+) files?$/u, "검색 결과 $1건 · 파일 $2개"),
);
const findWarnings = compose(
  phrase(/^(\d+\/\d+) requests failed$/u, "요청 $1건 실패"),
  phrase(/^timed out, (\d+\/\d+) passages verified$/u, "시간 초과 · 구간 $1개 확인"),
);
const lspLocationCount = compose(
  phrase(/^(\d+) definitions?$/u, "정의 $1개"),
  phrase(/^(\d+) type definitions?$/u, "타입 정의 $1개"),
  phrase(/^(\d+) implementations?$/u, "구현 $1개"),
  phrase(/^(\d+) references?$/u, "참조 $1개"),
);
const lspSeverityCount = compose(
  phrase(/^(\d+) errors?$/u, "오류 $1건"),
  phrase(/^(\d+) warnings?$/u, "경고 $1건"),
  phrase(/^(\d+) infos?$/u, "정보 $1건"),
  phrase(/^(\d+) hints?$/u, "힌트 $1건"),
);
const bashTitle = compose(exact({ Bash: "셸" }), phrase(/^Bash · ([\s\S]+)$/u, "셸 · $1"));
const grepTitle = exact({ Grep: "텍스트 검색" });
const globTitle = exact({ Glob: "파일 패턴 검색" });
const findTitle = exact({ Find: "관련 파일 검색" });
const lspTitle = exact({
  Lsp: "LSP", Diagnostics: "진단", Definition: "정의", References: "참조", Hover: "기호 정보",
  Symbols: "기호", Rename: "이름 변경", "Rename File": "파일 이름 변경", "Code Actions": "코드 작업",
  "Type Definition": "타입 정의", Implementation: "구현", Status: "상태", Reload: "다시 불러오기",
  Capabilities: "지원 기능", Request: "요청",
});
const webTitle = exact({ "Web search": "웹 검색" });
const readTitle = exact({ Read: "읽기" });
const astEditTitle = exact({ "AST Edit": "AST 편집" });
const editTitle = exact({ Edit: "편집", Create: "생성", Delete: "삭제" });
const writeTitle = exact({ Write: "쓰기" });

const artifactNotice = phrase(/^Full output was not saved completely \(artifact (open|write|flush|end) failed\)$/u,
  "전체 출력이 저장되지 않았습니다. 저장 작업 $1에 실패했습니다.");
const truncationLead = alternatives(
  phrase(/^Showing lines (\d+-\d+) and (\d+-\d+) of (\d+); (\S+) middle lines? \((\S+)\) elided$/u,
    "총 $3줄 중 $1줄과 $2줄을 표시합니다. 가운데 $4줄($5)을 생략했습니다."),
  phrase(/^Showing head and tail bytes of (\S+) lines?; (\S+) elided$/u,
    "총 $1줄의 앞뒤 일부를 표시합니다. $2을 생략했습니다."),
  phrase(/^Showing (\d+) of (\d+) lines; middle elided$/u,
    "총 $2줄 중 $1줄을 표시합니다. 가운데 부분을 생략했습니다."),
  phrase(/^Showing line (\d+) \(partial, (\S+) of (\S+)\) of (\d+)$/u,
    "총 $4줄 중 $1줄의 일부를 표시합니다($2/$3)."),
  phrase(/^Showing lines (\d+-\d+) of (\d+)$/u, "총 $2줄 중 $1줄을 표시합니다."),
  phrase(/^Showing (\d+) of (\d+) lines$/u, "총 $2줄 중 $1줄을 표시합니다."),
);

function outputNotice(value: unknown): unknown {
  if (typeof value !== "string") return value;
  if (!value.startsWith("Showing ")) return artifactNotice(value);
  const tail = /(?: \((\S+) limit\))?(?:\. Use (:\d+-) to continue)?(?:\. Read (local:\/\/[^\s]+\.log) (?:for full output|for full report \(([\s\S]+)\)|for a head\/tail sample of the output; (\S+) from its middle was not saved))?$/u.exec(value)!;
  const lead = value.slice(0, tail.index);
  const translated = truncationLead(lead);
  if (typeof translated !== "string" || translated === lead) return value;
  const [, limit, offset, url, report, middle] = tail;
  let text = `${translated}${limit ? ` (${limit} 한도)` : ""}`;
  if (offset) text += ` ${offset}로 이어서 확인합니다.`;
  if (url) {
    if (report) text += ` ${url}에서 전체 보고서(${report})를 확인합니다.`;
    else if (middle) text += ` ${url}에서 출력의 앞뒤 일부를 확인합니다. 가운데 ${middle}은 저장되지 않았습니다.`;
    else text += ` ${url}에서 전체 출력을 확인합니다.`;
  }
  return text;
}

function webUsageTitle(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const line = value.lastIndexOf("\n");
  if (line === -1) return value;
  const usage = value.slice(line + 1);
  if (!/^(?:in \d+|out \d+|total \d+|search \d+)(?: · (?:in \d+|out \d+|total \d+|search \d+))*$/u.test(usage)) return value;
  const translated = usage.replace(/(^| · )(in|out|total|search) (\d+)/gu, (_match, boundary: string, kind: string, count: string) => {
    if (kind === "search") return `${boundary}검색 ${count}회`;
    const label = kind === "in" ? "입력" : kind === "out" ? "출력" : "합계";
    return `${boundary}${label} ${count}`;
  });
  return `${value.slice(0, line + 1)}${translated}`;
}

const grepFoot = compose(
  phrase(/^(\d+) more files?$/u, "파일 $1개 더 있음"),
  phrase(/^(\d+) more files? · ([\s\S]+)$/u, "파일 $1개 더 있음 · $2"),
  phrase(/^(파일 \d+개 더 있음 · )?skipped missing: ([\s\S]+)$/u, "$1찾을 수 없어 건너뜀: $2"),
  phrase(/^(파일 \d+개 더 있음 · )?binary matches: (\d+) files?(?:( · )([\s\S]+))?$/u, "$1바이너리 파일 $2개 일치$3$4"),
);
const globFoot = compose(
  phrase(/^truncated: ([\s\S]+)$/u, "잘림: $1"),
  phrase(/^(잘림: )limit (\d+) results((?:[, ·].*)?)$/u, "$1결과 $2개 한도$3"),
  phrase(/^(잘림: )line limit((?:[, ·].*)?)$/u, "$1줄 수 한도$2"),
  phrase(/^(잘림: )bytes limit((?:[, ·].*)?)$/u, "$1바이트 한도$2"),
  phrase(/^skipped missing: ([\s\S]+)$/u, "찾을 수 없어 건너뜀: $1"),
);
const findFoot = compose(
  phrase(/^(\d+) more hits$/u, "검색 결과 $1건 더 있음"),
  phrase(/^(\d+) more hits · keywords: ([\s\S]+)$/u, "검색 결과 $1건 더 있음 · 키워드: $2"),
  phrase(/^keywords: ([\s\S]+)$/u, "키워드: $1"),
);
const findFootTitle = compose(
  phrase(/^(\d+) files? read((?: · .*)?)$/u, "파일 $1개 읽음$2"),
  phrase(/^(.*?)([\d.]+[KM]?) tokens((?: · .*)?)$/u, "$1토큰 $2개$3"),
);

const astGrepHead = compose(
  spans("toolTitle strong", exact({ "AST Grep": "AST 검색" }), 0),
  spans("muted", compose(searchScope, matchCount, fileCount, phrase(/^searched (\d+)$/u, "$1개 검색"))),
  spans("warning", exact({ " limit reached": " 한도 도달" })),
);
const astGrepAdvice = compose(
  exact({
    "Query may be mis-scoped; narrow `path` before concluding absence": "검색 범위가 맞지 않을 수 있습니다. 결과가 없다고 판단하기 전에 `path`를 좁혀 확인합니다.",
    "limit reached; narrow path or use skip": "한도에 도달했습니다. path 범위를 좁히거나 skip을 사용합니다.",
  }),
  phrase(/^limit reached; narrow path or use (skip=\d+) for the next page$/u,
    "한도에 도달했습니다. path 범위를 좁히거나 $1로 다음 페이지를 확인합니다."),
);
const parseIssues = phrase(/^(\d+(?: \/ \d+)?) parse issues?$/u, "파싱 문제 $1건");
const astEditStats = compose(
  exact({ "limit reached; narrow path": "한도에 도달했습니다. path 범위를 좁힙니다." }),
  phrase(/^searched (\d+) files?( · limit reached; narrow path)?$/u, "파일 $1개 검색$2"),
  phrase(/^(파일 \d+개 검색) · limit reached; narrow path$/u, "$1 · 한도에 도달했습니다. path 범위를 좁힙니다."),
  // The rest may include a path containing the visual separator.
  searchScope,
);

const writeAction = exact({ Config: "설정", "Proc stdin": "프로세스 stdin", "Proc mode": "프로세스 mode", "Proc kill": "프로세스 kill" });
const receiptStatus = alternatives(exact({
  delivered: "전달됨", woken: "깨움", revived: "다시 시작됨", queued: "대기 중", failed: "실패",
}), phrase(/^(\d+) delivered$/u, "$1건 전달"), phrase(/^(\d+) failed$/u, "$1건 실패"));
const receiptLabel = spans(/^(?:muted|success|warning|error)$/u, alternatives(exact({ broadcast: "전체 전송" }), receiptStatus));
const configStatus = exact({ persist: "저장", session: "세션", declined: "거부됨", unchanged: "변경 없음" });
const writeActionHeading = spans("toolTitle strong", writeAction, 0);
const configStatusHeading = entries((span, index) => index >= 4 ? field(span, "t", configStatus) : span);

function writeCardTitle(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const first = propsOf(value[0]);
  if (first?.s !== "toolTitle strong") return value;
  if (first.t === "IRC") return receiptLabel(value);
  const next = writeActionHeading(value);
  if (first.t !== "Config") return next;
  // Position 2 holds the setting path. Icon normalization can split that run.
  if (value.some(span => typeof span?.s === "string" && /(?:^| )icon(?: |$)/u.test(span.s))) return next;
  return configStatusHeading(next);
}

const procTitle = compose(
  spans("toolTitle strong", exact({ Proc: "프로세스", "Proc jobs & services": "백그라운드 작업 및 서비스" }), 0),
  spans("muted", compose(
    phrase(/^(\d+) jobs · (\d+) services$/u, "작업 $1개 · 서비스 $2개"),
    phrase(/^(\d+) jobs · (\d+) services · (\d+) agents$/u, "작업 $1개 · 서비스 $2개 · 에이전트 $3개"),
  ), 2),
);

const commandTitles: readonly (readonly [string, Translate])[] = [
  ["bash", bashTitle], ["grep", grepTitle], ["glob", globTitle], ["find", findTitle], ["lsp", lspTitle],
  ["web_search", webTitle], ["write", writeTitle], ["read", readTitle], ["read-url", readTitle],
  ["ast_edit", astEditTitle], ["edit", editTitle],
];
const commandBody = "omp.tool.bash.command-tool";

export const fileToolRules: readonly DisplayRule[] = [
  { kind: "tool", role: "omp.tool.bash", when: from("bash"), fields: { title: bashTitle, note: toolNote } },
  { kind: "text", role: "omp.run.state", key: "state", within: "omp.run.foot", when: from("bash", "eval"), fields: { spans: spans(undefined, runState) } },
  { kind: "text", role: "omp.run.facts", key: "facts", within: "omp.run.foot", when: from("bash", "eval"), fields: { spans: spans("warning", outputNotice) } },
  // An arbitrary mounted-tool name stays intact. The dispatch adds this exit span itself.
  { kind: "text", role: nestedHead, key: "head", within: commandBody, when: (_node, path) => {
    const term = sourceTerm(path);
    return term?.mode === "help" || (term?.mode === "view" && typeof term.inner === "string" &&
      /^(?:bash|grep|glob|find|lsp|web_search|write|read|read-url|eval|ast_edit|edit|default)$/u.test(term.inner));
  }, fields: { spans: spans("error", runExit) } },
  ...commandTitles.map(([look, title]): DisplayRule => ({
    kind: "text", role: nestedHead, key: "head", within: commandBody, when: from(look),
    fields: { spans: spans("toolTitle strong", title, 0) },
  })),
  { kind: "text", role: nestedHead, key: "head", within: commandBody, when: from("ast_grep"), fields: { spans: astGrepHead } },
  { kind: "text", role: nestedHead, key: "head", within: commandBody, when: from("write-card"), fields: { spans: writeCardTitle } },
  { kind: "text", role: nestedHead, key: "head", within: commandBody, when: from("proc-read"), fields: { spans: procTitle } },

  { kind: "tool", role: "omp.tool.grep", when: from("grep"), fields: {
    title: grepTitle, note: toolNote, badges: truncationBadge,
    meta: entries(plain(compose(searchScope, matchCount, phrase(/^(\d+) match(?:es)? · (\d+) files?$/u, "일치 $1건 · 파일 $2개")))),
  } },
  { kind: "text", role: /^omp\.tool\.(?:stats|notice)$/u, key: "foot", when: from("grep"), fields: { spans: spans("muted", alternatives(grepFoot, outputNotice)) } },
  { kind: "tool", role: "omp.tool.glob", when: from("glob"), fields: {
    title: globTitle, note: toolNote, badges: truncationBadge, meta: entries(plain(compose(fileCount, searchScope))),
  } },
  { kind: "text", role: "omp.tool.stats", key: "foot", when: from("glob"), fields: { spans: spans("muted", globFoot) } },
  { kind: "tool", role: "omp.tool.find", when: from("find"), fields: { title: findTitle, note: toolNote } },
  { kind: "tool", role: "omp.tool.find", when: (_node, path) => {
    const term = sourceTerm(path);
    return term?.look === "find" && term.result === true && term.error === undefined && term.compact === undefined;
  }, fields: { meta: entries(value => typeof value === "string" ? compose(findHitCount, searchScope)(value) : spans("warning", findWarnings)(value)) } },
  { kind: "progress", within: "omp.tool.find.hit", withinKey: "hit", when: from("find"), fields: { title: phrase(/^score (\d+\.\d+)$/u, "점수 $1") } },
  { kind: "text", within: "omp.tool.find.hit", withinKey: "hit", when: from("find"), fields: { spans: spans("muted", compose(
    phrase(/^ · (\d+) lines judged$/u, " · $1줄 평가"),
    phrase(/^ · (\d+) lines judged, partial$/u, " · $1줄 평가(일부)"),
  ), 1) } },
  { kind: "text", role: "omp.tool.stats", key: "foot", when: from("find"), fields: { spans: spans("muted", findFoot), title: findFootTitle } },

  { kind: "tool", role: "omp.tool.lsp", when: from("lsp"), fields: { title: lspTitle, note: toolNote } },
  { kind: "tool", role: "omp.tool.lsp", when: (_node, path) => {
    const term = sourceTerm(path);
    return term?.look === "lsp" && term.compact === undefined && (term.locations !== undefined || term.diagnostics !== undefined);
  }, fields: { meta: entries((value, index, length) => index !== length - 1 ? value : typeof value === "string"
    ? lspLocationCount(value) : spans(/^(?:error|warning|info|muted)$/u, lspSeverityCount)(value)) } },
  { kind: "badge", within: "omp.tool.file", when: from("lsp"), fields: { title: lspLocationCount } },

  { kind: "tool", role: "omp.tool.web_search", when: from("web_search"), fields: { title: webTitle, note: toolNote } },
  { kind: "tool", role: "omp.tool.web_search", when: (_node, path) => {
    const term = sourceTerm(path);
    return term?.look === "web_search" && term.compact === undefined && typeof term.sourceCount === "number";
  }, fields: { meta: entries(plain(webCount)) } },
  { kind: "tool", role: "omp.tool.web_search", when: (_node, path) => {
    const term = sourceTerm(path);
    return term?.look === "web_search" && term.compact === undefined && typeof term.usage === "string";
  }, fields: { badges: entries(value => field(value, "title", webUsageTitle)) } },
  { kind: "md", key: "answer", within: toolRoots, when: (_node, path) => {
    const term = sourceTerm(path);
    return (term?.look === "web_search" || (term?.look === "tool-command" && term.inner === "web_search")) &&
      term.compact === undefined && typeof term.usage === "string";
  }, fields: { title: webUsageTitle } },
  { kind: "text", within: toolRoots, when: (node, path) => {
    const host = path.at(-2);
    const term = sourceTerm(path);
    return (term?.look === "web_search" || (term?.look === "tool-command" && term.inner === "web_search")) &&
      term.compact === undefined && term.sourceCount === 0 && host?.children().findLast(child => child.kind === "text") === node;
  }, fields: { spans: spans("muted", exact({ "No sources returned": "반환된 출처가 없습니다." })) } },

  { kind: "tool", role: "omp.tool.write", when: from("write"), fields: {
    title: writeTitle, note: toolNote, meta: entries(plain(phrase(/^(\d+) lines?$/u, "$1줄"))),
    badges: badges(compose(exact({ executable: "실행 가능" }), diagnosticCount)),
  } },
  { kind: "tool", role: "omp.tool.write", when: from("write-card"), fields: { title: writeCardTitle, note: toolNote } },
  { kind: "item", within: "omp.tool.irc.receipts", when: from("write-card"), fields: { value: spans(/^(?:success|warning|error)$/u, receiptStatus) } },
  { kind: "item", within: "omp.tool.proc.cancelled", when: from("write-card"), fields: { value: spans("warning", exact({ cancelled: "취소됨" })) } },

  { kind: "tool", role: "omp.tool.read", when: from("read"), fields: {
    title: readTitle, note: toolNote,
    meta: entries(plain(compose(phrase(/^corrected from ([\s\S]+)$/u, "$1에서 경로를 바로잡았습니다."),
      phrase(/^summary: (\d+) elided spans?$/u, "요약: 구간 $1개 생략")))),
    badges: badges(phrase(/^(\d+) conflicts?$/u, "충돌 $1건")),
  } },
  { kind: "tool", role: "omp.tool.read", when: from("read-url"), fields: {
    title: readTitle, note: toolNote, meta: entries(plain(phrase(/^from ([\s\S]+)$/u, "이전 주소 $1"))),
  } },
  { kind: "text", within: toolRoots, when: from("read-url"), fields: { spans: spans("muted", exact({ "(no content)": "(내용 없음)" })) } },
  { kind: "text", role: "omp.tool.notice", when: from("read-url"), fields: { spans: spans("warning", compose(
    exact({ "Output truncated": "출력이 잘렸습니다." }),
    phrase(/^Output truncated · Read (local:\/\/[^\s]+\.log) for full output$/u, "출력이 잘렸습니다. $1에서 전체 출력을 확인합니다."),
  )) } },
  { kind: "text", role: /^omp\.tool\.(?:stats|notice)$/u, key: "foot", when: from("read"), fields: { spans: spans("muted", alternatives(
    phrase(/^resolved ([\s\S]+)$/u, "확인된 경로 $1"),
    phrase(/^First line exceeds (\S+) limit$/u, "첫 줄이 $1 한도를 초과합니다."),
    phrase(/^First line exceeds (\S+) limit\. Read (local:\/\/[^\s]+\.log) for full output$/u, "첫 줄이 $1 한도를 초과합니다. $2에서 전체 출력을 확인합니다."),
    outputNotice,
  )) } },

  { kind: "tool", role: "omp.tool.eval", when: from("eval"), fields: {
    note: toolNote, meta: entries(plain(phrase(/^(\d+) cells$/u, "셀 $1개"))),
    badges: badges(exact({ background: "백그라운드" }), phrase(/^Backgrounded as job ([\s\S]+)$/u, "백그라운드 작업 $1")),
  } },
  { kind: "text", key: "earlier", within: "omp.run.status", when: from("eval"), fields: { spans: spans("muted", phrase(/^(\d+) earlier$/u, "이전 항목 $1개")) } },

  { kind: "tool", role: "omp.tool.ast_grep", when: from("ast_grep"), fields: { title: astGrepHead, note: toolNote } },
  { kind: "text", within: toolRoots, when: from("ast_grep"), fields: { spans: spans("warning", astGrepAdvice) } },
  { kind: "tool", role: "omp.tool.ast_edit", when: from("ast_edit"), fields: {
    title: astEditTitle, note: toolNote, meta: entries(plain(compose(searchScope, replacementCount))),
    badges: badges(exact({ proposed: "제안됨" })),
  } },
  { kind: "text", role: "omp.tool.stats", when: from("ast_edit"), fields: { spans: spans("muted", astEditStats) } },
  { kind: "section", key: "parse-errors", within: toolRoots, when: from("ast_grep", "ast_edit"), fields: { head: spans("warning", parseIssues) } },

  { kind: "tool", role: /^omp\.tool\.(?:edit|apply_patch)$/u, when: from("edit"), fields: {
    title: editTitle, note: toolNote, badges: badges(diagnosticCount),
  } },
  { kind: "spinner", within: toolRoots, when: from("edit"), fields: {
    label: spans("muted", phrase(/^(\d+) more files? pending…$/u, "파일 $1개 대기 중…")),
  } },
  { kind: "section", role: "omp.tool.diagnostics", key: "diagnostics", when: from("edit", "write"), fields: { head: spans(undefined, exact({ Diagnostics: "진단" })) } },
  { kind: "text", role: "omp.tool.stats", key: "more", within: "omp.tool.diagnostics", when: from("edit", "write"), fields: {
    spans: spans("muted", phrase(/^\+(\d+) more$/u, "+$1건 더 있음")),
  } },

  { kind: "tool", role: "omp.tool.read", when: from("proc-read"), fields: { title: procTitle, note: toolNote } },
  { kind: "list", role: "omp.tool.proc.table", when: from("proc-read"), fields: { empty: exact({ "No background jobs or services.": "백그라운드 작업이나 서비스가 없습니다." }) } },
  { kind: "item", key: /^service:/u, within: "omp.tool.proc.table", when: from("proc-read"), fields: { label: spans("accent", exact({ service: "서비스" }), 0) } },
  { kind: "item", key: /^agent:/u, within: "omp.tool.proc.table", when: from("proc-read"), fields: { label: spans(/^(?:accent|warning)$/u, exact({ agent: "에이전트" }), 0) } },

  // The default presenter routes nonempty output through `ansi`.
  { kind: "tool", role: toolRoots, when: from("default"), fields: { note: toolNote } },
  { kind: "text", within: toolRoots, when: from("default"), fields: { spans: spans("muted", exact({ "(no output)": "(출력 없음)" })) } },
];
