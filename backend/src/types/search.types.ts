import { z } from 'zod';

export const SEARCH_TYPES = [
    'all',
    'trip',
    'location',
    'photo',
    'journal',
    'trip-series',
    'activity',
    'transportation',
    'lodging',
    'custom',
    'food',
    'expense',
] as const;

export const globalSearchQuerySchema = z.object({
    q: z.string().min(1),
    type: z.enum(SEARCH_TYPES).default('all'),
    limit: z.string().optional().default('20'),
});

export type GlobalSearchQuery = z.infer<typeof globalSearchQuerySchema>;

export interface SearchResult {
    id: number;
    type:
        | 'trip'
        | 'location'
        | 'photo'
        | 'journal'
        | 'trip-series'
        | 'activity'
        | 'transportation'
        | 'lodging'
        | 'custom'
        | 'food'
        | 'expense';
    /** Set for everything that lives inside a trip. */
    tripId?: number;
    tripTitle?: string;
    title: string;
    subtitle?: string;
    url: string;
    thumbnail?: string;
    date?: string;
}

export interface GlobalSearchResponse {
    results: SearchResult[];
    total: number;
}

