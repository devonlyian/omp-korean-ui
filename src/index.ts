import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import { activateNative, isMainTui } from "./native";
import { koreanAutocomplete } from "./autocomplete";

export default function koreanUi(pi: ExtensionAPI): void {
  let owner: string | undefined;
  let release: (() => void) | undefined;
  pi.on("session_start", async (_event, ctx) => {
    if (!isMainTui(ctx) || owner !== undefined) return;
    const session = ctx.sessionManager.getSessionId();
    owner = session;
    const deactivate = await activateNative(ctx, koreanAutocomplete);
    if (owner !== session) deactivate?.();
    else release = deactivate;
  });
  pi.on("session_shutdown", (_event, ctx) => {
    if (ctx.agent.kind !== "main" || owner !== ctx.sessionManager.getSessionId()) return;
    release?.();
    release = undefined;
    owner = undefined;
  });
}
