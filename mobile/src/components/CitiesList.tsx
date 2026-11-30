/**
 * The trip "by city": each city in the order the trip reached it, the places in it with their
 * items and photos, then the places nothing points at ("Saved places"), and a last "Other"
 * section for places with no city. Read from the on-device mirror, so it works offline.
 */
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, type ReactElement } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import type { CityGroup, CityPlace } from '@travel-life/shared';
import { getCountryFacts } from '@travel-life/shared';

import { type CityItemRow, describeFirstDate, photoThumbnailSource, placeItemRows } from '../domain/cities';
import { assetBaseUrl } from '../lib/apiClient';
import { useDirtyKeys, useTimezoneResolver, useTripCities } from '../lib/hooks';
import { useSession } from '../lib/session';
import { syncNow, useSync } from '../lib/sync';
import { FAB_CLEARANCE, radius, spacing, usePalette, useRefreshColors } from '../lib/theme';
import { AppText, Button, EmptyState, PendingDot, Row } from './ui';

type CityRow =
  | { type: 'city'; key: string; group: CityGroup }
  | { type: 'place'; key: string; entry: CityPlace }
  | { type: 'item'; key: string; item: CityItemRow }
  | { type: 'photos'; key: string; entry: CityPlace }
  | { type: 'savedHeading'; key: string };

interface CitiesListProps {
  tripId: number;
  tripTimezone: string | null | undefined;
  /** The trip screen's header and mode switch, rendered at the top of the list. */
  header: ReactElement;
}

const open = (kind: string, id: string | number, tripId: number) =>
  router.push({ pathname: '/entity/[kind]/[id]', params: { kind, id: String(id), tripId: String(tripId) } });

function cityTitle(group: CityGroup): string {
  return group.city ?? 'Other';
}

/** `zone` is the trip's zone: a first date is an instant, read on the trip's clock. */
function citySubtitle(group: CityGroup, zone: string): string {
  const parts: string[] = [];
  const country = getCountryFacts(group.countryCode)?.name;
  if (country) parts.push(country);
  const first = describeFirstDate(group.firstDate, zone);
  if (first) parts.push(first);
  const items = group.itemCount;
  if (items > 0) parts.push(`${items} ${items === 1 ? 'item' : 'items'}`);
  if (group.photoCount > 0) parts.push(`${group.photoCount} ${group.photoCount === 1 ? 'photo' : 'photos'}`);
  if (group.city === null) parts.unshift('No city yet');
  return parts.join(' · ');
}

