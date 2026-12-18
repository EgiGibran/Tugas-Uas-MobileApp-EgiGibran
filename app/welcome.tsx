import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { CityShapes, Logo, Mascot } from '@/components/Brand';
import { PillButton } from '@/components/PillButton';
import { fonts, themes } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

export default function Welcome() {
  const router = useRouter();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { colors } = useTheme();
  const paddingHorizontal = 24 + Math.max(left, right);
  return (
    <ScrollView style={{ backgroundColor: yellow }} contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}>
      <View style={[styles.top, { paddingTop: top + 24, paddingHorizontal }]}>
        <View style={styles.brand}>
          <Logo size={26} />
          <Text style={styles.wordmark}>TaskFlow</Text>
        </View>
        <Text style={styles.version}>v1.0</Text>
      </View>
      <View style={[styles.scene, { minHeight: Math.min(255, height * 0.34) }]}>
        <View style={{ position: 'absolute', bottom: 0, width: '100%', aspectRatio: 390 / 260 }}>
          <CityShapes />
        </View>
        <Mascot size={Math.min(width * 0.54, height * 0.28, 188)} />
      </View>
      <View style={[styles.sheet, { paddingHorizontal, paddingBottom: bottom + 32, backgroundColor: colors.surface }]}>
        <View style={styles.content}>
          <View accessible accessibilityRole="header" style={styles.headline}>
            <Text style={[styles.title, { color: colors.text }]}>Plan it. Track it.</Text>
            <View>
              <View style={styles.marker} />
              <Text style={[styles.title, { color: ink }]}>Done.</Text>
            </View>
          </View>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Organize priorities, hit every deadline, and celebrate daily wins without the clutter.
          </Text>
          <PillButton label="Get Started" onPress={() => router.push('/(auth)/login')}
            icon={<Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
              <Path d="M5 12h14M13 6l6 6-6 6" stroke="white" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"/>
            </Svg>} />
        </View>
      </View>
    </ScrollView>
  );
}

const { ink, yellow } = themes.light;
const styles = StyleSheet.create({
  page: { flexGrow: 1 },
  top: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: ink,
    borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.88)', paddingHorizontal: 12, paddingVertical: 6 },
  wordmark: { fontFamily: fonts.heading, fontSize: 15, color: ink, letterSpacing: -0.3 },
  version: { borderRadius: 16, overflow: 'hidden', backgroundColor: ink, color: yellow,
    fontFamily: fonts.heading, fontSize: 11, paddingHorizontal: 11, paddingVertical: 5 },
  scene: { flexGrow: 1, justifyContent: 'flex-end', alignItems: 'center',
    overflow: 'hidden', paddingBottom: 16 },
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30, borderTopWidth: 2, borderColor: ink,
    paddingTop: 24, shadowColor: ink, shadowOffset: { width: 0, height: -6 }, shadowRadius: 18, shadowOpacity: 0.08 },
  content: { maxWidth: 460, width: '100%', alignSelf: 'center' },
  headline: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 12 },
  title: { fontSize: 28, fontFamily: fonts.heading, letterSpacing: -0.9, textAlign: 'center' },
  marker: { position: 'absolute', top: 3, bottom: 1, left: -6, right: -6, transform: [{ rotate: '-1.5deg' }],
    backgroundColor: yellow, borderRadius: 8 },
  subtitle: { fontSize: 14, lineHeight: 22, textAlign: 'center', fontFamily: fonts.body,
    maxWidth: 280, alignSelf: 'center', marginTop: 10, marginBottom: 24 },
});
