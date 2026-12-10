import { type ComponentProps, useState } from 'react';

import { Button } from '@/components/button';
import { sharePage } from '@/drawing/export-image';
import type { Game } from '@/game/types';

export function ShareImageButton({
  game,
  label = 'Save / share image',
  ...rest
}: { game: Game; label?: string } & Omit<ComponentProps<typeof Button>, 'label' | 'onPress'>) {
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    setSharing(true);
    try {
      await sharePage(game);
    } catch (e) {
      console.warn('Share failed', e);
    } finally {
      setSharing(false);
    }
  };
  return <Button {...rest} label={sharing ? 'Preparing...' : label} onPress={share} disabled={sharing} />;
}
