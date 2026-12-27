import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Project } from '../core/model';
import { formatTime, totalFrames } from '../core/timeline';
import { ProjectEntry } from '../core/storage';
import { mediaUri } from '../platform/services';
import { Icon, IconButton } from '../ui/kit';
import { color, radius } from '../ui/theme';

export function ProjectCard({ entry, onOpen, onMenu }: { entry: ProjectEntry; onOpen: (p: Project) => void; onMenu: () => void }) {
  const p = entry.project;
  const still = p?.clips.map((c) => p.assets[c.assetId]).find((a) => a?.kind === 'image');
  return (
    <Pressable style={s.card} disabled={!p} onPress={() => p && onOpen(p)}>
      <View style={s.thumb}>
        {still ? <Image source={{ uri: mediaUri(still.file) }} style={StyleSheet.absoluteFill} /> : <Icon name="media" tint={color.dim} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={s.name}>
          {p?.name ?? 'Damaged project'}
        </Text>
        <Text style={s.meta}>
          {p ? `${p.width}×${p.height} · ${p.fps} fps · ${formatTime(totalFrames(p), p.fps)}` : entry.problem}
        </Text>
        {p && <Text style={s.meta}>Edited {new Date(p.updatedAt).toLocaleString()}</Text>}
      </View>
      <IconButton icon="more" label="Project options" onPress={onMenu} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: color.surface, borderRadius: radius.m, padding: 10 },
  thumb: { width: 56, height: 56, borderRadius: radius.s, overflow: 'hidden', backgroundColor: color.raised, alignItems: 'center', justifyContent: 'center' },
  name: { color: color.text, fontSize: 16, fontWeight: '600' },
  meta: { color: color.dim, fontSize: 12, marginTop: 2 },
});
