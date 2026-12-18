import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { Logo, Mascot } from '@/components/Brand';
import { FloatingInput } from '@/components/FloatingInput';
import { PillButton } from '@/components/PillButton';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { authErrorMessage, submitAuth, validateAuth, type AuthFields,
  type AuthMode, type FieldErrors } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

const copy = {
  login: ['Sign in', 'Welcome back! Ready to crush today’s checklist?', 'Sign In'],
  register: ['Create account', 'Start organizing your tasks in seconds.', 'Create Account'],
  forgot: ['Reset password', 'Enter your email to request a reset link.', 'Send reset link'],
};

const notices = {
  'confirm-email': 'Check your inbox for a confirmation link. Confirm your email, then return here to sign in.',
  'reset-requested': 'Reset request accepted. If an account exists for this email, check your inbox and spam folder for a reset link.',
};

export function AuthForm({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const { colors, dark } = useTheme();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const [fields, setFields] = useState<AuthFields>({ name: '', email: '', password: '', confirmation: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState<keyof typeof notices | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const emailInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmationInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const login = mode === 'login';
  const register = mode === 'register';
  const [title, intro, action] = copy[mode];
  const accent = dark ? colors.yellow : colors.ink;

  function input(field: keyof AuthFields) {
    return {
      value: fields[field], error: errors[field], editable: !busy, autoCorrect: false,
      onChangeText: (text: string) => {
        setFields(previous => ({ ...previous, [field]: text }));
        setErrors(previous => ({ ...previous, [field]: undefined }));
        setFailure('');
      },
    };
  }

  async function submit() {
    if (pending.current || !supabase) return;
    Keyboard.dismiss();
    const invalid = validateAuth(mode, fields);
    setErrors(invalid);
    setFailure('');
    if (Object.keys(invalid).length) {
      scroll.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      const result = await submitAuth(supabase.auth, mode, fields);
      if (result !== 'signed-in') {
        setFields({ name: '', email: '', password: '', confirmation: '' });
        setNotice(result);
        scroll.current?.scrollTo({ y: 0, animated: false });
      }
    } catch (error) {
      setFailure(authErrorMessage(error));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function openSecondary(path: '/(auth)/register' | '/(auth)/forgot-password') {
    setFields(previous => ({ ...previous, password: '' }));
    setFailure('');
    setErrors({});
    router.push(path);
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace(login ? '/welcome' : '/(auth)/login');
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.page, { paddingTop: top + 18, paddingBottom: bottom + 16,
          paddingHorizontal: 24 + Math.max(left, right) }]}>
        <View style={styles.body}>
          <View style={styles.header}>
            <Pressable onPress={goBack} disabled={busy} accessibilityRole="button" accessibilityLabel="Go back"
              style={[styles.back, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path d="M15 18l-6-6 6-6" fill="none" stroke={colors.text} strokeWidth={2.4}
                  strokeLinecap="round" strokeLinejoin="round"/>
              </Svg>
            </Pressable>
            <Logo size={38} />
            <Text style={[styles.wordmark, { color: colors.text }]}>TaskFlow</Text>
          </View>
          <View style={styles.intro}>
            <Mascot size={96} pose={mode === 'forgot' ? 'thinking' : 'checklist'} />
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {notice ? 'Check your email' : title}
            </Text>
            <Text accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.muted }]}>
              {notice ? notices[notice] : intro}
            </Text>
          </View>
          {notice ? (
            <PillButton label="Back to Sign In" variant="yellow" onPress={() => router.dismissTo('/(auth)/login')} />
          ) : (
            <View style={styles.form}>
              {register && <FloatingInput label="Full Name" icon="name" autoComplete="name"
                autoCapitalize="words" returnKeyType="next" submitBehavior="submit"
                onSubmitEditing={() => emailInput.current?.focus()} {...input('name')} />}
              <FloatingInput label="Email Address" icon="email" ref={emailInput}
                autoComplete="email" keyboardType="email-address" autoCapitalize="none"
                returnKeyType={mode === 'forgot' ? 'done' : 'next'}
                submitBehavior={mode === 'forgot' ? 'blurAndSubmit' : 'submit'}
                onSubmitEditing={() => mode === 'forgot' ? submit() : passwordInput.current?.focus()}
                {...input('email')} />
              {mode !== 'forgot' && <FloatingInput label="Password" icon="password" ref={passwordInput}
                autoCapitalize="none" autoComplete={login ? 'current-password' : 'new-password'}
                returnKeyType={login ? 'done' : 'next'} submitBehavior={login ? 'blurAndSubmit' : 'submit'}
                onSubmitEditing={() => login ? submit() : confirmationInput.current?.focus()}
                {...input('password')} />}
              {register && <FloatingInput label="Confirm Password" icon="password" ref={confirmationInput}
                autoCapitalize="none" autoComplete="new-password" returnKeyType="done"
                onSubmitEditing={submit} {...input('confirmation')} />}
              {login && <Pressable accessibilityRole="link" disabled={busy} hitSlop={8}
                style={{ alignSelf: 'flex-end', minHeight: 32, justifyContent: 'center' }}
                onPress={() => openSecondary('/(auth)/forgot-password')}>
                <Text style={[styles.link, { color: dark ? colors.yellow : colors.muted }]}>Forgot password?</Text>
              </Pressable>}
              {!!failure && <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
                style={[styles.error, { color: colors.errorText }]}>{failure}</Text>}
              <View style={{ paddingTop: 4 }}>
                <PillButton variant={login ? 'yellow' : 'primary'} loading={busy} label={action} onPress={submit} />
              </View>
            </View>
          )}
        </View>
        {!notice && <View style={styles.footer}>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            {login ? 'Don’t have an account?' : register ? 'Already have an account?' : 'Remember your password?'}
          </Text>
          <Pressable accessibilityRole="link" hitSlop={10} disabled={busy}
            onPress={() => login ? openSecondary('/(auth)/register') : router.dismissTo('/(auth)/login')}>
            <Text style={[styles.link, { color: accent, textDecorationLine: 'underline' }]}>
              {login ? 'Register' : 'Sign in'}
            </Text>
          </Pressable>
        </View>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'space-between' },
  body: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  header: { flexDirection: 'row', minHeight: 44, paddingHorizontal: 48, alignItems: 'center',
    justifyContent: 'center', gap: 10 },
  back: { position: 'absolute', left: 0, width: 44, height: 44, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  wordmark: { fontFamily: fonts.heading, fontSize: 21, letterSpacing: -0.5, flexShrink: 1 },
  intro: { alignItems: 'center', paddingTop: 12, paddingBottom: 20, gap: 5 },
  title: { fontFamily: fonts.heading, textAlign: 'center', fontSize: 24, letterSpacing: -0.5, marginTop: 3 },
  subtitle: { fontFamily: fonts.body, fontSize: 13, textAlign: 'center', lineHeight: 20 },
  form: { gap: 14 },
  link: { fontFamily: fonts.title, fontSize: 13, lineHeight: 20 },
  error: { fontFamily: fonts.label, fontSize: 13, lineHeight: 20 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center',
    gap: 5, paddingTop: 24, paddingBottom: 8 },
});
