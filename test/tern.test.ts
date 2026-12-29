import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { $ } from "bun";
import { TempDir } from "@oh-my-pi/pi-utils";
import { hotkeyGroups } from "@oh-my-pi/pi-coding-agent/ui/keys/hotkeys";
import { SETTINGS_PAGES } from "@oh-my-pi/pi-coding-agent/ui/overlays/settings/pages";
// The package exports only its .ts sources.
import { GIT_SHORTCUTS } from "../node_modules/@oh-my-pi/pi-coding-agent/src/ui/apps/git/help.tsx";
import { commandLead, commandState, englishSetting, koreanSetting, smokeModel } from "./korean";

interface Element {
  text?: string;
  title?: string;
  rect: [number, number, number, number];
}
interface Reply {
  ok: boolean;
  error?: string;
  nodes?: Element[];
}

const plugin = path.resolve(import.meta.dir, "..");
const binary = Bun.which("omp");
const tern = Bun.which("tern");
const selectAll = process.platform === "darwin" ? "Meta+a" : "Ctrl+a";
const quoteArg = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
const isEnglish = (text = "") => /[a-z]/iu.test(text) && !/[가-힣]/u.test(text);
// Tern shows the text after the first colon as the item's state.
const stateValue = (state: string) => state.slice(state.indexOf(": ") + 2);

const probePrompt = "Request the isolated read fixture.";
const probeId = "call_korean_read_probe";

interface ApprovalFixture {
  server: { url: URL; stop(closeActiveConnections?: boolean): void | Promise<void> };
  reply: Promise<string>;
  requests: readonly string[];
}

function approvalFixture(): ApprovalFixture {
  const reply = Promise.withResolvers<string>();
  let proposed = false;
  const requests: string[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(request) {
      if (new URL(request.url).pathname !== "/v1/chat/completions") return new Response(null, { status: 404 });
      const body: { model: string; messages: { role: string; content: unknown; tool_call_id?: string }[]; tools?: { function?: { name: string } }[] } = await request.json();
      const result = body.messages.find(message => message.role === "tool" && message.tool_call_id === probeId);
      if (result) reply.resolve(typeof result.content === "string" ? result.content : JSON.stringify(result.content));
      const submitted = body.messages.some(message => message.role === "user" && JSON.stringify(message.content)?.includes(probePrompt));
      const offered = body.tools?.some(tool => tool.function?.name === "probe_read") === true;
      requests.push(`submitted=${submitted} offered=${offered} result=${Boolean(result)}`);
      const needsTool = !proposed && submitted && offered;
      if (needsTool) proposed = true;
      const delta = needsTool ? {
        role: "assistant", tool_calls: [{
          index: 0, id: probeId, type: "function", function: {
            name: "probe_read", arguments: JSON.stringify({ path: "Deny.txt" }),
          }
        }]
      } : { role: "assistant", content: "Fixture complete." };
      const event = (change: object, finish: string | null) => `data: ${JSON.stringify({
        id: "korean-test", object: "chat.completion.chunk", model: body.model, created: 1,
        choices: [{ index: 0, delta: change, finish_reason: finish }],
      })}\n\n`;
      return new Response(event(delta, null) + event({}, needsTool ? "tool_calls" : "stop") + "data: [DONE]\n\n", {
        headers: { "Content-Type": "text/event-stream" },
      });
    },
  });
  return { server, reply: reply.promise, requests };
}

