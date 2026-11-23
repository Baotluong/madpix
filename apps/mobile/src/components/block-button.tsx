import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text } from 'react-native';

import { Button } from '@/components/button';
import { confirm, notify } from '@/lib/confirm';
import type { ArtistView } from '@/remote/api';
import { api } from '@/remote/session';
import { colors } from '@/theme';

/**
 * Block another artist in this drawing: you're never put in a public drawing or a rematch with
 * them again. Someone already blocked gets Unblock instead. With more than one other artist, asks
 * which one first. [onChange] reloads the drawing so the button shows the new state.
 */
export function BlockButton({
  drawingId,
  artists,
  onChange,
}: {
  drawingId: string;
  artists: ArtistView[];
  onChange?: () => void;
}) {
  const others = artists.filter((a) => a.joined && !a.isMe && a.name !== 'Deleted artist');
  const [choosing, setChoosing] = useState(false);
  if (others.length === 0) return null;
  const allBlocked = others.every((a) => a.blockedByMe);
  const someBlocked = others.some((a) => a.blockedByMe);

  const toggle = async (a: ArtistView) => {
    setChoosing(false);
    const unblocking = !!a.blockedByMe;
    const ok = unblocking
      ? await confirm(
          `Unblock ${a.name}?`,
          'You can be put in public drawings and rematches with them again.',
          'Unblock',
        )
      : await confirm(
          `Block ${a.name}?`,
          'You won’t be put in public drawings or rematches with them again. They aren’t told.',
          'Block',
        );
    if (!ok) return;
    try {
      if (unblocking) {
        await api.unblock(drawingId, a.position);
        notify('Unblocked', `You can draw with ${a.name} again.`);
      } else {
        await api.block(drawingId, a.position);
        notify('Blocked', `You won’t draw with ${a.name} again. You can unblock them here.`);
      }
      onChange?.();
    } catch (e) {
      notify(unblocking ? 'Couldn’t unblock' : 'Couldn’t block', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <>
      <Button
        label={allBlocked ? 'Unblock' : 'Block'}
        variant="ghost"
        onPress={() => (others.length === 1 ? toggle(others[0]) : setChoosing(true))}
      />
      <Modal
        visible={choosing}
        transparent
        animationType="fade"
        supportedOrientations={['landscape', 'portrait']}
        onRequestClose={() => setChoosing(false)}>
        <Pressable style={styles.backdrop} onPress={() => setChoosing(false)}>
          <Pressable style={styles.card} onPress={() => {}}>
            <Text style={styles.title}>{someBlocked ? 'Block or unblock?' : 'Block which artist?'}</Text>
            {others.map((a) => (
              <Button
                key={a.position}
                label={a.blockedByMe ? `Unblock ${a.name}` : (a.name ?? '')}
                variant="secondary"
                onPress={() => toggle(a)}
              />
            ))}
            <Button label="Cancel" variant="ghost" onPress={() => setChoosing(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/**
 * Block or Unblock for an online drawing saved in the gallery, which keeps only names. Loads who's
 * in it from the API; shows nothing when offline or when the drawing is gone.
 */
export function GalleryBlockButton({ drawingId }: { drawingId: string }) {
  const [artists, setArtists] = useState<ArtistView[] | null>(null);
  const load = useCallback(() => {
    api
      .drawing(drawingId)
      .then((v) => setArtists(v.artists))
      .catch(() => setArtists(null));
  }, [drawingId]);
  useEffect(load, [load]);
  if (!artists) return null;
  return <BlockButton drawingId={drawingId} artists={artists} onChange={load} />;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(31,36,48,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: { backgroundColor: colors.bg, borderRadius: 18, width: '100%', maxWidth: 360, padding: 20, gap: 8 },
  title: { fontSize: 20, fontWeight: '900', color: colors.ink, marginBottom: 4 },
});
