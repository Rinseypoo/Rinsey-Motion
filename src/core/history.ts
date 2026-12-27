import { Project } from './model';

export interface History {
  past: Project[];
  present: Project;
  future: Project[];
}

const LIMIT = 100;

export const startHistory = (present: Project): History => ({ past: [], present, future: [] });

export function commit(h: History, next: Project): History {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [] };
}

/** Undo and redo change the edit, not where the user is looking. */
const keepView = (target: Project, current: Project): Project => ({ ...target, view: current.view });

export function undo(h: History): History {
  const prev = h.past[h.past.length - 1];
  if (!prev) return h;
  return { past: h.past.slice(0, -1), present: keepView(prev, h.present), future: [h.present, ...h.future] };
}

export function redo(h: History): History {
  const next = h.future[0];
  if (!next) return h;
  return { past: [...h.past, h.present], present: keepView(next, h.present), future: h.future.slice(1) };
}
