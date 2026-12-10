import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BlockButton } from '@/components/block-button';
import { Button } from '@/components/button';
import { ReactionBar } from '@/components/reactions';
import { ShareImageButton } from '@/components/share-image-button';
import { randomPrompt } from '@/game/prompts';
import { openedAt, setFavorite, setHidden, startGame, useGameStore } from '@/game/store';
import { goHome } from '@/lib/go-home';
import type { DrawingView } from '@/remote/api';
import { drawAgain } from '@/remote/rematch';
import { api } from '@/remote/session';
import { colors } from '@/theme';
import { RevealView } from './reveal-view';

/** A pass-and-play drawing from this device's gallery. */
export default function RevealScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const game = useGameStore((s) => s.gallery.find((g) => g.id === id));
  // An online drawing's copy keeps only the strokes and names; reactions and who's blocked come
  // from the API. Offline, the page still works without them.
  const remoteId = game?.remote ? game.id : null;
  const [remote, setRemote] = useState<DrawingView | null>(null);
  const loadRemote = useCallback(() => {
    if (remoteId) api.drawing(remoteId, openedAt(remoteId)).then(setRemote).catch(() => {});
  }, [remoteId]);
  useEffect(loadRemote, [loadRemote]);

  if (!game) {
    return (
      <View style={styles.missing}>
        <Text style={styles.meta}>This drawing isn&apos;t on this device anymore.</Text>
        <Button label="Home" onPress={() => goHome()} />
      </View>
    );
  }

  // Unfold one strip at a time right after a game ends; show it all at once from the gallery.
  const animate = fresh === '1';

  // Hiding is the gallery's "delete": it can be undone from the Hidden tab, where Delete for good is.
  const toggleHidden = () => {
    setHidden(game.id, !game.hidden);
    if (!game.hidden) {
      if (router.canGoBack()) router.back();
      else router.replace('/gallery');
    }
  };

  return (
    <RevealView
      game={game}
      animate={animate}
      footer={
        remote ? (
          <ReactionBar
            drawingId={remote.id}
            summary={remote.reactions}
            replay={remote.replay}
            replayNew={remote.replayNew}
          />
        ) : undefined
      }>
      <View style={styles.row}>
        <Button
          compact
          label={game.remote ? 'Draw again' : 'New drawing'}
          style={{ flex: 1 }}
          onPress={() => {
            if (game.remote) {
              drawAgain(game.id);
              return;
            }
            // Same artists; a fresh inspo word if this drawing used one.
            startGame(game.artists, game.prompt ? randomPrompt(game.prompt) : null);
            router.replace('/play');
          }}
        />
        <ShareImageButton compact game={game} label="Share" variant="secondary" style={{ flex: 1 }} />
      </View>
      <View style={styles.smallRow}>
        {!animate && router.canGoBack() && <Button compact label="Back" variant="ghost" onPress={() => router.back()} />}
        <Button compact label="Home" variant="ghost" onPress={() => goHome()} />
        {!animate && (
          <Button
            compact
            label={game.favorite ? '★ Favorite' : '☆ Favorite'}
            variant="ghost"
            onPress={() => setFavorite(game.id, !game.favorite)}
          />
        )}
        {!animate && <Button compact label={game.hidden ? 'Unhide' : 'Hide'} variant="ghost" onPress={toggleHidden} />}
        {remote && !animate && (
          <BlockButton compact drawingId={remote.id} artists={remote.artists} onChange={loadRemote} />
        )}
      </View>
    </RevealView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  smallRow: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 4 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  meta: { fontSize: 16, fontWeight: '700', color: colors.ink, textAlign: 'center' },
});
