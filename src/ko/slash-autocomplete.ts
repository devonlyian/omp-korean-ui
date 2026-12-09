import type { AutocompleteItem } from "@oh-my-pi/pi-coding-agent/autocomplete/autocomplete";
import type { AutocompleteProviderFactory } from "@oh-my-pi/pi-coding-agent/extensibility/extensions/types";
import { BUILTIN_SLASH_COMMAND_RESERVED_NAMES } from "@oh-my-pi/pi-coding-agent/slash-commands/builtin-registry";
import { loadBundledCommands } from "@oh-my-pi/pi-coding-agent/task/commands";
import { mapChanged } from "./display";
import descriptions from "./slash-descriptions.json";

type Provider = Parameters<AutocompleteProviderFactory>[0];
interface Suggestions {
  items: AutocompleteItem[];
  prefix: string;
}

const translations: Readonly<Record<string, string>> = descriptions;
// omp also ships commands outside the builtin registry: embedded workflow commands such as /init,
// and /autoresearch from the builtin autoresearch extension. A project command or another
// extension may take the same name, so only the text omp ships with is translated.
const bundledCommands: ReadonlyMap<string, string> = new Map(loadBundledCommands().map(command => [command.name, command.description]));
const extensionCommand = "autoresearch";

function shipped(name: string, description: string): boolean {
  if (BUILTIN_SLASH_COMMAND_RESERVED_NAMES.has(name)) return true;
  if (bundledCommands.has(name)) return bundledCommands.get(name) === description;
  return name === extensionCommand && Object.hasOwn(translations, description);
}

const loopState = /^Loop: on \((?:(?<remaining>\d+) of (?<total>\d+) iterations? remaining|(?<duration>\d+) (?<unit>hour|minute|second)s? limit)?(?:, )?(?:(?<condition>until|while) (?<command>`.*`) succeeds)?\)$/u;
const loopUnits: Readonly<Record<string, string>> = { hour: "시간", minute: "분", second: "초" };
const loopToggle = "반복 모드 전환. 턴마다 프롬프트 재제출, 횟수·시간·--until/--while로 제한, $1로 일시 정지";

const commandText: readonly (readonly [RegExp, string])[] = [
  // The pause key follows the symbol preset (⎋, Esc or a Nerd Font glyph).
  [/^Toggle loop mode\. While enabled, .+\. (\S+(?: \S+)?) suspends the ongoing loop\. While a loop runs, .+$/u, loopToggle],
  [/^Toggle loop mode\. While enabled, .+\. (\S+(?: \S+)?) suspends the ongoing loop; \/loop again to disable\.$/u, loopToggle],
  [/^Switch model for this session \(same as (.+)\); accepts fuzzy ids, provider\/id, @role, (:level(?:, :speed)?)$/u,
    "이 세션의 모델 전환 ($1와 같은 기능). ID 유사 검색, provider/id, @role, $2 사용 가능"],
  [/^Set reasoning effort \(thinking level, intelligence\) for this session; (.+) cycles levels$/u,
    "이 세션의 추론 수준 설정 ($1로 수준 순환)"],
  [/^(\d+) skills?$/u, "스킬 $1개"],
  [/^Model: ([^\s]+\/[^\s]+)$/u, "모델: $1"],
  [/^Plan: on (\(.*\))$/u, "계획 모드: 켜짐 $1"],
  [/^Goal: active (\(.*\))$/u, "목표 모드: 진행 중 $1"],
  [/^Goal: paused (\(.*\))$/u, "목표 모드: 일시 정지 $1"],
  [/^Goal: completed (\(.*\))$/u, "목표 모드: 완료 $1"],
  [/^Advisor: on \((\d+) advisors\)$/u, "자문 모델: 켜짐 ($1개)"],
  [/^Advisor: on (\(.*\))$/u, "자문 모델: 켜짐 $1"],
  [/^Collab: hosting \((\d+) guests\)$/u, "협업: 호스팅 중 (게스트 $1명)"],
  [/^Force: (\d+) active tools$/u, "도구 지정: 활성 도구 $1개"],
  [/^Compact: context (\d+)% used$/u, "압축: 컨텍스트 $1% 사용"],
  [/^Presets: (\d+) saved$/u, "프리셋: $1개 저장됨"],
  [/^Thinking: (\S+)$/u, "추론 수준: $1"],
  [/^Scheduled: (\d+)$/u, "예약된 프롬프트: $1개"],
  [/^Todos: (\d+) open \((\d+) in progress, (\d+) done\)$/u, "할 일: 미완료 $1개 (진행 중 $2개, 완료 $3개)"],
  [/^Jobs: (\d+) running, (\d+) recent$/u, "백그라운드 작업: 실행 중 $1개, 최근 $2개"],
  [/^Tools: (\d+) active \/ (\d+) available$/u, "도구: $2개 중 $1개 활성화"],
  [/^Context: (\d+% \(.*\))$/u, "컨텍스트: $1 사용"],
  [/^Login: waiting for (.+) callback$/u, "로그인: $1 콜백 대기 중"],
];

