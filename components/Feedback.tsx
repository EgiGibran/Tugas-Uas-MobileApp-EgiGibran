import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, motion } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { nativeTransform, standardEase, useReducedMotion } from './Motion';
import { TaskIcon } from './TaskUI';

type Notice = { owner: string; text: string; id: number };
const Notify = createContext<(text: string) => void>(() => {});
export const useFeedback = () => useContext(Notify);

export function FeedbackProvider({ children }: PropsWithChildren) {
  const owner = useAuth().session?.user.id;
  const [notice, setNotice] = useState<Notice>();
  const sequence = useRef(0);
  const show = useCallback((text: string) => {
    if (owner) setNotice({ owner, text, id: ++sequence.current });
  }, [owner]);
  const dismiss = useCallback((id: number) => {
    setNotice(current => current?.id === id ? undefined : current);
  }, []);
  useEffect(() => { setNotice(undefined); }, [owner]);
  return <Notify.Provider value={show}>
    {children}
    {notice && notice.owner === owner && <Toast key={notice.id} notice={notice} dismiss={dismiss} />}
  </Notify.Provider>;
}

function Toast({ notice, dismiss }: { notice: Notice; dismiss: (id: number) => void }) {
  const { top, left, right } = useSafeAreaInsets();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => { AccessibilityInfo.announceForAccessibility(notice.text); }, [notice]);
  useEffect(() => {
    const transition = (toValue: number, duration: number) => Animated.timing(progress, {
      toValue, duration, easing: standardEase, useNativeDriver: nativeTransform,
    });
    if (reduced) progress.setValue(1);
    else transition(1, motion.base).start();
    const timer = setTimeout(() => {
      if (reduced) dismiss(notice.id);
      else transition(0, motion.fast).start(({ finished }) => { if (finished) dismiss(notice.id); });
    }, 3000);
    return () => { clearTimeout(timer); progress.stopAnimation(); };
  }, [dismiss, notice, progress, reduced]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] });
  return <View pointerEvents="box-none" style={[styles.overlay, { top: top + 8, left: left + 14, right: right + 14 }]}>
    <Animated.View style={[styles.toast, { backgroundColor: colors.ink, borderColor: colors.yellow },
      !reduced && { opacity: progress, transform: [{ translateY }] }]}>
      <Animated.View style={[styles.check, { backgroundColor: colors.yellow }, !reduced && { transform: [{ scale }] }]}>
        <TaskIcon name="check" color={colors.ink} />
      </Animated.View>
      <Text style={styles.text}>{notice.text}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss message"
        onPress={() => dismiss(notice.id)} style={styles.close}>
        <TaskIcon name="close" color="white" size={18} />
      </Pressable>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', alignItems: 'center', zIndex: 10 },
  toast: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, paddingLeft: 12, gap: 10,
    minHeight: 52, width: '100%', maxWidth: 460, borderWidth: 1, elevation: 5 },
  text: { flex: 1, color: 'white', fontFamily: fonts.title, fontSize: 14, paddingVertical: 10 },
  check: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
