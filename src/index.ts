import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { localizeSlashAutocomplete } from "./ko/slash-autocomplete";
import { activateSettings, isMainTui } from "./native";

export default function koreanUi(pi: ExtensionAPI): void {
  let owner: ExtensionContext["sessionManager"] | undefined;
  let release: (() => void) | undefined;
  pi.on("session_start", (_event, ctx) => {
    if (!isMainTui(ctx) || owner !== undefined) return;
    owner = ctx.sessionManager;
    release = activateSettings(ctx);
    ctx.ui.addAutocompleteProvider?.(localizeSlashAutocomplete);
  });
  pi.on("session_shutdown", (_event, ctx) => {
    if (ctx.agent.kind !== "main" || owner !== ctx.sessionManager) return;
    release?.();
    release = undefined;
    owner = undefined;
  });
}
