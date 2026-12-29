import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle } from 'react-native';
import { typedNumber } from '../core/anim';
import { Button, Sheet, s as kit } from '../ui/kit';
import { color } from '../ui/theme';

interface Props {
  /** What the number is, as the heading of the box it is typed into. */
  label: string;
  value: number;
  min: number;
  max: number;
  onSubmit: (v: number) => void;
  style: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/** A number on a panel that can be tapped and typed over, for when sliding is not exact enough. */
export function NumberEntry(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable style={[props.style, s.tappable]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Type ${props.label}`}>
        {props.children}
      </Pressable>
      {open && <Entry {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function Entry(props: Props & { onClose: () => void }) {
  const [text, setText] = useState(String(Math.round(props.value * 1000) / 1000));
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  // Focusing at once does not always bring up the keyboard from inside a popup on Android.
  useEffect(() => {
    const later = setTimeout(() => input.current?.focus(), 150);
    return () => clearTimeout(later);
  }, []);
  const typed = typedNumber(text, props.min, props.max);
  const submit = () => {
    if (typed === null) return;
    props.onSubmit(typed);
    props.onClose();
  };
  return (
    <Sheet visible onClose={props.onClose}>
      <Text style={kit.sheetTitle}>{props.label}</Text>
      <Text style={s.range}>
        Between {props.min} and {props.max}
      </Text>
      <View style={s.row}>
        {/* Not every number keyboard has a minus key. */}
        {props.min < 0 && <Button title="+ / −" onPress={() => setText((t) => (t.startsWith('-') ? t.slice(1) : `-${t}`))} />}
        <TextInput
          ref={input}
          selectTextOnFocus
          value={text}
          onChangeText={setText}
          keyboardType="numeric"
          returnKeyType="done"
          onSubmitEditing={submit}
          style={[kit.input, s.input]}
          maxLength={12}
          accessibilityLabel="Number"
        />
      </View>
      <Button primary title="Set" onPress={submit} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  // All four sides, as a pane of glass sets its top edge apart.
  tappable: { borderWidth: 1, borderColor: color.accentSoft, borderTopColor: color.accentSoft },
  range: { color: color.dim, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, fontSize: 22, textAlign: 'center' },
});
