import { Clip, Project } from '../core/model';

export interface PanelProps {
  clip: Clip;
  /** Source frame under the playhead: where new values and keyframes go. */
  at: number;
  /** One complete edit, one undo step. */
  onApply: (op: (p: Project) => Project) => void;
  /** An edit still under the finger; onDone makes it one undo step. */
  onLive: (op: (p: Project) => Project) => void;
  onDone: () => void;
}
