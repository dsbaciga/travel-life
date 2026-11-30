/**
 * Choose the place an item is at: one of the trip's places (shown with its city), or a new one.
 *
 * A new place is made on the phone like any other entity, so it works with no connection: it is
 * written to the mirror and queued, and the item points at its local id until the place syncs.
 * Nothing here needs the server except the optional online search for an address.
 */
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EntityId, LocationDto } from '@travel-life/shared';
import { deriveCityFromAddress } from '@travel-life/shared';

import { createEntity } from '../domain/mutations';
import {
  buildNewPlace,
  findPlace,
  placeDetail,
  placeLabel,
  searchPlaces,
  tripCityNames,
} from '../domain/places';
import { getDb } from '../lib/db';
import { tapFeedback } from '../lib/feedback';
import { api } from '../lib/session';
import { notifyLocalChange } from '../lib/sync';
import { radius, spacing, TOUCH_TARGET, usePalette } from '../lib/theme';
import { getCurrentPosition, positionFailureMessage } from '../tasks/location';
import { AppText, Banner, Button, Card, Chip, EmptyState, Field, IconButton, Row } from './ui';

interface PlacePickerProps {
  label: string;
  value: EntityId | null | undefined;
  /** The trip's places. */
  places: readonly LocationDto[];
  tripId: number;
  error?: string;
  onChange: (id: EntityId | null) => void;
}

interface SearchHit {
  name: string;
  description: string;
  latitude: number;
  longitude: number;
}