async function withTern(run: (harness: {
  ctl: (...args: string[]) => Promise<Reply>;
  enterText: (text: string) => Promise<Reply>;
  click: (element: Element) => Promise<Reply>;
  visible: (selector: string, match: (node: Element) => boolean, description: string) => Promise<Element>;
  hidden: (selector: string, description: string) => Promise<void>;
  launch: (args: readonly string[], relaunchMarker?: string) => Promise<void>;
  env: Record<string, string>;
  cwd: string;
}, approval?: ApprovalFixture) => Promise<void>, withApproval = false): Promise<void> {
  if (!tern || !binary) throw new Error("Tern and a supported omp must be on PATH");
  await using dir = await TempDir.create("@omp-ko-tern-");
  const socket = dir.join("control.sock");
  const home = dir.join("home");
  const agent = dir.join("agent");
  const cwd = dir.join("workspace");
  const approval = withApproval ? approvalFixture() : undefined;
  const executionLog = dir.join("read-executions.txt");
  await fs.mkdir(home);
  await fs.mkdir(cwd);
  const transpilerCache = dir.join("transpiler-cache");
  await fs.mkdir(transpilerCache);
  const env = {
    PATH: process.env.PATH ?? "",
    LANG: "en_US.UTF-8",
    SHELL: "/bin/sh",
    HOME: home,
    TERN_CONFIG_DIR: dir.join("tern"),
    PI_CONFIG_DIR: dir.join("config"),
    PI_CODING_AGENT_DIR: agent,
    PI_TEST_RUNTIME: "1",
    BUN_RUNTIME_TRANSPILER_CACHE_PATH: transpilerCache,
    OMP_KO_TEST_EXECUTIONS: executionLog,
    OMP_SKIP_SETUP: "1",
    TERM: "xterm-256color",
    TERM_PROGRAM: "tern",
  };
  await Bun.write(path.join(agent, "models.yml"), JSON.stringify({
    providers: {
      smoke: {
        baseUrl: approval ? `${approval.server.url.origin}/v1` : "http://127.0.0.1:1/v1", apiKey: "unused", api: "openai-completions",
        models: ["alpha", "beta"].map(id => ({
          id, name: `Smoke ${id}`, reasoning: true, input: ["text"], contextWindow: 32768, maxTokens: 4096,
        })),
      }
    },
  }));
  await Bun.write(path.join(agent, "config.yml"), JSON.stringify({
    modelRoles: { default: "smoke/alpha" },
    composer: { predictions: false },
    ...(withApproval ? { tools: { approval: { probe_read: "prompt" } } } : {}),
    startup: { checkUpdate: false },
  }));
  if (approval) {
    await Bun.write(path.join(agent, "tools", "probe-read", "index.ts"), Bun.file(path.join(import.meta.dir, "fixtures", "probe-read.ts")));
    await Bun.write(executionLog, "");
  }
  const log = Bun.file(dir.join("tern.log"));
  const server = Bun.spawn([tern, "serve", "--control", socket, "--out", dir.path()], {
    cwd, env, stdin: "ignore", stdout: "ignore", stderr: log, timeout: 80_000,
  });

  async function ctl(...args: string[]): Promise<Reply> {
    const result = await $`${tern} ctl --control ${socket} ${args}`.env(env).quiet();
    const reply = result.json() as Reply;
    if (!reply.ok) throw new Error(`${args[0]}: ${reply.error}`);
    return reply;
  }
  const enterText = (text: string) => ctl("type", JSON.stringify(text));
  const click = ({ rect: [x, y, w, h] }: Element) => ctl("click", String(x + w / 2), String(y + h / 2));
  async function visible(selector: string, match: (node: Element) => boolean, description: string) {
    const deadline = performance.now() + 8_000;
    let last: Element[] = [];
    let previous: Element | undefined;
    do {
      last = (await ctl("tree", selector)).nodes ?? [];
      const node = last.find(match);
      if (node && previous && node.rect.every((edge, i) => Math.abs(edge - previous!.rect[i]!) < 1)) return node;
      previous = node;
      // Tern publishes the DOM on a separate process's clock.
      await Bun.sleep(25);
    } while (performance.now() < deadline && server.exitCode === null);
    throw new Error(`Expected ${description}; ${selector}: ${JSON.stringify(last).slice(0, 1600)}`);
  }
  async function hidden(selector: string, description: string): Promise<void> {
    const deadline = performance.now() + 8_000;
    while ((await ctl("tree", selector)).nodes?.some(node => node.rect[2] > 0 && node.rect[3] > 0)) {
      if (performance.now() >= deadline) throw new Error(`Still visible: ${description}`);
      // Tern publishes dismissal on its own clock.
      await Bun.sleep(25);
    }
  }
  async function launch(args: readonly string[], relaunchMarker?: string): Promise<void> {
    const argv = ["env", "-i", ...Object.entries(env).map(([name, value]) => `${name}=${value}`), binary!, ...args];
    const command = argv.map(quoteArg).join(" ");
    const run = relaunchMarker ? `{ ${command}; printf ready > ${quoteArg(relaunchMarker)}; ${command}; }` : command;
    await enterText(`cd ${quoteArg(cwd)} && ${run}`);
    await ctl("key", "Enter");
  }

  try {
    const deadline = performance.now() + 8_000;
    while (!(await fs.stat(socket).catch(() => undefined))) {
      if (performance.now() >= deadline || server.exitCode !== null) throw new Error("Tern control socket unavailable");
      // Tern binds the socket on startup in the separate process.
      await Bun.sleep(25);
    }
    await ctl("size", "1200", "800", "2");
    await ctl("reduce-motion", "on");
    await ctl("ready");
    await run({ ctl, enterText, click, visible, hidden, launch, env, cwd }, approval);
  } catch (error) {
    if (await log.exists()) console.error((await log.text()).slice(-2000));
    if (approval) console.error(`Local model calls: ${approval.requests.join(", ")}`);
    const diagnostic = await ctl("tree", ".sf-text, .sf-editor, .sf-row.sf-act, .sf-prefs, [data-role='omp.prefs.search']").catch(() => undefined);
    console.error(JSON.stringify(diagnostic?.nodes ?? []).slice(0, 5000));
    throw error;
  } finally {
    if (server.exitCode === null) await ctl("quit").catch(() => server.kill());
    await server.exited;
    await approval?.server.stop(true);
  }
}

