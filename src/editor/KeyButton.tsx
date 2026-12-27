import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { color } from '../ui/theme';

/** Diamond: hollow for constant, outlined for animated, filled on a keyframe. */
export function KeyButton({ animated, onKey, onPress, label }: { animated: boolean; onKey: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable style={s.hit} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${onKey ? 'Remove' : 'Add'} keyframe: ${label}`}>
      <View style={[s.diamond, animated && { borderColor: color.cyan }, onKey && { backgroundColor: color.cyan }]} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  hit: { width: 36, height: 34, alignItems: 'center', justifyContent: 'center' },
  diamond: { width: 11, height: 11, borderWidth: 2, borderColor: color.dim, transform: [{ rotate: '45deg' }] },
});
