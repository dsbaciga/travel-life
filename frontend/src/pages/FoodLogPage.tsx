import { useEffect, useState } from "react";
import { LIBRARY_BACK_LINK } from "../components/LibraryBackLink";
import { Link } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { queryKeys } from "../lib/queryKeys";
import foodLogService from "../services/foodLog.service";
import { FOOD_RATINGS } from "../types/foodLog";
import { ratingStars } from "../utils/foodLog";
import { tripLinks } from "../utils/tripLinks";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";
import FoodLogPhotoStrip from "../components/FoodLogPhotoStrip";
import { ListItemSkeleton } from "../components/SkeletonLoader";
import MarkdownRenderer from "../components/MarkdownRenderer";
import Icon from "../components/ui/Icon";
import { StarRatingDisplay } from "../components/ui/StarRating";

const SEARCH_DEBOUNCE_MS = 300;

/** Best meals across all trips: filter by minimum rating, order-again and text. */
export default function FoodLogPage() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [minRating, setMinRating] = useState(0);
  const [orderAgainOnly, setOrderAgainOnly] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQ(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  const { data: entries = [], isLoading } = useQuery({
    queryKey: queryKeys.foodLog.search({ q, minRating, orderAgainOnly }),
    queryFn: () =>
      foodLogService.search({
        q,
        minRating: minRating || undefined,
        orderAgain: orderAgainOnly ? true : undefined,
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="min-h-screen bg-cream dark:bg-navy-900">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <PageHeader
          title="Best meals"
          subtitle="Every dish you have rated across your trips"
          backLink={LIBRARY_BACK_LINK}
          size="compact"
        />

        <div className="panel-tight mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="relative flex-1">
            <label className="sr-only" htmlFor="food-search">Search</label>
            <Icon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate/60 dark:text-warm-gray/60"
            />
            <input
              id="food-search"
              className="input pl-10"
              placeholder="Dish, restaurant or note"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate dark:text-dusk-400" htmlFor="food-min-rating">
                Minimum rating
              </label>
              <select
                id="food-min-rating"
                className="input w-auto cursor-pointer"
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
              >
                <option value={0}>Any</option>
                {FOOD_RATINGS.map((r) => (
                  <option key={r} value={r}>{r}+ {ratingStars(r)}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              aria-pressed={orderAgainOnly}
              onClick={() => setOrderAgainOnly((prev) => !prev)}
              className={`chip ${orderAgainOnly ? "chip-active" : ""}`}
            >
              Order again only
            </button>
          </div>
        </div>

        {isLoading ? (
          <ListItemSkeleton />
        ) : entries.length === 0 ? (
          <EmptyState
            icon="foodLog"
            message="No meals yet"
            subMessage="Log a meal on one of your trips and it shows up here."
          />
        ) : (
          <ul className="space-y-2">
            {entries.map((entry) => (
              <li key={entry.id} className="panel-tight">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="font-display text-base font-semibold text-charcoal dark:text-white">
                    {entry.dish}
                  </p>
                  <StarRatingDisplay value={entry.rating} />
                  {entry.orderAgain && (
                    <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700 dark:bg-gold/15 dark:text-gold">
                      Order again
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-charcoal dark:text-warm-gray">
                  <span className="place-name">{entry.restaurantName}</span> ·{" "}
                  <Link
                    to={tripLinks.itemUrl(entry.trip.id, { type: 'food', id: entry.id })}
                    className="focus-ring rounded text-primary-700 dark:text-gold hover:underline"
                  >
                    {entry.trip.title}
                  </Link>
                </p>
                {entry.notes && (
                  <MarkdownRenderer
                    content={entry.notes}
                    compact
                    className="mt-1 text-slate dark:text-dusk-400"
                  />
                )}
                <FoodLogPhotoStrip photos={entry.photos} label={entry.dish} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
