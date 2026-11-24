import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, type FlatListProps, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { ReactionChips } from '@/components/reactions';
import { SectionCanvas } from '@/drawing/strokes';
import { stripHeight } from '@/game/geometry';
import { markReactionsSeen, newReactions, useGameStore } from '@/game/store';
import type { Game } from '@/game/types';
import type { ReactionSummary } from '@/remote/api';
import { api } from '@/remote/session';
import { colors } from '@/theme';

const THUMB = 96;
/** Reaction chips are fetched for this many online drawings at a time, just ahead of the scroll. */
const PAGE = 20;
/** A card is on screen when this much of it shows... */
const VIEWABILITY = { itemVisiblePercentThreshold: 60 };
/** ...and counts as seen once it's stayed that long: scrolling past clears it, flicking doesn't. */
const SEEN_AFTER_MS = 500;

export default function GalleryScreen() {
  const gallery = useGameStore((s) => s.gallery);
  const { summaries, grew, onViewable } = useGalleryReactions(gallery);

  if (gallery.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No finished drawings yet.</Text>
        <Button label="Start a drawing" onPress={() => router.replace('/new')} />
      </View>
    );
  }

  return (
    <FlatList
      data={gallery}
      keyExtractor={(g) => g.id}
      contentContainerStyle={styles.list}
      initialNumToRender={8}
      windowSize={7}
      onViewableItemsChanged={onViewable}
      viewabilityConfig={VIEWABILITY}
      renderItem={({ item }) => (
        <Pressable
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
          onPress={() => router.push({ pathname: '/reveal/[id]', params: { id: item.id } })}>
          <View style={styles.thumb}>
            {item.sections.map((s, i) => (
              <SectionCanvas key={i} strokes={s.strokes} width={THUMB} unitsH={stripHeight(item)} />
            ))}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.title}>{item.prompt ? `"${item.prompt}"` : 'No inspo word'}</Text>
            <Text style={styles.sub}>{item.artists.join(', ')}</Text>
            <Text style={styles.sub}>{new Date(item.finishedAt ?? item.createdAt).toLocaleDateString()}</Text>
            {!!summaries[item.id]?.counts.length && (
              <View style={styles.chips}>
                <ReactionChips chips={summaries[item.id].counts} grew={grew[item.id]} small />
              </View>
            )}
          </View>
        </Pressable>
      )}
    />
  );
}

type ViewInfo = Parameters<NonNullable<FlatListProps<Game>['onViewableItemsChanged']>>[0];

/**
 * Reaction chips for the online drawings in the gallery, a page at a time just ahead of the
 * scroll. Chips that grew since last time are highlighted for this visit; once a card has been
 * on screen for half a second, its chips become the new baseline (so scrolling past clears it,
 * flicking doesn't, and next time only newer reactions are highlighted).
 */
function useGalleryReactions(gallery: Game[]) {
  const [summaries, setSummaries] = useState<Record<string, ReactionSummary>>({});
  const [grew, setGrew] = useState<Record<string, Record<string, number>>>({});
  const requested = useRef(new Set<string>());
  const loaded = useRef<Record<string, ReactionSummary>>({});
  /** Cards on screen now, and since when. */
  const visible = useRef(new Map<string, number>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const fetchFrom = useCallback(
    (index: number) => {
      const ids = gallery
        .slice(index, index + PAGE)
        .filter((g) => g.remote && !requested.current.has(g.id))
        .map((g) => g.id);
      if (ids.length === 0) return;
      ids.forEach((id) => requested.current.add(id));
      api
        .reactions(ids)
        .then((res) => {
          // Compared now, before any of these get marked seen below.
          const fresh = Object.fromEntries(Object.entries(res).map(([id, r]) => [id, newReactions(id, r.counts)]));
          setGrew((g) => ({ ...g, ...fresh }));
          setSummaries((s) => ({ ...s, ...res }));
          Object.assign(loaded.current, res);
          // Cards that were already on screen long enough while this page loaded count as seen now.
          for (const id of Object.keys(res)) {
            const since = visible.current.get(id);
            if (since !== undefined && Date.now() - since >= SEEN_AFTER_MS) markReactionsSeen(id, res[id].counts);
          }
        })
        .catch(() => ids.forEach((id) => requested.current.delete(id)));
    },
    [gallery],
  );

  const fetchRef = useRef(fetchFrom);
  useEffect(() => {
    fetchRef.current = fetchFrom;
    fetchFrom(0);
  }, [fetchFrom]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  // Made once: FlatList doesn't allow changing this callback. The half-second wait is timed here,
  // not with the list's minimumViewTime, which loses its timer when development mode remounts it.
  const [onViewable] = useState(() => ({ viewableItems }: ViewInfo) => {
    const now = new Set(viewableItems.map((v) => v.item.id));
    for (const [id, t] of timers.current) {
      if (!now.has(id)) {
        clearTimeout(t);
        timers.current.delete(id);
      }
    }
    for (const id of visible.current.keys()) if (!now.has(id)) visible.current.delete(id);
    for (const id of now) {
      if (visible.current.has(id)) continue;
      visible.current.set(id, Date.now());
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          const r = loaded.current[id];
          if (visible.current.has(id) && r) markReactionsSeen(id, r.counts);
        }, SEEN_AFTER_MS),
      );
    }
    const last = Math.max(-1, ...viewableItems.map((v) => v.index ?? -1));
    if (last >= 0) fetchRef.current(last + 1);
  });

  return { summaries, grew, onViewable };
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  row: {
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 12,
  },
  thumb: { borderWidth: 1, borderColor: colors.line, borderRadius: 4, overflow: 'hidden' },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 14, color: colors.muted },
  chips: { alignItems: 'flex-start', marginTop: 2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  emptyText: { fontSize: 17, color: colors.muted },
});
