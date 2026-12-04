import Icon from '../ui/Icon';
import { useMemo } from "react";
import type { TabGroupItem } from "../TabGroup";
import { TripStatus, type TripStatusType } from "../../types/trip";

export type TabId =
  | "dashboard"
  | "timeline"
  | "trip-map"
  | "route-planner"
  | "places"
  | "photos"
  | "photo-map"
  | "photo-timeline"
  | "journal"
  | "activities"
  | "transportation"
  | "lodging"
  | "budget"
  | "food-log"
  | "deadlines"
  | "links"
  | "custom"
  | "unscheduled"
  | "companions"
  | "emergency"
  | "local-norms";

const VALID_TAB_IDS = new Set<string>([
  "dashboard",
  "timeline",
  "trip-map",
  "route-planner",
  "places",
  "photos",
  "photo-map",
  "photo-timeline",
  "journal",
  "activities",
  "transportation",
  "lodging",
  "budget",
  "food-log",
  "deadlines",
  "links",
  "custom",
  "unscheduled",
  "companions",
  "emergency",
  "local-norms",
]);

export function isTabId(value: string | null | undefined): value is TabId {
  return value != null && VALID_TAB_IDS.has(value);
}

/**
 * Tab ids that older links still carry, and the tab each one opens now. The standalone Places
 * list is gone: `?tab=locations` and `?tab=cities` (the view's earlier id) open the Places view,
 * where the places live. The Day plan
 * (`itinerary`) and Day by day (`daily`) tabs are gone too: the Chronicle covers them, so in the
 * Tabs and Sidebar layouts they open Timeline (see RETIRED_TAB_IDS for the Chronicle layout).
 */
const LEGACY_TAB_ALIASES: Record<string, TabId> = {
  locations: "places",
  cities: "places",
  itinerary: "timeline",
  daily: "timeline",
};

/**
 * The aliases whose view the Chronicle replaced. Under the Chronicle layout these links open the
 * Chronicle itself, with no full-editor visit; under Tabs and Sidebar they open Timeline.
 */
const RETIRED_TAB_IDS = new Set<string>(["itinerary", "daily"]);

/** True when `value` is the id of a tab the Chronicle replaced (`itinerary`, `daily`). */
export function isRetiredTabAlias(value: string | null | undefined): boolean {
  return value != null && RETIRED_TAB_IDS.has(value);
}

/** True when `value` is a tab id that was renamed or merged (see LEGACY_TAB_ALIASES). */
export function isLegacyTabAlias(value: string | null | undefined): boolean {
  return value != null && Object.prototype.hasOwnProperty.call(LEGACY_TAB_ALIASES, value);
}

/**
 * The tab a `?tab=` value (or an in-app tab request) opens: the id itself when it is a tab, the
 * replacement when it is a renamed one, otherwise null.
 */
export function toTabId(value: string | null | undefined): TabId | null {
  if (value == null) return null;
  if (isTabId(value)) return value;
  return isLegacyTabAlias(value) ? LEGACY_TAB_ALIASES[value] : null;
}

const VALID_TRIP_STATUSES = new Set<string>(Object.values(TripStatus));

export function isTripStatusType(value: string): value is TripStatusType {
  return VALID_TRIP_STATUSES.has(value);
}

interface TripTabCounts {
  activitiesCount: number;
  transportationCount: number;
  lodgingCount: number;
  savedLinksCount: number;
  customItemsCount: number;
  unscheduledCount: number;
  totalPhotosCount: number;
  journalCount: number;
  companionsCount: number;
}

/**
 * The six trip sections. Itinerary holds the views of the trip over
 * time; Lists (id "plans", named so it does not clash with the Chronicle's Plan phase) holds the
 * lists of what is in it (places grouped by city, activities and
 * the unscheduled ones, transport, lodging, links, custom items). Group ids ("plans",
 * "essentials" and the "-group" ones) only name a group of sub-tabs; they
 * are never a `TabId` and never appear in `?tab=`. Sections with a single
 * view use that view's `TabId` directly.
 */
