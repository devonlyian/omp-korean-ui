import { wrap } from "@oh-my-pi/pi-tui/text/width";
import { lookup } from "@oh-my-pi/pi-coding-agent/config/registry";
import "@oh-my-pi/pi-coding-agent/config/all-settings";
import { BUILTIN_SLASH_COMMAND_DEFS } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import { localizeSettingMetadata } from "../src/ko/settings";
import { translateSlashText } from "../src/ko/slash-autocomplete";

// Tests read the expected Korean from the installed omp's English text and the shipped translations.
// Quoting the Korean instead would make an omp update that rewords the English keep the old Korean to pass.
export function korean(text: string | undefined): string {
  if (!text || !/[가-힣]/u.test(text)) throw new Error(`Not translated: ${JSON.stringify(text)}`);
  return text;
}

export function builtinCommand(name: string) {
  const command = BUILTIN_SLASH_COMMAND_DEFS.find(command => command.name === name);
  if (!command) throw new Error(`omp has no /${name} command`);
  return command;
}

/** The start of a translated command description, short enough that an 80-column dropdown never cuts it. */
export function commandLead(name: string, option?: string): string {
  const command = builtinCommand(name);
  const source = option === undefined ? command : command.subcommands?.find(sub => sub.name === option);
  if (!source) throw new Error(`omp has no /${name} ${option} option`);
  return korean(korean(translateSlashText(source.description)).slice(0, 12));
}

export function koreanSetting(id: string) {
  const original = lookup(id)?.ui;
  if (!original) throw new Error(`omp has no ${id} setting`);
  const { label, description, options } = localizeSettingMetadata(id, original);
  return {
    label: korean(label),
    /** Description rows as the 80-column settings screen wraps them. */
    rows: wrap(korean(description), 72),
    option(value: string): string {
      return korean(Array.isArray(options) ? options.find(option => option.value === value)?.label : undefined);
    },
  };
}
