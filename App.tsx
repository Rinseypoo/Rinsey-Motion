import React, { useEffect, useState } from 'react';
import { BackHandler } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Project } from './src/core/model';
import { EditorScreen } from './src/editor/EditorScreen';
import { HomeScreen, HomeView } from './src/screens/HomeScreen';
import { AssetsScreen, SettingsScreen } from './src/screens/LibraryScreens';
import { color } from './src/ui/theme';

type Route = { name: HomeView | 'assets' | 'settings' } | { name: 'editor'; project: Project };

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const home = () => setRoute({ name: 'home' });

  useEffect(() => {
    // The editor handles back itself so it can save first.
    if (route.name === 'home' || route.name === 'editor') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      home();
      return true;
    });
    return () => sub.remove();
  }, [route.name]);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1, backgroundColor: color.bg }}>
        {route.name === 'editor' ? (
          <EditorScreen key={route.project.id} initial={route.project} onClose={home} />
        ) : route.name === 'assets' ? (
          <AssetsScreen onBack={home} />
        ) : route.name === 'settings' ? (
          <SettingsScreen onBack={home} />
        ) : (
          <HomeScreen
            view={route.name}
            onView={(name) => setRoute({ name })}
            onOpen={(project) => setRoute({ name: 'editor', project })}
            onAssets={() => setRoute({ name: 'assets' })}
            onSettings={() => setRoute({ name: 'settings' })}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
