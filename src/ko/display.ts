import type { UiKind, UiNode } from "@oh-my-pi/pi-tui/node";

export type Translate = (value: unknown, source?: UiNode) => unknown;

export interface DisplayRule {
  readonly kind: UiKind;
  readonly role?: string | RegExp;
  readonly key?: string | RegExp;
  readonly within?: string | RegExp;
  readonly withinKey?: string | RegExp;
  readonly when?: (node: UiNode, path: readonly UiNode[]) => boolean;
  readonly fields: Readonly<Record<string, Translate>>;
}

export function mapChanged<T>(values: T[], map: (value: T) => T): T[];
export function mapChanged<T>(values: readonly T[], map: (value: T) => T): readonly T[];
export function mapChanged<T>(values: readonly T[], map: (value: T) => T): readonly T[] {
  let next: T[] | undefined;
  for (let i = 0; i < values.length; i++) {
    const original = values[i]!;
    const value = map(original);
    if (!next && value !== original) next = values.slice(0, i);
    if (next) next.push(value);
  }
  return next ?? values;
}

const protectedTone = /(?:^|\s)(?:key|code|link|path|num|icon)(?:\s|$)/u;

// A styled run keeps its link, semantic tone, effects and any other attributes.
function textRuns(value: unknown, translate: (source: string) => string): unknown {
  if (typeof value === "string") return translate(value);
  if (!Array.isArray(value)) return value;
  return mapChanged<unknown>(value, span => {
    if (!span || typeof span !== "object" || !("t" in span) || typeof span.t !== "string") return span;
    if ("href" in span || ("s" in span && typeof span.s === "string" && protectedTone.test(span.s))) return span;
    const t = translate(span.t);
    return t === span.t ? span : { ...span, t };
  });
}

export function exact(entries: Readonly<Record<string, string>>): Translate {
  return value => textRuns(value, source => Object.hasOwn(entries, source) ? entries[source]! : source);
}

export function phrase(pattern: RegExp, replacement: string): Translate {
  return value => textRuns(value, source => source.replace(pattern, replacement));
}

export function alternatives(...translators: readonly Translate[]): Translate {
  return value => {
    for (const translate of translators) {
      const next = translate(value);
      if (next !== value) return next;
    }
    return value;
  };
}

export function matches(pattern: string | RegExp | undefined, value: unknown): boolean {
  return pattern === undefined || (typeof value === "string" && (typeof pattern === "string" ? pattern === value : pattern.test(value)));
}
