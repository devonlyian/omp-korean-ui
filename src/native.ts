import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import * as tui from "@oh-my-pi/pi-tui";
import * as renderer from "@oh-my-pi/pi-tui/native/reconcile";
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
    ctx.ui.notify("Korean settings are unavailable with this omp settings interface.", "warning");
  }
  return undefined;
}

export function isMainTui(ctx: ExtensionContext): boolean {
  return ctx.mode === "tui" && ctx.hasUI && ctx.agent.kind === "main";
}

export function activateSettings(ctx: ExtensionContext): (() => void) | undefined {
  if (!isMainTui(ctx) || binding.owner) return;
  const releaseSettings = installSettingsScope(ctx.sessionManager);
  if (!releaseSettings) return warn(ctx);

  const token = {};
  const target = typeof tui.nativeRendering === "function" && tui.nativeRendering()
    ? renderer.Reconciler?.prototype
    : undefined;
  const reconcile = target?.reconcile;
  let restoreFrame: (() => void) | undefined;
  if (target && typeof reconcile === "function" && typeof tui.untrack === "function"
    && typeof target.resolve === "function" && typeof target.idOf === "function") {
    const wrapper: typeof reconcile = function(this: renderer.Reconciler) {
      const frame = reconcile.call(this);
      if (binding.owner !== token || !Array.isArray(frame?.ops)) return frame;
      return tui.untrack(() => projectFrame(frame, this));
    };
    if (Reflect.set(target, "reconcile", wrapper)) {
      restoreFrame = () => {
        if (target.reconcile === wrapper) Reflect.set(target, "reconcile", reconcile);
      };
    }
  }
  binding.owner = token;
  return () => {
    if (binding.owner !== token) return;
    restoreFrame?.();
    releaseSettings();
    binding.owner = undefined;
  };
}
