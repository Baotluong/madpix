import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BlockButton } from '@/components/block-button';
import { ReactionBar } from '@/components/reactions';
import { Button } from '@/components/button';
import { CoverScreen } from '@/components/cover-screen';
import { MyStripButton } from '@/components/strip-preview';
import { ShareImageButton } from '@/components/share-image-button';
import type { Stroke } from '@/game/types';
import type { DrawingView } from '@/remote/api';
import { clearDraft, loadDraft, saveDraft } from '@/remote/drafts';
import { INVITE_LABEL, shareInvite } from '@/remote/invite';
import { drawAgain } from '@/remote/rematch';
import { enablePush } from '@/remote/push';
import { reportDrawing } from '@/remote/report';
import { isRemoteSeen, openedAt, saveRemoteToGallery } from '@/game/store';
import { api, usePlayer } from '@/remote/session';
import { toGame, untilLabel } from '@/remote/to-game';
import { colors } from '@/theme';
import { DrawingBoard } from './drawing-board';
import { unfoldSchedule } from '@/drawing/unfolding-page';
import { RevealView } from './reveal-view';

/** How often to check for news while waiting on someone else. Push notifications come later. */
const POLL_MS = 8000;

/** One remote drawing: your turn (draw), someone else's (wait and invite), or finished (reveal). */
export default function RemoteScreen() {
  // playNow: opened from Play now, so backing out before drawing anything gives the spot up.
  const { id, playNow } = useLocalSearchParams<{ id: string; playNow?: string }>();
  const { session } = usePlayer();
  const [view, setView] = useState<DrawingView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [draft, setDraft] = useState<Stroke[] | null>(null);
  const [justFinished, setJustFinished] = useState(false);
  const [rematching, setRematching] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await api.drawing(id, openedAt(id));
      setView((prev) => {
        // Unfold strip by strip when the page finishes while open here, or the first time a
        // finished page is opened on this device (from Your move, say).
        const unfolding = prev ? prev.status !== 'FINISHED' : !isRemoteSeen(id);
        if (unfolding && next.status === 'FINISHED') setJustFinished(true);
        return next;
      });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const waiting = view !== null && !view.myTurn && view.status !== 'FINISHED';
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [waiting, load]);

  // Once unfolded here, a finished drawing lives in the gallery instead of the friends list.
  const finished = view?.status === 'FINISHED';
  useEffect(() => {
    if (finished && view) saveRemoteToGallery(toGame(view));
  }, [finished, view]);

  // We can't tell someone who closed the app from someone coming right back, but leaving this
  // screen (Skip, Android back, browser back) before drawing a line is a clear "not this one".
  // The spot opens for the next player, or the drawing is deleted if nobody else is in it.
  const skipOnLeave = useRef(false);
  useEffect(() => {
    skipOnLeave.current =
      playNow === '1' &&
      view?.visibility === 'PUBLIC' &&
      view.myTurn &&
      view.status !== 'FINISHED' &&
      !drawing &&
      (draft?.length ?? 0) === 0;
  });
  // The screen closes when it's popped (Skip, Android back, browser back), not when another
  // screen opens on top of it.
  useEffect(
    () => () => {
      if (skipOnLeave.current) api.skip(id).catch(() => {});
    },
    [id],
  );

  const myTurn = view?.myTurn ?? false;
  useEffect(() => {
    if (!myTurn) return;
    let live = true;
    loadDraft(id).then((d) => live && setDraft(d));
    return () => {
      live = false;
    };
  }, [myTurn, id]);

  if (!view) {
    return (
      <View style={styles.center}>
        {error ? (
          <>
            <Text style={styles.body}>{error}</Text>
            <Button label="Try again" onPress={load} />
            <Button label="Back" variant="ghost" onPress={() => router.back()} />
          </>
        ) : (
          <ActivityIndicator color={colors.brand} />
        )}
      </View>
    );
  }

  const me = session?.player.name ?? 'You';
  const code = view.inviteCode;
  const openSpots = view.artists.filter((a) => !a.joined).length;
  const invite = code ? () => shareInvite(code, me) : undefined;

  const isPublic = view.visibility === 'PUBLIC';
  const deadline = view.turnEndsAt ? untilLabel(view.turnEndsAt) : null;

  if (view.status === 'FINISHED') {
    const game = toGame(view);
    return (
      <RevealView
        game={game}
        animate={justFinished}
        footer={
          <ReactionBar
            drawingId={id}
            summary={view.reactions}
            replay={view.replay}
            replayNew={view.replayNew}
            replayDelay={justFinished ? unfoldSchedule(game).total + 300 : 400}
          />
        }>
        <View style={styles.row}>
          <Button
            compact
            label={rematching ? 'Starting...' : 'Draw again'}
            disabled={rematching}
            style={{ flex: 1 }}
            onPress={async () => {
              setRematching(true);
              await drawAgain(id);
              setRematching(false);
            }}
          />
          <ShareImageButton compact game={game} label="Share" variant="secondary" style={{ flex: 1 }} />
        </View>
        <View style={styles.smallRow}>
          <Button compact label="Report" variant="ghost" onPress={() => reportDrawing(id)} />
          <BlockButton compact drawingId={id} artists={view.artists} onChange={load} />
        </View>
      </RevealView>
    );
  }

  if (view.myTurn && drawing && draft) {
    return (
      <>
        <StatusBar hidden />
        <NavigationBar hidden />
        <DrawingBoard
          game={toGame(view)}
          initialStrokes={draft}
          onDraft={(strokes) => saveDraft(id, strokes)}
          onDone={async (strokes) => {
            const next = await api.submitStrip(id, strokes);
            // Now they're waiting on others: the natural moment to offer "tell me when it's my turn".
            if (next.status !== 'FINISHED') enablePush({ ask: true });
            clearDraft(id);
            setDraft(null);
            setDrawing(false);
            if (next.status === 'FINISHED') setJustFinished(true);
            setView(next);
          }}
          onQuit={() => router.back()}
          quitLabel="Leave (your strip is kept)"
          onInvite={invite}
        />
      </>
    );
  }

  if (view.myTurn) {
    const first = view.turn === 0;
    const prev = view.artists[view.turn - 1]?.name;
    return (
      <CoverScreen
        step={`${isPublic ? 'Public drawing · ' : ''}Artist ${view.myPosition + 1} of ${view.artistCount}`}
        title={first ? 'You start!' : `Your turn, ${me}!`}
        body={
          (first
            ? 'Draw anything in the top strip. The next artist only sees its bottom edge.'
            : `${prev} folded their strip. You'll see a thin sliver of it above yours. Continue from it!`) +
          (deadline ? ` You have until ${deadline}.` : '')
        }
        prompt={view.prompt}>
        {code && invite && <InviteCard code={code} openSpots={openSpots} onShare={invite} light />}
        <Button
          label={draft ? "Let's draw" : 'Loading...'}
          variant="secondary"
          disabled={!draft}
          onPress={() => setDrawing(true)}
        />
        <Button
          label={playNow === '1' && isPublic ? 'Skip this one' : 'Not now'}
          variant="ghost"
          onPress={() => router.back()}
          style={styles.lightGhost}
        />
      </CoverScreen>
    );
  }

  // Someone else's turn, or waiting for someone to join.
  const next = view.artists[view.turn];
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.waitContent}>
        <Text style={styles.title}>
          {view.waitingForArtist ? 'Waiting for an artist to join' : `${next.name} is drawing`}
        </Text>
        <Text style={styles.body}>
          {view.waitingForArtist
            ? isPublic
              ? `Spot ${view.turn + 1} is open. The next Play now artist takes it, or send the code to a friend.`
              : `Spot ${view.turn + 1} is open. Send the code to a friend; they start as soon as they join.`
            : deadline
              ? `They have until ${deadline}, then the spot opens for someone else. You can leave and come back.`
              : "We'll pick it up here when it changes. You can leave and come back."}
        </Text>
        {/* Side by side, so the page fits a landscape phone without scrolling. */}
        <View style={styles.waitRow}>
          <View style={styles.artists}>
            {view.artists.map((a) => (
              <Text key={a.position} style={[styles.artist, a.position === view.turn && styles.artistNow]}>
                {a.done ? '✓' : a.position === view.turn ? '✎' : '·'} {a.position + 1}.{' '}
                {a.isMe ? `${a.name} (you)` : (a.name ?? 'Open spot')}
              </Text>
            ))}
          </View>
          {code && invite && <InviteCard code={code} openSpots={openSpots} onShare={invite} />}
        </View>
        <View style={styles.row}>
          <Button label="Back" variant="ghost" onPress={() => router.back()} />
          <Button label="Refresh" variant="ghost" onPress={load} />
          {view.myStrip && <MyStripButton strokes={view.myStrip} unitsH={view.stripH} />}
          <Button label="Report" variant="ghost" onPress={() => reportDrawing(id)} />
          <BlockButton drawingId={id} artists={view.artists} onChange={load} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function InviteCard(p: { code: string; openSpots: number; onShare: () => void; light?: boolean }) {
  return (
    <View style={styles.inviteCard}>
      <Text style={styles.inviteLabel}>
        {p.openSpots} open {p.openSpots === 1 ? 'spot' : 'spots'}. Invite with code
      </Text>
      {/* Full width, one line: Android measured the heavy code text short and wrapped its last digit. */}
      <Text style={styles.inviteCode} numberOfLines={1}>
        {p.code}
      </Text>
      <Button label={INVITE_LABEL} variant={p.light ? 'secondary' : 'primary'} onPress={p.onShare} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  waitContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  body: {
    fontSize: 16,
    color: colors.muted,
    textAlign: 'center',
    maxWidth: 520,
    lineHeight: 22,
  },
  waitRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 28,
  },
  artists: { gap: 2 },
  artist: { fontSize: 16, color: colors.muted },
  artistNow: { color: colors.ink, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 12 },
  smallRow: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  inviteCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 6,
  },
  inviteLabel: { fontSize: 13, color: colors.muted },
  inviteCode: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontSize: 30,
    fontWeight: '900',
    color: colors.ink,
  },
  lightGhost: { opacity: 0.9 },
});
