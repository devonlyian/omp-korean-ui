import type { UiNode } from "@oh-my-pi/pi-tui";
import type { NativeFrame, Reconciler } from "@oh-my-pi/pi-tui/native/reconcile";
import type { TspNode, TspOp } from "@oh-my-pi/pi-wire";
import { mapChanged } from "./ko/display";
import { canLocalizeText, projectFields } from "./ko/frame";

// Track the live node as well as its wire id. The wire id alone can be reused
// after deletion or a renderer reset, including by an editable field.
const translated = new WeakMap<Reconciler, WeakMap<UiNode, string>>();

function nodePath(reconciler: Reconciler, id: string): readonly UiNode[] | undefined {
  const path = reconciler.resolve({ id });
  const leaf = path?.at(-1);
  return leaf && reconciler.idOf(leaf) === id ? path! : undefined;
}

export function projectFrame(frame: NativeFrame, reconciler: Reconciler): NativeFrame {
  let tracked = translated.get(reconciler);
  if (!tracked) translated.set(reconciler, tracked = new WeakMap());
  const labels = tracked;

  function projectProps(id: string, props: Readonly<Record<string, unknown>>, added = false) {
    const path = nodePath(reconciler, id);
    if (!path) return props;
    const leaf = path.at(-1)!;
    const next = projectFields(props, path);
    if (added || Object.hasOwn(props, "text")) {
      if (canLocalizeText(leaf) && typeof props.text === "string" && next.text !== props.text) labels.set(leaf, id);
      else labels.delete(leaf);
    }
    return next;
  }

  function projectNode(node: TspNode): TspNode {
    const props = node.p && projectProps(node.id, node.p as Readonly<Record<string, unknown>>, true);
    const children = node.c && mapChanged(node.c, projectNode);
    return props === node.p && children === node.c ? node : { ...node, p: props, c: children } as TspNode;
  }

  function projectOp(op: TspOp): TspOp {
    switch (op[0]) {
      case "add": {
        const node = projectNode(op[4]);
        return node === op[4] ? op : [op[0], op[1], op[2], op[3], node];
      }
      case "set": {
        const props = projectProps(op[1], op[2]);
        return props === op[2] ? op : [op[0], op[1], props];
      }
      case "text":
      case "splice": {
        const id = op[1];
        const path = nodePath(reconciler, id);
        const leaf = path?.at(-1);
        if (!leaf || !canLocalizeText(leaf)) return op;
        const props = leaf.props();
        const liveText = "text" in props ? props.text : undefined;
        const text = typeof liveText === "string" ? liveText : "";
        const next = projectFields({ text }, path!).text;
        const wasTranslated = labels.get(leaf) === id;
        if (typeof next === "string" && next !== text) {
          labels.set(leaf, id);
          return ["text", id, "replace", next];
        }
        if (!wasTranslated) return op;
        labels.delete(leaf);
        return ["text", id, "replace", text];
      }
      default:
        return op;
    }
  }

  const ops = mapChanged(frame.ops, projectOp);
  return ops === frame.ops ? frame : { ...frame, ops };
}