export default function PlacePicker({ label, value, places, tripId, error, onChange }: PlacePickerProps) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);

  const selected = findPlace(places, value);
  const matches = useMemo(() => searchPlaces(places, query), [places, query]);
  const cities = useMemo(() => tripCityNames(places), [places]);
  // What the city will be if it is left blank, so the traveller sees where the place will sit.
  const derivedCity = city.trim() === '' ? deriveCityFromAddress(address) : null;

  const close = () => {
    setOpen(false);
    setAdding(false);
    setQuery('');
    setHits(null);
    setNotice(null);
    setNameError(null);
  };

  const choose = (id: EntityId | null) => {
    tapFeedback();
    onChange(id);
    close();
  };

  const startAdding = () => {
    setName(query.trim());
    setAddress('');
    setCity('');
    setCoords(null);
    setHits(null);
    setNotice(null);
    setNameError(null);
    setAdding(true);
  };

  const pinMyLocation = async () => {
    setNotice(null);
    const position = await getCurrentPosition();
    if (!position) {
      setNotice(positionFailureMessage('pin this place'));
      return;
    }
    setCoords({ latitude: Number(position.latitude.toFixed(6)), longitude: Number(position.longitude.toFixed(6)) });
  };

  const searchOnline = async () => {
    const text = (address.trim() || name.trim()).slice(0, 200);
    if (text.length < 2) {
      setNotice('Type a name or an address to search for.');
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const response = await api.request<{ results: SearchHit[] }>('/places/search', {
        timeoutMs: 20_000,
        query: { q: text, limit: '5' },
      });
      setHits(response.results);
      if (response.results.length === 0) setNotice('No match. Try a fuller address, or add the place as it is.');
    } catch {
      setHits(null);
      setNotice("Couldn't search right now. Add the address by hand, or try again when you're online.");
    } finally {
      setBusy(false);
    }
  };

  const pickHit = (hit: SearchHit) => {
    if (name.trim() === '') setName(hit.name);
    setAddress(hit.description);
    setCoords({ latitude: hit.latitude, longitude: hit.longitude });
    setHits(null);
  };

  const create = async () => {
    const built = buildNewPlace(
      { name, address, city, latitude: coords?.latitude ?? null, longitude: coords?.longitude ?? null },
      places
    );
    if (!built.ok) {
      setNameError(built.errors.name ?? null);
      return;
    }
    setBusy(true);
    try {
      const place = await createEntity(await getDb(), 'LOCATION', tripId, built.input);
      await notifyLocalChange();
      choose(place.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.block}>
      <AppText variant="label" muted>
        {label}
      </AppText>
      <Row>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${selected ? placeLabel(selected) : 'no place'}. Change`}
          onPress={() => setOpen(true)}
          style={[
            styles.picker,
            { borderColor: error ? palette.danger : palette.border, backgroundColor: palette.surface },
          ]}>
          <AppText muted={!selected} numberOfLines={1}>
            {selected ? placeLabel(selected) : value ? 'Place no longer on this trip' : 'No place'}
          </AppText>
        </Pressable>
        {value ? <Button label="Clear" variant="ghost" compact onPress={() => onChange(null)} /> : null}
      </Row>
      {error ? (
        <AppText variant="caption" color={palette.danger}>
          {error}
        </AppText>
      ) : null}

      <Modal visible={open} animationType="slide" onRequestClose={close}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: palette.background, paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom },
          ]}>
          <Row style={styles.header}>
            <AppText variant="title" style={styles.flex}>
              {adding ? 'New place' : 'Choose a place'}
            </AppText>
            <IconButton icon="close" accessibilityLabel="Close" onPress={close} />
          </Row>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {adding ? (
              <>
                <Field
                  label="Name"
                  value={name}
                  onChangeText={setName}
                  placeholder="What is this place called?"
                  error={nameError}
                  autoFocus
                />
                <Field
                  label="Address (optional)"
                  value={address}
                  onChangeText={setAddress}
                  placeholder="Street, city, country"
                  multiline
                />
                <Field
                  label="City (optional)"
                  value={city}
                  onChangeText={setCity}
                  placeholder={derivedCity ?? 'Worked out from the address when blank'}
                />
                {cities.length > 0 ? (
                  <Row>
                    {cities.slice(0, 8).map((known) => (
                      <Chip key={known} label={known} selected={city.trim() === known} onPress={() => setCity(known)} />
                    ))}
                  </Row>
                ) : null}
                {derivedCity ? (
                  <AppText variant="caption" muted>
                    This place will sit in {derivedCity}.
                  </AppText>
                ) : null}
                {coords ? (
                  <AppText variant="caption" muted>
                    Pinned at {coords.latitude.toFixed(4)}, {coords.longitude.toFixed(4)}.
                  </AppText>
                ) : null}
                {notice ? <Banner tone="warning" text={notice} /> : null}
                <Row>
                  <Button label="Use my location" icon="myLocation" variant="secondary" compact onPress={() => void pinMyLocation()} />
                  <Button label="Search online" icon="search" variant="secondary" compact loading={busy} onPress={() => void searchOnline()} />
                </Row>
                {hits?.map((hit) => (
                  <Card key={`${hit.name}:${hit.latitude}:${hit.longitude}`} accessibilityLabel={hit.name} onPress={() => pickHit(hit)}>
                    <AppText variant="heading" numberOfLines={1}>
                      {hit.name}
                    </AppText>
                    <AppText variant="caption" muted numberOfLines={2}>
                      {hit.description}
                    </AppText>
                  </Card>
                ))}
                <Button label="Add place" loading={busy} onPress={() => void create()} />
                <Button label="Back to the list" variant="ghost" onPress={() => setAdding(false)} />
              </>
            ) : (
              <>
                <Field
                  label="Search places"
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Name, city or address"
                  autoCorrect={false}
                />
                <Button label={query.trim() ? `New place: ${query.trim()}` : 'New place'} icon="add" variant="secondary" onPress={startAdding} />
                <Card accessibilityLabel="No place" onPress={() => choose(null)}>
                  <AppText variant="heading" muted={Boolean(selected)}>
                    No place
                  </AppText>
                  {!value ? (
                    <AppText variant="caption" muted>
                      Selected
                    </AppText>
                  ) : null}
                </Card>
                {matches.length === 0 ? (
                  <EmptyState
                    title={places.length === 0 ? 'No places on this trip yet' : 'No place matches'}
                    message="Add one with New place."
                  />
                ) : (
                  matches.map((place) => {
                    const detail = placeDetail(place);
                    const current = String(place.id) === String(value);
                    return (
                      <Card key={String(place.id)} accessibilityLabel={placeLabel(place)} onPress={() => choose(place.id)}>
                        <AppText variant="heading" numberOfLines={1}>
                          {placeLabel(place)}
                        </AppText>
                        {detail ? (
                          <AppText variant="caption" muted numberOfLines={1}>
                            {detail}
                          </AppText>
                        ) : null}
                        {current ? (
                          <AppText variant="caption" muted>
                            Selected
                          </AppText>
                        ) : null}
                      </Card>
                    );
                  })
                )}
              </>
            )}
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
    flex: 1,
    minHeight: TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  sheet: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, justifyContent: 'space-between' },
  body: { padding: spacing.lg, gap: spacing.md },
});
