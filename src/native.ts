import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import * as tui from "@oh-my-pi/pi-tui";
import * as renderer from "@oh-my-pi/pi-tui/native/reconcile";
import { VERSION } from "@oh-my-pi/pi-utils";
import { projectFrame } from "./project-frame";
import { installSettingsScope } from "./settings-scope";

const bindingKey = Symbol.for("omp-korean-ui.native.v1");
interface Binding {
  owner?: object;
  warned: boolean;
}
const globals = globalThis as typeof globalThis & { [bindingKey]?: Binding };
const binding = globals[bindingKey] ??= { warned: false };

function warn(ctx: ExtensionContext): undefined {
  if (!binding.warned) {
    binding.warned = true;
    ctx.ui.notify("Korean settings require omp 19.3.0 in Tern.", "warning");
  }
  return undefined;
}

export function isMainTui(ctx: ExtensionContext): boolean {
  return ctx.mode === "tui" && ctx.hasUI && ctx.agent.kind === "main";
}

export function activateNative(ctx: ExtensionContext): (() => void) | undefined {
  if (!isMainTui(ctx) || binding.owner) return;
  if (typeof tui.nativeRendering !== "function" || VERSION !== "19.3.0") {
    if (process.env.TERM_PROGRAM === "tern") warn(ctx);
    return;
  }
  if (!tui.nativeRendering()) return;

  const target = renderer.Reconciler?.prototype;
  const reconcile = target?.reconcile;
  if (!target || typeof reconcile !== "function"
    || typeof target.resolve !== "function" || typeof target.idOf !== "function") return warn(ctx);

  const releaseSettings = installSettingsScope(ctx.sessionManager);
  if (!releaseSettings) return warn(ctx);

  const token = {};
  const wrapper: typeof reconcile = function(this: renderer.Reconciler) {
    const frame = reconcile.call(this);
    return binding.owner === token ? tui.untrack(() => projectFrame(frame, this)) : frame;
  };
  binding.owner = token;
  target.reconcile = wrapper;
  return () => {
    if (binding.owner !== token) return;
    if (target.reconcile === wrapper) target.reconcile = reconcile;
    releaseSettings();
    binding.owner = undefined;
  };
}
