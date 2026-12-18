import { Stack, usePathname } from 'expo-router';
import { authDestination } from '@/lib/auth';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { motion, webContentWidth } from '@/constants/theme';
import { MotionProvider, useReducedMotion } from '@/components/Motion';
import { FeedbackProvider } from '@/components/Feedback';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';

function RootStack() {
  const destination = authDestination(useAuth());
  // A named replacement is resolved in this stack's render. An href would wait
  // for focus on the outgoing route, which may already have been removed.
  const landing = destination === null ? 'index' : destination === '/welcome' ? 'welcome' : '(tabs)';
  const replacement = { name: landing };
  const reduced = useReducedMotion();
  const { colors, dark } = useTheme();
  const yellowHeader = ['/', '/welcome', '/home'].includes(usePathname());
  const [loaded, error] = useFonts({
    PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, Inter_400Regular, Inter_600SemiBold,
  });
  if (!loaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center' }}>
        {error ? <Text>TaskFlow fonts could not load. Please restart Expo Go.</Text>
          : <ActivityIndicator color={colors.ink} />}
      </View>
    );
  }
  const navigator = (
    <>
      <StatusBar style={!yellowHeader && dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background },
        animation: reduced ? 'none' : 'fade', animationDuration: Platform.OS === 'ios' ? motion.base : undefined }}>
        <Stack.Protected guard={landing === 'index'} redirectTo={replacement}>
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={landing === 'welcome'} redirectTo={replacement}>
          <Stack.Screen name="welcome" />
          <Stack.Screen name="(auth)/login" />
          <Stack.Screen name="(auth)/register" />
          <Stack.Screen name="(auth)/forgot-password" />
        </Stack.Protected>
        <Stack.Protected guard={landing === '(tabs)'} redirectTo={replacement}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="categories" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="task/[id]" />
          <Stack.Screen name="task-form" options={{ presentation: 'transparentModal', animation: 'none',
            contentStyle: { backgroundColor: 'transparent' }, gestureEnabled: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
  if (Platform.OS !== 'web') return navigator;
  return (
    <View style={{ flex: 1, backgroundColor: colors.divider, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: webContentWidth }}>
        {navigator}
      </View>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <MotionProvider><FeedbackProvider><RootStack /></FeedbackProvider></MotionProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
