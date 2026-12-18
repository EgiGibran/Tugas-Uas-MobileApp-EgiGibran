import { useImperativeHandle, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme } from '@/context/ThemeContext';
import { fonts } from '@/constants/theme';
import { useValidationShake } from './Motion';

type InputProps = TextInputProps & {
  label: string;
  error?: string;
  icon?: 'name' | 'email' | 'password';
  ref?: React.Ref<React.ComponentRef<typeof TextInput>>;
};

export function FloatingInput({ label, error, icon, value, ref, ...props }: InputProps) {
  const { colors, dark } = useTheme();
  const [focused, setFocused] = useState(false);
  const field = useRef<React.ComponentRef<typeof TextInput>>(null);
  useImperativeHandle(ref, () => field.current!, []);
  const [visible, setVisible] = useState(false);
  const raised = focused || !!value;
  const password = icon === 'password';
  const translateX = useValidationShake(!!error);
  return (
    <View>
      <Animated.View style={[styles.frame, { backgroundColor: colors.surface, transform: [{ translateX }],
        borderColor: error ? colors.errorText : focused ? colors.text : colors.divider }]}>
        {icon && <Svg width={17} height={17} viewBox="0 0 24 24" fill="none"
          stroke={colors.muted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          {icon === 'name' ? <>
            <Circle cx={12} cy={8} r={4}/><Path d="M4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5"/>
          </> : icon === 'email' ? <>
            <Rect x={3} y={5} width={18} height={14} rx={3}/><Path d="M3 7l9 6 9-6"/>
          </> : <>
            <Rect x={5} y={11} width={14} height={10} rx={2.5}/><Path d="M8 11V7a4 4 0 0 1 8 0v4"/>
          </>}
        </Svg>}
        <Pressable style={styles.field} accessible={false} disabled={props.editable === false}
          onPress={() => field.current?.focus()}>
          <Text pointerEvents="none" accessible={false} importantForAccessibility="no"
            style={[styles.label, { color: colors.muted }, raised && styles.raised]}>{label}</Text>
          <TextInput {...props} ref={field} value={value} accessibilityLabel={label}
            accessibilityState={{ disabled: props.editable === false }}
            accessibilityHint={error} onFocus={event => { setFocused(true); props.onFocus?.(event); }}
            onBlur={event => { setFocused(false); props.onBlur?.(event); }}
            keyboardAppearance={dark ? 'dark' : 'light'}
            secureTextEntry={password ? !visible : props.secureTextEntry}
            style={[styles.input, !raised && StyleSheet.absoluteFill, { color: colors.text }, props.style]} />
        </Pressable>
        {password && <Pressable accessibilityRole="button"
          disabled={props.editable === false} accessibilityState={{ disabled: props.editable === false }}
          accessibilityLabel={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          onPress={() => setVisible(previous => !previous)} style={styles.eye}>
          <Svg width={19} height={19} viewBox="0 0 24 24" stroke={colors.muted}
            strokeWidth={2} strokeLinecap="round" fill="none">
            <Path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/>
            <Circle cx={12} cy={12} r={3}/>
            {visible && <Path d="M3 3L21 21"/>}
          </Svg>
        </Pressable>}
      </Animated.View>
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
        style={[styles.error, { color: colors.errorText }]}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 1.5, paddingLeft: 14 },
  field: { flex: 1, minHeight: 52, paddingVertical: 6, justifyContent: 'center', marginHorizontal: 12 },
  label: { fontFamily: fonts.body, fontSize: 14 },
  raised: { fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6, fontFamily: fonts.label },
  input: { paddingVertical: 2, paddingHorizontal: 0, fontFamily: fonts.body, fontSize: 15, minHeight: 26 },
  eye: { width: 46, height: 46, justifyContent: 'center', alignItems: 'center' },
  error: { fontFamily: fonts.label, fontSize: 12, marginTop: 5, paddingLeft: 4 },
});
