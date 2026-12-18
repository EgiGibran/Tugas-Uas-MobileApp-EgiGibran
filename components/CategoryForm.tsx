import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { fonts } from '@/constants/theme';
import { useTheme } from '@/context/ThemeContext';
import { CATEGORY_COLORS, CATEGORY_ICONS, type Category, type CategoryChange,
  type CategoryError, type CategoryIconId } from '@/lib/categories';
import { BottomSheet } from './BottomSheet';
import { CategoryIcon } from './CategoryIcon';
import { FloatingInput } from './FloatingInput';
import { PillButton } from './PillButton';

const colorLabels = ['Yellow', 'Orange', 'Green', 'Blue', 'Coral', 'Purple', 'Mint', 'Sky blue'];

type FormProps = {
  category?: Category;
  busy: boolean;
  error: CategoryError | null;
  clearError: () => void;
  onSave: (change: CategoryChange) => void;
  onClose: () => void;
};

export function CategoryForm({ category, busy, error, clearError, onSave, onClose }: FormProps) {
  const { colors, dark } = useTheme();
  const { width } = useWindowDimensions();
  const [name, setName] = useState(category?.name ?? '');
  const [color, setColor] = useState(category?.color.toUpperCase() ?? CATEGORY_COLORS[0]);
  const [icon, setIcon] = useState<CategoryIconId>(category?.icon ?? 'sparkles');

  function save() {
    Keyboard.dismiss();
    const fields = { name, color, icon };
    onSave(category ? { action: 'edit', id: category.id, fields } : { action: 'create', fields });
  }

  return (
    <BottomSheet title={category ? 'Edit Category' : 'Add Category'} busy={busy} onClose={onClose}>
      <View style={styles.form}>
        <FloatingInput label="Category Name" value={name} editable={!busy} returnKeyType="done"
          onChangeText={text => { setName(text); clearError(); }}
          error={error?.kind === 'name' ? error.message : undefined} />
        <View>
          <Text style={[styles.label, { color: colors.muted }]}>Color</Text>
          <View style={styles.swatches}>
            {CATEGORY_COLORS.map((option, i) => (
              <Pressable key={option} accessibilityRole="radio" accessibilityLabel={colorLabels[i]}
                accessibilityState={{ checked: color === option, disabled: busy }} disabled={busy}
                onPress={() => { setColor(option); clearError(); }}
                style={[styles.swatch, width < 392 && { flexBasis: '25%' }]}>
                <View style={[styles.ring, { borderColor: color === option ? colors.text : 'transparent' }]}>
                  <View style={[styles.dot, { backgroundColor: option }]} />
                </View>
              </Pressable>
            ))}
          </View>
        </View>
        <View>
          <Text style={[styles.label, { color: colors.muted }]}>Icon</Text>
          {[0, 5].map(start => (
            <View key={start} style={styles.row}>
              {CATEGORY_ICONS.slice(start, start + 5).map(option => {
                const selected = option === icon;
                return (
                  <Pressable key={option} accessibilityRole="radio" accessibilityLabel={option}
                    accessibilityState={{ checked: selected, disabled: busy }} disabled={busy}
                    onPress={() => { setIcon(option); clearError(); }}
                    style={[styles.icon, {
                      backgroundColor: selected ? colors.yellow : dark ? colors.background : colors.surface,
                      borderWidth: selected ? 2 : 1, borderColor: selected ? colors.ink : colors.divider,
                    }]}>
                    <CategoryIcon icon={option} color={selected ? colors.ink : colors.text} />
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        {error && error.kind !== 'name' && <Text accessibilityRole="alert"
          style={{ fontFamily: fonts.label, color: colors.errorText }}>{error.message}</Text>}
        <PillButton label={category ? 'Update Category' : 'Create Category'} loading={busy} onPress={save} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16, width: '100%', maxWidth: 500, alignSelf: 'center' },
  label: { textTransform: 'uppercase', fontFamily: fonts.label, fontSize: 12, letterSpacing: 0.7, marginBottom: 8 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: 368 },
  swatch: { flexGrow: 1, flexBasis: '12.5%', minWidth: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  ring: { width: '100%', maxWidth: 40, aspectRatio: 1, borderRadius: 20, borderWidth: 2, padding: 2 },
  dot: { flex: 1, borderRadius: 16 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  icon: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
});
