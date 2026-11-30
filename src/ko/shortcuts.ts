import type { TspTableProps } from "@oh-my-pi/pi-wire";
import { alternatives, exact, mapChanged, phrase, type DisplayRule, type Translate } from "./display";

const descriptions = alternatives(exact({
  "Move by word": "단어 단위로 이동",
  "Start of line": "줄 처음으로 이동",
  "End of line": "줄 끝으로 이동",
  "Send message": "메시지 보내기",
  "New line": "줄 바꿈",
  "Delete word backwards": "앞 단어 지우기",
  "Delete to start of line": "줄 처음까지 지우기",
  "Delete to end of line": "줄 끝까지 지우기",
  "Copy current line": "현재 줄 복사",
  "Copy whole prompt": "프롬프트 전체 복사",
  "Path completion / accept autocomplete": "경로 자동완성 / 추천 항목 적용",
  "Cancel autocomplete / interrupt active work": "자동완성 취소 / 진행 중인 작업 중단",
  "Clear editor (first) / exit (second)": "입력 지우기(첫 번째) / 종료(두 번째)",
  "Delete char forward (with draft) / exit (empty prompt)": "뒤 문자 지우기(초안 작성 중) / 종료(빈 입력창)",
  Exit: "종료",
  "Suspend to background": "백그라운드로 일시 중지",
  "Reset terminal display": "터미널 화면 초기화",
  "Scroll the transcript a page (fullscreen screen)": "대화 기록을 한 페이지 이동(전체 화면)",
  "Transcript start / end and follow (fullscreen screen)": "대화 기록 처음 / 끝으로 이동해 새 내용 따라가기(전체 화면)",
  "Find text in the fullscreen transcript": "전체 화면 대화 기록에서 텍스트 찾기",
  "Copy selected fullscreen transcript text": "전체 화면 대화 기록의 선택 영역 복사",
  "Cycle thinking level": "추론 수준 순환",
  "Cycle role models (slow/default/smol)": "역할별 모델 순환(slow/default/smol)",
  "Cycle role models (backward)": "역할별 모델 역순으로 순환",
  "Select model (temporary)": "임시 모델 선택",
  "Select model (set roles)": "역할별 모델 선택",
  "Toggle plan mode": "계획 모드 전환",
  "Search prompt history": "프롬프트 기록 검색",
  "Toggle tool output expansion": "도구 출력 펼치기·접기",
  "Cycle tool activity (detailed, concise, hidden)": "도구 활동 표시 순환(자세히, 간단히, 숨김)",
  "Pick an extension link on screen by its tag; press again to browse the whole transcript": "태그로 화면의 확장 링크를 선택합니다. 한 번 더 누르면 대화 기록 전체를 탐색합니다.",
  "Hide/show a pending ask question": "응답 대기 중인 질문 숨기기·표시",
  "Add or edit a note on an ask option": "질문 선택지에 메모 추가·편집",
  "Approve a pending tool call": "승인 대기 중인 도구 호출 승인",
  "Toggle thinking block visibility": "추론 블록 표시 전환",
  "Edit message in external editor": "외부 편집기에서 메시지 편집",
  "Open a local:// file in external editor": "외부 편집기에서 local:// 파일 열기",
  "Retry last failed assistant turn": "마지막으로 실패한 어시스턴트 턴 재시도",
  "Paste image or text from clipboard": "클립보드의 이미지 또는 텍스트 붙여넣기",
  "Speech-to-text (push-to-talk): hold to record, release to transcribe": "음성 입력(눌러서 말하기). 누르고 녹음하고 떼면 텍스트로 변환합니다.",
  "Speech-to-text (push-to-talk) (disabled)": "음성 입력(눌러서 말하기, 사용 안 함)",
  "Start/stop live voice mode (/live)": "실시간 음성 모드 시작·종료(/live)",
  "Open the agent hub": "에이전트 허브 열기",
  "GitHub issue/PR reference (e.g. ": "GitHub 이슈·PR 참조(예: ",
  "Prompt actions (copy / undo / move cursor)": "프롬프트 동작(복사 / 실행 취소 / 커서 이동)",
  "Slash commands": "슬래시 명령",
  "Run bash command": "bash 명령 실행",
  "Run bash command (excluded from context)": "bash 명령 실행(컨텍스트에서 제외)",
  "Run Python in shared kernel": "공유 커널에서 Python 실행",
  "Run Python (excluded from context)": "Python 실행(컨텍스트에서 제외)",
  "Move the selection": "선택 이동",
  "Fold or unfold a folder or section": "폴더나 섹션 접기·펼치기",
  "Open the file in the diff": "diff에서 파일 열기",
  "Switch between the diff and the changes": "diff와 변경 목록 사이 이동",
  "Next or previous file": "다음·이전 파일",
  "Next or previous change": "다음·이전 변경사항",
  "First or last row": "첫 행·마지막 행",
  "Stage or unstage the row": "선택한 행 스테이징·해제",
  "Stage or unstage (the hunk or selected lines in the diff)": "diff의 변경 블록이나 선택한 줄 스테이징·해제",
  "Select lines in the diff": "diff에서 줄 선택",
  "Discard the hunk or selected lines (press twice)": "변경 블록이나 선택한 줄 버리기(두 번 누르기)",
  "Discard the file or folder (press twice)": "파일 또는 폴더 변경사항 버리기(두 번 누르기)",
  "Cycle the diff view": "diff 보기 모드 순환",
  "File, split, inline or hunk view": "파일, 분할, 인라인, 변경 블록 보기",
  "Wrap long lines": "긴 줄 바꿈",
  "Ignore whitespace, then formatting": "공백 무시, 이어서 서식 무시",
  "Paths or folder tree": "경로 또는 폴더 트리",
  Refresh: "새로 고침",
  "Write the commit message (empty: generate one)": "커밋 메시지 작성(비어 있으면 자동 생성)",
  "Leave the field": "입력란에서 나가기",
  Quit: "종료",
}), phrase(/^Move cursor \/ browse history \((.+) when empty\)$/u, "커서 이동 / 기록 탐색(입력창이 비어 있으면 $1)"));
const keyProse = exact({ Disabled: "사용 안 함", "Hold ": "길게 누르기 ", " / double-tap ": " / 두 번 누르기 ", " (empty editor)": " (입력창이 비어 있을 때)" });
const columnTitles = exact({ Key: "키", Keys: "키", Action: "동작" });

