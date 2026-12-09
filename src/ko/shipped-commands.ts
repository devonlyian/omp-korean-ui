import { createAutoresearchExtension } from "@oh-my-pi/pi-coding-agent/autoresearch";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/types";
import { loadBundledCommands } from "@oh-my-pi/pi-coding-agent/task/commands";

type CommandOptions = Parameters<ExtensionAPI["registerCommand"]>[1];
let shipped: ReadonlyMap<string, string> | undefined;

/**
 * The English omp ships for slash commands outside its builtin registry, keyed `/name` and
 * `/name argument`: embedded workflow commands such as /init, and the builtin autoresearch
 * extension's command with its argument completions.
 */
export function shippedCommandText(): ReadonlyMap<string, string> {
  if (shipped) return shipped;
  const texts = new Map<string, string>();
  for (const command of loadBundledCommands()) texts.set(`/${command.name}`, command.description);
  // The extension registers its command when loaded; an API that only records registerCommand
  // captures it, and each letter prefix collects its argument completions.
  const registered: [string, CommandOptions][] = [];
  const api = new Proxy({}, {
    get: (_target, key) => key === "registerCommand"
      ? (name: string, options: CommandOptions) => registered.push([name, options])
      : () => undefined,
  }) as ExtensionAPI;
  void createAutoresearchExtension(api);
  for (const [name, options] of registered) {
    if (options.description) texts.set(`/${name}`, options.description);
    for (const letter of "abcdefghijklmnopqrstuvwxyz") {
      for (const item of options.getArgumentCompletions?.(letter) ?? []) {
        if (item.description) texts.set(`/${name} ${item.label}`, item.description);
      }
    }
  }
  shipped = texts;
  return texts;
}
