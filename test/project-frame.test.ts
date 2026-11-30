import { expect, test } from "bun:test";
import { signal } from "@oh-my-pi/pi-tui";
import { jsx } from "@oh-my-pi/pi-tui/jsx-runtime";
import { Reconciler } from "@oh-my-pi/pi-tui/native/reconcile";
import { createSurface } from "@oh-my-pi/pi-tui/surface";
import { projectFrame } from "../src/project-frame";

const environment = { cols: () => 120, rows: () => 45, hasFeature: () => true };

test("tools, thinking, approvals, and other preferences keep their original frames", () => {
  const message = signal("Deny");
  const md = jsx("md", { text: message });
  const foreignSearch = jsx("input", { key: "search", role: "omp.prefs.search", placeholder: "Search settings" });
  const surface = createSurface(() => ({
    main: [
      jsx("tool", { name: "todo", role: "omp.tool.todo", title: "Todo" }),
      jsx("tool", { name: "wait", role: "omp.tool.wait", title: [{ t: "Wait", s: "toolTitle strong" }] }),
      jsx("col", { role: "omp.thinking", children: jsx("text", { key: "head", spans: [{ t: "Thought for 12s" }] }) }),
      jsx("col", { role: "omp.thinking.live", children: jsx("row", { key: "head", children: jsx("text", { spans: [{ t: "Thinking…" }] }) }) }),
      md,
    ],
    dock: jsx("col", {
      role: "omp.editor.ask.approval", children: jsx("button", {
        key: "deny", role: "omp.btn", text: "Deny", title: "Deny this call  Esc", actions: { click: "deny" },
      })
    }),
    layer: jsx("prefs", { title: "Advisors", pages: [], page: "advisor", sections: [], children: foreignSearch }),
  }));
  const reconciler = new Reconciler(surface, "root", environment, () => { });
  try {
    const before = reconciler.reconcile();
    expect(projectFrame(before, reconciler)).toBe(before);

    message.set("Deny 한글");
    const append = reconciler.reconcile();
    expect(append.ops).toEqual([["text", reconciler.idOf(md)!, "append", " 한글"]]);
    expect(projectFrame(append, reconciler)).toBe(append);
  } finally {
    reconciler.dispose();
    surface.dispose();
  }
});

test("settings placeholder changes and removals do not rewrite search input", () => {
  const placeholder = signal<string | undefined>("Search other preferences");
  const search = jsx("input", { key: "search", role: "omp.prefs.search", placeholder, text: "😀한글", cursor: 4 });
  const prefs = jsx("prefs", { title: "omp settings", pages: [], page: "appearance", sections: [], children: search });
  const surface = createSurface(() => ({ layer: prefs }));
  const reconciler = new Reconciler(surface, "root", environment, () => { });
  try {
    projectFrame(reconciler.reconcile(), reconciler);
    const id = reconciler.idOf(search)!;
    placeholder.set("Search settings");
    const before = reconciler.reconcile();
    expect(before.ops).toEqual([["set", id, { placeholder: "Search settings" }]]);
    expect(projectFrame(before, reconciler).ops).toEqual([["set", id, { placeholder: "설정 검색" }]]);

    placeholder.set(undefined);
    const removal = reconciler.reconcile();
    expect(removal.ops).toEqual([["set", id, { placeholder: null }]]);
    expect(projectFrame(removal, reconciler)).toBe(removal);
  } finally {
    reconciler.dispose();
    surface.dispose();
  }
});
