import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { markReactionsSeen, openedAt } from '@/game/store';
import { ApiError, type ReactionCount, type ReactionSummary } from '@/remote/api';
import { api, usePlayer } from '@/remote/session';
import { colors } from '@/theme';

/** The reactions, each with its own meaning. They all count the same (a gloriously bad drawing ranks too). */
export const EMOJIS = ['🔥', '🥰', '😂', '👏', '🤔', '💩'];

const MEANINGS: Record<string, string> = {
  '🔥': 'great',
  '🥰': 'love it',
  '😂': 'funny',
  '👏': 'impressive',
  '🤔': 'confusing',
  '💩': 'bad',
};

/** At most this many float at once, so spamming can't slow the phone down. */
const MAX_FLOATING = 40;

type Particle = { id: number; emoji: string; x: number; amp: number; waves: number; phase: number; ms: number };

const listeners = new Set<(emoji: string) => void>();
let nextId = 0;

/** Sends one emoji floating up from the bottom of the screen (any [FloatingEmojis] on screen shows it). */
export function floatEmoji(emoji: string) {
  listeners.forEach((l) => l(emoji));
}

/** Lays over the whole screen and shows emojis floating up. Touches pass through it. */
export function FloatingEmojis() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    const spawn = (emoji: string) => {
      const p: Particle = {
        id: nextId++,
        emoji,
        x: 0.05 + Math.random() * 0.9,
        amp: 10 + Math.random() * 18,
        waves: 1 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
        ms: 2200 + Math.random() * 1200,
      };
      setParticles((ps) => (ps.length >= MAX_FLOATING ? ps : [...ps, p]));
      setTimeout(() => setParticles((ps) => ps.filter((q) => q.id !== p.id)), p.ms + 50);
    };
    listeners.add(spawn);
    return () => {
      listeners.delete(spawn);
    };
  }, []);

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size.w > 0 && particles.map((p) => <Floater key={p.id} p={p} w={size.w} h={size.h} />)}
    </View>
  );
}

function Floater({ p, w, h }: { p: Particle; w: number; h: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: p.ms, easing: Easing.out(Easing.quad) });
  }, [t, p.ms]);
  const rise = h * 0.75;
  const style = useAnimatedStyle(() => {
    const v = t.value;
    return {
      opacity: v < 0.6 ? 1 : 1 - (v - 0.6) / 0.4,
      transform: [
        { translateY: -v * rise },
        { translateX: p.amp * Math.sin(v * Math.PI * 2 * p.waves + p.phase) },
        { scale: Math.min(1, 0.4 + v * 6) },
      ],
    };
  });
  return (
    <Animated.Text style={[styles.floater, { left: p.x * w - 12, top: h - 30 }, style]}>{p.emoji}</Animated.Text>
  );
}

/** Taps wait this long and go to the server together, so spamming costs a request or two. */
const FLUSH_MS = 1200;

/** The API's tie-break (Java's String.hashCode of player id + emoji), so ties land the same way here. */
function tieBreak(playerId: string, emoji: string) {
  let h = 0;
  for (const ch of playerId + emoji) {
    for (let i = 0; i < ch.length; i++) h = (Math.imul(31, h) + ch.charCodeAt(i)) | 0;
  }
  return h;
}

/** A top emoji with more than this many times the second's taps counts alone (Reactions.DOMINANT_RATIO). */
const DOMINANT_RATIO = 3;
/** The API stores at most this many taps per person per emoji (Reactions.MAX_TAPS). */
const MAX_TAPS = 30;

/**
 * My reaction: my top two emojis by taps, or just the top one when it's all I used or has more
 * than three times the taps of the second (see topTwo in the API's Reactions.kt).
 */
function topTwo(taps: Record<string, number>, playerId: string) {
  const top = Object.entries(taps)
    .map(([e, n]) => [e, Math.min(n, MAX_TAPS)] as const)
    .sort((a, b) => b[1] - a[1] || tieBreak(playerId, a[0]) - tieBreak(playerId, b[0]))
    .slice(0, 2);
  const dominant = top.length === 2 && top[0][1] > DOMINANT_RATIO * top[1][1];
  return (dominant ? top.slice(0, 1) : top).map(([e]) => e);
}

