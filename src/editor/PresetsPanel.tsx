import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { effectDef } from '../core/effects';
import { Preset, applyPreset, presetFromClip, readList, writeList } from '../core/presets';
import { store } from '../platform/services';
import { Button, IconButton, RenameSheet } from '../ui/kit';
import { color, radius } from '../ui/theme';
import { PanelProps } from './panel';

const FILE = 'presets.json';

/** Save this clip's look, or put a saved one on it. */
export function PresetsPanel({ clip, onApply }: PanelProps) {
  const [presets, setPresets] = useState(() => readList<Preset>(store, FILE));
  const [naming, setNaming] = useState(false);

  const keep = (next: Preset[]) => {
    try {
      writeList(store, FILE, next);
      setPresets(next);
    } catch (e) {
      Alert.alert('Could not save presets', String(e));
    }
  };
  const describe = (p: Preset) =>
    p.effects.map((e) => effectDef(e.type)?.name ?? e.type).join(', ') || 'Transform only';

  return (
    <View style={s.root}>
      <Button title="+ Save this clip's look" onPress={() => setNaming(true)} />
      <ScrollView contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
        {presets.length === 0 && <Text style={s.dim}>No presets yet. A preset keeps the transform, effects and keyframes.</Text>}
        {presets.map((p) => (
          <View key={p.id} style={s.row}>
            <Pressable
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityLabel={`Apply ${p.name}`}
              onPress={() => onApply((project) => applyPreset(project, clip.id, p))}>
              <Text style={s.name}>{p.name}</Text>
              <Text numberOfLines={1} style={s.dim}>
                Tap to apply · {describe(p)}
              </Text>
            </Pressable>
            <IconButton
              icon="trash"
              label={`Delete ${p.name}`}
              tint={color.danger}
              onPress={() =>
                Alert.alert('Delete preset?', p.name, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => keep(presets.filter((o) => o.id !== p.id)) },
                ])
              }
            />
          </View>
        ))}
      </ScrollView>
      {naming && (
        <RenameSheet
          title="Name this preset"
          action="Save preset"
          initial={`Preset ${presets.length + 1}`}
          onClose={() => setNaming(false)}
          onSubmit={(name) => {
            keep([...presets, presetFromClip(clip, name)]);
            setNaming(false);
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, padding: 10, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: color.raised, borderWidth: 1, borderColor: color.line, borderRadius: radius.m, paddingLeft: 12, paddingVertical: 4 },
  name: { color: color.text, fontWeight: '700' },
  dim: { color: color.dim, fontSize: 12 },
});