export default function CitiesList({ tripId, tripTimezone, header }: CitiesListProps) {
  const palette = usePalette();
  const refreshColors = useRefreshColors();
  const resolveZone = useTimezoneResolver();
  const syncing = useSync((state) => state.syncing);
  const session = useSession((state) => state.session);
  const tripZone = resolveZone(tripTimezone);
  const { data: groups = [], isLoading } = useTripCities(tripId);
  const { data: dirty } = useDirtyKeys(tripId);

  const server = useMemo(
    () => (session ? { assetBase: assetBaseUrl(session.serverUrl), accessToken: session.accessToken } : null),
    [session]
  );

  const rows = useMemo<CityRow[]>(() => {
    const out: CityRow[] = [];
    for (const group of groups) {
      out.push({ type: 'city', key: `city:${group.key}`, group });
      let savedShown = false;
      for (const entry of group.places) {
        if (entry.saved && !savedShown) {
          out.push({ type: 'savedHeading', key: `saved:${group.key}` });
          savedShown = true;
        }
        const placeKey = `${group.key}:${entry.place.id}`;
        out.push({ type: 'place', key: `place:${placeKey}`, entry });
        for (const item of placeItemRows(entry, tripTimezone, resolveZone)) {
          out.push({ type: 'item', key: `item:${placeKey}:${item.key}`, item });
        }
        if (entry.photoCount > 0) out.push({ type: 'photos', key: `photos:${placeKey}`, entry });
      }
    }
    return out;
    // `resolveZone` changes only with the user's zone.
  }, [groups, tripTimezone, resolveZone]);

  return (
    <FlashList
      data={rows}
      keyExtractor={(row) => row.key}
      getItemType={(row) => row.type}
      ListHeaderComponent={header}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void syncNow()} {...refreshColors} />}
      ListEmptyComponent={
        isLoading ? null : (
          <View style={styles.pad}>
            <EmptyState
              title="No places yet"
              message="Pick or add a place when you make an activity, stay or meal, and it shows up here under its city."
            />
            <Button
              label="New place"
              variant="secondary"
              onPress={() => open('LOCATION', 'new', tripId)}
            />
          </View>
        )
      }
      renderItem={({ item: row }) => {
        switch (row.type) {
          case 'city':
            return (
              <View style={[styles.cityHeader, { borderBottomColor: palette.border }]}>
                <AppText variant="title" numberOfLines={1} accessibilityRole="header">
                  {cityTitle(row.group)}
                </AppText>
                <AppText variant="caption" muted>
                  {citySubtitle(row.group, tripZone)}
                </AppText>
              </View>
            );
          case 'savedHeading':
            return (
              <View style={styles.savedHeading}>
                <AppText variant="eyebrow" muted accessibilityRole="header">
                  Saved places
                </AppText>
              </View>
            );
          case 'place': {
            const { place } = row.entry;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${place.name}, place`}
                onPress={() => open('LOCATION', place.id, tripId)}
                style={styles.placeRow}>
                <Row style={styles.between}>
                  <AppText variant="heading" numberOfLines={1} style={styles.flex}>
                    {place.name}
                  </AppText>
                  {dirty?.has(`LOCATION:${place.id}`) ? <PendingDot /> : null}
                </Row>
                {place.address ? (
                  <AppText variant="place" muted numberOfLines={1}>
                    {place.address}
                  </AppText>
                ) : null}
              </Pressable>
            );
          }
          case 'item':
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${row.item.typeLabel}: ${row.item.title}`}
                onPress={() => open(row.item.kind, row.item.id, tripId)}
                style={[styles.itemRow, { borderLeftColor: palette.border }]}>
                <View style={styles.flex}>
                  <AppText variant="label" muted>
                    {row.item.typeLabel}
                    {row.item.when ? ` · ${row.item.when}` : ''}
                  </AppText>
                  <AppText numberOfLines={2}>{row.item.title}</AppText>
                </View>
                {dirty?.has(`${row.item.kind}:${row.item.id}`) ? <PendingDot /> : null}
              </Pressable>
            );
          case 'photos': {
            const shown = row.entry.photos;
            const more = row.entry.photoCount - shown.length;
            return (
              <View style={[styles.photoRow, { borderLeftColor: palette.border }]}>
                {shown.map((photo) => {
                  const source = photoThumbnailSource(photo, server);
                  return source ? (
                    <Image
                      key={String(photo.id)}
                      source={source}
                      style={styles.thumb}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      accessibilityIgnoresInvertColors
                      accessibilityLabel="Photo"
                    />
                  ) : (
                    <View key={String(photo.id)} style={[styles.thumb, { backgroundColor: palette.surfaceRaised }]} />
                  );
                })}
                {more > 0 ? (
                  <AppText variant="caption" muted>
                    +{more} more
                  </AppText>
                ) : null}
              </View>
            );
          }
        }
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: FAB_CLEARANCE },
  pad: { padding: spacing.lg, gap: spacing.md },
  flex: { flex: 1 },
  between: { justifyContent: 'space-between', flexWrap: 'nowrap' },
  cityHeader: {
    marginTop: spacing.lg,
    marginHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
  },
  savedHeading: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  placeRow: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs, minHeight: 44, gap: 2 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: spacing.xl,
    marginRight: spacing.lg,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
    borderLeftWidth: 2,
    minHeight: 44,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginLeft: spacing.xl,
    marginRight: spacing.lg,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
    borderLeftWidth: 2,
  },
  thumb: { width: 56, height: 56, borderRadius: radius.sm },
});
