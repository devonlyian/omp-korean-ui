import type { ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { AsyncLocalStorage } from "node:async_hooks";
import * as registry from "@oh-my-pi/pi-coding-agent/config/registry";
import type { AnyUiMetadata } from "@oh-my-pi/pi-coding-agent/config/settings-defs";
import * as factory from "@oh-my-pi/pi-coding-agent/config/settings-ui";
import * as selector from "@oh-my-pi/pi-coding-agent/modes/controllers/selector-controller";
import type { InteractiveModeContext } from "@oh-my-pi/pi-coding-agent/modes/types";
import { localizeSettingMetadata } from "./ko/settings";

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
  const localizedShow: typeof show = function(this: selector.SelectorController) {
    // 19.3.0 keeps the mode on TypeScript-private `ctx` (an ordinary runtime field).
    const mode: InteractiveModeContext | undefined = Reflect.get(this, "ctx");
    if (active && mode?.shell.host?.native && mode.sessionManager === sessionManager) {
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
  Object.defineProperty(settings, "ui", { ...descriptor, get: localizedUi });
  selectors.showSettingsSelector = localizedShow;
  return () => {
    active = false;
    if (selectors.showSettingsSelector === localizedShow) selectors.showSettingsSelector = show;
    if (Object.getOwnPropertyDescriptor(settings, "ui")?.get === localizedUi) Object.defineProperty(settings, "ui", descriptor);
  };
}