const columns: Translate = value => {
  if (!Array.isArray(value)) return value;
  const cols: TspTableProps["cols"] = value;
  return mapChanged(cols, col => {
    if (typeof col.head !== "string") return col;
    const head = String(columnTitles(col.head));
    return head === col.head ? col : { ...col, head };
  });
};
const rows: Translate = value => {
  if (!Array.isArray(value)) return value;
  const list: TspTableProps["rows"] = value;
  return mapChanged(list, row => {
    let cells: Record<string, unknown> | undefined;
    for (const [key, translate] of [["keys", keyProse], ["action", descriptions], ["does", descriptions]] as const) {
      if (!Object.hasOwn(row.cells, key)) continue;
      const cell = row.cells[key];
      const translated = translate(cell);
      if (translated !== cell) (cells ??= { ...row.cells })[key] = translated;
    }
    return cells ? { ...row, cells } : row;
  });
};

export const shortcutRules: readonly DisplayRule[] = [
  { kind: "overlay", role: "omp.overlay.hotkeys", fields: { head: exact({ "Keyboard shortcuts": "키보드 단축키" }) } },
  {
    kind: "section", role: "omp.hotkeys.group", within: "omp.overlay.hotkeys", fields: {
      head: exact({
        Navigation: "이동", Editing: "편집", Other: "기타", Move: "이동", Stage: "스테이징", View: "보기", Commit: "커밋",
      })
    }
  },
  { kind: "table", role: "omp.hotkeys.table", within: "omp.overlay.hotkeys", fields: { cols: columns, rows } },
  {
    kind: "button", role: "omp.btn", key: "close", within: "omp.overlay.hotkeys", fields: {
      text: exact({ Close: "닫기" }), title: exact({ "Close  esc": "닫기  esc" }),
    }
  },
];