/** [chips] with my reaction swapped for [top]: what they'll be once my taps reach the API. */
function withMine(chips: ReactionCount[], top: string[]) {
  const others = chips
    .map((c) => (c.mine ? { ...c, people: c.people - 1, mine: false } : c))
    .filter((c) => c.people > 0);
  for (const e of top) {
    const c = others.find((x) => x.emoji === e);
    if (c) Object.assign(c, { people: c.people + 1, mine: true });
    else others.push({ emoji: e, people: 1, mine: true });
  }
  return others.sort((a, b) => EMOJIS.indexOf(a.emoji) - EMOJIS.indexOf(b.emoji));
}

/** Floats [emojis] up in random order, spread over up to 3 seconds. Returns a way to stop it. */
function storm(emojis: string[], delay: number) {
  const spread = Math.min(3000, emojis.length * 120);
  const shuffled = [...emojis].sort(() => Math.random() - 0.5);
  const timers = shuffled.map((e, i) =>
    setTimeout(() => floatEmoji(e), delay + (i * spread) / shuffled.length + Math.random() * 80),
  );
  return () => timers.forEach(clearTimeout);
}

/**
 * The chips and, if I haven't reacted yet, a row of emoji buttons for a finished online drawing.
 *
 * - Every tap floats an emoji up; taps go to the API in batches. My reaction is my top two
 *   emojis by taps (mixed feelings count, everyone weighs the same); the rest only float.
 * - Each player reacts in one visit: once I leave a drawing I've reacted to, the buttons are gone
 *   for good and "You reacted 🔥😂" takes their place. (The API also stops taking taps 10 minutes
 *   after the first one.)
 * - Opening the drawing floats up what's new since I last opened it ([replayNew]); the first time,
 *   everything. The ▶ button replays everyone's reactions ([replay]) whenever I like.
 */
