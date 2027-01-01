import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useImage } from '@shopify/react-native-skia';
import { Category, EFFECTS, EffectDef, effectDef } from '../core/effects';
import { readList, writeList } from '../core/presets';
import { store } from '../platform/services';
import { IconButton } from '../ui/kit';
import { Backdrop } from '../ui/glass';
import { color, glass, radius } from '../ui/theme';
import { EffectThumbnail } from './thumbnails';

const CATEGORIES: { id: Category; name: string; cover: string }[] = [
  { id: 'Color', name: 'Color & Light', cover: 'gradientmap' },
  { id: 'Drawing', name: 'Drawing & Edge', cover: 'neonedges' },
  { id: 'Blur', name: 'Blur', cover: 'zoomblur' },
  { id: 'Distort', name: 'Distortion / Warp', cover: 'twirl' },
  { id: 'Procedural', name: 'Procedural', cover: 'speedlines' },
  { id: '3D', name: '3D', cover: 'cube3d' },
  { id: 'Motion', name: 'Move / Transform', cover: 'oscillate' },
  { id: 'Repeat', name: 'Repeat', cover: 'radialrepeat' },
  { id: 'Mask', name: 'Matte / Mask / Key', cover: 'shapemask' },
  { id: 'Opacity', name: 'Opacity / Visibility', cover: 'dissolve' },
  { id: 'Transition', name: 'Wipes', cover: 'radialwipe' },
  { id: 'Stylize', name: 'Stylize', cover: 'aura' },
  { id: 'Frame', name: 'Border & Shadow', cover: 'border' },
];

const RECENT = 'recent-effects.json';

function remember(type: string) {
  try {
    writeList(store, RECENT, [type, ...readList<string>(store, RECENT).filter((t) => t !== type)].slice(0, 8));
  } catch {
    // Losing the recent list is not worth interrupting the edit.
  }
}

interface Props {
  onClose: () => void;
  onPick: (type: string) => void;
}

export function EffectBrowser({ onClose, onPick }: Props) {
  const [category, setCategory] = useState<Category | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [recent] = useState(() => readList<string>(store, RECENT).flatMap((t) => effectDef(t) ?? []));
  const { width } = useWindowDimensions();
  // Loaded once here, for all the pictures to be drawn from.
  const source = useImage(require('../../assets/sample.png'));
  const cell = Math.floor((width - 16 * 2 - 10 * 3) / 4);

  const grid = (list: EffectDef[]) => (
    <View style={s.grid}>
      {list.map((e) => (
        <Pressable
          key={e.type}
          style={{ width: cell }}
          accessibilityRole="button"
          accessibilityLabel={e.name}
          onPress={() => {
            remember(e.type);
            onPick(e.type);
          }}>
          <EffectThumbnail def={e} size={cell} source={source} />
          <Text numberOfLines={2} style={s.name}>
            {e.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  const back = () => {
    if (query !== null) setQuery(null);
    else if (category) setCategory(null);
    else onClose();
  };
  const found = query ? EFFECTS.filter((e) => e.name.toLowerCase().includes(query.trim().toLowerCase())) : [];

  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      {/* A modal is its own window, so it has to work out the status bar space again. */}
      <SafeAreaProvider>
        <Backdrop />
        <SafeAreaView style={s.root}>
          <View style={s.head}>
            <IconButton icon={category || query !== null ? 'back' : 'close'} label="Close effect browser" onPress={back} />
            {query === null ? (
              <Text style={s.title}>{category ? CATEGORIES.find((c) => c.id === category)!.name : 'Effect Browser'}</Text>
            ) : (
              <TextInput autoFocus value={query} onChangeText={setQuery} placeholder="Search effects" placeholderTextColor={color.dim} style={s.search} />
            )}
            <IconButton icon="search" label="Search effects" onPress={() => setQuery(query === null ? '' : null)} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
            {query !== null ? (
              <>
                {grid(found)}
                {!!query && found.length === 0 && <Text style={s.dim}>No effect has that name.</Text>}
              </>
            ) : category ? (
              grid(EFFECTS.filter((e) => e.category === category))
            ) : (
              <>
                {recent.length > 0 && (
                  <>
                    <Text style={s.section}>Recent</Text>
                    {grid(recent)}
                  </>
                )}
                <Text style={s.section}>Categories</Text>
                <View style={s.categories}>
                  {CATEGORIES.map((c) => (
                    <Pressable key={c.id} style={s.category} onPress={() => setCategory(c.id)} accessibilityRole="button" accessibilityLabel={c.name}>
                      <View style={s.cover}>
                        <EffectThumbnail def={effectDef(c.cover)!} size={(width - 16 * 2 - 8) / 2} source={source} />
                      </View>
                      <Text style={s.categoryName}>{c.name}</Text>
                      <Text style={s.count}>{EFFECTS.filter((e) => e.category === c.id).length} effects</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  head: { ...glass, flexDirection: 'row', alignItems: 'center', padding: 6, marginHorizontal: 8, marginTop: 6, borderRadius: radius.pill },
  title: { flex: 1, textAlign: 'center', color: color.text, fontSize: 20, fontWeight: '600' },
  search: { flex: 1, color: color.text, fontSize: 16, paddingVertical: 6, paddingHorizontal: 10 },
  section: { color: color.text, fontSize: 17, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  name: { color: color.text, fontSize: 11, textAlign: 'center', marginTop: 4 },
  dim: { color: color.dim },
  categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  category: { ...glass, flexBasis: '48%', flexGrow: 1, height: 80, borderRadius: radius.m, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cover: { position: 'absolute', opacity: 0.35 },
  categoryName: { color: color.text, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  count: { color: color.text, fontSize: 11, marginTop: 2 },
});
