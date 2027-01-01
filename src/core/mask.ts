import { Clip } from './model';

export type MaskMode = 'include' | 'exclude';

/**
 * A layer used as a mask is not drawn. Instead it cuts the layers under it: include keeps
 * them only where the mask is, and exclude removes them there. A mask inside a group cuts
 * only that group's layers. A mask made for one layer (`maskFor`) cuts just that one,
 * wherever the two are in the stack.
 *
 * `layers` are bottom first; `cut` combines the picture under a mask with the mask.
 */
export function applyMasks<T>(
  layers: { clip: Pick<Clip, 'id' | 'groupId' | 'mask' | 'maskFor'>; node: T }[],
  clips: Clip[],
  cut: (below: T[], mask: T, mode: MaskMode, id: string) => T,
): T[] {
  const inside = (groupId: string | undefined, wanted: string): boolean => {
    for (const seen = new Set<string>(); groupId && !seen.has(groupId); groupId = clips.find((c) => c.id === groupId)?.groupId) {
      if (groupId === wanted) return true;
      seen.add(groupId);
    }
    return false;
  };
  // The masks made for one layer are applied to that layer first.
  const own = layers.filter((l) => l.clip.mask && l.clip.maskFor);
  const cutAlone = layers
    .filter((l) => !own.includes(l))
    .map((layer) =>
      own
        .filter((m) => m.clip.maskFor === layer.clip.id)
        .reduce((o, m) => ({ clip: o.clip, node: cut([o.node], m.node, m.clip.mask!, m.clip.id) }), layer),
    );
  let drawn: typeof layers = [];
  for (const layer of cutAlone) {
    const { mask, groupId, id } = layer.clip;
    if (!mask) {
      drawn.push(layer);
      continue;
    }
    const scoped = drawn.filter((o) => !groupId || inside(o.clip.groupId, groupId));
    if (!scoped.length) continue;
    const at = drawn.indexOf(scoped[scoped.length - 1]!) - scoped.length + 1;
    const rest = drawn.filter((o) => !scoped.includes(o));
    rest.splice(at, 0, { clip: { id, groupId }, node: cut(scoped.map((o) => o.node), layer.node, mask, id) });
    drawn = rest;
  }
  return drawn.map((o) => o.node);
}