export function ReactionBar({
  drawingId,
  summary,
  replay,
  replayNew,
  replayDelay = 400,
}: {
  drawingId: string;
  summary: ReactionSummary | null | undefined;
  replay?: string[] | null;
  replayNew?: string[] | null;
  replayDelay?: number;
}) {
  const playerId = usePlayer().session?.player.id ?? '';
  const [chips, setChips] = useState<ReactionCount[]>(summary?.counts ?? []);
  /** My taps this visit: my top two of them are my reaction, shown before the API has them. */
  const [myTaps, setMyTaps] = useState<Record<string, number>>({});
  const pending = useRef<Record<string, number>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Fresh chips from the server (the drawing reloaded) replace mine.
  const [from, setFrom] = useState(summary);
  if (from !== summary) {
    setFrom(summary);
    setChips(summary?.counts ?? []);
  }
  // Decided when the page opens: the buttons stay for this whole visit, then never come back once
  // I've reacted. [closed] is the API saying the window has passed (the page was left open).
  const [canReact] = useState(() => !(summary?.counts ?? []).some((c) => c.mine));
  const [closed, setClosed] = useState(false);
  const [firstVisit] = useState(() => openedAt(drawingId) === undefined);

  // Seen here: these chips are the new baseline, and opening clears it from Your move.
  useEffect(() => {
    if (summary) markReactionsSeen(drawingId, summary.counts, true);
  }, [drawingId, summary]);

  // Once per visit (not again when the drawing reloads): what's new to me, or everything the
  // first time I open it.
  const replayed = useRef(false);
  useEffect(() => {
    const list = firstVisit ? replay : replayNew;
    if (!list || replayed.current) return;
    replayed.current = true;
    return list.length ? storm(list, replayDelay) : undefined;
  }, [firstVisit, replay, replayNew, replayDelay]);

  const flush = useCallback(() => {
    timer.current = null;
    const taps = pending.current;
    pending.current = {};
    if (Object.keys(taps).length === 0) return;
    api
      .react(drawingId, taps)
      .then((s) => {
        setChips(s.counts);
        markReactionsSeen(drawingId, s.counts);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 409) setClosed(true);
        else console.warn('Could not save reactions', e);
      });
  }, [drawingId]);

  // Send whatever's left when leaving the page.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      flush();
    },
    [flush],
  );

  const react = (emoji: string) => {
    floatEmoji(emoji);
    pending.current[emoji] = (pending.current[emoji] ?? 0) + 1;
    if (!timer.current) timer.current = setTimeout(flush, FLUSH_MS);
    setMyTaps((t) => ({ ...t, [emoji]: (t[emoji] ?? 0) + 1 }));
  };

  // My reaction shows right away and follows my tapping: tap 😂 more than 🔥 and it moves.
  const shown = Object.keys(myTaps).length ? withMine(chips, topTwo(myTaps, playerId)) : chips;
  const mine = shown.filter((c) => c.mine).map((c) => c.emoji);
  const showButtons = canReact && !closed;

  return (
    <View style={styles.bar}>
      {shown.length > 0 && (
        <View style={styles.chipRow}>
          <ReactionChips chips={shown} />
          {!!replay?.length && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Replay everyone's reactions"
              hitSlop={8}
              onPress={() => storm(replay, 0)}
              style={({ pressed }) => [styles.replay, pressed && { opacity: 0.6 }]}>
              <Ionicons name="play" size={14} color={colors.brandDark} />
            </Pressable>
          )}
        </View>
      )}
      {showButtons ? (
        <>
          {mine.length === 0 && <Text style={styles.prompt}>What did you think?</Text>}
          <View style={styles.row}>
            {EMOJIS.map((e) => (
              <Pressable
                key={e}
                accessibilityRole="button"
                accessibilityLabel={`React ${e} (${MEANINGS[e]})`}
                onPress={() => react(e)}
                style={({ pressed }) => [
                  styles.btn,
                  mine.includes(e) && styles.btnMine,
                  pressed && { transform: [{ scale: 0.88 }] },
                ]}>
                <Text style={styles.btnText}>{e}</Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : (
        <Text style={styles.prompt}>{mine.length ? `You reacted ${mine.join('')}` : ''}</Text>
      )}
    </View>
  );
}

/**
 * Chips like "🔥 3 · 😂 2": people per emoji. Mine are tinted. [grew] marks chips with more
 * people than last time ("+1"), for the gallery and Your move.
 */
export function ReactionChips({
  chips,
  grew,
  small,
}: {
  chips: ReactionCount[];
  grew?: Record<string, number>;
  small?: boolean;
}) {
  return (
    <View style={styles.chips}>
      {chips.map((c) => {
        const more = grew?.[c.emoji];
        return (
          <View key={c.emoji} style={[styles.chip, c.mine && styles.chipMine, !!more && styles.chipNew]}>
            <Text style={small ? styles.chipTextSmall : styles.chipText}>
              {c.emoji} {c.people}
            </Text>
            {!!more && <Text style={styles.chipMore}>+{more}</Text>}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  floater: { position: 'absolute', fontSize: 22 },
  bar: { gap: 6, alignItems: 'center', paddingTop: 6 },
  prompt: { fontSize: 14, fontWeight: '700', color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 },
  chipRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  replay: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipMine: { backgroundColor: '#E3ECFB', borderColor: colors.brand },
  chipNew: { borderColor: colors.brandDark, borderWidth: 2 },
  chipText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  chipTextSmall: { fontSize: 12, fontWeight: '700', color: colors.ink },
  chipMore: { fontSize: 11, fontWeight: '900', color: colors.brandDark },
  row: { flexDirection: 'row', gap: 6, alignSelf: 'stretch', justifyContent: 'center' },
  btn: {
    flex: 1,
    maxWidth: 46,
    aspectRatio: 1,
    borderRadius: 23,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnMine: { backgroundColor: '#E3ECFB', borderWidth: 2, borderColor: colors.brand },
  btnText: { fontSize: 24 },
});
