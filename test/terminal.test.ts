import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { AutocompleteProviderFactory } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/types";
import { buildDoseArgumentCompletions, buildReloadArgumentCompletions } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-completions";
import type { TuiSlashCommandRuntime } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import { SETTINGS_PAGES } from "@oh-my-pi/pi-coding-agent/ui/overlays/settings/pages";
import { TempDir } from "@oh-my-pi/pi-utils";
import { localizeSlashAutocomplete, translateSlashText } from "../src/ko/slash-autocomplete";
import { builtinCommand, commandLead, commandState, korean, koreanSetting, smokeModel } from "./korean";

const plugin = path.resolve(import.meta.dir, "..");
const reloadOptions = builtinCommand("reload").subcommands!;

test("/reload options show only the live held state", async () => {
  // A state set apart from the sentence. Prose such as "보류 중인 변경" is not one.
  const marker = /\(보류 (?:중|없음)\)|보류 (?:중|없음)(?: ·|$)/u;
  for (const [headChangeHeld, state] of [[false, "보류 없음"], [true, "보류 중"]] as const) {
    const session = { headChangeHeld };
    const runtime = { ctx: { session, viewSession: session } } as unknown as TuiSlashCommandRuntime;
    const items = buildReloadArgumentCompletions(reloadOptions, runtime)("")!;
    const provider = localizeSlashAutocomplete({
      getSuggestions: async () => ({ items, prefix: "" }),
    } as unknown as Parameters<AutocompleteProviderFactory>[0]);
    const suggestions = await provider.getSuggestions(["/reload "], 0, "/reload ".length);
    expect(suggestions!.items).toHaveLength(reloadOptions.length);
    for (const [i, item] of suggestions!.items.entries()) {
      const description = korean(translateSlashText(reloadOptions[i]!.description));
      expect(item.description).toBe(`${state} · ${description}`);
      expect(description).not.toMatch(marker);
    }
  }
});

test("live command states keep their meaning and numbers in Korean", () => {
  const speed = (fast: boolean) => ({ viewSession: { isUltrafastModeEnabled: () => false, isFastModeEnabled: () => fast } });
  commandState("fast", { viewSession: { model: smokeModel("alpha") } }, "unavailable");
  commandState("fast", speed(true), "on");
  commandState("fast", speed(false), "off");
  commandState("loop", { loopModeEnabled: false }, "off");
  commandState("loop", { loopModeEnabled: true, loopModePaused: true }, "paused");
  for (const remaining of [5, 2]) {
    const text = commandState("loop", { loopModeEnabled: true, loopLimit: { kind: "iterations", initial: 7, remaining } }, "on");
    expect(text.match(/\d+/gu)!.map(Number).sort()).toEqual([remaining, 7]);
    // "2회 남음" or "남은 횟수 2".
    const left = /(\d+)\D{0,3}남|남\D*(\d+)/u.exec(text)!;
    expect(Number(left[1] ?? left[2])).toBe(remaining);
  }
});