test("explicit loading shows Korean slash descriptions in the composer", async () => {
  await withTern(async ({ ctl, click, enterText, visible, launch }) => {
    await launch(["--no-extensions", "-e", plugin, "--no-session", "--model", "smoke/alpha"]);
    const composer = '[data-role="omp.editor"]';
    const modelChip = (name: string) => visible(".sf-row.sf-act", node => node.text === `Smoke ${name}`, `model ${name}`);
    await visible(composer, node => node.rect[2] > 0, "startup composer");
    const { text: placeholder } = await visible(".sf-editor", node => isEnglish(node.text), "English composer placeholder");
    await enterText("Deny 한글");
    await visible(".sf-editor", node => node.text === "Deny 한글", "unchanged draft");
    await click(await modelChip("alpha"));
    await visible(".sf-layer > .sf-picker", node => node.rect[2] > 0, "model picker");
    await enterText("smoke/beta");
    await visible(".pk-search", node => node.text === "smoke/beta", "model query");
    await click(await visible(".pk-row.sel", node => node.text?.includes("beta") === true, "beta model option"));
    await modelChip("beta");
    const deadline = performance.now() + 8_000;
    while ((await ctl("tree", ".sf-layer > .sf-picker")).nodes?.length) {
      if (performance.now() >= deadline) throw new Error("model picker did not close");
      await Bun.sleep(25);
    }
    await visible(".sf-editor", node => node.text === "Deny 한글", "draft after model switch");
    await ctl("key", selectAll);
    await ctl("key", "BackSpace");
    await visible(".sf-editor", node => node.text === placeholder, "the same placeholder after clearing the draft");
    await visible('[data-role="omp.welcome.tip-text"]', node => isEnglish(node.text), "English welcome tip");
    const suggestions = '[data-role="omp.autocomplete"] .sf-item';
    await enterText("/models");
    await visible(suggestions, node => node.text?.includes("models") === true &&
      node.text.includes(commandLead("model")) && node.text.includes("smoke/beta"), "translated alias description and active model");
    await ctl("key", selectAll);
    await ctl("key", "BackSpace");
    // The fixture provider has no service-tier family, so omp reports Fast as unavailable for it.
    const unavailable = stateValue(commandState("fast", { viewSession: { model: smokeModel("beta") } }, "unavailable"));
    await enterText("/fast");
    await visible(suggestions, node => node.text?.includes("fast") === true &&
      node.text.includes(commandLead("fast")) && node.text.includes(unavailable), "translated static description and live mode state");
    await ctl("key", selectAll);
    await ctl("key", "BackSpace");
    await enterText("/loop 3 --until 'true # ready, now'");
    await ctl("key", "Enter");
    await visible(".sf-editor", node => !node.text?.includes("/loop"), "empty composer after enabling the loop");
    await enterText("/loop");
    const looping = stateValue(commandState("loop", {
      loopModeEnabled: true, loopLimit: { kind: "iterations", initial: 3, remaining: 3 },
      loopCondition: { until: true, command: "true # ready, now" },
    }, "on"));
    await visible(suggestions, node => node.text?.includes(looping) === true, "localized loop count and condition");
    await ctl("key", "Enter");
    await visible(".sf-editor", node => !node.text?.includes("/loop"), "empty composer after disabling the loop");
    const stopped = stateValue(commandState("loop", { loopModeEnabled: false }, "off"));
    await enterText("/loop");
    await visible(suggestions, node => node.text?.includes("loop") === true && node.text.includes(stopped), "localized disabled loop");
    await ctl("key", selectAll);
    await ctl("key", "BackSpace");
    await ctl("size", "780", "900", "2");
    await enterText("/session inf");
    await visible(suggestions, node => node.text?.includes("info") === true &&
      node.text.includes(commandLead("session", "info")), "translated subcommand description");
    await ctl("key", "Tab");
    await visible(".sf-editor", node => node.text?.trim() === "/session info", "command syntax after Tab completion");
    await ctl("key", selectAll);
    await ctl("key", "BackSpace");
    await enterText("/settings");
    await visible(suggestions, node => node.text?.includes("settings") === true &&
      node.text.includes(commandLead("settings")), "translated slash command description");
    await ctl("key", "Enter");
    await visible('[data-role="omp.prefs.search"]', node => node.text?.includes("검색") === true, "Korean settings search");
  });
}, 25_000);

