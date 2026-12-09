import type { NativeFrame, Reconciler } from "@oh-my-pi/pi-tui/native/reconcile";
import type { TspNode, TspOp } from "@oh-my-pi/pi-wire";
import { mapChanged } from "./ko/display";
import { projectSettingsFields } from "./ko/settings";

const settingsKinds: Readonly<Record<string, true>> = { prefs: true, input: true, editor: true, text: true, spinner: true, list: true, item: true };

function projectProps(reconciler: Reconciler, id: string, props: Readonly<Record<string, unknown>>) {
  const path = reconciler.resolve({ id });
  const leaf = path?.at(-1);
  if (!path || !leaf || !Object.hasOwn(settingsKinds, leaf.kind) || reconciler.idOf(leaf) !== id) return props;
  return projectSettingsFields(props, path);
}

export function projectFrame(frame: NativeFrame, reconciler: Reconciler): NativeFrame {
  function projectNode(node: TspNode): TspNode {
    const props = node.p && Object.hasOwn(settingsKinds, node.k)
      ? projectProps(reconciler, node.id, node.p as Readonly<Record<string, unknown>>)
      : node.p;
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
        const props = projectProps(reconciler, op[1], op[2]);
        return props === op[2] ? op : [op[0], op[1], props];
      }
      default:
        return op;
    }
  }

  const ops = mapChanged(frame.ops, projectOp);
  return ops === frame.ops ? frame : { ...frame, ops };
}

