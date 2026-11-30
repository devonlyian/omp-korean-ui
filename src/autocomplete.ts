import type { AutocompleteProviderFactory } from "@oh-my-pi/pi-coding-agent";
import { BUILTIN_SLASH_COMMAND_DEFS } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import type { AutocompleteItem, AutocompleteProvider, AutocompleteSuggestions } from "@oh-my-pi/pi-coding-agent/ui/composer/autocomplete";
import { mapChanged } from "./ko/display";
import { slashDescriptions } from "./ko/slash";

const commands = new Map(BUILTIN_SLASH_COMMAND_DEFS.flatMap(command =>
  [command.name, ...command.aliases ?? []].map(name => [name, command] as const),
));
const keySlots: Readonly<Record<string, RegExp>> = {
  switch: /\(same as (.+)\); accepts fuzzy ids, provider\/id, @role, :level$/u,
  effort: /; (.+) cycles levels$/u,
  loop: /(?:runs\. )(.+) suspends the ongoing loop; \/loop again to disable\.$/u,
};

export const koreanAutocomplete: AutocompleteProviderFactory = provider => {
  const originals = new WeakMap<AutocompleteItem, AutocompleteItem>();
  function localize<S extends AutocompleteSuggestions>(suggestions: S | null): S | null {
    if (!suggestions || !/^\/[^/\s]*$/u.test(suggestions.prefix.trimStart())) return suggestions;
    const items = mapChanged(suggestions.items, item => {
      const command = commands.get(item.value);
      if (!command || item.label !== item.value) return item;
      const description = command.description;
      const korean = slashDescriptions[command.name];
      const detail = item.nativeDetail ?? item.description;
      if (!description || !korean || !detail) return item;
      const hint = detail === description ? "" : detail.endsWith(` - ${description}`) ? detail.slice(0, -description.length) : null;
      if (hint === null) return item;
      const key = keySlots[command.name]?.exec(description)?.[1];
      if (korean.includes("{key}") && !key) return item;
      const projected = { ...item, nativeDetail: hint + (key ? korean.replace("{key}", () => key) : korean) };
      originals.set(projected, item);
      return projected;
    });
    return items === suggestions.items ? suggestions : { ...suggestions, items };
  }

  const getSuggestions: AutocompleteProvider["getSuggestions"] = (lines, line, col, signal, onPartial) => {
    const result = provider.getSuggestions(lines, line, col, signal,
      onPartial && (suggestions => onPartial(localize(suggestions)!)));
    return result instanceof Promise ? result.then(localize) : localize(result);
  };
  const applyCompletion: AutocompleteProvider["applyCompletion"] = (lines, line, col, item, prefix) =>
    provider.applyCompletion(lines, line, col, originals.get(item) ?? item, prefix);
  const trySync = provider.trySyncSlashCompletion;
  const trySyncSlashCompletion = trySync && ((text: string) => localize(trySync.call(provider, text)));
  return new Proxy(provider, {
    get(target, property) {
      if (property === "getSuggestions") return getSuggestions;
      if (property === "applyCompletion") return applyCompletion;
      if (property === "trySyncSlashCompletion") return trySyncSlashCompletion;
      const value: unknown = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
};
