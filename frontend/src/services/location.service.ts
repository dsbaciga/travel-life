import axios from '../lib/axios';
import { fetchAllPages } from '../lib/fetchAllPages';
import type { Location, LocationCategory, CreateLocationInput, UpdateLocationInput } from '../types/location';

function fetchAllVisitedPages(scope?: 'all'): Promise<Location[]> {
  return fetchAllPages<Location>(async (page) => {
    const response = await axios.get('/locations/visited', {
      params: { page, limit: 500, ...(scope ? { scope } : {}) },
    });
    // Backend returns { locations, total, page, limit, totalPages }; tolerate a bare array.
    const data = response.data;
    if (Array.isArray(data)) return { items: data, totalPages: 1 };
    return { items: data.locations, totalPages: data.totalPages };
  });
}

class LocationService {
  async createLocation(data: CreateLocationInput): Promise<Location> {
    const response = await axios.post('/locations', data);
    return response.data;
  }

  async getLocationsByTrip(tripId: number): Promise<Location[]> {
    const response = await axios.get(`/locations/trip/${tripId}`);
    return response.data;
  }

  /** Mappable places from completed trips, across all pages. */
  async getAllVisitedLocations(): Promise<Location[]> {
    return fetchAllVisitedPages();
  }

  /** Mappable places from every trip except cancelled ones, planned or not, across all pages. */
  async getAllTripLocations(): Promise<Location[]> {
    return fetchAllVisitedPages('all');
  }

  async getFavoriteLocations(): Promise<Location[]> {
    const response = await axios.get<Location[]>('/locations/favorites');
    return response.data;
  }

  async getLocationById(id: number): Promise<Location> {
    const response = await axios.get(`/locations/${id}`);
    return response.data;
  }

  async updateLocation(id: number, data: UpdateLocationInput): Promise<Location> {
    const response = await axios.put(`/locations/${id}`, data);
    return response.data;
  }

  async deleteLocation(id: number): Promise<void> {
    await axios.delete(`/locations/${id}`);
  }

  // Categories
  async getCategories(): Promise<LocationCategory[]> {
    const response = await axios.get('/locations/categories/list');
    return response.data;
  }

  async createCategory(data: { name: string; icon?: string; color?: string }): Promise<LocationCategory> {
    const response = await axios.post('/locations/categories', data);
    return response.data;
  }

  async bulkDeleteLocations(tripId: number, ids: number[]): Promise<{ success: boolean; deletedCount: number }> {
    const response = await axios.delete(`/locations/trip/${tripId}/bulk`, { data: { ids } });
    return response.data;
  }

  async bulkUpdateLocations(
    tripId: number,
    ids: number[],
    updates: { categoryId?: number; notes?: string }
  ): Promise<{ success: boolean; updatedCount: number }> {
    const response = await axios.patch(`/locations/trip/${tripId}/bulk`, { ids, updates });
    return response.data;
  }
}

export default new LocationService();
