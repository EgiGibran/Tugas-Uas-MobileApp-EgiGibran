import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

const paths: Record<string, string> = {
  home: 'M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5Z',
  tasks: 'M7 4h10q3 0 3 3v10q0 3-3 3H7q-3 0-3-3V7q0-3 3-3ZM8.5 10l2 2 4.5-4.5M8.5 15.5h7',
  calendar: 'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3ZM8 3v4M16 3v4M3 10h18',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5',
};

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const router = useRouter();
  const { colors, dark } = useTheme();
  const tabs = state.routes.map((route, index) => {
    const selected = state.index === index;
    const label = descriptors[route.key].options.title ?? route.name;
    return (
      <Pressable key={route.key} accessibilityLabel={label} accessibilityRole="tab"
        accessibilityState={{ selected }} style={styles.tab} onPress={() => {
          Keyboard.dismiss();
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!selected && !event.defaultPrevented) navigateToTab(route.key);
        }}>
        <View style={[styles.indicator, selected && { backgroundColor: colors.yellow }]}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
            <Path d={paths[route.name]} stroke={selected ? colors.ink : colors.muted} strokeWidth={2.2}
              strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </View>
        <Text style={{ fontFamily: fonts.label, fontSize: 11, textAlign: 'center', maxWidth: '100%', color: selected
          ? dark ? colors.yellow : colors.ink : colors.muted }}>{label}</Text>
      </Pressable>
    );
  });
  return (
    <View style={{ backgroundColor: colors.background, paddingTop: 12,
      paddingHorizontal: 12 + Math.max(insets.left, insets.right), paddingBottom: Math.max(insets.bottom, 12) }}>
      <View style={styles.bar}>
        <View pointerEvents="none" style={[styles.base, { backgroundColor: colors.surface, borderColor: colors.divider }]} />
        {tabs.slice(0, 2)}
        <Pressable accessibilityRole="button" accessibilityLabel="Create new task"
          onPress={() => { Keyboard.dismiss(); router.push('/task-form'); }}
          style={[styles.create, { backgroundColor: colors.ink, borderColor: colors.background }]}>
          <Svg width={26} height={26} viewBox="0 0 24 24">
            <Path d="M12 5v14M5 12h14" stroke={colors.yellow} strokeWidth={2.8} strokeLinecap="round" />
          </Svg>
        </Pressable>
        {tabs.slice(2)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 7, paddingBottom: 7 },
  base: { ...StyleSheet.absoluteFill, top: 14, borderRadius: 26, borderWidth: 1,
    shadowColor: '#111111', shadowOpacity: 0.09, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  tab: { flex: 1, minHeight: 46, marginTop: 21, alignItems: 'center', gap: 3, paddingVertical: 2 },
  indicator: { paddingHorizontal: 13, paddingVertical: 4, borderRadius: 20 },
  create: { marginHorizontal: 3, width: 56, height: 56, borderRadius: 28,
    borderWidth: 3, justifyContent: 'center', alignItems: 'center' },
});
