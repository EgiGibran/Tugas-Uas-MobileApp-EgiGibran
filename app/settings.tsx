import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Logo } from '@/components/Brand';
import { FloatingInput } from '@/components/FloatingInput';
import { LogoutDialog } from '@/components/LogoutDialog';
import { PillButton } from '@/components/PillButton';
import { ScreenHeader, TaskErrorText } from '@/components/TaskUI';
import { fonts } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useAccountAction } from '@/hooks/useAccountAction';
import { changePassword, emptyPasswords, passwordErrors } from '@/lib/settings';
import { createPasswordVerifier, supabase } from '@/lib/supabase';

export default function Settings() {
  const { session, status } = useAuth();
  const owner = session?.user.id;
  return status === 'ready' && owner ? <AccountSettings key={owner} owner={owner} /> : null;
}

function AccountSettings({ owner }: { owner: string }) {
  const router = useRouter();
  const { colors, preference, setPreference } = useTheme();
  const theme = useAccountAction();
  const password = useAccountAction();
  const [fields, setFields] = useState(emptyPasswords);
  const [attempted, setAttempted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [revision, setRevision] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const errors = passwordErrors(fields);
  const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }];
  const title = [styles.title, { color: colors.text }];
  function submit() {
    Keyboard.dismiss();
    setAttempted(true);
    setSaved(false);
    const auth = supabase?.auth;
    if (!auth || Object.keys(errors).length) return;
    password.run(signal => changePassword(auth, createPasswordVerifier, owner, fields, signal), () => {
      setFields(emptyPasswords);
      setRevision(value => value + 1);
      setAttempted(false);
      setSaved(true);
    }, 'Couldn’t update your password. Check your connection and try again.');
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScreenHeader title="Settings" busy={password.busy}
        back={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content}>
          <View style={card}>
            <Text accessibilityRole="header" style={title}>Appearance</Text>
            <View style={styles.row}>
              {(['light', 'dark', 'system'] as const).map(mode => {
                const active = preference === mode;
                return <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: active, disabled: theme.busy || active }}
                  disabled={theme.busy || active} onPress={() => theme.run(() => setPreference(mode), () => {},
                    'Couldn’t save your appearance. Try again.')}
                  style={[styles.option, { borderWidth: active ? 2 : 1, borderColor: active ? colors.ink : colors.divider,
                    backgroundColor: active ? colors.yellow : colors.background }]}>
                  <Text style={[styles.label, { color: active ? colors.ink : colors.text, textTransform: 'capitalize' }]}>{mode}</Text>
                </Pressable>;
              })}
            </View>
            <TaskErrorText message={theme.error} />
          </View>
          <View style={card}>
            <Text accessibilityRole="header" style={title}>Change Password</Text>
            {([['current', 'Current Password'], ['next', 'New Password'], ['confirmation', 'Confirm New Password']] as const)
              .map(([field, label]) => <FloatingInput key={field + revision} label={label} icon="password"
                autoCapitalize="none" autoCorrect={false} editable={!password.busy}
                autoComplete={field === 'current' ? 'current-password' : 'new-password'}
                value={fields[field]} error={attempted ? errors[field] : undefined}
                onChangeText={text => {
                  setFields(previous => ({ ...previous, [field]: text }));
                  setSaved(false);
                  password.clearError();
                }} />)}
            <TaskErrorText message={password.error} />
            {saved && <Text accessibilityLiveRegion="polite" style={[styles.label, { color: colors.successText }]}>
              Password updated.
            </Text>}
            <PillButton label="Update Password" loading={password.busy} onPress={submit} />
          </View>
          <View style={[...card, styles.row]}>
            <Logo />
            <Text style={[...title, { flex: 1 }]}>{Constants.expoConfig?.name ?? 'TaskFlow'}</Text>
            <Text style={[styles.label, { color: colors.muted }]}>Version {Constants.expoConfig?.version ?? Constants.nativeAppVersion}</Text>
          </View>
          <PillButton label="Logout" variant="danger" disabled={password.busy || theme.busy}
            onPress={() => { Keyboard.dismiss(); setConfirm(true); }} />
        </ScrollView>
      </KeyboardAvoidingView>
      {confirm && <LogoutDialog owner={owner} close={() => setConfirm(false)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 540, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28, gap: 16 },
  card: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  title: { fontFamily: fonts.heading, fontSize: 16 },
  label: { fontFamily: fonts.label, fontSize: 13 },
  option: { flexGrow: 1, flexBasis: '28%', minHeight: 44, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
