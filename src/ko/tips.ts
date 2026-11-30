import { normalizeIconProps } from "@oh-my-pi/pi-tui/native/icons";
import { alternatives, exact, phrase, type DisplayRule, type Translate } from "./display";

const fixedTips = exact({
  "Tired of typing \"keep going\"? Just send a '.'": "\"keep going\"을 반복해서 입력하는 대신 '.'만 보내면 작업을 이어갑니다.",
  "Type `#` anywhere in your prompt for quick actions — copy the line or the whole prompt, undo, jump the cursor": "프롬프트에 `#`을 입력하면 줄 복사, 전체 복사, 실행 취소, 커서 이동 같은 빠른 동작을 사용할 수 있습니다.",
  "Type `/` at the start of your prompt to browse every command": "프롬프트 맨 앞에 `/`를 입력하면 모든 명령을 볼 수 있습니다.",
  "Start your prompt with `!` to run it as bash — `!!` runs it without adding the output to context": "프롬프트를 `!`로 시작하면 bash로 실행합니다. `!!`는 출력을 컨텍스트에 추가하지 않습니다.",
  "Start your prompt with `$ ` to run Python — `$$ ` runs it without adding the output to context": "프롬프트를 `$ `로 시작하면 Python을 실행합니다. `$$ `는 출력을 컨텍스트에 추가하지 않습니다.",
  "You can /btw to ask a side question": "/btw로 별도의 질문을 할 수 있습니다.",
  "Use /tan to fork the current conversation into a background agent": "/tan으로 현재 대화를 분기해 백그라운드 에이전트에서 이어갈 수 있습니다.",
  "Find out which model you emotionally abuse the most with `omp stats`": "`omp stats`로 어떤 모델을 가장 많이 혹사하는지 확인할 수 있습니다.",
  "Try task isolation to create CoW worktrees": "작업 격리를 사용하면 CoW 작업 트리를 만들 수 있습니다.",
  "Need a cheap nested model call? Use `completion(x...)`. Have a big batch of tasks? Ask clanker to use it!": "비용이 낮은 중첩 모델 호출에는 `completion(x...)`을 사용합니다. 작업이 많으면 에이전트에 이 함수를 쓰도록 요청할 수 있습니다.",
  "Spaghetti code? Try complaining with /omfg": "코드가 스파게티처럼 얽혀 있으면 /omfg로 불평할 수 있습니다.",
  "Did you know? Each kitty/tmux/cmux/zellij/wezterm split keeps its own session — `omp -c` resumes the right one": "kitty/tmux/cmux/zellij/wezterm의 각 분할 창은 세션을 따로 기억합니다. `omp -c`로 해당 창의 세션을 재개합니다.",
  "Drop the word `ultrathink` in your message for harder multi-step reasoning — watch it glow rainbow as you type": "여러 단계의 추론에 더 많은 노력을 들이려면 메시지에 `ultrathink`를 넣습니다. 입력하면 무지개색으로 빛납니다.",
  "Agent overthinking? Say `chillax` — on models with per-message effort, thinking drops to the lowest level, even mid-turn — watch it glow as you type": "에이전트가 지나치게 오래 생각하면 `chillax`를 입력합니다. 메시지별로 추론 강도를 조절할 수 있는 모델은 응답 도중에도 가장 낮은 강도로 전환합니다. 입력하면 글자가 빛납니다.",
  "Say `orchestrate` in your message to drive a multi-phase task with parallel subagents — watch it glow as you type": "메시지에 `orchestrate`를 넣으면 서브에이전트를 병렬로 실행해 여러 단계의 작업을 진행합니다. 입력하면 글자가 빛납니다.",
  "Say `workflowz` in your message to drive the task with parallel subagents in eval — watch it glow as you type": "메시지에 `workflowz`를 넣으면 eval에서 서브에이전트를 병렬로 실행해 작업을 진행합니다. 입력하면 글자가 빛납니다.",
  "Bulk data to classify or triage? Say `jevify` in your message — the eval kernel's `judge()` processes the batch and you read only what it flags — watch it glow as you type": "많은 데이터를 분류하거나 검토할 때는 메시지에 `jevify`를 넣습니다. eval 커널의 `judge()`가 일괄 처리하므로 표시된 항목만 읽으면 됩니다. 입력하면 글자가 빛납니다.",
  "Log in to several accounts of the same provider — `/login` again — and omp load-balances across them automatically": "같은 제공업체의 다른 계정으로 `/login`을 다시 실행하면 omp가 계정 사이에 요청을 자동으로 분산합니다.",
  "Run `omp auth-broker serve` once and every machine pulls live tokens over the wire — refresh keys never leave the host; `omp auth-gateway` fronts it as a drop-in proxy any OpenAI-compatible client can hit": "`omp auth-broker serve`를 한 번 실행하면 각 기기에서 네트워크로 유효한 토큰을 가져갑니다. 갱신 키는 호스트에 남습니다. `omp auth-gateway`를 앞에 두면 OpenAI 호환 클라이언트가 프록시로 바로 사용할 수 있습니다.",
  "`/force read` pins the next turn to one specific tool when the model keeps reaching for the wrong one": "모델이 계속 잘못된 도구를 고르면 `/force read`로 다음 턴에서 사용할 도구를 지정할 수 있습니다.",
  "`/copy code` grabs the last code block to your clipboard — `/copy cmd` grabs the last shell/python command": "`/copy code`는 마지막 코드 블록을, `/copy cmd`는 마지막 셸 또는 Python 명령을 클립보드에 복사합니다.",
  "`/shake` rips heavy tool results out of context to reclaim tokens without a full /compact — `/shake images` drops just images": "`/shake`는 전체 /compact 없이 큰 도구 결과를 컨텍스트에서 빼 토큰 공간을 확보합니다. `/shake images`는 이미지만 제거합니다.",
  "Pair up live: `/collab` shares your session through an end-to-end encrypted relay link — a teammate runs `/join <link>` to watch tool calls stream and prompt the agent from their own omp": "`/collab`은 종단 간 암호화 릴레이 링크로 세션을 실시간 공유합니다. 팀원은 자기 omp에서 `/join <link>`를 실행해 도구 호출을 지켜보고 에이전트에 메시지를 보낼 수 있습니다.",
  "Hit a Codex rate limit? `/usage reset` spends a saved reset credit to immediately restore your quota": "Codex 사용 한도에 도달하면 `/usage reset`으로 보관해 둔 초기화 크레딧을 사용해 할당량을 즉시 복구할 수 있습니다.",
  "No native tool_calling? Inference provider botches parsing them? `PI_DIALECT=glm|kimi|anthropic…` rolls it locally for them!": "추론 제공업체가 tool_calling을 지원하지 않거나 제대로 파싱하지 못하면 `PI_DIALECT=glm|kimi|anthropic…`으로 로컬에서 처리할 수 있습니다.",
  "Turn on `/advisor` to attach a second model that reviews every turn and quietly injects advice": "`/advisor`를 켜면 보조 모델이 매 턴을 검토해 에이전트에 조언을 보냅니다.",
  "Try starting your prompt with a ->, and writing a list (1. Do X, 2. Do Y)": "프롬프트를 ->로 시작하고 목록(1. Do X, 2. Do Y)으로 작성해 보세요.",
  "omp can reconfigure and extend itself — ask any questions you have!": "omp는 자체 설정을 바꾸거나 기능을 확장할 수 있습니다. 궁금한 점을 물어보세요!",
  "Psst, omp has a natural habitat 🐦 ": "omp가 제집처럼 편하게 돌아가는 곳도 있습니다 🐦 ",
  "Please use nerdfont 😭.": "Nerd Font를 사용해 주세요 😭.",
});

