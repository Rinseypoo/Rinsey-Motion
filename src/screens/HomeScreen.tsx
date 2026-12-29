import React, { useCallback, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { TEMPLATES } from '../core/canvas';
import { Canvas, Project, createProject } from '../core/model';
import { ProjectEntry } from '../core/storage';
import { projects, settings } from '../platform/services';
import { Button, Header, Icon, IconName, RenameSheet, Sheet, s as kit } from '../ui/kit';
import { color, radius } from '../ui/theme';
import { CanvasPicker } from './CanvasPicker';
import { ProjectCard } from './ProjectCard';

export type HomeView = 'home' | 'saved' | 'templates';

interface Props {
  view: HomeView;
  onView: (v: HomeView) => void;
  onOpen: (p: Project) => void;
  onAssets: () => void;
  onSettings: () => void;
}

const RECENT = 3;

export function HomeScreen({ view, onView, onOpen, onAssets, onSettings }: Props) {
  const [entries, setEntries] = useState<ProjectEntry[]>(() => projects.list());
  const [menu, setMenu] = useState<ProjectEntry | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [draft, setDraft] = useState<{ name: string; canvas: Canvas } | null>(null);

  const attempt = useCallback((action: () => void) => {
    try {
      action();
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : String(e));
    }
    setEntries(projects.list());
  }, []);

  const startNew = (canvas = settings.load().defaultCanvas) => setDraft({ name: `Edit ${entries.length + 1}`, canvas });

  const create = () =>
    attempt(() => {
      if (!draft) return;
      const stored = projects.save(createProject(draft.name, draft.canvas));
      setDraft(null);
      onOpen(stored);
    });

  const confirmDelete = (entry: ProjectEntry) => {
    setMenu(null);
    Alert.alert('Delete project?', `"${entry.project?.name ?? 'Damaged project'}" cannot be recovered. Imported media stays in the library.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => attempt(() => projects.delete(entry.id)) },
    ]);
  };

  const list = (items: ProjectEntry[]) =>
    items.length === 0 ? (
      <Text style={s.empty}>No projects yet. Tap New Project to start.</Text>
    ) : (
      items.map((e) => <ProjectCard key={e.id} entry={e} onOpen={onOpen} onMenu={() => setMenu(e)} />)
    );

  const tile = (icon: IconName, title: string, onPress: () => void) => (
    <Pressable style={s.tile} onPress={onPress} accessibilityRole="button">
      <Icon name={icon} tint={color.cyan} />
      <Text style={s.tileText}>{title}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      {view !== 'home' && <Header title={view === 'saved' ? 'Saved projects' : 'Canvas templates'} onBack={() => onView('home')} />}
      <ScrollView contentContainerStyle={s.page}>
        {view === 'home' && (
          <>
            <Image source={require('../../assets/logo.png')} style={s.brand} resizeMode="contain" accessibilityLabel="Rinse Motion" />
            <Pressable style={s.hero} onPress={() => startNew()} accessibilityRole="button">
              <Icon name="plus" size={30} />
              <Text style={s.heroText}>New Project</Text>
            </Pressable>
            <View style={s.tiles}>
              {tile('folder', 'Saved Projects', () => onView('saved'))}
              {tile('layout', 'Templates', () => onView('templates'))}
              {tile('library', 'Asset Library', onAssets)}
              {tile('gear', 'Settings', onSettings)}
            </View>
            <View style={s.locked}>
              <Icon name="lock" size={16} tint={color.dim} />
              <Text style={s.empty}>Presets: not built yet (Stage 5)</Text>
            </View>
            <Text style={s.section}>Recent projects</Text>
            {list(entries.slice(0, RECENT))}
          </>
        )}
        {view === 'saved' && list(entries)}
        {view === 'templates' &&
          TEMPLATES.map((t) => (
            <Pressable key={t.name} style={s.template} onPress={() => startNew(t.canvas)} accessibilityRole="button">
              <Text style={s.tileText}>{t.name}</Text>
              <Text style={s.empty}>
                {t.hint} · {t.canvas.width}×{t.canvas.height} · {t.canvas.fps} fps
              </Text>
            </Pressable>
          ))}
      </ScrollView>

      <Sheet visible={!!draft} onClose={() => setDraft(null)}>
        {draft && (
          <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
            <Text style={kit.sheetTitle}>New project</Text>
            <TextInput value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} style={kit.input} selectTextOnFocus maxLength={80} />
            <CanvasPicker value={draft.canvas} onChange={(canvas) => setDraft({ ...draft, canvas })} />
            <Button primary title="Create project" onPress={create} />
          </ScrollView>
        )}
      </Sheet>

      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        <Text style={kit.sheetTitle}>{menu?.project?.name ?? 'Damaged project'}</Text>
        <Button
          title="Rename"
          disabled={!menu?.project}
          onPress={() => {
            setRenaming(menu!.project);
            setMenu(null);
          }}
        />
        <Button
          title="Duplicate"
          disabled={!menu?.project}
          onPress={() => {
            attempt(() => projects.duplicate(menu!.id));
            setMenu(null);
          }}
        />
        <Button danger title="Delete" onPress={() => menu && confirmDelete(menu)} />
      </Sheet>

      {renaming && (
        <RenameSheet
          initial={renaming.name}
          onClose={() => setRenaming(null)}
          onSubmit={(name) => {
            attempt(() => projects.rename(renaming.id, name));
            setRenaming(null);
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  // The picture has a black background of its own, so it sits in a black card.
  brand: { width: '100%', height: undefined, aspectRatio: 1080 / 542, borderRadius: radius.m, backgroundColor: '#000000' },
  hero: { backgroundColor: color.accent, borderRadius: radius.m, paddingVertical: 26, alignItems: 'center', gap: 8 },
  heroText: { color: color.text, fontSize: 18, fontWeight: '700' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '45%', backgroundColor: color.surface, borderRadius: radius.m, padding: 14, gap: 8, borderWidth: 1, borderColor: color.line },
  tileText: { color: color.text, fontSize: 15, fontWeight: '600' },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  section: { color: color.text, fontSize: 16, fontWeight: '700', marginTop: 8 },
  empty: { color: color.dim, fontSize: 13 },
  template: { backgroundColor: color.surface, borderRadius: radius.m, padding: 16, gap: 4 },
});
