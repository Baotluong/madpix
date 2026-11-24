import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { markReactionsSeen } from '@/game/store';
import type { ReactionCount, ReactionSummary } from '@/remote/api';
import { api } from '@/remote/session';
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

/**
 * The chips and a row of emoji buttons for a finished online drawing. Every tap floats an emoji
 * up; taps are sent in batches. When [replay] is given, it floats up once, after [replayDelay].
 */
export function ReactionBar({
  drawingId,
  summary,
  replay,
  replayDelay = 400,
}: {
  drawingId: string;
  summary: ReactionSummary | null | undefined;
  replay?: string[] | null;
  replayDelay?: number;
}) {
  const [chips, setChips] = useState<ReactionCount[]>(summary?.counts ?? []);
  const pending = useRef<Record<string, number>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Fresh chips from the server (the drawing reloaded) replace mine.
  const [from, setFrom] = useState(summary);
  if (from !== summary) {
    setFrom(summary);
    setChips(summary?.counts ?? []);
  }

  // Seen here: these chips are the new baseline, and opening clears it from Your move.
  useEffect(() => {
    if (summary) markReactionsSeen(drawingId, summary.counts, true);
  }, [drawingId, summary]);

  // The replay: everyone's reactions float up once per visit (not again when the drawing reloads),
  // spread over a few seconds.
  const replayed = useRef(false);
  useEffect(() => {
    if (!replay?.length || replayed.current) return;
    replayed.current = true;
    const spread = Math.min(3000, replay.length * 120);
    const shuffled = [...replay].sort(() => Math.random() - 0.5);
    const timers = shuffled.map((e, i) =>
      setTimeout(() => floatEmoji(e), replayDelay + (i * spread) / shuffled.length + Math.random() * 80),
    );
    return () => timers.forEach(clearTimeout);
  }, [replay, replayDelay]);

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
      .catch((e) => console.warn('Could not save reactions', e));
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
    // Show my reaction right away: one more person, unless I'd already used this emoji.
    setChips((cs) => {
      const c = cs.find((x) => x.emoji === emoji);
      if (c?.mine) return cs;
      const next = c
        ? cs.map((x) => (x.emoji === emoji ? { ...x, people: x.people + 1, mine: true } : x))
        : [...cs, { emoji, people: 1, mine: true }];
      return next.sort((a, b) => EMOJIS.indexOf(a.emoji) - EMOJIS.indexOf(b.emoji));
    });
  };

  return (
    <View style={styles.bar}>
      {chips.length > 0 ? (
        <ReactionChips chips={chips} />
      ) : (
        <Text style={styles.prompt}>What did you think?</Text>
      )}
      <View style={styles.row}>
        {EMOJIS.map((e) => (
          <Pressable
            key={e}
            accessibilityRole="button"
            accessibilityLabel={`React ${e} (${MEANINGS[e]})`}
            onPress={() => react(e)}
            style={({ pressed }) => [styles.btn, pressed && { transform: [{ scale: 0.88 }] }]}>
            <Text style={styles.btnText}>{e}</Text>
          </Pressable>
        ))}
      </View>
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
  btnText: { fontSize: 24 },
});
