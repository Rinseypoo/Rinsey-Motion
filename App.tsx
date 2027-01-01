import React, { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Project } from './src/core/model';
import { EditorScreen } from './src/editor/EditorScreen';
import { warmUpEffects } from './src/editor/Preview';
import { HomeScreen } from './src/screens/HomeScreen';
import { AssetsScreen, SettingsScreen } from './src/screens/LibraryScreens';
import { LoginScreen } from './src/screens/LoginScreen';
import { accounts } from './src/platform/services';
import { Backdrop } from './src/ui/glass';
import { color } from './src/ui/theme';

type Route = { name: 'home' | 'assets' | 'settings' } | { name: 'editor'; project: Project };

export default function App() {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const home = () => setRoute({ name: 'home' });
  const [signedIn, setSignedIn] = useState(() => accounts.load()?.signedIn === true);
  const signOut = () => {
    accounts.signOut();
    home();
    setSignedIn(false);
  };

  useEffect(warmUpEffects, []);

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
      {/* Behind the safe area, so the light runs under the status bar too. */}
      <View style={{ flex: 1, backgroundColor: color.bg }}>
        <Backdrop />
        <SafeAreaView style={{ flex: 1 }}>
          {!signedIn ? (
            <LoginScreen onDone={() => setSignedIn(true)} />
          ) : route.name === 'editor' ? (
            <EditorScreen key={route.project.id} initial={route.project} onClose={home} />
          ) : route.name === 'assets' ? (
            <AssetsScreen onBack={home} />
          ) : route.name === 'settings' ? (
            <SettingsScreen onBack={home} onSignOut={signOut} />
          ) : (
            <HomeScreen
              onOpen={(project) => setRoute({ name: 'editor', project })}
              onAssets={() => setRoute({ name: 'assets' })}
              onSettings={() => setRoute({ name: 'settings' })}
            />
          )}
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}
