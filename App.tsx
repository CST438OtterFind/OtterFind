
import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import ItemDetailsScreen from './screens/ItemDetailsScreen';
import ReportItemScreen from './screens/ReportItemScreen';

type SignInProps = {
  onGoogleSignIn?: () => void;
  googleReady?: boolean;
  googleBusy?: boolean;
  googleError?: string | null;
  onGitHubSignIn?: () => void;
  githubReady?: boolean;
  githubBusy?: boolean;
  githubError?: string | null;
};

export default function App({
  onGoogleSignIn, googleReady = false, googleBusy = false, googleError = null,
  onGitHubSignIn, githubReady = false, githubBusy = false, githubError = null,
}: SignInProps) {
  const [currentScreen, setCurrentScreen] = useState('home');

  if (currentScreen === 'item-details') {
    return <ItemDetailsScreen onBack={() => setCurrentScreen('home')} />;
  }

  if (currentScreen === 'report-item') {
    return <ReportItemScreen onBack={() => setCurrentScreen('home')} />;
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        <View style={styles.mark}>
          <Text style={styles.markText}>OF</Text>
        </View>
        <Text style={styles.eyebrow}>CSUMB CAMPUS</Text>
        <Text style={styles.title}>Find what’s{ '\n' }lost.</Text>
        <Text style={styles.description}>
          A little help from the Otter community can bring your things back.
        </Text>

        <View style={styles.buttons}>
          <SignInButton
            label={googleBusy ? 'Signing in with Google…' : 'Continue with Google'}
            onPress={() => onGoogleSignIn?.()}
            disabled={!googleReady || googleBusy}
          />
          <SignInButton
            label={githubBusy ? 'Signing in with GitHub…' : 'Continue with GitHub'}
            onPress={() => onGitHubSignIn?.()}
            disabled={!githubReady || githubBusy}
          />
        </View>
        {githubError ? <Text role="alert" style={styles.error}>{githubError}</Text> : null}
        {googleError ? <Text role="alert" style={styles.error}>{googleError}</Text> : null}
        <Text style={styles.note}>Sign in to browse and report campus finds.</Text>

        {/* Demo-only screens. Shown in local and test builds, never on the deployed site. */}
        {process.env.EXPO_PUBLIC_TEST_ACCOUNT === 'true' ? (
          <View style={styles.testButtons}>
            <SignInButton label="Test Item Details" onPress={() => setCurrentScreen('item-details')} />
            <SignInButton label="Test Report an Item" onPress={() => setCurrentScreen('report-item')} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function SignInButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, disabled && styles.buttonDisabled]}
    >
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F5F8F5',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
  },
  content: {
    alignSelf: 'center',
    maxWidth: 420,
    width: '100%',
  },
  mark: {
    alignItems: 'center',
    backgroundColor: '#0B5D43',
    borderRadius: 18,
    height: 56,
    justifyContent: 'center',
    marginBottom: 32,
    width: 56,
  },
  markText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', letterSpacing: 1 },
  eyebrow: { color: '#0B5D43', fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  title: { color: '#17231D', fontSize: 48, fontWeight: '800', letterSpacing: -1.5, lineHeight: 52, marginTop: 12 },
  description: { color: '#56645C', fontSize: 16, lineHeight: 24, marginTop: 16, maxWidth: 340 },
  buttons: { gap: 12, marginTop: 34 },
  button: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: '#D5DED8',
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 54,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  buttonPressed: { backgroundColor: '#EAF1EC' },
  buttonDisabled: { opacity: 0.5 },
  buttonLabel: { color: '#1C2A22', fontSize: 15, fontWeight: '600' },
  error: { color: '#8A0B20', fontSize: 14, lineHeight: 20, marginTop: 14, textAlign: 'center' },
  note: { color: '#56645C', fontSize: 13, lineHeight: 20, marginTop: 20, textAlign: 'center' },
  testButtons: { gap: 12, marginTop: 20 },
});
