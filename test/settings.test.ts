import { expect, spyOn, test } from "bun:test";
import { lookup } from "@oh-my-pi/pi-coding-agent/config/registry";
import "@oh-my-pi/pi-coding-agent/config/all-settings";
import { Settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import { CfgProtocolHandler } from "@oh-my-pi/pi-coding-agent/internal-urls/cfg-protocol";
import { parseInternalUrl } from "@oh-my-pi/pi-coding-agent/internal-urls/parse";
import { SelectorController } from "@oh-my-pi/pi-coding-agent/modes/controllers/selector-controller";
import type { InteractiveModeContext } from "@oh-my-pi/pi-coding-agent/modes/types";
import type { ToolSession } from "@oh-my-pi/pi-coding-agent/tools";
import { jsx } from "@oh-my-pi/pi-tui/jsx-runtime";
import { Reconciler } from "@oh-my-pi/pi-tui/native/reconcile";
import { createSurface } from "@oh-my-pi/pi-tui/surface";
import * as themeLoader from "@oh-my-pi/pi-tui/theme/loader";
import type { TspPrefsProps } from "@oh-my-pi/pi-wire";
import { localizeSettingMetadata } from "../src/ko/settings";
import { projectFrame } from "../src/project-frame";
import { installSettingsScope } from "../src/settings-scope";
import { korean } from "./korean";

test("Korean labels fit the settings metadata while schema metadata keeps its canonical values", () => {
  const mouse = lookup("tui.mouse")!;
  const metadata = mouse.ui!;
  const schemaLabel = metadata.label;
  const localized = localizeSettingMetadata(mouse.id, metadata);
  korean(localized.label);
  expect(localized.tab).toBe(metadata.tab);
  expect(localized.group).toBe(metadata.group);
  expect(mouse.ui?.label).toBe(schemaLabel);
  expect(schemaLabel).not.toMatch(/[가-힣]/u);
  expect(mouse.default).toBe(false);

  const mode = lookup("tools.approvalMode")!;
  const english = mode.ui!;
  const translated = localizeSettingMetadata(mode.id, english);
  if (!english.options || english.options === "runtime" || !translated.options || translated.options === "runtime") throw new Error("approval choices missing");
  expect(translated.options.map(option => option.value)).toEqual(mode.enumValues);
  expect(translated.options[0]?.label).not.toBe(english.options[0]?.label);
  expect(mode.ui).toBe(english);
});

test("cfg metadata stays English in asynchronous work started by the settings selector", async () => {
  const settings = Settings.isolated({ "tui.mouse": true });
  const session = { settings } as ToolSession;
  const themes = spyOn(themeLoader, "listThemes").mockResolvedValue([]);
  const read = new CfgProtocolHandler();
  const uri = parseInternalUrl("cfg://tui.mouse");
  const preventMount = new Error("stop after starting the deferred read");
  let fromSelector: Promise<{ content: unknown }> | undefined;
  const ctx = {
    shell: { host: { native: true } },
    sessionManager: { getSessionId: () => "settings-test" },
    session: {
      hasPendingDeferredExtensions: true,
      loadDeferredExtensions() {
        fromSelector = read.resolve(uri, { session });
        throw preventMount;
      },
    },
  } as unknown as InteractiveModeContext;
  const stop = installSettingsScope(ctx.sessionManager)!;
  try {
    expect(() => new SelectorController(ctx).showSettingsSelector()).toThrow(preventMount);
    const inside = await fromSelector!;
    const concurrent = await read.resolve(uri, { session });
    expect(inside.content).toBe(concurrent.content);
    expect(inside.content).toContain("tui.mouse: true");
    expect(inside.content).not.toMatch(/[가-힣]/u);
  } finally {
    themes.mockRestore();
    stop();
  }
});

test("prefs translate display fields while draft offsets and action values survive the wire", () => {
  const sections: TspPrefsProps["sections"] = [{
    id: "display", title: "Display",
    rows: [
      { id: "tui.mouse", label: "마우스 클릭으로 포커스 이동", hint: "도움말 $OMP_MOUSE overrides this setting while it is set.", defaultLabel: "Off", control: { k: "switch", on: true } },
      { id: "tui.screen", label: "Screen", control: { k: "choice", value: "fullscreen", options: [{ value: "fullscreen", label: "Fullscreen" }] } },
      { id: "custom", label: "Deny", control: { k: "text", value: "•••", secret: true } },
    ],
  }];
  const editing = { row: "custom", draft: "Deny 😀한글", cursor: 7 };
  const search = jsx("input", { key: "search", role: "omp.prefs.search", text: "tui.mouse 😀", cursor: 12, placeholder: "Search settings" });
  const prefs = jsx("prefs", {
    title: "omp settings", pages: [{ id: "appearance", label: "Appearance" }], page: "appearance",
    query: "tui.mouse 😀", focus: "tui.mouse", sections, editing, children: [search],
  });
  const surface = createSurface(() => ({ layer: prefs }));
  const reconciler = new Reconciler(surface, "root", { cols: () => 100, rows: () => 40, hasFeature: () => true }, () => { });
  try {
    const frame = reconciler.reconcile();
    const projected = projectFrame(frame, reconciler);
    const node = projected.ops.find(op => op[0] === "add" && op[1] === reconciler.idOf(prefs));
    if (node?.[0] !== "add" || node[4].k !== "prefs") throw new Error("missing prefs node");
    const props = node[4].p!;
    expect(props.title).toBe("omp 설정");
    expect(props.pages[0]).toEqual({ id: "appearance", label: "모양" });
    expect(props.editing).toBe(editing);
    expect(props.query).toBe("tui.mouse 😀");
    expect(props.focus).toBe("tui.mouse");
    expect(props.sections[0]?.id).toBe("display");
    expect(props.sections[0]?.title).toBe("화면 표시");
    expect(props.sections[0]?.rows[0]).toMatchObject({ id: "tui.mouse", hint: expect.stringContaining("$OMP_MOUSE"), defaultLabel: "꺼짐", control: { k: "switch", on: true } });
    expect(props.sections[0]?.rows[1]?.control).toMatchObject({ k: "choice", value: "fullscreen", options: [{ value: "fullscreen", label: expect.stringMatching(/[가-힣]/u) }] });
    expect(props.sections[0]?.rows[2]).toBe(sections[0]?.rows[2]);
    expect(node[4].c?.[0]?.p).toMatchObject({ placeholder: "설정 검색", text: "tui.mouse 😀", cursor: 12 });
    const partial = { ops: [["set", node[1], { query: "Deny", editing }]] as typeof frame.ops, blobs: frame.blobs };
    expect(projectFrame(partial, reconciler)).toBe(partial);
  } finally {
    reconciler.dispose();
    surface.dispose();
  }
});
