import type { UiNode } from "@oh-my-pi/pi-tui/node";
import { conversationRules } from "./conversation";
import { matches, type DisplayRule } from "./display";
import { gitRules } from "./git";
import { settingsRules } from "./settings";
import { overlayRules } from "./overlays";
import { shortcutRules } from "./shortcuts";
import { agentToolRules } from "./tool-agent";
import { fileToolRules } from "./tool-files";

type Fields = Readonly<Record<string, unknown>>;

const rules: readonly DisplayRule[] = [
  ...conversationRules,
  ...agentToolRules,
  ...fileToolRules,
  ...overlayRules,
  ...settingsRules,
  ...shortcutRules,
  ...gitRules,
];

const rulesByKind = Map.groupBy(rules, rule => rule.kind);

export function canLocalizeText(node: UiNode): boolean {
  return node.kind === "text" || node.kind === "shimmer";
}

export function projectFields(fields: Fields, path: readonly UiNode[]): Fields {
  const leaf = path.at(-1)!;
  const candidates = rulesByKind.get(leaf.kind);
  if (!candidates) return fields;
  const role = leaf.props().role;
  const key = leaf.key();
  let next: Record<string, unknown> | undefined;
  for (const rule of candidates) {
    if (!matches(rule.role, role) || !matches(rule.key, key)) continue;
    let hasRole = rule.within === undefined;
    let hasKey = rule.withinKey === undefined;
    for (let i = path.length - 2; i >= 0 && !(hasRole && hasKey); i--) {
      const parent = path[i]!;
      if (!hasRole) hasRole = matches(rule.within, parent.props().role);
      if (!hasKey) hasKey = matches(rule.withinKey, parent.key());
    }
    if (!hasRole || !hasKey || (rule.when && !rule.when(leaf, path))) continue;
    for (const [field, translate] of Object.entries(rule.fields)) {
      if (!Object.hasOwn(fields, field)) continue;
      const before = (next ?? fields)[field];
      if (before === null || before === undefined) continue;
      const after = translate(before, leaf);
      if (after !== before) (next ??= { ...fields })[field] = after;
    }
  }
  return next ?? fields;
}
