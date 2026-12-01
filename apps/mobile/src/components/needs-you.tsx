import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ReactionChips } from '@/components/reactions';
import { isOutOfGallery, newReactions, openedAt, useGameStore } from '@/game/store';
import type { DrawingView } from '@/remote/api';
import { parseTime, timeLeft } from '@/remote/to-game';
import { colors } from '@/theme';

/** How many cards fit on a landscape phone; the rest are behind "+N more". */
const MAX_CARDS = 3;

type Need = 'turn' | 'unfold' | 'reactions';

/**
 * Why an online drawing is waiting on me, if it is: my turn to draw, finished and not unfolded
 * here yet, or another artist reacted since I last opened it (unless I hid it from the gallery). Reactions from anyone else only
 * show in the gallery, so a drawing comes back here at most once per fellow artist.
 */
export function needOf(d: DrawingView, seen: string[]): Need | null {
  if (d.myTurn) return 'turn';
  if (d.status !== 'FINISHED') return null;
  if (!seen.includes(d.id)) return 'unfold';
  // Hidden or deleted from the gallery: done with it, so reactions don't bring it back.
  if (isOutOfGallery(d.id)) return null;
  const at = d.reactions?.artistsReactedAt;
  return at && parseTime(at) > (openedAt(d.id) ?? 0) ? 'reactions' : null;
}

export const needsMe = (d: DrawingView, seen: string[]) => needOf(d, seen) !== null;

/**
 * The home screen's "Your move" cards: one tap to draw your turn or unfold a finished page.
 * Turns first (the ones running out soonest first), then finished pages.
 */
export function NeedsYou({ drawings }: { drawings: DrawingView[] }) {
  const seen = useGameStore((s) => s.seenRemote);
  const sorted = [...drawings].sort((a, b) => rank(a, seen) - rank(b, seen));
  const shown = sorted.slice(0, MAX_CARDS);
  const more = sorted.length - shown.length;
  return (
    <View style={styles.block}>
      <Text style={styles.heading}>Your move</Text>
      <View style={styles.row}>
        {shown.map((d) => (
          <Card key={d.id} view={d} need={needOf(d, seen) ?? 'unfold'} />
        ))}
      </View>
      {more > 0 && (
        <Pressable onPress={() => router.push('/friends')} hitSlop={8}>
          <Text style={styles.more}>+{more} more</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Turns (soonest deadline first), then finished pages, then new reactions. */
function rank(d: DrawingView, seen: string[]) {
  const need = needOf(d, seen);
  if (need === 'reactions') return Number.MAX_SAFE_INTEGER;
  if (need === 'unfold') return Number.MAX_SAFE_INTEGER - 1;
  return d.turnEndsAt ? parseTime(d.turnEndsAt) : Number.MAX_SAFE_INTEGER - 2;
}

function Card({ view, need }: { view: DrawingView; need: Need }) {
  const finished = view.status === 'FINISHED';
  if (need === 'reactions') return <ReactionsCard view={view} />;
  const others = view.artists.filter((a) => a.joined && !a.isMe).map((a) => a.name);
  const who =
    others.length > 0
      ? `with ${others.join(', ')}`
      : view.visibility === 'PUBLIC'
        ? 'Public drawing'
        : 'Just you so far';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/remote/[id]', params: { id: view.id } })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View style={styles.titleRow}>
        <Ionicons name={finished ? 'sparkles' : 'pencil'} size={15} color={colors.brandDark} />
        <Text style={styles.title} numberOfLines={1}>
          {finished ? 'Finished!' : 'Your turn'}
        </Text>
      </View>
      <Text style={styles.line} numberOfLines={1}>
        {finished ? 'Tap to unfold' : view.prompt ? `Inspo: ${view.prompt}` : 'No inspo'}
      </Text>
      <Text style={styles.small} numberOfLines={1}>
        {who}
      </Text>
      {!finished && view.turnEndsAt && <Text style={styles.deadline}>{timeLeft(view.turnEndsAt)}</Text>}
    </Pressable>
  );
}

/** Another artist reacted: the chips, with what's new since I last looked. */
function ReactionsCard({ view }: { view: DrawingView }) {
  const chips = view.reactions?.counts ?? [];
  const grew = newReactions(view.id, chips);
  // Just what's new, so the card stays small; the drawing shows them all.
  const fresh = chips.filter((c) => grew[c.emoji]);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/remote/[id]', params: { id: view.id } })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View style={styles.titleRow}>
        <Ionicons name="happy" size={15} color={colors.brandDark} />
        <Text style={styles.title} numberOfLines={1}>
          New reactions
        </Text>
      </View>
      <ReactionChips chips={fresh.length ? fresh : chips.slice(0, 3)} grew={grew} small />
      <Text style={styles.small} numberOfLines={1}>
        {view.prompt ? `Inspo: ${view.prompt}` : 'No inspo'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { alignSelf: 'stretch', gap: 8, alignItems: 'center' },
  heading: { fontSize: 15, fontWeight: '800', color: colors.card, textTransform: 'uppercase', letterSpacing: 1 },
  row: { flexDirection: 'row', gap: 10, justifyContent: 'center', alignSelf: 'stretch' },
  card: {
    flex: 1,
    maxWidth: 190,
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 16, fontWeight: '900', color: colors.ink, flexShrink: 1 },
  line: { fontSize: 14, fontWeight: '600', color: colors.ink },
  small: { fontSize: 12, color: colors.muted },
  deadline: { fontSize: 12, fontWeight: '700', color: colors.brandDark },
  more: { fontSize: 14, fontWeight: '700', color: colors.card, textDecorationLine: 'underline' },
});
