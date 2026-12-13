/**
 * Choose a currency: the ones this trip is likely to use first, then every currency the server can
 * convert, with a search. Typing any other three-letter code offers it as it is.
 */
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { currencyLabel, likelyCurrencies, searchCurrencies } from '../domain/currency';
import { tapFeedback } from '../lib/feedback';
import { useActiveTrip, useHomeCurrency } from '../lib/hooks';
import { radius, spacing, TOUCH_TARGET, usePalette } from '../lib/theme';
import { AppText, EmptyState, Field, IconButton, Row } from './ui';

interface CurrencyPickerProps {
  label: string;
  /** Three-letter code, or null / '' for none. */
  value: string | null | undefined;
  error?: string;
  onChange: (code: string | null) => void;
}

export default function CurrencyPicker({ label, value, error, onChange }: CurrencyPickerProps) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { data: trip } = useActiveTrip();
  const homeCurrency = useHomeCurrency();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const likely = useMemo(() => likelyCurrencies(trip, homeCurrency), [trip, homeCurrency]);
  // The current choice is always listed, even when it is a code outside the built-in list.
  const codes = useMemo(() => searchCurrencies(query, value ? [...likely, value] : likely), [query, likely, value]);
  const display = value ? currencyLabel(value) : 'No currency';

  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const choose = (code: string | null) => {
    tapFeedback();
    onChange(code);
    close();
  };

  const renderRow = (code: string | null) => {
    const selected = (value || null) === code;
    const text = code ? currencyLabel(code) : 'No currency';
    return (
      <Pressable
        key={code ?? 'none'}
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityState={{ selected }}
        onPress={() => choose(code)}
        android_ripple={{ color: palette.ripple }}
        style={[styles.option, { borderColor: palette.border }]}>
        <AppText style={styles.flex}>{text}</AppText>
        {selected ? (
          <AppText variant="caption" muted>
            Selected
          </AppText>
        ) : null}
      </Pressable>
    );
  };

  return (
    <View style={styles.block}>
      <AppText variant="label" muted>
        {label}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${display}. Change`}
        onPress={() => setOpen(true)}
        style={[
          styles.picker,
          { borderColor: error ? palette.danger : palette.border, backgroundColor: palette.surface },
        ]}>
        <AppText muted={!value}>{display}</AppText>
      </Pressable>
      {error ? (
        <AppText variant="caption" color={palette.danger}>
          {error}
        </AppText>
      ) : null}

      <Modal visible={open} animationType="slide" onRequestClose={close}>
        <View
          style={[
            styles.flex,
            { backgroundColor: palette.background, paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom },
          ]}>
          <Row style={styles.header}>
            <AppText variant="title" style={styles.flex}>
              Choose a currency
            </AppText>
            <IconButton icon="close" accessibilityLabel="Close" onPress={close} />
          </Row>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <Field
              label="Search currencies"
              value={query}
              onChangeText={setQuery}
              placeholder="Name or three-letter code"
              autoCorrect={false}
            />
            {codes.map(renderRow)}
            {query.trim() === '' ? renderRow(null) : null}
            {codes.length === 0 ? (
              <EmptyState title="No currency matches" message="You can use any three-letter code, such as MAD." />
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.xs },
  flex: { flex: 1 },
  picker: {
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  header: { paddingHorizontal: spacing.lg, justifyContent: 'space-between' },
  body: { padding: spacing.lg, gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH_TARGET + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
  },
});
