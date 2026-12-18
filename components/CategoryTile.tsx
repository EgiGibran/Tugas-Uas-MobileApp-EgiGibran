import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import type { Category } from '@/lib/categories';
import { CategoryIcon } from './CategoryIcon';

export function CategoryTile({ category, selected, onPress, disabled }: {
  category: Category; selected?: boolean; onPress: () => void; disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole={selected === undefined ? 'button' : 'radio'}
      accessibilityLabel={category.name} accessibilityState={{ checked: selected, disabled: !!disabled }} disabled={disabled}
      onPress={onPress} style={[styles.tile, { backgroundColor: selected ? colors.yellow : colors.surface,
        borderWidth: selected ? 2 : 1, borderColor: selected ? colors.ink : colors.divider }]}>
      <View style={[styles.icon, { backgroundColor: selected ? 'white' : category.color + '30' }]}>
        <CategoryIcon icon={category.icon} color={selected ? colors.ink : colors.text} />
      </View>
      <Text numberOfLines={2} style={[styles.label, { color: selected ? colors.ink : colors.text }]}>{category.name}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 18, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', gap: 6 },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.title, fontSize: 12, textAlign: 'center', maxWidth: '100%' },
});
