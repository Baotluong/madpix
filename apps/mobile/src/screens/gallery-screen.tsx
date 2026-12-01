import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, type FlatListProps, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { ReactionChips } from '@/components/reactions';
import { SectionCanvas } from '@/drawing/strokes';
import { stripHeight } from '@/game/geometry';
import { deleteFromGallery, markReactionsSeen, newReactions, setFavorite, setHidden, useGameStore } from '@/game/store';
import type { Game } from '@/game/types';
import { confirm } from '@/lib/confirm';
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
const STAR = '#F2A900';

type Tab = 'all' | 'favorites' | 'hidden';

export default function GalleryScreen() {
  const gallery = useGameStore((s) => s.gallery);
  const [tab, setTab] = useState<Tab>('all');
  const [menuFor, setMenuFor] = useState<Game | null>(null);

  const hiddenCount = gallery.filter((g) => g.hidden).length;
  // Showing the last hidden drawing again empties the Hidden tab, so fall back to All.
  const shown: Tab = tab === 'hidden' && hiddenCount === 0 ? 'all' : tab;
  // Memoized: the reactions hook refetches when its list changes identity.
  const list = useMemo(
    () => gallery.filter((g) => (shown === 'hidden' ? g.hidden : !g.hidden && (shown === 'all' || g.favorite))),
    [gallery, shown],
  );
  const { summaries, grew, onViewable } = useGalleryReactions(list);

  if (gallery.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No finished drawings yet.</Text>
        <Button label="Start a drawing" onPress={() => router.replace('/new')} />
      </View>
    );
  }

  const tabs: [Tab, string][] = [
    ['all', 'All'],
    ['favorites', '★ Favorites'],
    ...(hiddenCount > 0 ? [['hidden', `Hidden (${hiddenCount})`] as [Tab, string]] : []),
  ];

  return (
    <>
      <FlatList
        // A new list per tab, so the viewability tracking starts fresh.
        key={shown}
        data={list}
        keyExtractor={(g) => g.id}
        contentContainerStyle={styles.list}
        initialNumToRender={8}
        windowSize={7}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABILITY}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.tabs}>
              {tabs.map(([t, label]) => (
                <Pressable
                  key={t}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: shown === t }}
                  onPress={() => setTab(t)}
                  style={[styles.tab, shown === t && styles.tabOn]}>
                  <Text style={[styles.tabText, shown === t && styles.tabTextOn]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            {shown === 'all' && hiddenCount === 0 && (
              <Text style={styles.hint}>Press and hold a drawing to hide it.</Text>
            )}
            {shown === 'hidden' && (
              <Text style={styles.hint}>Press and hold to show a drawing again or delete it for good.</Text>
            )}
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.emptyTab}>
            {shown === 'favorites'
              ? 'No favorites yet. Tap the ☆ on a drawing to add it here.'
              : 'Every drawing is hidden. They\'re in the Hidden tab.'}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
            onPress={() => router.push({ pathname: '/reveal/[id]', params: { id: item.id } })}
            onLongPress={() => setMenuFor(item)}>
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
            {!item.hidden && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.favorite ? 'Remove from favorites' : 'Add to favorites'}
                hitSlop={10}
                onPress={() => setFavorite(item.id, !item.favorite)}
                style={styles.star}>
                <Ionicons name={item.favorite ? 'star' : 'star-outline'} size={24} color={item.favorite ? STAR : colors.muted} />
              </Pressable>
            )}
          </Pressable>
        )}
      />
      <GalleryMenu game={menuFor} onClose={() => setMenuFor(null)} />
    </>
  );
}

/** What a long press offers: favorite and hide, or for hidden drawings, show again and delete. */
function GalleryMenu({ game, onClose }: { game: Game | null; onClose: () => void }) {
  const act = (f: () => void) => () => {
    f();
    onClose();
  };
  const deleteForGood = async () => {
    if (!game) return;
    onClose();
    const ok = await confirm(
      'Delete this drawing for good?',
      game.remote
        ? 'It will be removed from this device. The other artists keep their copies.'
        : 'It will be removed from this device and can\'t be brought back.',
      'Delete',
    );
    if (ok) deleteFromGallery(game.id);
  };
  return (
    <Modal visible={!!game} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {game && (
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {game.prompt ? `"${game.prompt}"` : 'No inspo word'}
            </Text>
            {game.hidden ? (
              <>
                <Button label="Show again" onPress={act(() => setHidden(game.id, false))} />
                <Button label="Delete for good" variant="secondary" onPress={deleteForGood} />
              </>
            ) : (
              <>
                <Button
                  label={game.favorite ? 'Remove from favorites' : '★ Add to favorites'}
                  variant="secondary"
                  onPress={act(() => setFavorite(game.id, !game.favorite))}
                />
                <Button label="Hide" variant="secondary" onPress={act(() => setHidden(game.id, true))} />
              </>
            )}
            <Button label="Cancel" variant="ghost" onPress={onClose} />
          </Pressable>
        )}
      </Pressable>
    </Modal>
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
  header: { gap: 6 },
  tabs: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: colors.card },
  tabOn: { backgroundColor: colors.brandDark },
  tabText: { fontSize: 15, fontWeight: '600', color: colors.ink },
  tabTextOn: { color: colors.card },
  hint: { fontSize: 13, color: colors.muted },
  emptyTab: { fontSize: 16, color: colors.muted, textAlign: 'center', marginTop: 32 },
  star: { alignSelf: 'flex-start', padding: 2 },
  backdrop: { flex: 1, backgroundColor: 'rgba(31,36,48,0.5)', justifyContent: 'center', padding: 24 },
  sheet: {
    backgroundColor: colors.bg,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
  },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.ink, textAlign: 'center', marginBottom: 4 },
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
