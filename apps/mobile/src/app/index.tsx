import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { IntroCard } from '@/components/mode-intro';
import { NameChip } from '@/components/name-chip';
import { needsMe, NeedsYou } from '@/components/needs-you';
import { randomPrompt } from '@/game/prompts';
import { isOutOfGallery, markIntroSeen, newReactions, useGameStore } from '@/game/store';
import { notify } from '@/lib/confirm';
import type { DrawingView } from '@/remote/api';
import { api, ensurePlayer, usePlayer } from '@/remote/session';
import { colors } from '@/theme';

/** e.g. "0.1.0 · 095eb16", so you can tell which code is running. "+" means uncommitted changes. */
const BUILD = [Constants.expoConfig?.version, Constants.expoConfig?.extra?.commit].filter(Boolean).join(' · ');

export default function Home() {
  const ready = useGameStore((s) => s.ready);
  const current = useGameStore((s) => s.current);
  const galleryCount = useGameStore((s) => s.gallery.filter((g) => !g.hidden).length);
  const seen = useGameStore((s) => s.seenRemote);
  const playIntroSeen = useGameStore((s) => s.seenIntros.includes('play'));
  const { session } = usePlayer();
  // The elephant stays put when the cards show up under it; it only shrinks on short screens.
  const elephantH = Math.min(120, Math.round(useWindowDimensions().height * 0.24));
  const [finding, setFinding] = useState(false);
  const [playIntro, setPlayIntro] = useState(false);

  // "Play now": straight into a public drawing (usually your turn at once).
  const playNow = async () => {
    setFinding(true);
    try {
      await ensurePlayer();
      const view = await api.playNow(randomPrompt());
      router.push({ pathname: '/remote/[id]', params: { id: view.id, playNow: '1' } });
    } catch (e) {
      notify('Couldn’t find a drawing', e instanceof Error ? e.message : String(e));
    } finally {
      setFinding(false);
    }
  };
  const onPlayNow = () => (playIntroSeen ? playNow() : setPlayIntro(true));
  // Online drawings waiting on me: my turn, or finished and not unfolded yet.
  const [waiting, setWaiting] = useState<DrawingView[]>([]);
  // Finished drawings with reactions I haven't seen yet (scrolling past them in the gallery clears it).
  const [galleryNew, setGalleryNew] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!session) {
        setWaiting([]);
        return;
      }
      let live = true;
      api
        .myDrawings()
        .then((ds) => {
          if (!live) return;
          setWaiting(ds.filter((d) => needsMe(d, seen)));
          setGalleryNew(
            ds.some(
              (d) =>
                d.status === 'FINISHED' &&
                seen.includes(d.id) &&
                !isOutOfGallery(d.id) &&
                Object.keys(newReactions(d.id, d.reactions?.counts)).length > 0,
            ),
          );
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [session, seen]),
  );

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top', 'bottom', 'left']} style={styles.hero}>
        <Text style={styles.title}>MadPix</Text>
        <Image
          source={require('@/assets/images/elephant.png')}
          style={{ width: elephantH * (260 / 120), height: elephantH }}
          contentFit="contain"
        />
        {/* Online drawings load a moment after the screen, so the cards fade in where the tagline was. */}
        {waiting.length > 0 ? (
          <Animated.View key="waiting" entering={FadeIn.duration(250)} style={styles.below}>
            <NeedsYou drawings={waiting} />
          </Animated.View>
        ) : (
          <Text style={styles.tagline}>Fold the page. Draw your part. Unfold something mad.</Text>
        )}
      </SafeAreaView>

      <SafeAreaView edges={['top', 'bottom', 'right']} style={styles.actions}>
        <NameChip />
        <Button
          label={finding ? 'Finding a drawing...' : 'Play now'}
          sublabel="Online, anyone"
          onPress={onPlayNow}
          disabled={finding}
        />
        <Button
          label="Send around"
          sublabel="Online, friends"
          variant="secondary"
          onPress={() => router.push('/friends')}
        />
        <Button
          label={ready && current ? 'Pass around (1 in progress)' : 'Pass around'}
          sublabel="Same device"
          variant="secondary"
          onPress={() => router.push('/new')}
          disabled={!ready}
        />
        <Button
          label={galleryCount ? `Gallery (${galleryCount})` : 'Gallery'}
          sublabel={galleryNew ? 'New reactions' : undefined}
          variant="ghost"
          onPress={() => router.push('/gallery')}
        />
        <Text style={styles.build}>{BUILD}</Text>
      </SafeAreaView>
      <IntroCard
        mode="play"
        visible={playIntro}
        onClose={() => setPlayIntro(false)}
        onGotIt={() => {
          setPlayIntro(false);
          markIntroSeen('play');
          playNow();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg },
  hero: {
    flex: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.brand,
    borderTopRightRadius: 32,
    borderBottomRightRadius: 32,
    paddingHorizontal: 24,
  },
  title: { fontSize: 52, fontWeight: '900', color: colors.card, fontStyle: 'italic', letterSpacing: -1 },
  below: { alignSelf: 'stretch' },
  tagline: { fontSize: 17, color: colors.card, textAlign: 'center', lineHeight: 24 },
  actions: { flex: 2, justifyContent: 'center', padding: 24, gap: 10, maxWidth: 420 },
  build: { position: 'absolute', right: 12, bottom: 8, fontSize: 11, color: colors.muted, opacity: 0.7 },
});
