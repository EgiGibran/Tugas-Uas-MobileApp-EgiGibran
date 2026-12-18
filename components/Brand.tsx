import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { themes } from '@/constants/theme';

const { ink, yellow } = themes.light;

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke={ink}>
      <Rect x={3} y={3} width={42} height={42} rx={13} fill={yellow} strokeWidth={3}/>
      <Path d="M15 24.5L21.5 31L33.5 17.5" strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round"/>
    </Svg>
  );
}

export function CityShapes() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 390 260" preserveAspectRatio="xMidYMax slice">
      <G fill="white" opacity={0.28}>
        <Rect x={28} y={34} width={66} height={22} rx={11}/>
        <Rect x={288} y={24} width={76} height={24} rx={12}/>
      </G>
      {[[14,140,44,0.45],[64,102,54,0.55],[126,128,48,0.42],
        [182,88,62,0.5],[252,116,52,0.45],[312,96,64,0.55]].map(([x,y,w,opacity]) => (
        <Rect key={x} x={x} y={y} width={w} height={260-y} rx={11} fill="#E5AA00" opacity={opacity}/>
      ))}
      {[[78,120],[94,120],[198,108],[216,108],[328,114]].map(([x,y]) => (
        <Rect key={x} x={x} y={y} width={11} height={11} rx={3} fill="#FFF9E8" opacity={0.4}/>
      ))}
    </Svg>
  );
}

export function Mascot({ size, pose = 'waving' }: {
  size: number; pose?: 'waving' | 'checklist' | 'thinking';
}) {
  const thinking = pose === 'thinking';
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160" fill="none">
      <Ellipse cx={80} cy={146} rx={44} ry={7} fill={ink} opacity={0.12}/>
      <G stroke={ink} strokeLinecap="round" strokeLinejoin="round" strokeWidth={4}>
        <Path d="M62 126V138Q62 143 54 143H51M96 126V138Q96 143 104 143H107M118 90Q132 100 122 108"/>
        <Path d={pose === 'waving' ? 'M42 88C28 78 24 62 28 50' : 'M42 92C32 98 30 108 38 112'}/>
        {pose === 'waving' && <Circle cx={28} cy={48} r={6} fill={yellow} strokeWidth={2.8}/>}
        <Circle cx={80} cy={90} r={40} fill="white" strokeWidth={3.5}/>
        <Path d="M46 104Q80 148 114 104Q80 126 46 104" fill="#E5E1D5" stroke="none"/>
        <G fill={yellow} strokeWidth={3.4}>
          <Path d="M45 64C47 20 113 20 115 64Z"/>
          <Path d="M42 64H122C130 64 130 74 108 72Q77 70 44 71Q37 71 42 64Z"/>
          <Circle cx={80} cy={29} r={4} strokeWidth={2.8}/>
          <Circle cx={80} cy={49} r={7} fill="white" strokeWidth={2.2}/>
          <Path d="M76.5 49L79 51.5L84 46.5" strokeWidth={2.2}/>
          <Rect x={104} y={84} width={30} height={38} rx={6}/>
          <Rect x={113} y={80} width={12} height={7} rx={3} fill="#E5E1D5" strokeWidth={2.2}/>
          <Rect x={109} y={91} width={20} height={25} rx={3} fill="white" stroke="none"/>
          <Path d="M113 97L115 99L118 95M121 97H126M113 104L115 106L118 102M121 104H126M113 111H125" strokeWidth={2}/>
        </G>
        <Path d={thinking ? 'M74 96H86' : 'M72 93Q80 103 88 93'} strokeWidth={3}/>
        {thinking && <G fill="white" strokeWidth={2.2}>
          <Circle cx={126} cy={40} r={4}/>
          <Circle cx={136} cy={28} r={7}/>
          <SvgText x={133} y={31} stroke="none" fill={ink} fontSize={9} fontWeight="bold">?</SvgText>
          <Circle cx={67} cy={103} r={6} fill={yellow}/>
        </G>}
      </G>
      {[66, 94].map(x => (
        <G key={x}>
          <Circle cx={x} cy={83} r={3.8} fill={ink}/>
          <Circle cx={x + 1.2} cy={81.8} r={1.2} fill="white"/>
          <Ellipse cx={x === 66 ? 57 : 103} cy={90} rx={4.5} ry={2.5} fill={yellow} opacity={0.65}/>
        </G>
      ))}
    </Svg>
  );
}
