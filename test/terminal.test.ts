import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { AutocompleteProviderFactory } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/types";
import { buildReloadArgumentCompletions } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-completions";
import { BUILTIN_SLASH_COMMAND_DEFS, type TuiSlashCommandRuntime } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import { TempDir } from "@oh-my-pi/pi-utils";
import { localizeSlashAutocomplete, translateSlashText } from "../src/ko/slash-autocomplete";

const plugin = path.resolve(import.meta.dir, "..");
const reloadOptions = BUILTIN_SLASH_COMMAND_DEFS.find(command => command.name === "reload")!.subcommands!;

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

  async function waitFor(text: string, start = 0): Promise<string> {
    const seen = Promise.withResolvers<string>();
    onOutput = () => {
      const plain = Bun.stripANSI(output.slice(start));
      if (plain.includes(text)) seen.resolve(plain);
    };
    onOutput();
    try {
      return await Promise.race([seen.promise, process.exited.then(code => {
        throw new Error(`Expected ${JSON.stringify(text)} before omp exited with ${code}. Terminal: ${Bun.stripANSI(output).slice(-2400)}`);
      })]);
    } finally {
      onOutput = undefined;
    }
  }

  try {
    await waitFor("Smoke alpha");
    terminal.write("/models");
    await waitFor("모델: smoke/alpha");
    const subcommand = output.length;
    terminal.write("\x15/session inf");
    await waitFor("세션 정보와 통계 보기", subcommand);
    const reload = output.length;
    terminal.write("\x15/reload ke");
    const keep = reloadOptions.find(option => option.name === "keep")!;
    await waitFor(`${translateSlashText(keep.description)} (보류 없음)`, reload);
    const dose = output.length;
    terminal.write("\x15/dose of");
    await waitFor("뉴런 활성도 조정 중지", dose);
    const memory = output.length;
    terminal.write("\x15/memory mm");
    await waitFor("현재 저장소의 멘탈 모델 목록 보기", memory);
    terminal.write("\x15/loop 90s\r");
    await waitFor("Loop mode enabled.", memory);
    const loop = output.length;
    terminal.write("/loop");
    await waitFor("반복 모드: 켜짐 (90초 제한)", loop);
    terminal.write("\r");
    await waitFor("Loop mode disabled", loop);
    terminal.write("\x15/settings");
    await waitFor("설정 메뉴 열기");
    terminal.write("\r");
    const settings = await waitFor("omp 설정");
    expect(settings).toContain("모양");
    // The terminal window painter draws this caption itself.
    await waitFor("미리보기:");

    const search = output.length;
    terminal.write("\x1b[200~마우스 클릭으로 포커스 이동\x1b[201~");
    await waitFor("메인 세션에서 마우스 클릭", search);

    const closeMouseSearch = output.length;
    terminal.write("\x1b");
    await waitFor("입력해 검색", closeMouseSearch);
    const description = output.length;
    terminal.write("\x1b[200~snapcompact.systemPrompt\x1b[201~");
    await waitFor("적용되지 않습니다.", description);

    const closeDescriptionSearch = output.length;
    terminal.write("\x1b");
    await waitFor("입력해 검색", closeDescriptionSearch);
    const backends = output.length;
    terminal.write("\x1b[200~images.urls.backends\x1b[201~");
    await waitFor("1건", backends);
    terminal.write("\r\x1b[F");
    await waitFor("Cloudflare 이름 지정 터널", backends);
  } finally {
    if (process.exitCode === null) process.kill();
    await process.exited;
  }
}, 16_000);
