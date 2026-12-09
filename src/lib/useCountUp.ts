import { useEffect, useState } from 'react';
import { reducedMotion } from './prefs.ts';

/** Counts from 0 to `target` once `run` is true, easing out. */
export function useCountUp(target: number, run = true, ms = 900): number {
  const [v, setV] = useState(run && !reducedMotion() ? 0 : target);
  useEffect(() => {
    if (!run) return;
    if (reducedMotion()) {
      setV(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setV(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, run, ms]);
  return v;
}
