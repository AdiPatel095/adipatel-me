import { shownAnnouncer } from './announce.js';

export interface ModelEnvironment {
  reducedMotion: boolean;
  announceShown(text: string): void;
}

export interface ModelView {
  mount(figure: HTMLElement, env: ModelEnvironment): void;
}

export function motionPreference() {
  return matchMedia('(prefers-reduced-motion: reduce)');
}

export function modelEnvironment(figure: HTMLElement): ModelEnvironment {
  const region = figure.parentElement?.querySelector<HTMLElement>('[data-model-announcement]') ?? null;
  const motion = motionPreference();
  return {
    get reducedMotion() { return motion.matches; },
    announceShown: shownAnnouncer(region),
  };
}