export function translateSlashText(source: string): string {
  if (Object.hasOwn(translations, source)) return translations[source]!;
  const loop = loopState.exec(source);
  if (loop?.groups) {
    const { remaining, total, duration, unit, condition, command } = loop.groups;
    const bounds: string[] = [];
    if (remaining !== undefined) bounds.push(`총 ${total}회 중 ${remaining}회 남음`);
    if (unit !== undefined) bounds.push(`${duration}${loopUnits[unit]} 제한`);
    if (condition === "until") bounds.push(`${command} 성공 시 종료`);
    if (condition === "while") bounds.push(`${command} 성공 시 계속`);
    return `반복 모드: 켜짐 (${bounds.join(", ")})`;
  }
  for (const [pattern, replacement] of commandText) {
    const text = source.replace(pattern, replacement);
    if (text !== source) return text;
  }
  return source;
}

function localize(suggestions: Suggestions | null, before: string): Suggestions | null {
  const slash = /^\s*\/([^\s/]*)(?: (\S*))?$/u.exec(before);
  if (!suggestions || !slash) return suggestions;
  const [, command, argument] = slash;
  if (suggestions.prefix !== (argument ?? before)) return suggestions;
  if (argument !== undefined && !BUILTIN_SLASH_COMMAND_RESERVED_NAMES.has(command!) && command !== extensionCommand) return suggestions;

  const items = mapChanged(suggestions.items, item => {
    if (!item.description) return item;
    if (argument !== undefined) {
      // Builtin subcommands complete to "name "; /autoresearch completes its bare arguments.
      if (command === extensionCommand) {
        if (item.value !== item.label || !Object.hasOwn(translations, item.description)) return item;
        return { ...item, description: translations[item.description]! };
      }
      if (item.value !== `${item.label} `) return item;
      if (command === "effort" && item.description.endsWith(" (current)")) {
        const label = item.description.slice(0, -" (current)".length);
        if (Object.hasOwn(translations, label)) return { ...item, description: `${translations[label]} (현재)` };
      }
      const description = translateSlashText(item.description);
      return description === item.description ? item : { ...item, description };
    }
    if (item.value !== "skill:" && !shipped(item.value, item.description)) return item;
    const description = translateSlashText(item.description);
    const nativeDetail = item.nativeDetail && translateSlashText(item.nativeDetail);
    // omp treats the text after the first colon as a separate live state in Tern.
    const separator = description.indexOf(": ");
    const state = item.state && separator !== -1 && description !== item.description
      ? description.slice(separator + 2)
      : item.state;
    if (description === item.description && nativeDetail === item.nativeDetail && state === item.state) return item;
    return { ...item, description, nativeDetail, state };
  });
  return items === suggestions.items ? suggestions : { ...suggestions, items };
}

export const localizeSlashAutocomplete: AutocompleteProviderFactory = provider => {
  const getSuggestions: Provider["getSuggestions"] = async (lines, line, col, signal, onPartial) => {
    const before = lines[line]?.slice(0, col) ?? "";
    if (!before.trimStart().startsWith("/")) return provider.getSuggestions(lines, line, col, signal, onPartial);
    for (let i = 0; i < line; i++) {
      if (lines[i]?.trim()) return provider.getSuggestions(lines, line, col, signal, onPartial);
    }
    return localize(await provider.getSuggestions(lines, line, col, signal, onPartial && (result => {
      onPartial(localize(result, before) ?? result);
    })), before);
  };
  const sync = provider.trySyncSlashCompletion;
  const trySyncSlashCompletion = sync && ((before: string) => localize(sync.call(provider, before), before));
  // Forward optional composer methods with their original receiver, including methods using private fields.
  const bound = new WeakMap<Function, Function>();
  return new Proxy(Object.create(provider) as Provider, {
    get(_target, key) {
      if (key === "getSuggestions") return getSuggestions;
      if (key === "trySyncSlashCompletion") return trySyncSlashCompletion;
      const value = Reflect.get(provider, key);
      if (typeof value !== "function") return value;
      const method = bound.get(value);
      if (method) return method;
      const boundMethod = value.bind(provider);
      bound.set(value, boundMethod);
      return boundMethod;
    },
  });
};
