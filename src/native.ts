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
    ctx.ui.notify("Korean settings require omp 19.3.0 or 19.4.0.", "warning");
  }
  return undefined;
}

export function isMainTui(ctx: ExtensionContext): boolean {
  return ctx.mode === "tui" && ctx.hasUI && ctx.agent.kind === "main";
}

export function activateSettings(ctx: ExtensionContext): (() => void) | undefined {
  if (!isMainTui(ctx) || binding.owner) return;
  if (typeof tui.nativeRendering !== "function" || (VERSION !== "19.3.0" && VERSION !== "19.4.0")) return warn(ctx);

  const native = tui.nativeRendering();
  const target = native ? renderer.Reconciler?.prototype : undefined;
  const reconcile = target?.reconcile;
  if (native && (!target || typeof reconcile !== "function"
    || typeof target.resolve !== "function" || typeof target.idOf !== "function")) return warn(ctx);

  const releaseSettings = installSettingsScope(ctx.sessionManager);
  if (!releaseSettings) return warn(ctx);

  const token = {};
  const wrapper = reconcile && function(this: renderer.Reconciler) {
    const frame = reconcile.call(this);
    return binding.owner === token ? tui.untrack(() => projectFrame(frame, this)) : frame;
  };
  binding.owner = token;
  if (target && wrapper) target.reconcile = wrapper;
  return () => {
    if (binding.owner !== token) return;
    if (target && reconcile && target.reconcile === wrapper) target.reconcile = reconcile;
    releaseSettings();
    binding.owner = undefined;
  };
}