test("a linked extension searches and persists the same typed preference across launches", async () => {
  await withTern(async ({ ctl, click, enterText, visible, launch, env, cwd }) => {
    await $`${binary!} plugin link ${plugin}`.env(env).cwd(cwd).quiet();
    const editor = '[data-role="omp.editor"]';
    const search = '[data-role="omp.prefs.search"]';
    const { label } = koreanSetting("tui.mouse");
    const command = async (text: string) => {
      await enterText(text);
      await ctl("key", "Enter");
    };
    const isSetting = (node: Element) => node.text?.startsWith(label) === true && node.rect[2] > 0;
    const openSettings = async () => {
      await command("/settings");
      return visible(search, node => node.rect[2] > 0, "settings search field");
    };
    const lookup = async (query: string) => {
      await click(await visible(search, node => node.rect[2] > 0, "active search field"));
      await ctl("key", selectAll);
      await enterText(query);
      await visible(search, node => node.text === query, `settings query ${query}`);
      return visible(".sf-prefs .pf-row", isSetting, `mouse setting for ${query}`);
    };
    const relaunch = path.join(env.PI_CODING_AGENT_DIR!, "relaunched");
    await launch([], relaunch);
    await visible(editor, node => node.rect[2] > 0, "first linked launch prepaint");
    await enterText("Deny 한글");
    await visible(".sf-row.sf-act", node => node.text === "Smoke alpha", "first linked session ready");
    await visible(".sf-editor", node => node.text === "Deny 한글", "draft kept through startup");
    await ctl("key", selectAll);
    await ctl("key", "BackSpace");
    await visible(".sf-editor", node => isEnglish(node.text) && !"Deny 한글".includes(node.text!.trim()), "English placeholder on first linked launch");
    await openSettings();
    await visible(".sf-prefs", node => node.text?.includes("설정") === true && !node.text.includes(SETTINGS_PAGES.appearance.label), "Korean settings page");
    await lookup(label);
    const row = await lookup("tui.mouse");
    const isMouseSwitch = (node: Element) => {
      const center = node.rect[1] + node.rect[3] / 2;
      return node.rect[2] > 0 && center >= row.rect[1] && center <= row.rect[1] + row.rect[3];
    };
    const toggle = await visible('.pf-row [role="switch"]', isMouseSwitch, "mouse focus switch");
    await click(toggle);
    await visible('.pf-row [role="switch"].on', isMouseSwitch, "mouse focus enabled in Tern");
    const persisted = performance.now() + 4_000;
    const readMouseSetting = async (): Promise<{ key: string; value: unknown }> => {
      const response = await $`${binary!} config get tui.mouse --json`.env(env).cwd(cwd).quiet();
      return response.json();
    };
    let result = await readMouseSetting();
    while (result.value !== true && performance.now() < persisted) {
      // omp debounces the settings write in the separate process.
      await Bun.sleep(25);
      result = await readMouseSetting();
    }
    expect(result).toMatchObject({ key: "tui.mouse", type: "boolean", value: true, description: englishSetting("tui.mouse").description });
    await click(await visible(".pf-close", node => node.rect[2] > 0, "close settings button"));
    await visible(editor, node => node.rect[2] > 0, "composer after closing settings");
    await openSettings();
    expect((await ctl("tree", ".sf-prefs")).nodes?.length).toBe(1);
    await click(await visible(".pf-close", node => node.rect[2] > 0, "close settings button"));
    const cache = env.BUN_RUNTIME_TRANSPILER_CACHE_PATH!;
    const cached = (await fs.readdir(cache)).sort();
    expect(cached.length).toBeGreaterThan(0);
    await command("/quit");
    const deadline = performance.now() + 8_000;
    while (!(await Bun.file(relaunch).exists())) {
      if (performance.now() >= deadline) throw new Error("shell did not start the second omp process");
      await Bun.sleep(25);
    }
    await visible(".sf-row.sf-act", node => node.text === "Smoke alpha", "second linked session ready");
    await openSettings();
    await lookup("tui.mouse");
    expect((await $`${binary!} config get tui.mouse --json`.env(env).cwd(cwd).quiet()).json()).toMatchObject({ key: "tui.mouse", value: true });
    expect((await fs.readdir(cache)).sort()).toEqual(cached);
  });
}, 50_000);

