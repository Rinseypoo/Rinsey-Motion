import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { newAccountProblem } from '../core/account';
import { accounts } from '../platform/services';
import { Button, s as kit } from '../ui/kit';
import { Sheen } from '../ui/glass';
import { color, glass, glow, radius } from '../ui/theme';

/** Asks for the login, or makes one the first time the app is used. */
export function LoginScreen({ onDone }: { onDone: () => void }) {
  const [creating, setCreating] = useState(() => !accounts.load());
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [problem, setProblem] = useState('');

  const submit = () => {
    try {
      if (creating) {
        const wrong = newAccountProblem(name, password, again);
        if (wrong) return setProblem(wrong);
        accounts.create(name, password);
      } else if (!accounts.signIn(name, password)) {
        return setProblem('That username and password do not match.');
      }
      onDone();
    } catch (e) {
      Alert.alert('Could not save the login', String(e));
    }
  };

  const forgot = () =>
    Alert.alert('Forgot your password?', 'You can remove this login and make a new one. Your projects stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove login',
        style: 'destructive',
        onPress: () => {
          try {
            accounts.remove();
          } catch (e) {
            return Alert.alert('Could not remove the login', String(e));
          }
          setCreating(true);
          setName('');
          setPassword('');
          setProblem('');
        },
      },
    ]);

  const field = (label: string, value: string, change: (v: string) => void, secret: boolean, last: boolean) => (
    <TextInput
      style={kit.input}
      value={value}
      onChangeText={(v) => {
        change(v);
        setProblem('');
      }}
      placeholder={label}
      placeholderTextColor={color.dim}
      accessibilityLabel={label}
      secureTextEntry={secret}
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType={last ? 'done' : 'next'}
      onSubmitEditing={last ? submit : undefined}
      submitBehavior={last ? 'blurAndSubmit' : 'submit'}
      maxLength={secret ? 64 : 20}
    />
  );

  return (
    // Near the top, so the keyboard does not cover the button.
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <View style={s.brand}>
        <Image source={require('../../assets/icon.png')} style={s.logo} />
        <Text style={s.wordmark}>
          RINSE <Text style={{ color: color.accentSoft }}>MOTION</Text>
        </Text>
      </View>
      <View style={s.glow}>
        <View style={s.card}>
          {/* Drawn afresh when a message changes the height, or it stops short of the bottom. */}
          <Sheen key={`${creating}-${!!problem}`} />
          <Text style={s.title}>{creating ? 'Create your account' : 'Welcome back'}</Text>
          {field('Username', name, setName, false, false)}
          {field('Password', password, setPassword, true, !creating)}
          {creating && field('Confirm password', again, setAgain, true, true)}
          {!!problem && <Text style={s.problem}>{problem}</Text>}
          <Button primary title={creating ? 'Create account' : 'Log in'} onPress={submit} />
          {creating ? (
            <Text style={s.note}>Your login is saved on this phone only.</Text>
          ) : (
            <Pressable onPress={forgot} accessibilityRole="button">
              <Text style={s.link}>Forgot password?</Text>
            </Pressable>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { padding: 20, paddingTop: 36, gap: 24 },
  brand: { alignItems: 'center', gap: 10 },
  logo: { width: 72, height: 72, borderRadius: radius.m },
  wordmark: { color: color.text, fontSize: 24, fontWeight: '900', letterSpacing: 0.5 },
  glow: { borderRadius: radius.l, ...glow },
  card: { ...glass, borderRadius: radius.l, overflow: 'hidden', padding: 20, gap: 12 },
  title: { color: color.text, fontSize: 20, fontWeight: '800', textAlign: 'center' },
  problem: { color: color.danger, fontSize: 13, textAlign: 'center' },
  note: { color: color.dim, fontSize: 12, textAlign: 'center' },
  link: { color: color.accentSoft, fontSize: 14, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
});
