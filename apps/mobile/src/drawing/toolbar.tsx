import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { colors, PALETTE_NAMED, SIZES } from '@/theme';

export type Tool = 'pen' | 'eraser';

/** Width of the toolbar's content when it sits in the side panel. */
export const PANEL_CONTENT_W = 176;

type Props = {
  tool: Tool;
  color: string;
  sizeIndex: number;
  canUndo: boolean;
  canRedo: boolean;
  /** Side panel (landscape) instead of rows under the canvas. */
  vertical?: boolean;
  onTool: (t: Tool) => void;
  onColor: (c: string) => void;
  onSize: (i: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
};

/** Below this window height the side panel tightens up so Done stays on screen. */
const SHORT_H = 380;

/** Deliberately small: a pen in 3 sizes, an eraser, 16 colors, undo/redo, clear. */
export function Toolbar(p: Props) {
  const { height } = useWindowDimensions();
  const short = !!p.vertical && height < SHORT_H;
  const swatch = p.vertical ? (short ? 27 : 32) : 28;
  const btn = p.vertical ? (short ? 34 : 38) : 36;
  const row = [styles.row, p.vertical && styles.grid];
  const swatchButton = ([c, name]: (typeof PALETTE_NAMED)[number]) => {
    const selected = p.tool === 'pen' && p.color === c;
    return (
      <Pressable
        key={c}
        accessibilityLabel={name}
        accessibilityState={{ selected }}
        hitSlop={4}
        onPress={() => {
          p.onColor(c);
          p.onTool('pen');
        }}
        style={[
          styles.swatch,
          { backgroundColor: c, width: swatch, height: swatch, borderRadius: swatch / 2 },
          selected && styles.swatchSelected,
        ]}
      />
    );
  };
  return (
    <View style={[styles.wrap, p.vertical && styles.wrapVertical, short && styles.wrapShort]}>
      {p.vertical ? (
        // Rows of 4 in the side panel, so the grid never ends with one color alone.
        <View style={{ gap: short ? 5 : 6 }}>
          {[0, 4, 8, 12].map((start) => (
            <View key={start} style={styles.grid4}>
              {PALETTE_NAMED.slice(start, start + 4).map(swatchButton)}
            </View>
          ))}
        </View>
      ) : (
        <View style={[styles.row, styles.swatchRows]}>{PALETTE_NAMED.map(swatchButton)}</View>
      )}
      <View style={row}>
        {SIZES.map((s, i) => (
          <IconButton
            key={s}
            size={p.vertical ? (short ? 38 : 44) : 36}
            label={['Small', 'Medium', 'Large'][i] + ' brush'}
            selected={p.sizeIndex === i}
            onPress={() => p.onSize(i)}>
            <View
              style={{
                width: 5 + i * 5,
                height: 5 + i * 5,
                borderRadius: 10,
                backgroundColor:
                  p.sizeIndex === i ? colors.card : p.tool === 'eraser' ? colors.muted : p.color,
              }}
            />
          </IconButton>
        ))}
      </View>
      <View style={row}>
        <IconButton size={btn} label="Eraser" selected={p.tool === 'eraser'} onPress={() => p.onTool('eraser')}>
          <MaterialCommunityIcons name="eraser" size={19} color={p.tool === 'eraser' ? colors.card : colors.ink} />
        </IconButton>
        <IconButton size={btn} label="Undo" disabled={!p.canUndo} onPress={p.onUndo}>
          <Ionicons name="arrow-undo" size={17} color={colors.ink} />
        </IconButton>
        <IconButton size={btn} label="Redo" disabled={!p.canRedo} onPress={p.onRedo}>
          <Ionicons name="arrow-redo" size={17} color={colors.ink} />
        </IconButton>
        <IconButton size={btn} label="Clear" disabled={!p.canUndo} onPress={p.onClear}>
          <Ionicons name="trash-outline" size={17} color={colors.ink} />
        </IconButton>
      </View>
    </View>
  );
}

export function IconButton(props: {
  label: string;
  size?: number;
  selected?: boolean;
  disabled?: boolean;
  plain?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const size = props.size ?? 36;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      disabled={props.disabled}
      hitSlop={4}
      style={[
        styles.iconBtn,
        { width: size, height: size },
        props.plain && { backgroundColor: 'transparent' },
        props.selected && styles.btnSelected,
        props.disabled && { opacity: 0.3 },
      ]}>
      {props.children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, paddingVertical: 8 },
  wrapVertical: { gap: 12, paddingVertical: 0 },
  wrapShort: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 8 },
  grid: { width: PANEL_CONTENT_W, justifyContent: 'space-between', gap: 6 },
  grid4: { width: PANEL_CONTENT_W, flexDirection: 'row', justifyContent: 'space-between' },
  /** Two rows of 8 under the canvas. */
  swatchRows: { maxWidth: 8 * 28 + 7 * 8, alignSelf: 'center' },
  swatch: { borderWidth: 2, borderColor: colors.card },
  swatchSelected: { borderColor: colors.ink, transform: [{ scale: 1.15 }] },
  iconBtn: { borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  btnSelected: { backgroundColor: colors.brandDark },
});