const translateTip = alternatives(fixedTips,
  phrase(/^With default keybindings, (.+) deletes the character under the cursor instead of quitting your draft — see \/hotkeys for your exit key$/u,
    "기본 키 설정에서 $1은 입력을 종료하지 않고 커서 아래 문자를 지웁니다. 종료 키는 /hotkeys에서 확인합니다."),
  phrase(/^Press (.+) \(or \/switch\) to switch provider, and (.+) to cycle role models smol -> slow -> etc$/u,
    "$1 또는 /switch로 제공업체를 전환하고, $2로 역할별 모델을 smol -> slow -> … 순서로 전환합니다."),
  phrase(/^Press (.+) to search your prompt history and reuse a past message$/u,
    "$1을 누르면 프롬프트 기록을 검색해 이전 메시지를 다시 쓸 수 있습니다."),
  phrase(/^Press (.+) to drill into a running or finished agent and inspect its tool calls and transcript$/u,
    "$1을 누르면 실행 중이거나 완료된 에이전트의 도구 호출과 대화 기록을 볼 수 있습니다."),
  phrase(/^Press (.+) to cycle through reasoning effort levels$/u,
    "$1을 눌러 추론 강도를 순서대로 전환합니다."),
  phrase(/^Lint\/type errors piling up\? `omp cleanse` \(or \/cleanse right here\) hunts project diagnostics and fixes them with parallel subagents — (.+) cancels$/u,
    "린트나 타입 오류가 많으면 `omp cleanse` 또는 /cleanse로 프로젝트 진단을 확인하고 서브에이전트를 병렬로 실행해 고칩니다. $1로 취소합니다."),
);

const tipSpans: Translate = (value, source) => {
  const props = source?.props();
  // A tip is built as one string before the reconciler splits Nerd Font keycaps
  // into icon runs. Match the complete source and let the host format it again.
  if (props && "text" in props && typeof props.text === "string") {
    const text = translateTip(props.text);
    if (typeof text === "string" && text !== props.text) {
      return normalizeIconProps("text", { text }).spans ?? value;
    }
  }
  return translateTip(value);
};

export const welcomeRules: readonly DisplayRule[] = [
  { kind: "text", role: "omp.welcome.tip-text", within: "omp.welcome", fields: { text: translateTip, spans: tipSpans } },
  { kind: "shimmer", role: "omp.welcome.new", fields: { text: exact({ New: "새 기능" }) } },
  {
    kind: "text", role: "omp.welcome.version", within: "omp.welcome",
    fields: { spans: exact({ " next launch": " 다음 실행 시 적용", " update failed": " 업데이트 실패", " updating…": " 업데이트 중…" }) },
  },
];
