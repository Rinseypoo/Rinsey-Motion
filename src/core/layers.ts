import { Clip, Project, defaultTransform, newId } from './model';

/** Nulls, groups and which layers each one carries. */

export const isControl = (c: Clip): boolean => c.kind === 'null' || c.kind === 'group';

/** A layer with something to draw. */
export const isPicture = (c: Clip): boolean => c.kind === undefined;

const WORDS = { null: 'Null', group: 'Group', audio: 'Audio' } as const;

/** "Null 1", "Group 2": one more than the highest number in use. */
export function nextName(clips: Clip[], kind: 'null' | 'group' | 'audio'): string {
  const word = WORDS[kind];
  const used = clips.filter((c) => c.kind === kind).map((c) => Number(c.name?.slice(word.length + 1)) || 0);
  return `${word} ${Math.max(0, ...used) + 1}`;
}

/** Every layer inside a group, however deeply. */
export function membersOf(clips: Clip[], groupId: string): Clip[] {
  const found = new Set([groupId]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of clips) {
      if (!c.groupId || !found.has(c.groupId) || found.has(c.id)) continue;
      found.add(c.id);
      grew = true;
    }
  }
  return clips.filter((c) => c.id !== groupId && found.has(c.id));
}

/** The nulls and groups that move a layer, outermost first, each listed once. */
export function carriers(clips: Clip[], clip: Clip): Clip[] {
  const walk = (c: Clip, seen: Set<string>): Clip[] => {
    const next = new Set(seen).add(c.id);
    const follow = (id: string | undefined): Clip[] => {
      const above = id ? clips.find((o) => o.id === id) : undefined;
      return above && !next.has(above.id) ? [...walk(above, next), above] : [];
    };
    const grouped = follow(c.groupId);
    const linked = follow(c.parentId).filter((l) => !grouped.some((g) => g.id === l.id));
    return [...grouped, ...linked];
  };
  return walk(clip, new Set());
}

/** A layer can follow any null that does not already follow it, directly or through others. */
export function canLink(clips: Clip[], childId: string, parentId: string): boolean {
  const parent = clips.find((c) => c.id === parentId);
  return parent?.kind === 'null' && parentId !== childId && !carriers(clips, parent).some((c) => c.id === childId);
}

/** Makes layers follow a null, or with null, nothing. Ones that would go in a circle are left. */
export function linkTo(p: Project, ids: string[], parentId: string | null): Project {
  let clips = p.clips;
  for (const id of ids) {
    if (parentId && !canLink(clips, id, parentId)) continue;
    clips = clips.map((c) => (c.id === id && c.parentId !== (parentId ?? undefined) ? { ...c, parentId: parentId ?? undefined } : c));
  }
  return clips === p.clips ? p : { ...p, clips };
}

const control = (kind: 'null' | 'group', name: string, start: number, durationFrames: number): Clip => ({
  id: newId('clip'),
  assetId: '',
  kind,
  name,
  start,
  inFrame: 0,
  durationFrames,
  transform: defaultTransform(),
  effects: [],
});

/** A new null on top, lasting as long as the video and at least three seconds. */
export function addNull(p: Project): { project: Project; id: string } {
  const length = p.clips.reduce((end, c) => Math.max(end, c.start + c.durationFrames), 3 * p.fps);
  const added = control('null', nextName(p.clips, 'null'), 0, length);
  return { project: { ...p, clips: [...p.clips, added] }, id: added.id };
}

/** Puts two or more layers in a new group, whose row sits just above the highest of them. */
export function groupClips(p: Project, ids: string[]): { project: Project; id: string | null } {
  // Anything already inside a chosen group comes along with that group.
  const inside = new Set(ids.flatMap((id) => membersOf(p.clips, id).map((c) => c.id)));
  const chosen = p.clips.filter((c) => ids.includes(c.id) && !inside.has(c.id));
  if (chosen.length < 2) return { project: p, id: null };
  const start = Math.min(...chosen.map((c) => c.start));
  const end = Math.max(...chosen.map((c) => c.start + c.durationFrames));
  const group = control('group', nextName(p.clips, 'group'), start, end - start);
  const shared = chosen.every((c) => c.groupId === chosen[0]!.groupId) ? chosen[0]!.groupId : undefined;
  if (shared) group.groupId = shared;
  const top = p.clips.indexOf(chosen[chosen.length - 1]!);
  const clips = p.clips.map((c) => (chosen.includes(c) ? { ...c, groupId: group.id } : c));
  clips.splice(top + 1, 0, group);
  return { project: { ...p, clips }, id: group.id };
}

/** Lets the layers go. They return to where they are without the group's own movement. */
export function ungroup(p: Project, groupId: string): Project {
  const group = p.clips.find((c) => c.id === groupId && c.kind === 'group');
  if (!group) return p;
  const clips = p.clips.filter((c) => c !== group).map((c) => (c.groupId === groupId ? { ...c, groupId: group.groupId } : c));
  return { ...p, clips };
}
