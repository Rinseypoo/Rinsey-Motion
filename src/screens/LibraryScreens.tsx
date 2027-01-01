import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Asset, Canvas } from '../core/model';
import { importMedia } from '../platform/importMedia';
import { accounts, library, mediaUri, projects, settings } from '../platform/services';
import { Button, Header, Icon, IconButton } from '../ui/kit';
import { color, glass, radius } from '../ui/theme';
import { CanvasPicker } from './CanvasPicker';

export function AssetRow({ asset, onPress, onDelete }: { asset: Asset; onPress?: () => void; onDelete?: () => void }) {
  return (
    <Pressable style={s.row} onPress={onPress} disabled={!onPress}>
      <View style={s.thumb}>
        {asset.kind === 'image' ? (
          <Image source={{ uri: mediaUri(asset.file) }} style={StyleSheet.absoluteFill} />
        ) : (
          <Icon name="play" tint={color.dim} />
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={s.name}>
          {asset.name}
        </Text>
        <Text style={s.meta}>
          {asset.width}×{asset.height}
          {asset.kind === 'video' ? ` · ${asset.durationSec.toFixed(1)} s` : ' · image'}
        </Text>
      </View>
      {onDelete && <IconButton icon="trash" label="Delete media" onPress={onDelete} />}
    </Pressable>
  );
}

export function AssetsScreen({ onBack }: { onBack: () => void }) {
  const read = () => {
    try {
      return library.list();
    } catch (e) {
      Alert.alert('Library problem', String(e));
      return [];
    }
  };
  const [assets, setAssets] = useState<Asset[]>(read);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    try {
      const { failures } = await importMedia();
      if (failures.length) Alert.alert('Some files were not imported', failures.join('\n'));
    } catch (e) {
      Alert.alert('Import failed', String(e));
    }
    setBusy(false);
    setAssets(read());
  };

  const remove = (asset: Asset) =>
    Alert.alert('Delete media?', asset.name, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          try {
            const users = library.remove(asset.id, projects);
            if (users.length) Alert.alert('Still in use', `Used by: ${users.join(', ')}`);
          } catch (e) {
            Alert.alert('Delete failed', String(e));
          }
          setAssets(read());
        },
      },
    ]);

  return (
    <View style={{ flex: 1 }}>
      <Header title="Asset library" onBack={onBack} />
      <ScrollView contentContainerStyle={s.page}>
        {busy ? <ActivityIndicator color={color.accent} /> : <Button primary title="Import videos or images" onPress={add} />}
        {assets.map((a) => (
          <AssetRow key={a.id} asset={a} onDelete={() => remove(a)} />
        ))}
      </ScrollView>
    </View>
  );
}

export function SettingsScreen({ onBack, onSignOut }: { onBack: () => void; onSignOut: () => void }) {
  const [canvas, setCanvas] = useState<Canvas>(() => settings.load().defaultCanvas);
  const change = (defaultCanvas: Canvas) => {
    setCanvas(defaultCanvas);
    try {
      settings.save({ ...settings.load(), defaultCanvas });
    } catch (e) {
      Alert.alert('Could not save settings', String(e));
    }
  };
  return (
    <View style={{ flex: 1 }}>
      <Header title="Settings" onBack={onBack} />
      <ScrollView contentContainerStyle={s.page}>
        <Text style={s.name}>Defaults for new projects</Text>
        <CanvasPicker value={canvas} onChange={change} />
        <Text style={s.meta}>Projects save automatically on this device.</Text>
        <Text style={[s.name, { marginTop: 12 }]}>Account</Text>
        <Text style={s.meta}>Signed in as {accounts.load()?.name}</Text>
        <Button
          title="Log out"
          onPress={() => {
            try {
              onSignOut();
            } catch (e) {
              Alert.alert('Could not log out', String(e));
            }
          }}
        />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  row: { ...glass, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.m, padding: 10 },
  thumb: { width: 48, height: 48, borderRadius: radius.s, overflow: 'hidden', backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center' },
  name: { color: color.text, fontSize: 15, fontWeight: '600' },
  meta: { color: color.dim, fontSize: 12, marginTop: 2 },
});
