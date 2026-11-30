import { expect, test } from "bun:test";
import { signal } from "@oh-my-pi/pi-tui";
import { jsx } from "@oh-my-pi/pi-tui/jsx-runtime";
import { Reconciler } from "@oh-my-pi/pi-tui/native/reconcile";
import { createSurface } from "@oh-my-pi/pi-tui/surface";
import { formatKey } from "@oh-my-pi/pi-tui/theme/keys";
import type { TspNode } from "@oh-my-pi/pi-wire";
import { projectFrame } from "../src/project-frame";

const environment = { cols: () => 120, rows: () => 45, hasFeature: () => true };

function descendant(node: TspNode, id: string): TspNode | undefined {
  if (node.id === id) return node;
  for (const child of node.c ?? []) {
    const found = descendant(child, id);
    if (found) return found;
  }
}

test("approval labels are scoped to the real control and partial changes leave events intact", () => {
  const title = signal("Deny this call  Esc");
  const editor = jsx("editor", { key: "input", text: "Deny 😀한글", cursor: 7, anchor: 5 });
  const button = jsx("button", {
    key: "deny", role: "omp.btn", text: "Deny", title, keys: ["escape"], actions: { click: "deny" },
  });
  const path = jsx("text", { key: "file", role: "omp.app.git.path", text: "Deny" });
  const output = jsx("ansi", { key: "output", text: "Deny" });
  const message = jsx("md", { key: "message", text: "Deny" });
  const surface = createSurface(() => ({
    dock: [jsx("col", { key: "approval", role: "omp.editor.ask.approval", children: [button] }),
    jsx("col", { key: "composer", role: "omp.editor", children: [editor] })],
    main: jsx("col", { children: [path, output, message] }),
  }));
  const reconciler = new Reconciler(surface, "root", environment, () => { });
  try {
    const before = reconciler.reconcile();
    const after = projectFrame(before, reconciler);
    const id = reconciler.idOf(button)!;
    const locate = (frame: typeof before, key: string) => frame.ops.flatMap(op =>
      op[0] === "add" ? (descendant(op[4], key) ?? []) : [],
    )[0]!;
    expect(locate(before, id).p).toMatchObject({ text: "Deny", title: "Deny this call  Esc" });
    expect(locate(after, id).p).toMatchObject({ text: "거부", title: "이 호출 거부  Esc", keys: ["escape"], actions: { click: "deny" } });
    expect(after.blobs).toBe(before.blobs);
    for (const node of [editor, path, output, message]) {
      const untouched = reconciler.idOf(node)!;
      expect(locate(after, untouched)).toBe(locate(before, untouched));
    }
    expect(locate(after, reconciler.idOf(editor)!).p).toMatchObject({ text: "Deny 😀한글", cursor: 7, anchor: 5 });

    title.set("Deny this call  Ctrl+G");
    expect(projectFrame(reconciler.reconcile(), reconciler).ops).toEqual([["set", id, { title: "이 호출 거부  Ctrl+G" }]]);
    const unset = { ops: [["set", id, { title: null }]] as typeof before.ops, blobs: before.blobs };
    expect(projectFrame(unset, reconciler)).toBe(unset);
  } finally {
    reconciler.dispose();
    surface.dispose();
  }
});

test("a translated text delta replaces the complete source and a recycled id keeps its new meaning", () => {
  const source = signal("New");
  const label = jsx("shimmer", { key: "slot", role: "omp.welcome.new", text: source });
  const body = signal("Deny");
  const markdown = jsx("md", { key: "slot", text: body });
  const shown = signal<typeof label | typeof markdown | null>(label);
  const surface = createSurface(() => ({ dock: () => shown() }));
  const reconciler = new Reconciler(surface, "root", environment, () => { });
  try {
    const frame = projectFrame(reconciler.reconcile(), reconciler);
    const id = reconciler.idOf(label)!;
    expect(frame.ops.find(op => op[0] === "add" && op[1] === id)).toMatchObject(["add", id, "dock", null, { p: { text: "새 기능" } }]);
    source.set("New!");
    const append = reconciler.reconcile();
    expect(append.ops).toEqual([["text", id, "append", "!"]]);
    expect(projectFrame(append, reconciler).ops).toEqual([["text", id, "replace", "New!"]]);
    source.set("New");
    const replace = reconciler.reconcile();
    expect(projectFrame(replace, reconciler).ops).toEqual([["text", id, "replace", "새 기능"]]);
    source.set("Ne😀");
    const splice = { ops: [["splice", id, 2, 1, "😀"]] as typeof replace.ops, blobs: replace.blobs };
    reconciler.reconcile();
    expect(projectFrame(splice, reconciler).ops).toEqual([["text", id, "replace", "Ne😀"]]);
    source.set("New");
    projectFrame(reconciler.reconcile(), reconciler);

    shown.set(null);
    const removed = reconciler.reconcile();
    expect(removed.ops).toEqual([["del", id]]);
    expect(projectFrame(removed, reconciler)).toBe(removed);
    shown.set(markdown);
    const added = reconciler.reconcile();
    expect(reconciler.idOf(markdown)).toBe(id);
    expect(projectFrame(added, reconciler)).toBe(added);
    body.set("Deny 한글");
    const unmodified = reconciler.reconcile();
    expect(unmodified.ops).toEqual([["text", id, "append", " 한글"]]);
    expect(projectFrame(unmodified, reconciler)).toBe(unmodified);
  } finally {
    reconciler.dispose();
    surface.dispose();
  }
});

test("a tip stays translated when the native renderer splits out a Nerd Font keycap", () => {
  const escape = formatKey("escape", { preset: "nerd", platform: "darwin" });
  const tip = jsx("text", {
    role: "omp.welcome.tip-text",
    text: `Lint/type errors piling up? \`omp cleanse\` (or /cleanse right here) hunts project diagnostics and fixes them with parallel subagents — ${escape} cancels`,
  });
  const surface = createSurface(() => ({ main: jsx("card", { role: "omp.welcome", children: tip }) }));
  const reconciler = new Reconciler(surface, "root", environment, () => { });
  try {
    const original = reconciler.reconcile();
    const translated = projectFrame(original, reconciler);
    const id = reconciler.idOf(tip)!;
    const readSpans = (frame: typeof original) => {
      for (const op of frame.ops) {
        if (op[0] !== "add") continue;
        const node = descendant(op[4], id);
        if (node?.k === "text") return node.p?.spans ?? [];
      }
      throw new Error("missing tip");
    };
    const spans = readSpans(translated);
    expect(readSpans(original).find(span => span.s === "icon")).toEqual({ s: "icon", t: escape });
    expect(spans.find(span => span.s === "icon")).toEqual({ s: "icon", t: escape });
    expect(spans.map(span => span.t).join("")).toContain("린트나 타입 오류가 많으면 `omp cleanse`");
  } finally {
    reconciler.dispose();
    surface.dispose();
  }
});