export function useTripTabGroups({
  activitiesCount,
  transportationCount,
  lodgingCount,
  savedLinksCount,
  customItemsCount,
  unscheduledCount,
  totalPhotosCount,
  journalCount,
  companionsCount,
}: TripTabCounts): TabGroupItem[] {
  return useMemo(
    () => [
      {
        id: "dashboard",
        label: "Overview",
        icon: (
          <Icon name="dashboard" className="w-full h-full" />
        ),
      },
      {
        id: "itinerary-group",
        label: "Itinerary",
        icon: (
          <Icon name="route" className="w-full h-full" />
        ),
        subTabs: [
          {
            id: "timeline",
            label: "Timeline",
            icon: (
              <Icon name="history" className="w-full h-full" />
            ),
          },
          {
            id: "trip-map",
            label: "Trip map",
            icon: (
              <Icon name="map" className="w-full h-full" />
            ),
          },
          {
            id: "route-planner",
            label: "Route planner",
            icon: (
              <Icon name="directions" className="w-full h-full" />
            ),
          },
        ],
      },
      {
        id: "photos-group",
        label: "Photos",
        icon: (
          <Icon name="photos" className="w-full h-full" />
        ),
        subTabs: [
          {
            id: "photos",
            label: "Photos",
            count: totalPhotosCount,
            icon: (
              <Icon name="photo" className="w-full h-full" />
            ),
          },
          {
            id: "photo-map",
            label: "Photo map",
            icon: (
              <Icon name="map" className="w-full h-full" />
            ),
          },
          {
            id: "photo-timeline",
            label: "Photo timeline",
            icon: (
              <Icon name="schedule" className="w-full h-full" />
            ),
          },
        ],
      },
      {
        id: "plans",
        label: "Lists",
        icon: (
          <Icon name="list" className="w-full h-full" />
        ),
        subTabs: [
          {
            id: "places",
            label: "Places",
            icon: (
              <Icon name="place" className="w-full h-full" />
            ),
          },
          {
            id: "activities",
            label: "Activities",
            count: activitiesCount,
            icon: (
              <Icon name="activity" className="w-full h-full" />
            ),
          },
          {
            id: "unscheduled",
            label: "No day yet",
            count: unscheduledCount,
            excludeFromGroupCount: true,
            icon: (
              <Icon name="pending" className="w-full h-full" />
            ),
          },
          {
            id: "transportation",
            label: "Transport",
            count: transportationCount,
            icon: (
              <Icon name="transportation" className="w-full h-full" />
            ),
          },
          {
            id: "lodging",
            label: "Stays",
            count: lodgingCount,
            icon: (
              <Icon name="lodging" className="w-full h-full" />
            ),
          },
          {
            id: "links",
            label: "Links",
            count: savedLinksCount,
            icon: (
              <Icon name="link" className="w-full h-full" />
            ),
          },
          {
            id: "custom",
            label: "Custom",
            count: customItemsCount,
            icon: (
              <Icon name="custom" className="w-full h-full" />
            ),
          },
        ],
      },
      {
        id: "journal-group",
        label: "Journal",
        icon: (
          <Icon name="journal" className="w-full h-full" />
        ),
        subTabs: [
          {
            id: "journal",
            label: "Journal",
            count: journalCount,
            icon: (
              <Icon name="journal" className="w-full h-full" />
            ),
          },
          {
            id: "food-log",
            label: "Food log",
            icon: (
              <Icon name="foodLog" className="w-full h-full" />
            ),
          },
        ],
      },
      {
        id: "essentials",
        label: "Essentials",
        icon: (
          <Icon name="checklist" className="w-full h-full" />
        ),
        subTabs: [
          {
            id: "budget",
            label: "Budget",
            icon: (
              <Icon name="wallet" className="w-full h-full" />
            ),
          },
          {
            id: "deadlines",
            label: "Deadlines",
            icon: (
              <Icon name="notification" className="w-full h-full" />
            ),
          },
          {
            id: "companions",
            label: "Companions",
            icon: (
              <Icon name="users" className="w-full h-full" />
            ),
            count: companionsCount,
          },
          {
            id: "emergency",
            label: "Emergency",
            icon: (
              <Icon name="emergency" className="w-full h-full" />
            ),
          },
          {
            id: "local-norms",
            label: "Local norms",
            icon: (
              <Icon name="globe" className="w-full h-full" />
            ),
          },
        ],
      },
    ],
    [
      activitiesCount,
      transportationCount,
      lodgingCount,
      savedLinksCount,
      customItemsCount,
      unscheduledCount,
      totalPhotosCount,
      journalCount,
      companionsCount,
    ]
  );
}
