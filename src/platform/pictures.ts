import { store } from './services';

/**
 * Small pictures made by drawing, such as a video's picture on the timeline or a preview of an
 * effect, kept on the phone so that each is only drawn once.
 */

/** A short name for a long key. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

const file = (key: string) => `pictures/${hash(key)}.json`;

export function keptPicture<T>(key: string): T | null {
  try {
    const text = store.read(file(key));
    if (!text) return null;
    const saved = JSON.parse(text) as { key: string; value: T };
    return saved.key === key ? saved.value : null;
  } catch {
    // A damaged one is drawn again.
    return null;
  }
}

export function keepPicture<T>(key: string, value: T): void {
  try {
    store.write(file(key), JSON.stringify({ key, value }));
  } catch {
    // It is drawn again next time.
  }
}
