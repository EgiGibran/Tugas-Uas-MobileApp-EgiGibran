import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, type ViewProps } from 'react-native';
import { motion } from '@/constants/theme';

// Default to static feedback until the device preference is available.
const Reduced = createContext(true);
export const useReducedMotion = () => useContext(Reduced);
export const standardEase = Easing.bezier(...motion.easing);
export const nativeTransform = Platform.OS === 'ios' || Platform.OS === 'android';

export function MotionProvider({ children }: PropsWithChildren) {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let pending = true;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      pending = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (pending) setReduced(value);
    }).catch(() => {});
    return () => { pending = false; listener?.remove(); };
  }, []);
  return <Reduced.Provider value={reduced}>{children}</Reduced.Provider>;
}

export function Entrance({ sheet, style, ...props }: ViewProps & { sheet?: boolean }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { progress.setValue(1); return; }
    const animation = Animated.timing(progress, {
      toValue: 1, duration: sheet ? motion.slow : motion.base, easing: standardEase,
      useNativeDriver: nativeTransform, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced, sheet]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [sheet ? 56 : 10, 0] });
  return <Animated.View {...props} style={[style, !reduced && { opacity: progress, transform: [{ translateY }] }]} />;
}

export function useValidationShake(invalid: boolean) {
  const reduced = useReducedMotion();
  const phase = useRef(new Animated.Value(0)).current;
  const previous = useRef(false);
  useEffect(() => {
    const start = invalid && !previous.current && !reduced;
    previous.current = invalid;
    phase.setValue(0);
    if (!start) return;
    const animation = Animated.timing(phase, {
      toValue: 1, duration: motion.base, easing: Easing.linear, useNativeDriver: nativeTransform,
    });
    animation.start();
    return () => animation.stop();
  }, [invalid, phase, reduced]);
  return phase.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -4, 4, -2, 2, 0] });
}

export function ProgressFill({ percent, color }: { percent: number; color: string }) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(percent)).current;
  useEffect(() => {
    if (reduced) { value.setValue(percent); return; }
    // Width is a layout property. It must stay on the JS driver.
    const animation = Animated.timing(value, {
      toValue: percent, duration: motion.base, easing: standardEase, useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [percent, reduced, value]);
  const width = value.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'], extrapolate: 'clamp' });
  return <Animated.View style={{ height: '100%', backgroundColor: color, width }} />;
}
