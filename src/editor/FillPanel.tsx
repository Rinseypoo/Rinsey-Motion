import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { setShape } from '../core/edit';
import { FILLS, SHAPE_FILL, shapeName, typedColor } from '../core/shapes';
import { Button, Sheet, s as kit } from '../ui/kit';
import { color, radius } from '../ui/theme';
import { PanelProps } from './panel';
import { ShapeGlyph } from './ShapePicker';

/** A shape's color, and which shape it is. */
export function FillPanel({ clip, onApply, onChangeShape }: PanelProps & { onChangeShape: () => void }) {
  const fill = clip.fill ?? SHAPE_FILL;
  const [typing, setTyping] = useState(false);
  const paint = (next: string) => onApply((p) => setShape(p, clip.id, { fill: next }));
  return (
    <ScrollView contentContainerStyle={s.root}>
      <View style={s.head}>
        <ShapeGlyph shape={clip.shape!} size={34} fill={fill} />
        <Text style={s.name}>
          {shapeName(clip.shape!)} · {fill}
        </Text>
      </View>
      <View style={s.swatches}>
        {FILLS.map((c) => (
          <Pressable
            key={c}
            style={[s.swatch, { backgroundColor: c }, c === fill && s.chosen]}
            onPress={() => paint(c)}
            accessibilityRole="button"
            accessibilityLabel={`Color ${c}`}
          />
        ))}
      </View>
      <View style={s.buttons}>
        <View style={{ flex: 1 }}>
          <Button title="Color code" onPress={() => setTyping(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button title="Change shape" onPress={onChangeShape} />
        </View>
      </View>
      {typing && <ColorCode initial={fill} onClose={() => setTyping(false)} onSubmit={paint} />}
    </ScrollView>
  );
}

function ColorCode(props: { initial: string; onClose: () => void; onSubmit: (color: string) => void }) {
  const [text, setText] = useState(props.initial);
  const typed = typedColor(text);
  const submit = () => {
    if (!typed) return;
    props.onSubmit(typed);
    props.onClose();
  };
  return (
    <Sheet visible onClose={props.onClose}>
      <Text style={kit.sheetTitle}>Color code</Text>
      <Text style={{ color: color.dim, fontSize: 12 }}>Six letters and numbers, such as #8B5CF6</Text>
      <View style={s.head}>
        <View style={[s.swatch, { backgroundColor: typed ?? 'transparent' }]} />
        <TextInput
          autoFocus
          selectTextOnFocus
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          autoCapitalize="characters"
          autoCorrect={false}
          style={[kit.input, { flex: 1, fontSize: 20 }]}
          maxLength={7}
          accessibilityLabel="Color code"
        />
      </View>
      <Button primary title="Use color" disabled={!typed} onPress={submit} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  root: { padding: 10, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { color: color.text, fontSize: 13, fontWeight: '600' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  swatch: { width: 36, height: 36, borderRadius: radius.pill, borderWidth: 1, borderColor: color.line },
  chosen: { borderWidth: 3, borderColor: color.accentSoft },
  buttons: { flexDirection: 'row', gap: 8 },
});
