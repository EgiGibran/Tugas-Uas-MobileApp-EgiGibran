import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { useProfile } from '@/hooks/useProfile';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { fonts, themes } from '@/constants/theme';
import { Logo, Mascot } from './Brand';

const messages = {
  unconfigured: ['Set up Supabase', 'Add your project URL and publishable key to taskflow-mobile/.env using .env.example, then restart Expo.'],
  loading: ['Opening TaskFlow…', 'Checking your saved session.'],
  error: ['Session check timed out', 'Check your connection and try again.'],
  ready: ['Home', 'Loading your profile…'],
};

export function FoundationPreview({ profile, children }: { profile?: ReturnType<typeof useProfile>; children?: ReactNode }) {
  const { colors, preference, setPreference } = useTheme();
  const { status, retry } = useAuth();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [title, message] = profile?.status === 'success'
    ? [`Hello, ${profile.data.name}!`, 'Welcome to your TaskFlow workspace.']
    : profile?.status === 'error'
      ? ['Couldn’t load your profile', profile.error]
      : messages[status];
  const retryAction = status === 'error' ? retry : profile?.status === 'error' ? profile.retry : null;
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ flexGrow: 1, paddingBottom: bottom + 24 }}>
      <View style={[styles.hero, { paddingTop: top + 20, paddingHorizontal: 20 + Math.max(left, right) }]}>
        <View style={styles.brand}>
          <Logo />
          <Text style={[styles.title, { color: colors.ink }]}>TaskFlow</Text>
        </View>
        <Mascot size={Math.min(224, width * 0.55, height * 0.31)} />
        <Text style={styles.headline}>Plan it. Track it. Done.</Text>
      </View>
      <View style={{ paddingHorizontal: 20 + Math.max(left, right), paddingTop: 24, maxWidth: 540, width: '100%', alignSelf: 'center' }}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.body, { color: colors.muted }]}>{message}</Text>
          {children}
          {(status === 'loading' || profile?.status === 'loading') && <ActivityIndicator color={colors.text} />}
          {retryAction && <Pressable accessibilityRole="button" onPress={retryAction} style={[styles.option, styles.active]}>
            <Text style={styles.label}>Try again</Text>
          </Pressable>}
        </View>
        <Text style={{ color: colors.text, fontFamily: fonts.title, marginTop: 24, marginBottom: 12, fontSize: 16 }}>Appearance</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(['light', 'dark', 'system'] as const).map(mode => {
            const selected = mode === preference;
            return (
              <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                disabled={saving} onPress={async () => {
                  setSaving(true);
                  setFailed(false);
                  try { await setPreference(mode); }
                  catch { setFailed(true); }
                  finally { setSaving(false); }
                }}
                style={[styles.option, { backgroundColor: colors.surface, borderColor: colors.divider }, selected && styles.active]}>
                <Text style={[styles.label, { color: selected ? colors.ink : colors.text }]}>{mode}</Text>
              </Pressable>
            );
          })}
        </View>
        {failed && <Text style={[styles.body, { color: colors.text }]}>Could not save appearance. Please try again.</Text>}
      </View>
    </ScrollView>
  );
}

const { yellow, ink } = themes.light;
const styles = StyleSheet.create({
  hero: { backgroundColor: yellow, alignItems: 'center', paddingBottom: 28,
    borderBottomWidth: 2, borderColor: ink, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'white',
    borderWidth: 2, borderColor: ink, borderRadius: 32, paddingHorizontal: 12, paddingVertical: 6 },
  headline: { fontFamily: fonts.heading, fontSize: 28, textAlign: 'center', letterSpacing: -0.8, color: ink },
  title: { fontFamily: fonts.heading, fontSize: 20, letterSpacing: -0.5 },
  card: { borderRadius: 22, borderWidth: 1, padding: 20, gap: 10 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23 },
  option: { flexGrow: 1, minHeight: 46, borderWidth: 1, borderRadius: 32, justifyContent: 'center',
    alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  active: { backgroundColor: yellow, borderColor: ink, borderWidth: 2 },
  label: { fontFamily: fonts.label, fontSize: 14, textTransform: 'capitalize', color: ink },
});
