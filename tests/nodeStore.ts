import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { FileStore } from '../src/core/storage';

export function tempStore(): { store: FileStore; root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rinse-motion-'));
  const p = (rel: string) => path.join(root, rel);
  const store: FileStore = {
    read: (f) => (fs.existsSync(p(f)) ? fs.readFileSync(p(f), 'utf8') : null),
    write: (f, t) => fs.writeFileSync(p(f), t),
    move: (a, b) => fs.renameSync(p(a), p(b)),
    copy: (a, b) => fs.copyFileSync(p(a), p(b)),
    remove: (f) => fs.rmSync(p(f), { recursive: true, force: true }),
    exists: (f) => fs.existsSync(p(f)),
    ensureDir: (d) => void fs.mkdirSync(p(d), { recursive: true }),
    listDirs: (d) =>
      fs.readdirSync(p(d), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name),
  };
  return { store, root };
}
