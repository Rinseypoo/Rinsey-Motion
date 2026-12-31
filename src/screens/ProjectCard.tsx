import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Project } from '../core/model';
import { ProjectEntry } from '../core/storage';
import { formatTime, totalFrames } from '../core/timeline';
import { ShapeGlyph } from '../editor/ShapePicker';
import { useVideoThumb } from '../editor/videoThumb';
import { mediaUri } from '../platform/services';
import { Icon } from '../ui/kit';
import { Sheen } from '../ui/glass';
import { color, glass, radius } from '../ui/theme';

/** The first picture or video in a project, to know it by. */
export function ProjectPicture({ project, fit = 'cover' }: { project: Project | null; fit?: 'cover' | 'contain' }) {
  const assets = project?.clips.map((c) => project.assets[c.assetId]) ?? [];
  const still = assets.find((a) => a?.kind === 'image');
  const video = still ? undefined : assets.find((a) => a?.kind === 'video');
  const frame = useVideoThumb(video ? mediaUri(video.file) : null);
  const uri = still ? mediaUri(still.file) : frame?.uri;
  if (uri) return <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode={fit} />;
  // A project made of shapes alone is known by its first one.
  const shape = still || video ? undefined : project?.clips.find((c) => c.shape);
  return shape ? (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      <ShapeGlyph shape={shape.shape!} fill={shape.fill} size={64} />
    </View>
  ) : null;
}

/** "9:16 · 1080p · 30 fps" */
export function projectFacts(p: Project): string {
  const common = (a: number, b: number): number => (b ? common(b, a % b) : a);
  const by = common(p.width, p.height) || 1;
  return `${p.width / by}:${p.height / by} · ${Math.min(p.width, p.height)}p · ${p.fps} fps`;
}

export function ProjectCard({ entry, onOpen, onMenu }: { entry: ProjectEntry; onOpen: (p: Project) => void; onMenu: () => void }) {
  const p = entry.project;
  return (
    <View style={s.card}>
      <Pressable style={s.face} disabled={!p} onPress={() => p && onOpen(p)}>
        <View style={s.blank}>
          <Icon name="media" tint={color.dim} size={30} />
        </View>
        <ProjectPicture project={p} />
        <Sheen shade />
        {p && <Text style={s.length}>{formatTime(totalFrames(p), p.fps)}</Text>}
        <View style={s.words}>
          <Text numberOfLines={1} style={s.name}>
            {p?.name ?? 'Damaged project'}
          </Text>
          <Text numberOfLines={2} style={s.meta}>
            {p ? projectFacts(p) : entry.problem}
          </Text>
        </View>
      </Pressable>
      <Pressable style={s.more} onPress={onMenu} accessibilityRole="button" accessibilityLabel="Project options">
        <Icon name="more" size={20} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  // Two to a row, whatever the width of the phone.
  card: { width: '48.3%', aspectRatio: 0.82 },
  face: { ...glass, flex: 1, borderRadius: radius.m, overflow: 'hidden', justifyContent: 'flex-end' },
  blank: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 36, alignItems: 'center', justifyContent: 'center' },
  length: { position: 'absolute', left: 8, top: 8, color: color.text, fontSize: 11, fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden' },
  words: { padding: 11 },
  name: { color: color.text, fontSize: 15, fontWeight: '700' },
  meta: { color: '#CFCDE0', fontSize: 11, marginTop: 2 },
  more: { position: 'absolute', right: 6, top: 6, width: 34, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
});
