import React, { useEffect, useRef, useState } from 'react';

/**
 * The component, drawn again only when something it shows changes. Its functions are handed
 * on as the same ones every time, each calling the newest version of itself, so that a new
 * one from the parent is not a change. Only for functions that answer a touch or an event,
 * never ones that are called while drawing.
 */
export function steady<P extends object>(Component: React.FC<P>): React.FC<P> {
  // Loosely typed inside: it passes on whatever it is given.
  const Kept = React.memo(Component as React.FC<any>);
  return function Steady(props: P) {
    const latest = useRef<any>(props);
    latest.current = props;
    const [made] = useState(() => new Map<string, (...args: unknown[]) => unknown>());
    const passed: Record<string, any> = { ...(props as any) };
    for (const key of Object.keys(passed)) {
      if (typeof passed[key] !== 'function') continue;
      let same = made.get(key);
      if (!same) {
        same = (...args) => latest.current[key]?.(...args);
        made.set(key, same);
      }
      passed[key] = same;
    }
    return <Kept {...passed} />;
  };
}

/** Keeps showing what it last drew for as long as `held`, so that it costs nothing meanwhile. */
export const Held = React.memo(
  function Held({ children }: { held: boolean; children: React.ReactNode }) {
    return <>{children}</>;
  },
  (_, next) => next.held,
);

/**
 * Runs the function at most once for each redraw of the screen, with the newest value. A finger
 * reports faster than that, and the values in between would only be drawn over.
 */
export function usePerFrame<T>(run: (value: T) => void) {
  const latest = useRef(run);
  latest.current = run;
  const [made] = useState(() => {
    let handle = 0;
    let newest: T;
    return {
      put(value: T) {
        newest = value;
        if (handle) return;
        handle = requestAnimationFrame(() => {
          handle = 0;
          latest.current(newest);
        });
      },
      /** Forgets a value still waiting, for when the drag it came from is over. */
      drop() {
        cancelAnimationFrame(handle);
        handle = 0;
      },
    };
  });
  useEffect(() => () => made.drop(), []);
  return made;
}
