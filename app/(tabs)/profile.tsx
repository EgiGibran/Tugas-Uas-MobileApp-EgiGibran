import { useState } from 'react';
import { ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, View } from 'react-native';
import { uuid } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { FloatingInput } from '@/components/FloatingInput';
import { LogoutDialog } from '@/components/LogoutDialog';
import { PillButton } from '@/components/PillButton';
import { Skeleton } from '@/components/Skeleton';
import { TaskErrorText, TaskIcon, TaskState } from '@/components/TaskUI';
import { fonts } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { useAccountAction } from '@/hooks/useAccountAction';
import { useProfile } from '@/hooks/useProfile';
import { chooseAvatar, type Avatar } from '@/lib/avatar';
import { createProfileSaver } from '@/lib/profile';
import { supabase } from '@/lib/supabase';

const icons = {
  camera: 'M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11H2V8a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  tasks: 'M7 4h10q3 0 3 3v10q0 3-3 3H7q-3 0-3-3V7q0-3 3-3ZM8 10l2 2 5-5M8 16h8',
  categories: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  settings: 'M4 7h5m4 0h7M4 17h8m4 0h4M13 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  logout: 'M9 4H4v16h5M15 7l5 5-5 5M20 12H9',
};

function Icon({ name, color }: { name: keyof typeof icons; color: string }) {
  return <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
    <Path d={icons[name]} stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

export default function Profile() {
  const { session, status } = useAuth();
  const user = session?.user;
  return status === 'ready' && user ? <AccountProfile key={user.id} owner={user.id} email={user.email ?? ''} /> : null;
}

function AccountProfile({ owner, email }: { owner: string; email: string }) {
  const router = useRouter();
  const { colors, dark } = useTheme();
  const profile = useProfile();
  const save = useAccountAction();
  const pick = useAccountAction();
  const [persist] = useState(() => {
    if (!supabase) throw new Error('Supabase unavailable');
    return createProfileSaver(supabase, owner, uuid.v4);
  });
  const [draft, setDraft] = useState<string>();
  const [photo, setPhoto] = useState<Avatar | null>(null);
  const [failedUri, setFailedUri] = useState<string>();
  const [previewUri, setPreviewUri] = useState<string>();
  const [confirm, setConfirm] = useState(false);
  const [saved, setSaved] = useState(false);
  const name = draft ?? profile.data?.name ?? '';
  const initials = (name.trim() || email).split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
  const uri = photo?.uri ?? profile.data?.avatar_url;
  const busy = pick.busy || save.busy;
  const invalid = draft !== undefined && !draft.trim();
  const previewFailed = !!photo && failedUri === photo.uri;
  const previewPending = !!photo && previewUri !== photo.uri;
  const card = [styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }];

  function changePhoto(next: Avatar | null) {
    setPhoto(next);
    setFailedUri(undefined);
    setPreviewUri(undefined);
    save.clearError();
    pick.clearError();
    setSaved(false);
  }
  function choose() {
    Keyboard.dismiss();
    setSaved(false);
    pick.run(signal => chooseAvatar(ImagePicker, signal, Platform.OS === 'web'), result => {
      if (result) changePhoto(result);
    }, 'Couldn’t open this photo. Please try again.', 0);
  }
  function submit() {
    const current = profile.data;
    if (!current || busy || invalid || previewFailed || previewPending) return;
    Keyboard.dismiss();
    setSaved(false);
    pick.clearError();
    save.run(signal => persist(current, name, photo, signal), () => {
      setDraft(undefined);
      setPhoto(null);
      setSaved(true);
    }, 'Couldn’t save your profile. Check your connection and try again.');
  }
  const menu = [
    { icon: 'tasks', label: 'My Tasks', action: () => router.navigate({ pathname: '/(tabs)/tasks', params: { homeFilter: 'all' } }) },
    { icon: 'categories', label: 'Categories', action: () => router.push('/categories') },
    { icon: 'settings', label: 'Settings', action: () => router.push('/settings') },
    { icon: 'logout', label: 'Logout', action: () => setConfirm(true) },
  ] as const;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Profile</Text>
          {profile.status === 'error' ? <TaskState title="Couldn’t load profile" error message={profile.error}
            action="Try Again" onPress={profile.retry} />
          : !profile.data ? <Skeleton label="Loading profile" rows={1} />
          : <>
            <View style={styles.hero}>
              <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo"
                disabled={busy} onPress={choose} style={styles.hero}>
                <View>
                  <View style={[styles.avatar, { backgroundColor: colors.softYellow, borderColor: colors.ink }]}>
                    {uri && failedUri !== uri
                      ? <Image key={uri} source={{ uri }} style={StyleSheet.absoluteFill}
                          onLoad={() => setPreviewUri(uri)} onError={() => setFailedUri(uri)} />
                      : initials ? <Text style={[styles.initials, { color: colors.ink }]}>{initials}</Text>
                      : <TaskIcon name="profile" size={36} color={colors.ink} />}
                  </View>
                  <View style={[styles.camera, { backgroundColor: colors.yellow, borderColor: colors.ink }]}>
                    {pick.busy ? <ActivityIndicator color={colors.ink} /> : <Icon name="camera" color={colors.ink} />}
                  </View>
                </View>
                <Text style={[styles.link, { color: dark ? colors.yellow : colors.muted }]}>Change Photo</Text>
              </Pressable>
              {photo && <Pressable accessibilityRole="button" disabled={busy} onPress={() => changePhoto(null)}
                style={styles.undo}>
                <Text style={[styles.link, { color: colors.text }]}>Undo photo change</Text>
              </Pressable>}
              <TaskErrorText message={previewFailed ? 'Preview unavailable. Choose another photo.' : pick.error} />
            </View>
            <View style={[...card, styles.form]}>
              <FloatingInput label="Display Name" icon="name" autoCapitalize="words" autoComplete="name"
                value={name} editable={!busy} error={invalid ? 'Enter your display name.' : undefined}
                onChangeText={text => { setSaved(false); save.clearError(); setDraft(text); }} />
              <FloatingInput label="Email Address" icon="email" editable={false} value={email} />
              {photo && <Text style={[styles.note, { color: colors.muted }]}>
                Saving makes your photo visible to anyone with its link.
              </Text>}
              <TaskErrorText message={save.error} />
              {saved && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.successText }]}>
                Profile updated.
              </Text>}
              <PillButton label="Save Changes" loading={save.busy} onPress={submit}
                disabled={pick.busy || invalid || previewFailed || previewPending || (!photo && name.trim() === profile.data.name)} />
            </View>
          </>}
          <View style={card}>
            {menu.map(({ icon, label, action }, index) => {
              const logout = icon === 'logout';
              const color = logout ? colors.errorText : colors.text;
              return <Pressable key={icon} accessibilityRole="button" disabled={busy}
                onPress={() => { Keyboard.dismiss(); action(); }}
                style={({ pressed }) => [styles.row, { borderTopWidth: index ? 1 : 0, borderColor: colors.divider,
                  backgroundColor: pressed ? colors.divider : colors.surface }]}>
                <View style={[styles.icon, { backgroundColor: (logout ? colors.danger : colors.yellow) + '30' }]}>
                  <Icon name={icon} color={dark && !logout ? colors.yellow : color} />
                </View>
                <Text style={[styles.label, { color }]}>{label}</Text>
                {!logout && <View style={styles.forward}><TaskIcon name="back" color={colors.muted} /></View>}
              </Pressable>;
            })}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {confirm && <LogoutDialog owner={owner} close={() => setConfirm(false)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 540, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 16, gap: 18 },
  heading: { fontFamily: fonts.heading, fontSize: 24, letterSpacing: -0.5 },
  hero: { alignItems: 'center', gap: 8 },
  avatar: { width: 90, height: 90, borderRadius: 45, alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', borderWidth: 2 },
  initials: { fontFamily: fonts.heading, fontSize: 29 },
  camera: { position: 'absolute', right: -4, bottom: -2, width: 34, height: 34, borderRadius: 17,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  link: { fontFamily: fonts.title, fontSize: 13 },
  undo: { minHeight: 44, justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 22, overflow: 'hidden' },
  form: { padding: 16, gap: 12 },
  note: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  label: { flex: 1, fontFamily: fonts.title, fontSize: 15 },
  icon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  forward: { transform: [{ rotate: '180deg' }] },
});
