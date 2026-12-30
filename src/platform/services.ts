import { Directory, File, Paths } from 'expo-file-system';
import { AccountStore } from '../core/account';
import { FileStore, MediaLibrary, ProjectRepository, SettingsStore } from '../core/storage';

const fileAt = (p: string) => new File(Paths.document, ...p.split('/'));
const dirAt = (p: string) => new Directory(Paths.document, ...p.split('/'));

/** FileStore on the app's private document directory, which the OS does not clear. */
export const store: FileStore = {
  read: (p) => {
    const f = fileAt(p);
    return f.exists ? f.textSync() : null;
  },
  write: (p, text) => {
    const f = fileAt(p);
    f.create({ overwrite: true, intermediates: true });
    f.writeSync(text);
  },
  move: (a, b) => fileAt(a).moveSync(fileAt(b), { overwrite: true }),
  copy: (a, b) => fileAt(a).copySync(fileAt(b), { overwrite: true }),
  remove: (p) => {
    const f = fileAt(p);
    if (f.exists) {
      f.delete();
      return;
    }
    const d = dirAt(p);
    if (d.exists) d.delete();
  },
  exists: (p) => fileAt(p).exists,
  ensureDir: (p) => dirAt(p).create({ idempotent: true, intermediates: true }),
  listDirs: (p) =>
    dirAt(p)
      .list()
      .filter((e): e is Directory => e instanceof Directory)
      .map((d) => d.name),
};

export const projects = new ProjectRepository(store);
export const library = new MediaLibrary(store);
export const settings = new SettingsStore(store);
export const accounts = new AccountStore(store);

export const mediaUri = (relative: string) => fileAt(relative).uri;