test("Git and shortcuts keep English controls and their actions across pane sizes", async () => {
  await withTern(async ({ ctl, click, enterText, hidden, visible, launch, env, cwd }) => {
    await $`git init --initial-branch=main`.env(env).cwd(cwd).quiet();
    await Bun.write(path.join(cwd, ".git", "info", "exclude"), "/.omp/\n");
    await Bun.write(path.join(cwd, "Deny.txt"), "Original English first file\n");
    await Bun.write(path.join(cwd, "Next.txt"), "Original English next file\n");
    await $`git add Deny.txt Next.txt`.env(env).cwd(cwd).quiet();
    await $`git -c user.name=Fixture -c user.email=fixture@example.invalid -c commit.gpgsign=false commit -m Fixture`.env(env).cwd(cwd).quiet();
    await Bun.write(path.join(cwd, "Deny.txt"), "Deny\nEnglish first change\n");
    await Bun.write(path.join(cwd, "Next.txt"), "English next change\n");
    await $`${binary!} plugin link ${plugin}`.env(env).cwd(cwd).quiet();
    await launch([]);
    await visible(".sf-row.sf-act", node => node.text === "Smoke alpha", "active local fixture model");
    const command = async (text: string) => {
      await ctl("key", selectAll);
      await enterText(text);
      await ctl("key", "Enter");
    };
    await command("/git");
    const first = (node: Element) => node.text?.includes("Deny.txt") === true && node.rect[2] > 0;
    const diff = '[data-role="omp.app.git.diff"]';
    await click(await visible('[data-role^="omp.app.git.file-d"]', first, "Deny.txt in Git"));
    await visible(diff, node => node.text?.includes("English first change") === true, "unchanged English diff");
    await ctl("key", "?");
    const help = '[data-role="omp.overlay.hotkeys"]';
    const nextChange = GIT_SHORTCUTS.flatMap(group => group.rows).find(row => row.keys.includes("alt+down"))!.label;
    await visible(`${help} .sf-table *`, node => node.text === nextChange, "English Git shortcut description");
    await ctl("key", "?");
    await hidden(help, "Git shortcuts after pressing ?");
    await click(await visible('[title^="Next change ("]', node => node.rect[2] > 0, "next change tooltip"));
    await visible(diff, node => node.text?.includes("English next change") === true, "next changed file");
    await ctl("size", "780", "900", "2");
    await visible('[data-role="omp.app.git-narrow"]', node => node.rect[2] > 0, "narrow Git layout");
    await click(await visible('[title^="Previous change ("]', node => node.rect[2] > 0, "previous change at narrow width"));
    await visible(diff, node => node.text?.includes("English first change") === true, "narrow hunk navigation");
    await visible('[data-role^="omp.app.git.file-d"]', node => node.text?.includes("Next.txt") === true && node.rect[3] > 0, "next file row at narrow width");
    await ctl("key", "]");
    await visible(diff, node => node.text?.includes("English next change") === true, "selection at narrow width");
    await click(await visible('[title^="Close ("]', node => node.rect[2] > 0, "close narrow Git button"));
    await hidden(diff, "Git after clicking Close");
    await command("/hotkeys");
    const unbound = { keysFor: () => [] } as unknown as Parameters<typeof hotkeyGroups>[0];
    const send = hotkeyGroups(unbound).flatMap(group => group.rows)
      .find(row => row.keys.some(part => "keys" in part && part.keys.includes("enter")))!.action;
    await visible(`${help} .sf-table *`, node => node.text?.endsWith(send) === true && /^(?:enter|↵|⏎)/iu.test(node.text), "English hotkey row with its Enter binding");
    await ctl("key", "Escape");
    await hidden(help, "hotkeys after Escape");
  });
}, 35_000);

test("the English Deny button closes approval without executing the read", async () => {
  await withTern(async ({ ctl, click, enterText, hidden, visible, launch, env, cwd }, approval) => {
    await Bun.write(path.join(cwd, "Deny.txt"), "This must not be read.\n");
    await $`${binary!} plugin link ${plugin}`.env(env).cwd(cwd).quiet();
    await launch(["--no-title"]);
    await visible(".sf-row.sf-act", node => node.text === "Smoke alpha", "active local fixture model");
    await enterText(probePrompt);
    await ctl("key", "Enter");
    const dialog = '[data-role="omp.approval"]';
    await click(await visible(`${dialog} button`, node => node.text?.includes("Deny") === true, "English Deny button"));
    await hidden(dialog, "approval after denial");
    // The tool result crosses both the Tern control socket and the local HTTP fixture.
    const response = await Promise.race([approval!.reply, Bun.sleep(4000).then(() => { throw new Error("missing denied tool result"); })]);
    expect(response).toContain("Tool call denied by user: probe_read");
    expect(await Bun.file(env.OMP_KO_TEST_EXECUTIONS!).text()).toBe("");
  }, true);
}, 25_000);
