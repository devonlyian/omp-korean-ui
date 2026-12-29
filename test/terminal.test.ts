import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { AutocompleteProviderFactory } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/types";
import { buildDoseArgumentCompletions, buildReloadArgumentCompletions } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-completions";
import type { TuiSlashCommandRuntime } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import { SETTINGS_PAGES } from "@oh-my-pi/pi-coding-agent/ui/overlays/settings/pages";
import { TempDir } from "@oh-my-pi/pi-utils";
import { localizeSlashAutocomplete, translateSlashText } from "../src/ko/slash-autocomplete";
import { builtinCommand, commandLead, korean, koreanSetting } from "./korean";

const plugin = path.resolve(import.meta.dir, "..");
const reloadOptions = builtinCommand("reload").subcommands!;

test("/reload options show only the live held state", async () => {
  for (const [headChangeHeld, state] of [[false, "보류 없음"], [true, "보류 중"]] as const) {
    const session = { headChangeHeld };
    const runtime = { ctx: { session, viewSession: session } } as unknown as TuiSlashCommandRuntime;
    const items = buildReloadArgumentCompletions(reloadOptions, runtime)("")!;
    const provider = localizeSlashAutocomplete({
      getSuggestions: async () => ({ items, prefix: "" }),
    } as unknown as Parameters<AutocompleteProviderFactory>[0]);
    const suggestions = await provider.getSuggestions(["/reload "], 0, "/reload ".length);
    expect(suggestions!.items).toHaveLength(reloadOptions.length);
    for (const item of suggestions!.items) {
      expect(item.description).toMatch(new RegExp(`^[^()]*[가-힣][^()]* \\(${state}\\)$`, "u"));
    }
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

  async function waitFor(text: string | RegExp, start = 0): Promise<string> {
    const seen = Promise.withResolvers<string>();
    onOutput = () => {
      const plain = Bun.stripANSI(output.slice(start));
      if (typeof text === "string" ? plain.includes(text) : text.test(plain)) seen.resolve(plain);
    };
    onOutput();
    try {
      return await Promise.race([seen.promise, process.exited.then(code => {
        throw new Error(`Expected ${text} before omp exited with ${code}. Terminal: ${Bun.stripANSI(output).slice(-2400)}`);
      })]);
    } finally {
      onOutput = undefined;
    }
  }

  try {
    await waitFor("Smoke alpha");
    terminal.write("/models");
    await waitFor(/[가-힣][^\n]{0,40}smoke\/alpha/u);
    const subcommand = output.length;
    terminal.write("\x15/session inf");
    await waitFor(commandLead("session", "info"), subcommand);
    const reload = output.length;
    terminal.write("\x15/reload ke");
    const keep = reloadOptions.find(option => option.name === "keep")!;
    await waitFor(`${korean(translateSlashText(keep.description))} (보류 없음)`, reload);
    const dose = output.length;
    terminal.write("\x15/dose of");
    const doseRuntime = { ctx: { viewSession: {} } } as unknown as TuiSlashCommandRuntime;
    await waitFor(korean(translateSlashText(buildDoseArgumentCompletions(doseRuntime)("of")![0]!.description!)), dose);
    const memory = output.length;
    terminal.write("\x15/memory mm");
    await waitFor(commandLead("memory", "mm list"), memory);
    terminal.write("\x15/loop 90s\r");
    await waitFor("Loop mode enabled.", memory);
    const loop = output.length;
    terminal.write("/loop");
    await waitFor(/[가-힣][^\n]{0,40}90초/u, loop);
    terminal.write("\r");
    await waitFor("Loop mode disabled", loop);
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
