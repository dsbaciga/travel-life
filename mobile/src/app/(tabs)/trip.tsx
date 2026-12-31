/**
 * Full itinerary: day-by-day timeline, a browser by entity type, checklists,
 * and the review queue for entities extracted from shared booking PDFs.
 */
import { FlashList } from '@shopify/flash-list';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import type { EntityId, SyncEntityKind } from '@travel-life/shared';
import { dayKeyInTimezone, formatDateOnly, resolveTimezone } from '@travel-life/shared';

import { showActionSheet } from '@/components/ActionSheet';
import CitiesList from '@/components/CitiesList';
import TimelineRow from '@/components/TimelineRow';
import Icon from '@/components/Icon';
import MapToButton from '@/components/MapToButton';
import { SkeletonList } from '@/components/Skeleton';
import { AppText, Banner, Button, Card, Chip, EmptyState, IconButton, PendingDot, Row, Screen } from '@/components/ui';
import {
  PENDING_REVIEW_REQUEST,
  pendingForTrip,
  pendingTitle,
  reviewRequest,
  type PendingEntity,
} from '@/domain/bookingReview';
import {
  adjustTime,
  promoteSavedLink,
  reorderActivities,
  toggleChecklistItem,
} from '@/domain/mutations';
import { placeLabelFor } from '@/domain/places';
import { tripDayLabel, transportCarrierLine, transportRowTitle, UNTITLED_JOURNAL_ENTRY } from '@/domain/rowTitles';
import { buildTripDays, unscheduledItems, type TimelineItem } from '@/domain/timeline';
import { getDb } from '@/lib/db';
import { successFeedback, tapFeedback, warningFeedback } from '@/lib/feedback';
import { friendlyMessage } from '@/lib/errors';
import { ENTITY_FORMS, type FormKind } from '@/lib/entityForms';
import {
  useActiveTrip,
  useDirtyKeys,
  useEntities,
  useNow,
  useTripTimeline,
  useUserTimezone,
} from '@/lib/hooks';
import { api } from '@/lib/session';
import { notifyLocalChange, syncNow, useSync } from '@/lib/sync';
import { FAB_CLEARANCE, spacing, TOUCH_TARGET, usePalette, useRefreshColors } from '@/lib/theme';
import { entityTypeLabel } from '@/lib/labels';
import { formatMoney } from '@/lib/summaries';
import { showToast } from '@/lib/toast';

type Mode = 'days' | 'places' | 'types' | 'checklists' | 'review';

const TYPE_TABS: readonly { kind: FormKind; label: string; empty: string }[] = [
  { kind: 'ACTIVITY', label: 'Activities', empty: 'No activities yet' },
  { kind: 'TRANSPORTATION', label: 'Transport', empty: 'No transport yet' },
  { kind: 'LODGING', label: 'Stays', empty: 'No stays yet' },
  { kind: 'SAVED_LINK', label: 'Links', empty: 'No saved links yet' },
  { kind: 'EXPENSE', label: 'Expenses', empty: 'No expenses yet' },
  { kind: 'FOOD_LOG', label: 'Food log', empty: 'Nothing in the food log yet' },
  { kind: 'JOURNAL_ENTRY', label: 'Journal', empty: 'No journal entries yet' },
  { kind: 'CUSTOM_ITEM', label: 'Custom', empty: 'No custom items yet' },
];

/** Kinds whose rows show the place they are at. */
const PLACE_KINDS: ReadonlySet<FormKind> = new Set(['ACTIVITY', 'LODGING', 'CUSTOM_ITEM', 'FOOD_LOG', 'JOURNAL_ENTRY']);

type DayRow =
  | { type: 'header'; key: string; dayKey: string; count: number }
  | { type: 'item'; key: string; dayKey: string; item: TimelineItem };

/** A place's name from its id, else the free text typed for it. */
function endName(
  places: readonly { id: EntityId; name: string }[],
  id: unknown,
  text: unknown
): string | null {
  const place = id === null || id === undefined ? undefined : places.find((p) => String(p.id) === String(id));
  if (place) return place.name;
  return typeof text === 'string' && text.trim() ? text : null;
}

