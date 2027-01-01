import { LayoutId } from './layouts';
import { Asset, Canvas, Project, UnsupportedVersionError, cleanName, newId, parseProject } from './model';

/** Minimal file system the core needs. All paths are relative to one persistent root. */
export interface FileStore {
  read(path: string): string | null;
  write(path: string, text: string): void;
  /** Replaces `to` if it exists. */
  move(from: string, to: string): void;
  copy(from: string, to: string): void;
  remove(path: string): void;
  exists(path: string): boolean;
  ensureDir(path: string): void;
  listDirs(path: string): string[];
}

export interface ProjectEntry {
  id: string;
  /** Null when no readable copy exists. */
  project: Project | null;
  problem?: string;
}

function isJson(text: string | null): boolean {
  if (text === null) return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Crash-safe JSON: the new content goes to .tmp, the old file is kept as .bak,
 * then .tmp replaces the file. A crash at any step leaves a readable copy.
 */
export function writeSafe(fs: FileStore, path: string, text: string): void {
  fs.write(`${path}.tmp`, text);
  // Never overwrite a good backup with a damaged file.
  if (isJson(fs.read(path))) fs.copy(path, `${path}.bak`);
  fs.move(`${path}.tmp`, path);
}

export function readCandidates<T>(fs: FileStore, path: string, parse: (text: string) => T): { values: T[]; error?: unknown } {
  const values: T[] = [];
  let error: unknown;
  for (const candidate of [path, `${path}.tmp`, `${path}.bak`]) {
    const text = fs.read(candidate);
    if (text === null) continue;
    try {
      values.push(parse(text));
    } catch (e) {
      if (e instanceof UnsupportedVersionError) return { values: [], error: e };
      error = e;
    }
  }
  return { values, error };
}

export class ProjectRepository {
  constructor(private fs: FileStore, private now: () => number = Date.now) {
    fs.ensureDir('projects');
  }

  private file(id: string) {
    return `projects/${id}/project.json`;
  }

  /** Picks the newest readable copy, which also recovers an interrupted save. */
  load(id: string): Project {
    const { values, error } = readCandidates(this.fs, this.file(id), parseProject);
    if (values.length === 0) throw error ?? new Error('Project not found');
    return values.reduce((best, p) => (p.revision > best.revision ? p : best));
  }

  /** Returns the stored project, with its new revision and time. */
  save(project: Project): Project {
    const stored = { ...project, revision: project.revision + 1, updatedAt: this.now() };
    this.fs.ensureDir(`projects/${project.id}`);
    writeSafe(this.fs, this.file(project.id), JSON.stringify(stored));
    return stored;
  }

  list(): ProjectEntry[] {
    return this.fs
      .listDirs('projects')
      .map((id): ProjectEntry => {
        try {
          return { id, project: this.load(id) };
        } catch (e) {
          return { id, project: null, problem: e instanceof Error ? e.message : String(e) };
        }
      })
      .sort((a, b) => (b.project?.updatedAt ?? 0) - (a.project?.updatedAt ?? 0));
  }

  rename(id: string, name: string): Project {
    return this.save({ ...this.load(id), name: cleanName(name) });
  }

  duplicate(id: string): Project {
    const source = this.load(id);
    const t = this.now();
    return this.save({
      ...source,
      id: newId('prj'),
      name: cleanName(`${source.name} copy`),
      createdAt: t,
      revision: 0,
    });
  }

  delete(id: string): void {
    this.fs.remove(`projects/${id}`);
  }
}

const LIBRARY = 'media/library.json';

function parseLibrary(text: string): { revision: number; assets: Asset[] } {
  const data = JSON.parse(text) as { revision: number; assets: Asset[] };
  if (!Array.isArray(data.assets) || typeof data.revision !== 'number') throw new Error('Damaged library');
  return data;
}

export class MediaLibrary {
  constructor(private fs: FileStore) {
    fs.ensureDir('media');
  }

  private state(): { revision: number; assets: Asset[] } {
    const { values, error } = readCandidates(this.fs, LIBRARY, parseLibrary);
    if (values.length > 0) return values.reduce((a, b) => (b.revision > a.revision ? b : a));
    // Refuse to replace an unreadable index with an empty one.
    if (error) throw error;
    return { revision: 0, assets: [] };
  }

  private put(assets: Asset[]) {
    writeSafe(this.fs, LIBRARY, JSON.stringify({ revision: this.state().revision + 1, assets }));
  }

  list(): Asset[] {
    return this.state().assets;
  }

  add(assets: Asset[]): void {
    this.put([...this.list(), ...assets]);
  }

  /** Returns the names of projects that block removal. Removes the file only if none do. */
  remove(assetId: string, projects: ProjectRepository): string[] {
    const entries = projects.list();
    // A project we cannot read might use this file, so keep it.
    const users = entries
      .filter((e) => !e.project || e.project.clips.some((c) => c.assetId === assetId))
      .map((e) => e.project?.name ?? 'a damaged project');
    if (users.length > 0) return users;
    const asset = this.list().find((a) => a.id === assetId);
    if (!asset) return [];
    this.put(this.list().filter((a) => a.id !== assetId));
    this.fs.remove(asset.file);
    return [];
  }
}

export interface Settings {
  defaultCanvas: Canvas;
  /** How the editor is arranged. */
  layout?: LayoutId;
}

export const DEFAULT_SETTINGS: Settings = { defaultCanvas: { width: 1080, height: 1920, fps: 30 } };

export class SettingsStore {
  constructor(private fs: FileStore) {}

  load(): Settings {
    try {
      const text = this.fs.read('settings.json');
      return text ? { ...DEFAULT_SETTINGS, ...(JSON.parse(text) as Partial<Settings>) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  save(settings: Settings): void {
    writeSafe(this.fs, 'settings.json', JSON.stringify(settings));
  }
}
