export const webContentWidth = 600;

const shared = {
  yellow: '#FFC20E',
  softYellow: '#FFE58F',
  ink: '#111111',
  success: '#2FA36B',
  danger: '#E5484D',
  dangerButton: '#B82A32',
};

export const themes = {
  light: {
    ...shared,
    background: '#FFF9E8',
    surface: '#FFFFFF',
    text: '#111111',
    muted: '#6B6558',
    errorText: '#B82A32',
    successText: '#156440',
    divider: '#ECE8DC',
  },
  dark: {
    ...shared,
    background: '#14130F',
    surface: '#1F1D17',
    text: '#FAF7EE',
    muted: '#A8A191',
    errorText: '#FF9699',
    successText: '#73DCAB',
    divider: '#2F2C23',
  },
};

export const fonts = {
  heading: 'PlusJakartaSans_800ExtraBold',
  title: 'PlusJakartaSans_700Bold',
  body: 'Inter_400Regular',
  label: 'Inter_600SemiBold',
} as const;

export const motion = {
  fast: 120, base: 220, slow: 360,
  easing: [0.22, 1, 0.36, 1],
} as const;