test("omp slash commands and Korean settings work in a plain terminal", async () => {
  const omp = Bun.which("omp");
  if (!omp) throw new Error("omp must be on PATH");
  await using dir = await TempDir.create("@omp-ko-pty-");
  const home = dir.join("home");
  const agent = dir.join("agent");
  await fs.mkdir(home);
  await Bun.write(path.join(agent, "models.yml"), JSON.stringify({
    providers: {
      smoke: {
        baseUrl: "http://127.0.0.1:1/v1", apiKey: "unused", api: "openai-completions",
        models: [{ id: "alpha", name: "Smoke alpha", input: ["text"], contextWindow: 32768, maxTokens: 4096 }],
      }
    },
  }));
  await Bun.write(path.join(agent, "config.yml"), JSON.stringify({ startup: { checkUpdate: false } }));

  let output = "";
  let onOutput: (() => void) | undefined;
  const decoder = new TextDecoder();
  await using terminal = new Bun.Terminal({
    cols: 80,
    rows: 45,
    data(_terminal, bytes) {
      output += decoder.decode(bytes, { stream: true });
      onOutput?.();
    },
  });
  const process = Bun.spawn([omp, "--no-extensions", "-e", plugin, "--no-session", "--no-title", "--model", "smoke/alpha"], {
    terminal, cwd: dir.path(), timeout: 12_000,
    env: {
      PATH: Bun.env.PATH,
      HOME: home,
      PI_CONFIG_DIR: dir.join("config"),
      PI_CODING_AGENT_DIR: agent,
      PI_TEST_RUNTIME: "1",
      OMP_SKIP_SETUP: "1",
      TERM: "xterm-256color",
      LANG: "en_US.UTF-8",
      SHELL: "/bin/sh",
    },
  });

  async function waitFor(text: string | readonly string[], start = 0): Promise<string> {
    const wanted = typeof text === "string" ? [text] : text;
    const seen = Promise.withResolvers<string>();
    onOutput = () => {
      const plain = Bun.stripANSI(output.slice(start));
      if (wanted.some(text => plain.includes(text))) seen.resolve(plain);
    };
    onOutput();
    try {
      return await Promise.race([seen.promise, process.exited.then(code => {
        throw new Error(`Expected ${JSON.stringify(wanted)} before omp exited with ${code}. Terminal: ${Bun.stripANSI(output).slice(-2400)}`);
      })]);
    } finally {
      onOutput = undefined;
    }
  }

  // The dropdown reads the state once, when it opens. Showing another command first makes it open again.
  async function loopChanges(from: string, to: string): Promise<void> {
    for (let shown = ""; !shown.includes(to);) {
      const other = output.length;
      terminal.write("\x15/session inf");
      await waitFor(commandLead("session", "info"), other);
      const loop = output.length;
      terminal.write("\x15/loop");
      shown = await waitFor([from, to], loop);
    }
  }

  try {
    await waitFor("Smoke alpha");
    terminal.write("/models");
    await waitFor(commandState("model", { viewSession: { model: smokeModel("alpha") } }));
    const subcommand = output.length;
    terminal.write("\x15/session inf");
    await waitFor(commandLead("session", "info"), subcommand);
    const reload = output.length;
    terminal.write("\x15/reload ke");
    const keep = reloadOptions.find(option => option.name === "keep")!;
    await waitFor(`보류 없음 · ${korean(translateSlashText(keep.description)).slice(0, 12)}`, reload);
    const dose = output.length;
    terminal.write("\x15/dose of");
    const doseRuntime = { ctx: { viewSession: {} } } as unknown as TuiSlashCommandRuntime;
    await waitFor(korean(translateSlashText(buildDoseArgumentCompletions(doseRuntime)("of")![0]!.description!)), dose);
    const memory = output.length;
    terminal.write("\x15/memory mm");
    await waitFor(commandLead("memory", "mm list"), memory);
    terminal.write("\x15/loop 90s\r");
    const loopOff = commandState("loop", { loopModeEnabled: false }, "off");
    const loopOn = commandState("loop", { loopModeEnabled: true, loopLimit: { kind: "duration", durationMs: 90_000 } }, "on");
    expect(loopOn).toContain("90");
    await loopChanges(loopOff, loopOn);
    terminal.write("\r");
    await loopChanges(loopOn, loopOff);
    terminal.write("\x15/settings");
    await waitFor(commandLead("settings"));
    const opened = output.length;
    terminal.write("\r");
    // The terminal window painter draws this caption itself.
    await waitFor("미리보기", opened);
    // The search hint in the footer is painted last.
    const settings = await waitFor("검색", opened);
    expect(settings).toContain("설정");
    expect(settings).not.toContain(SETTINGS_PAGES.appearance.label);

    const search = output.length;
    const mouse = koreanSetting("tui.mouse");
    terminal.write(`\x1b[200~${mouse.label}\x1b[201~`);
    await waitFor(mouse.rows[0]!, search);

    // Ctrl+U clears the previous query.
    const description = output.length;
    terminal.write("\x15\x1b[200~snapcompact.systemPrompt\x1b[201~");
    await waitFor(koreanSetting("snapcompact.systemPrompt").rows.at(-1)!, description);

    const backends = output.length;
    terminal.write("\x15\x1b[200~images.urls.backends\x1b[201~");
    const urlBackends = koreanSetting("images.urls.backends");
    await waitFor(urlBackends.label, backends);
    terminal.write("\r\x1b[F");
    await waitFor(urlBackends.option("named-cloudflared"), backends);
  } finally {
    if (process.exitCode === null) process.kill();
    await process.exited;
  }
}, 16_000);