/** "flight" -> "Flight"; a missing kind reads as "Transport". */
function transportKindLabel(type: unknown): string {
  return typeof type === 'string' && type ? type.charAt(0).toUpperCase() + type.slice(1) : 'Transport';
}

function rowTitle(
  kind: FormKind,
  row: Record<string, unknown>,
  places: readonly { id: EntityId; name: string }[]
): string {
  if (kind === 'TRANSPORTATION') {
    const from = endName(places, row.startLocationId, row.startLocationText);
    const to = endName(places, row.endLocationId, row.endLocationText);
    return transportRowTitle(from, to, transportKindLabel(row.type));
  }
  for (const key of [ENTITY_FORMS[kind].titleKey, 'name', 'title', 'url', 'restaurantName']) {
    const value = row[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return kind === 'JOURNAL_ENTRY' ? UNTITLED_JOURNAL_ENTRY : ENTITY_FORMS[kind].title;
}

export default function TripScreen() {
  const palette = usePalette();
  const refreshColors = useRefreshColors();
  const now = useNow(60000);
  const userTimezone = useUserTimezone();
  const { data: trip, isLoading: tripLoading } = useActiveTrip();
  const { data: timeline } = useTripTimeline(trip);
  const { data: dirty } = useDirtyKeys(trip?.id);
  const syncing = useSync((state) => state.syncing);
  const offline = useSync((state) => state.offline);
  const version = useSync((state) => state.dataVersion);

  const [mode, setMode] = useState<Mode>('days');
  const [typeKind, setTypeKind] = useState<FormKind>('ACTIVITY');

  const { data: typeRows = [] } = useEntities(trip?.id, typeKind as SyncEntityKind);
  const { data: places = [] } = useEntities(trip?.id, 'LOCATION');
  const { data: savedLinks = [] } = useEntities(trip?.id, 'SAVED_LINK');
  const { data: checklists = [] } = useEntities(trip?.id, 'CHECKLIST');
  const { data: checklistItems = [] } = useEntities(trip?.id, 'CHECKLIST_ITEM');

  const tripZone = resolveTimezone(trip?.timezone, userTimezone);
  const todayKey = dayKeyInTimezone(now, tripZone);
  const items = useMemo(() => timeline?.items ?? [], [timeline]);
  const days = useMemo(() => (trip ? buildTripDays(trip, items) : []), [trip, items]);
  const unscheduled = useMemo(() => unscheduledItems(items), [items]);

  const dayKeyList = useMemo(() => days.map((day) => day.dayKey), [days]);

  const dayRows = useMemo<DayRow[]>(() => {
    const rows: DayRow[] = [];
    for (const day of days) {
      rows.push({ type: 'header', key: `h:${day.dayKey}`, dayKey: day.dayKey, count: day.items.length });
      for (const item of day.items) {
        rows.push({ type: 'item', key: `${day.dayKey}:${item.key}`, dayKey: day.dayKey, item });
      }
    }
    return rows;
  }, [days]);

  // The review queue lives on the server (it needs the LLM extraction results).
  const { data: pending = [], refetch: refetchPending } = useQuery({
    queryKey: ['pending-entities', trip?.id, version],
    enabled: Boolean(trip) && mode === 'review',
    queryFn: async (): Promise<PendingEntity[]> => {
      if (!trip) return [];
      const { path, query } = PENDING_REVIEW_REQUEST;
      return pendingForTrip(await api.request<PendingEntity[]>(path, { query }), trip.id);
    },
  });

  const moveActivity = useCallback(
    async (dayKey: string, entityId: EntityId, direction: -1 | 1) => {
      const day = days.find((d) => d.dayKey === dayKey);
      if (!day) return null;
      const order = day.items.filter((i) => i.type === 'ACTIVITY' && !i.allDay).map((i) => i.entityId);
      const from = order.findIndex((id) => String(id) === String(entityId));
      const to = from + direction;
      if (from < 0 || to < 0 || to >= order.length) return null;
      const before = [...order];
      [order[from], order[to]] = [order[to], order[from]];
      await reorderActivities(await getDb(), order);
      await notifyLocalChange();
      return before;
    },
    [days]
  );

  /** "Swap / Add from Saved Links or No day yet" for one day. */
  const addToDay = useCallback(
    (dayKey: string) => {
      if (!trip) return;
      const dayLabel = formatDateOnly(`${dayKey}T00:00:00Z`, { weekday: 'short', month: 'short', day: 'numeric' });
      const scheduled = async () => {
        tapFeedback();
        await notifyLocalChange();
        showToast(`Added to ${dayLabel}`);
      };
      const actions = [
        ...unscheduled
          .filter((item) => item.entityKind === 'ACTIVITY' || item.entityKind === 'CUSTOM_ITEM')
          .slice(0, 12)
          .map((item) => ({
            label: `Schedule: ${item.title}`,
            onPress: async () => {
              await adjustTime(
                await getDb(),
                item.entityKind as 'ACTIVITY' | 'CUSTOM_ITEM',
                item.entityId,
                { type: 'moveToDay', dayKey },
                item.timezone
              );
              await scheduled();
            },
          })),
        ...savedLinks.slice(0, 12).map((link) => ({
          label: `From link: ${link.title ?? link.url}`,
          onPress: async () => {
            const created = await promoteSavedLink(await getDb(), link.id, 'ACTIVITY', {
              timezone: trip.timezone,
            });
            if (created) {
              await adjustTime(await getDb(), 'ACTIVITY', created.id, { type: 'moveToDay', dayKey }, tripZone);
            }
            await scheduled();
          },
        })),
        {
          label: 'New activity on this day',
          onPress: () =>
            router.push({
              pathname: '/entity/[kind]/[id]',
              params: { kind: 'ACTIVITY', id: 'new', tripId: String(trip.id), dayKey },
            }),
        },
      ];
      showActionSheet(`Add to ${formatDateOnly(`${dayKey}T00:00:00Z`)}`, actions);
    },
    [trip, unscheduled, savedLinks, tripZone]
  );

  const reviewPending = useCallback(
    (entity: PendingEntity) => {
      if (!trip) return;
      const decide = (verb: 'accept' | 'reject') => async () => {
        const { path, options } = reviewRequest(verb, entity.id, trip.id);
        try {
          await api.request(path, options);
        } catch (error) {
          warningFeedback();
          showToast(
            friendlyMessage(error, verb === 'accept' ? "Couldn't add this. Try again." : "Couldn't dismiss this. Try again.")
          );
          // It may have been reviewed on another device: show what is really still waiting.
          void refetchPending();
          return;
        }
        if (verb === 'accept') successFeedback();
        else warningFeedback();
        showToast(verb === 'accept' ? 'Added to the trip' : 'Dismissed');
        await refetchPending();
        // Accepting creates a real entity server-side; pull it into the mirror.
        if (verb === 'accept') void syncNow();
      };
      showActionSheet(pendingTitle(entity), [
        { label: 'Accept and add to trip', onPress: decide('accept') },
        { label: 'Reject', destructive: true, onPress: decide('reject') },
      ]);
    },
    [trip, refetchPending]
  );

  if (tripLoading) {
    return (
      <Screen>
        <SkeletonList />
      </Screen>
    );
  }

  if (!trip) {
    return (
      <Screen>
        <EmptyState title="Pick a trip first" message="Choose a trip to see its plan here." />
        <Button label="Choose a trip" onPress={() => router.push('/trips')} />
      </Screen>
    );
  }

  const modeBar = (
    <View style={styles.modeBar}>
      <Row style={styles.between}>
        <View style={styles.flex}>
          <AppText variant="title" numberOfLines={1}>
            {trip.title}
          </AppText>
          <AppText muted>
            {formatDateOnly(trip.startDate)} – {formatDateOnly(trip.endDate)}
          </AppText>
        </View>
        {/* Photos opens its own screen, so it sits with the other header
            buttons rather than among the chips that switch this view. */}
        <IconButton icon="photos" accessibilityLabel="Trip photos" onPress={() => router.push('/camera-roll')} />
        <IconButton icon="settings" accessibilityLabel="Settings" onPress={() => router.push('/settings')} />
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="Day by day" selected={mode === 'days'} onPress={() => setMode('days')} />
        <Chip label="Places" selected={mode === 'places'} onPress={() => setMode('places')} />
        <Chip label="By type" selected={mode === 'types'} onPress={() => setMode('types')} />
        <Chip label="Checklists" selected={mode === 'checklists'} onPress={() => setMode('checklists')} />
        <Chip label="Review queue" selected={mode === 'review'} onPress={() => setMode('review')} />
      </ScrollView>
    </View>
  );

  if (mode === 'days') {
    return (
      <Screen scroll={false} padded={false}>
        <FlashList
          data={dayRows}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.type}
          ListHeaderComponent={modeBar}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void syncNow()} {...refreshColors} />}
          ListEmptyComponent={<EmptyState title="No days yet" message="Set trip dates in the web app, or add an activity." />}
          renderItem={({ item: row }) =>
            row.type === 'header' ? (
              <Row style={styles.dayHeader}>
                <AppText variant="heading" color={row.dayKey === todayKey ? palette.primary : undefined}>
                  {tripDayLabel(trip, row.dayKey, dayKeyList) ? `${tripDayLabel(trip, row.dayKey, dayKeyList)} · ` : ''}
                  {formatDateOnly(`${row.dayKey}T00:00:00Z`, { weekday: 'short', month: 'short', day: 'numeric' })}
                  {row.dayKey === todayKey ? ' · Today' : ''}
                </AppText>
                <Button label="+ Add" variant="ghost" compact onPress={() => addToDay(row.dayKey)} />
              </Row>
            ) : (
              <View style={styles.rowWrap}>
                <TimelineRow
                  item={row.item}
                  tripId={trip.id}
                  dayKey={row.dayKey}
                  tripTimezone={tripZone}
                  pending={dirty?.has(`${row.item.entityKind}:${row.item.entityId}`) ?? false}
                  onMove={(id, direction) => moveActivity(row.dayKey, id, direction)}
                />
              </View>
            )
          }
        />
      </Screen>
    );
  }

  if (mode === 'places') {
    return (
      <Screen scroll={false} padded={false}>
        <CitiesList
          tripId={trip.id}
          tripTimezone={trip.timezone}
          header={
            <View>
              {modeBar}
              <View style={styles.rowWrap}>
                <Button
                  label="New place"
                  icon="add"
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/entity/[kind]/[id]',
                      params: { kind: 'LOCATION', id: 'new', tripId: String(trip.id) },
                    })
                  }
                />
              </View>
            </View>
          }
        />
      </Screen>
    );
  }

  if (mode === 'types') {
    const rows = typeRows as unknown as (Record<string, unknown> & { id: EntityId })[];
    return (
      <Screen scroll={false} padded={false}>
        <FlashList
          data={rows}
          keyExtractor={(row) => String(row.id)}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View>
              {modeBar}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {TYPE_TABS.map((tab) => (
                  <Chip
                    key={tab.kind}
                    label={tab.label}
                    selected={typeKind === tab.kind}
                    onPress={() => setTypeKind(tab.kind)}
                  />
                ))}
              </ScrollView>
              <View style={styles.rowWrap}>
                <Button
                  label={`New ${ENTITY_FORMS[typeKind].noun}`}
                  variant="secondary"
                  onPress={() =>
                    router.push({
                      pathname: '/entity/[kind]/[id]',
                      params: { kind: typeKind, id: 'new', tripId: String(trip.id) },
                    })
                  }
                />
              </View>
            </View>
          }
          ListEmptyComponent={<EmptyState title={TYPE_TABS.find((tab) => tab.kind === typeKind)?.empty ?? 'Nothing here yet'} />}
          renderItem={({ item: row }) => (
            <View style={styles.rowWrap}>
              <Card
                accessibilityLabel={rowTitle(typeKind, row, places)}
                onPress={() =>
                  router.push({
                    pathname: '/entity/[kind]/[id]',
                    params: { kind: typeKind, id: String(row.id), tripId: String(trip.id) },
                  })
                }>
                <Row style={styles.between}>
                  <AppText variant="heading" numberOfLines={1} style={styles.flex}>
                    {rowTitle(typeKind, row, places)}
                  </AppText>
                  {dirty?.has(`${typeKind}:${row.id}`) ? <PendingDot /> : null}
                </Row>
                {typeKind === 'TRANSPORTATION' && transportCarrierLine(row.company as string | null, row.referenceNumber as string | null) ? (
                  <AppText variant="place" muted numberOfLines={1}>
                    {transportCarrierLine(row.company as string | null, row.referenceNumber as string | null)}
                  </AppText>
                ) : null}
                {PLACE_KINDS.has(typeKind) && placeLabelFor(places, row.locationId as EntityId | null | undefined) ? (
                  <AppText variant="place" muted numberOfLines={1}>
                    {placeLabelFor(places, row.locationId as EntityId | null | undefined)}
                  </AppText>
                ) : null}
                {typeKind === 'EXPENSE' && typeof row.amount === 'number' ? (
                  <AppText muted style={styles.tabular}>
                    {formatMoney(row.amount, typeof row.currency === 'string' ? row.currency : null, false)}
                  </AppText>
                ) : null}
                {typeKind === 'FOOD_LOG' ? (
                  <AppText variant="place" muted>
                    {'★'.repeat(Number(row.rating) || 0)} · {String(row.restaurantName ?? '')}
                  </AppText>
                ) : null}
                {typeKind === 'JOURNAL_ENTRY' && typeof row.content === 'string' && row.content.trim() ? (
                  <AppText variant="place" muted numberOfLines={3}>
                    {row.content.trim()}
                  </AppText>
                ) : null}
                <View style={styles.mapTo}>
                  <MapToButton tripId={trip.id} kind={typeKind} id={row.id} />
                </View>
              </Card>
            </View>
          )}
        />
      </Screen>
    );
  }

  if (mode === 'checklists') {
    return (
      <Screen>
        {modeBar}
        {checklists.length === 0 ? (
          <EmptyState title="No checklists for this trip" message="Create packing and pre-trip lists in the web app." />
        ) : (
          checklists.map((list) => {
            const listItems = checklistItems
              .filter((item) => String(item.checklistId) === String(list.id))
              .sort((a, b) => a.sortOrder - b.sortOrder);
            const done = listItems.filter((item) => item.isChecked).length;
            return (
              <Card key={String(list.id)}>
                <Row style={styles.between}>
                  <AppText variant="heading">{list.name}</AppText>
                  <AppText muted>
                    {done}/{listItems.length}
                  </AppText>
                </Row>
                {listItems.map((item) => (
                  <Pressable
                    key={String(item.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: item.isChecked }}
                    accessibilityLabel={item.name}
                    style={styles.checkRow}
                    onPress={async () => {
                      tapFeedback();
                      await toggleChecklistItem(await getDb(), item.id, !item.isChecked);
                      await notifyLocalChange();
                    }}>
                    <Icon
                      name={item.isChecked ? 'checked' : 'unchecked'}
                      size={24}
                      color={item.isChecked ? palette.success : palette.textMuted}
                    />
                    <AppText muted={item.isChecked} style={[styles.flex, item.isChecked && styles.struck]}>
                      {item.name}
                    </AppText>
                  </Pressable>
                ))}
              </Card>
            );
          })
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      {modeBar}
      {offline ? <Banner tone="warning" text="Reviewing needs a connection. Try again when you're back online." /> : null}
      {pending.length === 0 ? (
        <EmptyState
          title="Nothing to review"
          message="Share a booking PDF to Travel Life and the flights, stays and activities it finds appear here."
        />
      ) : (
        pending.map((entity) => (
          <Card
            key={entity.id}
            onPress={() => reviewPending(entity)}
            accessibilityLabel={`Review ${entityTypeLabel(entity.entityType).toLowerCase()}: ${pendingTitle(entity)}`}>
            <AppText variant="label" muted>
              {entityTypeLabel(entity.entityType)}
            </AppText>
            <AppText variant="heading">{pendingTitle(entity)}</AppText>
            <AppText muted>Tap to accept or reject</AppText>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  mapTo: { alignSelf: 'flex-start' },
  modeBar: { padding: spacing.lg, gap: spacing.sm },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  list: { paddingBottom: FAB_CLEARANCE },
  rowWrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  dayHeader: { justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  between: { justifyContent: 'space-between', flexWrap: 'nowrap' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: TOUCH_TARGET },
  struck: { textDecorationLine: 'line-through' },
});
