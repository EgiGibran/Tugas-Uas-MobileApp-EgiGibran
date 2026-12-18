import { Tabs } from 'expo-router';
import { TabBar } from '@/components/TabBar';
import { standardEase, useReducedMotion } from '@/components/Motion';
import { motion } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';

export const unstable_settings = { anchor: 'home' };

export default function TabLayout() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Tabs backBehavior="initialRoute" tabBar={props => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background },
        animation: reduced ? 'none' : 'fade',
        transitionSpec: reduced ? undefined : { animation: 'timing', config: { duration: motion.base, easing: standardEase } } }}>
      <Tabs.Screen name="home" options={{ title: 'Home', tabBarLabel: 'Home' }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks' }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
