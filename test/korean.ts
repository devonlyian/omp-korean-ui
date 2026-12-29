import { wrap } from "@oh-my-pi/pi-tui/text/width";
import { lookup } from "@oh-my-pi/pi-coding-agent/config/registry";
import "@oh-my-pi/pi-coding-agent/config/all-settings";
import { BUILTIN_SLASH_COMMAND_DEFS, type TuiSlashCommandRuntime } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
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

/** A model of the tests' own provider, which has no service tiers. */
export function smokeModel(id: string) {
  return { provider: "smoke", id, api: "openai-completions", identity: {} };
}

// Word stems that carry each state in Korean, whatever the sentence around them. They are independent of
// the translation table the expected text comes from, so a state translated as another one still fails.
const stateStems = [
  ["unavailable", /불가|미지원|지원하지/u],
  ["paused", /정지|멈|중단/u],
  ["off", /꺼|끔|비활성|해제/u],
  ["on", /켜|켬|활성|사용 중/u],
] as const;

/** The translated live state omp shows for a command while its interactive context holds `ctx`. */
export function commandState(name: string, ctx: object, state?: (typeof stateStems)[number][0]): string {
  const source = builtinCommand(name).getTuiAutocompleteDescription?.({ ctx } as unknown as TuiSlashCommandRuntime);
  const text = korean(source && translateSlashText(source));
  const shown = stateStems.find(([, stem]) => stem.test(text))?.[0];
  if (state && shown !== state) throw new Error(`/${name} is ${state} but its Korean reads ${shown}: ${text}`);
  return text;
}

export function englishSetting(id: string) {
  const original = lookup(id)?.ui;
  if (!original?.description) throw new Error(`omp has no described ${id} setting`);
  return original;
}

export function koreanSetting(id: string) {
  const { label, description, options } = localizeSettingMetadata(id, englishSetting(id));
  return {
    label: korean(label),
    /** Description rows as the 80-column settings screen wraps them. */
    rows: wrap(korean(description), 72),
    option(value: string): string {
      return korean(Array.isArray(options) ? options.find(option => option.value === value)?.label : undefined);
    },
  };
}
