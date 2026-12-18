import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { CategoryIconId } from '@/lib/categories';
import { themes } from '@/constants/theme';

const paths: Record<CategoryIconId, string> = {
  briefcase: 'M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18',
  heart: 'M12 20s-7-4.5-9-8.8C1.2 7.5 4.2 4 7.7 4c2 0 3.5 1.1 4.3 2.4C12.8 5.1 14.3 4 16.3 4 19.8 4 22.8 7.5 21 11.2 19 15.5 12 20 12 20Z',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5ZM4 18.5A2.5 2.5 0 0 1 6.5 16H20',
  bag: 'M6 8h12l1 12H5L6 8ZM9 8V6a3 3 0 0 1 6 0v2',
  dumbbell: 'M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12',
  sparkles: 'M12 3l1.8 4.6L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.9L12 3ZM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z',
  code: 'M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12',
  wallet: 'M16 12.5h5',
  plane: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z',
  coffee: 'M4 10h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5ZM16 11h2a2.5 2.5 0 0 1 0 5h-2M8 4v2M12 4v2',
};

export function CategoryIcon({ icon, size = 20, color = themes.light.ink }: {
  icon: CategoryIconId; size?: number; color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
      {icon === 'briefcase' && <Rect x={3} y={7} width={18} height={13} rx={3} />}
      {icon === 'wallet' && <>
        <Rect x={3} y={6} width={18} height={13} rx={3} />
        <Circle cx={16.5} cy={12.5} r={1} fill={color} />
      </>}
      <Path d={paths[icon]} />
    </Svg>
  );
}
