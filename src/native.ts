import type { AutocompleteProviderFactory, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import * as interactive from "@oh-my-pi/pi-coding-agent/modes/interactive-mode";
import * as tui from "@oh-my-pi/pi-tui";
import type { Host } from "@oh-my-pi/pi-tui/host";
import * as renderer from "@oh-my-pi/pi-tui/native/reconcile";
import { VERSION } from "@oh-my-pi/pi-utils";
import { projectFrame } from "./project-frame";
import { installSettingsScope } from "./settings-scope";

const bindingKey = Symbol.for("omp-korean-ui.native.v1");
interface Binding {
  owner?: object;
  warned: boolean;
  redrawn: WeakSet<Host>;
}
const globals = globalThis as typeof globalThis & { [bindingKey]?: Binding };
const binding = globals[bindingKey] ??= { warned: false, redrawn: new WeakSet() };

function warn(ctx: ExtensionContext): undefined {
  if (!binding.warned) {
    binding.warned = true;
    ctx.ui.notify("한국어 UI를 적용할 수 없습니다. 지원 버전은 omp 19.3.0입니다.", "warning");
  }
  return undefined;
}

export function isMainTui(ctx: ExtensionContext): boolean {
  return ctx.mode === "tui" && ctx.hasUI && ctx.agent.kind === "main";
}

export async function activateNative(
  ctx: ExtensionContext,
  autocomplete: AutocompleteProviderFactory,
): Promise<(() => void) | undefined> {
  if (!isMainTui(ctx) || binding.owner) return;
  if (typeof tui.nativeRendering !== "function" || VERSION !== "19.3.0") {
    if (process.env.TERM_PROGRAM === "tern") warn(ctx);
    return;
  }
  if (!tui.nativeRendering()) return;

  const mode = interactive.InteractiveMode?.prototype;
  const target = renderer.Reconciler?.prototype;
  const reconcile = target?.reconcile;
  const addAutocomplete = mode?.addAutocompleteProvider;
  if (!mode || !target || typeof addAutocomplete !== "function" || typeof reconcile !== "function"
    || typeof target.resolve !== "function" || typeof target.idOf !== "function") return warn(ctx);

  let host: Host | undefined;
  const capture: typeof addAutocomplete = function(this: interactive.InteractiveMode, factory) {
    if (factory === autocomplete) host = this.shell.host;
    addAutocomplete.call(this, factory);
  };
  mode.addAutocompleteProvider = capture;
  try {
    ctx.ui.addAutocompleteProvider(autocomplete);
  } finally {
    if (mode.addAutocompleteProvider === capture) mode.addAutocompleteProvider = addAutocomplete;
  }
  if (!host?.native || typeof host.suspend !== "function") return warn(ctx);
  const releaseSettings = installSettingsScope(host);
  if (!releaseSettings) return warn(ctx);

  const token = {};
  const wrapper: typeof reconcile = function(this: renderer.Reconciler) {
    const frame = reconcile.call(this);
    return binding.owner === token ? tui.untrack(() => projectFrame(frame, this)) : frame;
  };
  binding.owner = token;
  target.reconcile = wrapper;
  const release = () => {
    if (binding.owner !== token) return;
    if (target.reconcile === wrapper) target.reconcile = reconcile;
    releaseSettings();
    binding.owner = undefined;
  };
  try {
    if (!binding.redrawn.has(host)) {
      await host.suspend(async () => { });
      binding.redrawn.add(host);
    }
  } catch {
    release();
    return warn(ctx);
  }
  return release;
}
