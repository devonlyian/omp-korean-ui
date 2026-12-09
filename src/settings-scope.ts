import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { AsyncLocalStorage } from "node:async_hooks";
import * as registry from "@oh-my-pi/pi-coding-agent/config/registry";
import type { AnyUiMetadata } from "@oh-my-pi/pi-coding-agent/config/settings-defs";
import * as factory from "@oh-my-pi/pi-coding-agent/config/settings-ui";
import * as selector from "@oh-my-pi/pi-coding-agent/modes/controllers/selector-controller";
import type { InteractiveModeContext } from "@oh-my-pi/pi-coding-agent/modes/types";
import { isUiNode } from "@oh-my-pi/pi-tui/node";
import { localizeSettingMetadata, localizeTerminalPainters, localizeTerminalSettings } from "./ko/settings";

const settingsSelector = new AsyncLocalStorage<object>();

export function installSettingsScope(sessionManager: ExtensionContext["sessionManager"]): (() => void) | undefined {
  const selectors = selector.SelectorController?.prototype;
  const settings = registry.Setting?.prototype;
  const show = selectors?.showSettingsSelector;
  const descriptor = settings && Object.getOwnPropertyDescriptor(settings, "ui");
  const getUi = descriptor?.get;
  if (!selectors || !settings || typeof show !== "function" || !descriptor?.configurable || typeof getUi !== "function") return;
  const createHost = factory.createSettingsHost;
  if (typeof createHost !== "function") return;
  const hostName = createHost.name;
  // Bun's stack uses the compiled binding name even when Function.name is preserved.
  const compiledName = /^function\s+([\w$]+)\(/u.exec(Function.prototype.toString.call(createHost))?.[1];

  const owner = {};
  let active = true;
  let releaseTerminalProjection: (() => void) | undefined;
  const localizedShow: typeof show = function(this: selector.SelectorController) {
    // omp keeps the interactive mode on TypeScript-private `ctx`.
    const mode: InteractiveModeContext | undefined = Reflect.get(this, "ctx");
    if (active && mode?.shell?.host && mode.sessionManager === sessionManager) {
      const overlays = mode.shell.overlays;
      if (!mode.shell.host.native && !releaseTerminalProjection && typeof overlays?.show === "function") {
        const previous = Object.getOwnPropertyDescriptor(overlays, "show");
        const mount = overlays.show;
        const localize: typeof mount = function(factory, options) {
          if (!active || settingsSelector.getStore() !== owner) return mount.call(this, factory, options);
          return mount.call(this, () => {
            const view = factory();
            if (isUiNode(view)) localizeTerminalSettings(view);
            return view;
          }, options);
        };
        if (Reflect.set(overlays, "show", localize)) {
          const restorePainters = localizeTerminalPainters();
          releaseTerminalProjection = () => {
            restorePainters();
            if (overlays.show !== localize) return;
            if (previous) Object.defineProperty(overlays, "show", previous);
            else Reflect.deleteProperty(overlays, "show");
          };
        }
      }
      return settingsSelector.run(owner, () => show.call(this));
    }
    return show.call(this);
  };
  function localizedUi(this: registry.Setting<unknown>): AnyUiMetadata | undefined {
    const original: AnyUiMetadata | undefined = getUi!.call(this);
    if (!original || !active || settingsSelector.getStore() !== owner) return original;
    // This getter also serves config consumers. Only the settings host's direct
    // read can substitute the display metadata within the selector's lifetime.
    const caller: { stack?: string } = {};
    Error.captureStackTrace(caller, localizedUi);
    const call = /^\s*at (?:[\w$.]+\.)?([\w$]+)(?:\s|@|$)/u.exec(caller.stack?.split("\n", 2)[1] ?? "")?.[1];
    if (!call || (call !== hostName && call !== compiledName)) return original;
    return localizeSettingMetadata(this.id, original);
  }
  if (!Reflect.set(selectors, "showSettingsSelector", localizedShow)) return;
  Object.defineProperty(settings, "ui", { ...descriptor, get: localizedUi });
  return () => {
    active = false;
    releaseTerminalProjection?.();
    if (selectors.showSettingsSelector === localizedShow) Reflect.set(selectors, "showSettingsSelector", show);
    if (Object.getOwnPropertyDescriptor(settings, "ui")?.get === localizedUi) Object.defineProperty(settings, "ui", descriptor);
  };
}
