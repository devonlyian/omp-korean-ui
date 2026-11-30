import type { TspKvProps, TspTabsProps } from "@oh-my-pi/pi-wire";
import { alternatives, exact, mapChanged, phrase, type DisplayRule, type Translate } from "./display";

const app = /^omp\.app\.git(?:-narrow)?$/u;
const icon = /^omp\.app\.ibtn(?:\.set)?$/u;
const viewTitles = exact({ File: "파일", Split: "분할", Inline: "인라인", Hunks: "변경 블록", Path: "경로", Tree: "트리" });
const gitTabs: Translate = value => {
  if (!Array.isArray(value)) return value;
  const entries: TspTabsProps["items"] = value;
  return mapChanged(entries, entry => {
    if (typeof entry.label !== "string") return entry;
    const label = String(viewTitles(entry.label));
    return label === entry.label ? entry : { ...entry, label };
  });
};
const iconTitles = alternatives(
  phrase(/^Previous change (\(.+\))$/u, "이전 변경사항 $1"),
  phrase(/^Next change (\(.+\))$/u, "다음 변경사항 $1"),
  phrase(/^Keyboard shortcuts (\(.+\))$/u, "키보드 단축키 $1"),
  phrase(/^Close (\(.+\))$/u, "닫기 $1"),
  phrase(/^Wrap lines (\(.+\))$/u, "줄 바꿈 $1"),
  phrase(/^Ignore whitespace (\(.+\))$/u, "공백 무시 $1"),
  phrase(/^Ignoring whitespace; also ignore formatting (\(.+\))$/u, "공백을 무시하는 중. 서식도 무시 $1"),
  phrase(/^Ignoring formatting and imports; show all (\(.+\))$/u, "서식과 import를 무시하는 중. 모두 표시 $1"),
  exact({ "Stage by description…": "설명으로 스테이징…", "Stage by description": "설명으로 스테이징" }),
);
const fileStage = alternatives(phrase(/^Stage (.+)$/u, "$1 스테이징"), phrase(/^Unstage (.+)$/u, "$1 스테이징 해제"));
const summary = exact({ Summary: "요약" });
const description = exact({ Description: "설명" });
const ai = exact({ "What should we stage?": "어떤 변경사항을 스테이징할까요?" });
const amend = /^omp\.app\.git\.toggle(?:\.set)?(?:\.on)?$/u;
const head = /^omp\.app\.git\.sechead(?:\.on)?$/u;
const gitFacts = exact({ authored: "작성 시간", parent: "부모 커밋", parents: "부모 커밋", before: "변경 전", after: "변경 후" });
const facts: Translate = value => {
  if (!Array.isArray(value)) return value;
  const items: TspKvProps["items"] = value;
  return mapChanged(items, item => {
    if (typeof item.k !== "string") return item;
    const key = String(gitFacts(item.k));
    return key === item.k ? item : { ...item, k: key };
  });
};

export const gitRules: readonly DisplayRule[] = [
  { kind: "tabs", role: "omp.app.seg", key: /^(?:views|style)$/u, within: app, fields: { items: gitTabs } },
  { kind: "button", role: icon, key: /^(?:prev-hunk|next-hunk|wrap|whitespace|help|close|ai)$/u, within: app, fields: { title: iconTitles, aria: iconTitles } },
  { kind: "icon", role: icon, key: /^(?:prev-hunk|next-hunk|wrap|whitespace|help|close|ai)$/u, within: app, fields: { title: iconTitles, aria: iconTitles } },
  {
    kind: "button", role: "omp.btn", key: "stage-file", within: "omp.app.git.tools", fields: {
      text: exact({ "Stage file": "파일 스테이징", "Unstage file": "파일 스테이징 해제" }), title: fileStage,
    }
  },
  {
    kind: "button", role: "omp.app.qbtn", key: /^(?:un)?stage-all$/u, within: "omp.app.git.acts", fields: {
      text: exact({ "Stage all": "모두 스테이징", "Unstage all": "모두 스테이징 해제" }),
      title: exact({ "Stage every change (space on the head)": "변경사항 모두 스테이징(제목에서 Space)", "Unstage every change (space on the head)": "변경사항 모두 스테이징 해제(제목에서 Space)" }),
    }
  },
  { kind: "row", within: head, fields: { title: exact({ Show: "펼치기", Hide: "접기" }) } },
  { kind: "text", within: head, fields: { text: exact({ Unstaged: "스테이징 전", Staged: "스테이징됨" }) } },
  { kind: "input", role: "omp.app.git.field.on", key: "ai", fields: { placeholder: ai } },
  { kind: "text", role: /^omp\.app\.git\.field(?:\.on)?$/u, key: "ai", fields: { spans: ai } },
  { kind: "input", within: "omp.app.git.summary.on", fields: { placeholder: summary } },
  { kind: "text", role: /^omp\.app\.git\.summary(?:\.on)?$/u, key: "summary", fields: { spans: summary } },
  { kind: "editor", role: "omp.app.git.body.on", key: "body", fields: { placeholder: description } },
  { kind: "text", role: /^omp\.app\.git\.body(?:\.on)?$/u, key: "body", fields: { spans: description } },
  { kind: "row", role: amend, fields: { title: exact({ "Amend the previous commit": "이전 커밋 수정" }) } },
  { kind: "text", within: amend, fields: { text: exact({ Amend: "커밋 수정" }) } },
  {
    kind: "button", role: "omp.btn", key: "commit", within: "omp.app.git.commit", fields: {
      text: exact({ "Generating message…": "메시지 생성 중…", "Generate message": "메시지 생성", Commit: "커밋", "Stage all & commit": "모두 스테이징 후 커밋" }),
      title: exact({ "Commit the staged changes": "스테이징한 변경사항 커밋", "Stage everything, then commit": "모든 변경사항을 스테이징한 뒤 커밋" }),
      disabled: exact({ "Nothing to commit": "커밋할 변경사항 없음", "Generating the commit message…": "커밋 메시지 생성 중…", "Write a summary line first": "요약을 먼저 입력하세요." }),
    }
  },
  {
    kind: "text", within: "omp.app.git.state", fields: {
      spans: alternatives(
        exact({ "Binary or media file": "바이너리 또는 미디어 파일", "Loading diff…": "diff 불러오는 중…" }),
        phrase(/^Loading (.+)…$/u, "$1 불러오는 중…"),
      )
    }
  },
  { kind: "kv", within: /^omp\.app\.git\.(?:state|commit-info)$/u, fields: { items: facts } },
  {
    kind: "text", within: "omp.app.git.empty", fields: {
      spans: exact({
        "The working tree is clean.": "작업 트리에 변경사항이 없습니다.", "Pick a file on the right to see its changes.": "오른쪽에서 파일을 선택하면 변경사항을 볼 수 있습니다.",
        "No changes": "변경사항 없음", "No file selected": "선택한 파일 없음",
      })
    }
  },
  { kind: "text", role: "omp.app.git.empty", key: "empty", within: "omp.app.git.side", fields: { spans: exact({ "No commits yet": "아직 커밋이 없습니다." }) } },
  { kind: "text", key: "loading", within: "omp.app.git.side", fields: { spans: exact({ "Loading changed files…": "변경 파일 불러오는 중…" }) } },
  { kind: "text", within: "omp.app.git.title", fields: { spans: alternatives(exact({ on: "·" }), phrase(/^(\d+) changes?$/u, "변경 $1건")) } },
  { kind: "text", withinKey: "files-head", within: "omp.app.git.side", fields: { spans: phrase(/^(\d+) files?$/u, "파일 $1개") } },
];
