// Small persisted preferences: theme and the optional printer sound.
import { useSyncExternalStore } from 'react';

type Theme = 'light' | 'dark';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem('rcpt-theme', t);
  } catch {
    /* private mode */
  }
  emit();
}

export const toggleTheme = () => setTheme(getTheme() === 'dark' ? 'light' : 'dark');
export const useTheme = () => useSyncExternalStore(subscribe, getTheme, () => 'light' as Theme);

export function soundOn(): boolean {
  try {
    return localStorage.getItem('rcpt-sound') === 'on';
  } catch {
    return false;
  }
}
export function setSound(on: boolean) {
  try {
    localStorage.setItem('rcpt-sound', on ? 'on' : 'off');
  } catch {
    /* private mode */
  }
  emit();
}
export const useSound = () => useSyncExternalStore(subscribe, soundOn, () => false);

export const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
