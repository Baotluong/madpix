import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { colors } from '@/theme';

type Props = {
  label: string;
  /** A smaller second line, e.g. what a mode means. */
  sublabel?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  /** Shorter and smaller, for rows of buttons in tight spots. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, sublabel, onPress, variant = 'primary', disabled, compact, style }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        compact && styles.compact,
        pressed && { opacity: 0.8 },
        disabled && { opacity: 0.4 },
        style,
      ]}>
      <Text
        style={[styles.text, compact && styles.compactText, variant !== 'primary' && { color: colors.brandDark }]}>
        {label}
      </Text>
      {sublabel && (
        <Text style={[styles.sub, { color: variant === 'primary' ? colors.card : colors.muted }]}>{sublabel}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 12,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.brandDark },
  secondary: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.brandDark },
  ghost: { backgroundColor: 'transparent' },
  compact: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10, paddingVertical: 4 },
  compactText: { fontSize: 15 },
  text: { fontSize: 17, fontWeight: '700', color: colors.card, textAlign: 'center' },
  sub: { fontSize: 11, fontWeight: '500', opacity: 0.75, textAlign: 'center' },
});
