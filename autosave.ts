import { Project } from './model';
import { ProjectRepository } from './storage';

/** Saves shortly after the last change. flush() writes immediately (leaving the editor, app backgrounded). */
export class Autosaver {
  private pending: Project | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private revision: number;

  constructor(
    private repo: ProjectRepository,
    initial: Project,
    private onStatus: (error: string | null, saved: boolean) => void,
    private delayMs = 500,
  ) {
    this.revision = initial.revision;
  }

  schedule(project: Project): void {
    this.pending = project;
    this.onStatus(null, false);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending) return;
    try {
      // Undo can hand back an older snapshot, so the revision is tracked here.
      const stored = this.repo.save({ ...this.pending, revision: this.revision });
      this.revision = stored.revision;
      this.pending = null;
      this.onStatus(null, true);
    } catch (e) {
      // Keep the change pending so the next edit or flush retries it.
      this.onStatus(e instanceof Error ? e.message : String(e), false);
    }
  }
}
