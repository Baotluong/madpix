import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { STRIP_H } from './geometry';
import { isFinished, type Game, type Stroke } from './types';

/**
 * A tiny app-wide store for v0 (pass-and-play, everything on this device).
 * State is saved to AsyncStorage after every change.
 */

type State = {
  ready: boolean;
  /** The game being played right now, if any. */
  current: Game | null;
  /** Finished games, newest first. */
  gallery: Game[];
  /** Remote drawings already unfolded here (and copied to the gallery), so they leave the friends list. */
  seenRemote: string[];
  /** Mode intros ("send", "pass") this device has already shown once. */
  seenIntros: string[];
  /**
   * Online drawings: the reaction chips last seen here ({ '🔥': 3 } people per emoji), so new
   * reactions can be highlighted, and when the drawing was last opened, for Your move.
   */
  seenReactions: Record<string, SeenReactions>;
};

export type SeenReactions = { counts: Record<string, number>; openedAt?: number };

const STORAGE_KEY = 'madpix:v0';

let state: State = { ready: false, current: null, gallery: [], seenRemote: [], seenIntros: [], seenReactions: {} };
const listeners = new Set<() => void>();

function setState(next: State) {
  state = next;
  listeners.forEach((l) => l());
  const { current, gallery, seenRemote, seenIntros, seenReactions } = next;
  const saved = { current, gallery, seenRemote, seenIntros, seenReactions };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch((e) =>
    console.warn('Could not save MadPix data', e),
  );
}

async function hydrate() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<State>) : {};
    state = {
      ready: true,
      current: saved.current ?? null,
      gallery: saved.gallery ?? [],
      seenRemote: saved.seenRemote ?? [],
      seenIntros: saved.seenIntros ?? [],
      seenReactions: saved.seenReactions ?? {},
    };
  } catch (e) {
    console.warn('Could not load MadPix data', e);
    state = { ...state, ready: true };
  }
  listeners.forEach((l) => l());
}
hydrate();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGameStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state),
  );
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function startGame(artists: string[], prompt: string | null): Game {
  const game: Game = {
    id: newId(),
    createdAt: Date.now(),
    stripH: STRIP_H,
    artists,
    prompt,
    sections: [],
    draft: [],
  };
  setState({ ...state, current: game });
  return game;
}

/** Saves the current artist's in-progress strokes. */
export function saveDraft(strokes: Stroke[]) {
  if (!state.current) return;
  setState({ ...state, current: { ...state.current, draft: strokes } });
}

/**
 * Folds the paper: locks in the current artist's section and moves to the
 * next artist. Returns the finished game when the last artist is done.
 */
export function finishTurn(strokes: Stroke[]): Game | null {
  const game = state.current;
  if (!game) return null;
  const artist = game.artists[game.sections.length];
  const next: Game = {
    ...game,
    sections: [...game.sections, { artist, strokes }],
    draft: [],
  };
  if (isFinished(next)) {
    const done = { ...next, finishedAt: Date.now() };
    setState({ ...state, current: null, gallery: [done, ...state.gallery] });
    return done;
  }
  setState({ ...state, current: next });
  return null;
}

export function quitGame() {
  setState({ ...state, current: null });
}

/** Called when a finished remote drawing is unfolded: keep a copy and take it off the friends list. */
export function saveRemoteToGallery(game: Game) {
  if (state.seenRemote.includes(game.id)) return;
  const gallery = [{ ...game, remote: true }, ...state.gallery].sort(
    (a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt),
  );
  setState({ ...state, gallery, seenRemote: [...state.seenRemote, game.id] });
}

/** Whether this remote drawing was already unfolded on this device. */
export const isRemoteSeen = (id: string) => state.seenRemote.includes(id);

export function markIntroSeen(key: string) {
  if (!state.seenIntros.includes(key)) setState({ ...state, seenIntros: [...state.seenIntros, key] });
}

/** Chips as { emoji: people }, for comparing with what was seen before. */
export const countsOf = (chips: { emoji: string; people: number }[] | undefined) =>
  Object.fromEntries((chips ?? []).map((c) => [c.emoji, c.people]));

/** The chips grew since they were last seen here: { emoji: how many more people }. */
export function newReactions(id: string, chips: { emoji: string; people: number }[] | undefined) {
  const before = state.seenReactions[id]?.counts ?? {};
  const grew: Record<string, number> = {};
  for (const c of chips ?? []) if (c.people > (before[c.emoji] ?? 0)) grew[c.emoji] = c.people - (before[c.emoji] ?? 0);
  return grew;
}

/** Remembers these chips as seen (scrolled past in the gallery, or the drawing opened). */
export function markReactionsSeen(id: string, chips: { emoji: string; people: number }[] | undefined, opened = false) {
  const prev = state.seenReactions[id];
  const counts = countsOf(chips);
  const same = prev && JSON.stringify(prev.counts) === JSON.stringify(counts);
  if (same && !opened) return;
  setState({
    ...state,
    seenReactions: { ...state.seenReactions, [id]: { counts, openedAt: opened ? Date.now() : prev?.openedAt } },
  });
}

/** When this online drawing was last opened here (ms), if ever. */
export const openedAt = (id: string) => state.seenReactions[id]?.openedAt;

export function deleteFromGallery(id: string) {
  setState({ ...state, gallery: state.gallery.filter((g) => g.id !== id) });
}

function updateInGallery(id: string, change: Partial<Game>) {
  setState({ ...state, gallery: state.gallery.map((g) => (g.id === id ? { ...g, ...change } : g)) });
}

export const setFavorite = (id: string, favorite: boolean) => updateInGallery(id, { favorite });

export const setHidden = (id: string, hidden: boolean) => updateInGallery(id, { hidden });

/** Hidden in the gallery, or deleted from it: either way, it shouldn't ask for attention. */
export const isOutOfGallery = (id: string) => !state.gallery.some((g) => g.id === id && !g.hidden);
