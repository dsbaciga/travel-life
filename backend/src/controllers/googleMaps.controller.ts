import { Request, Response } from 'express';
import { asyncHandler } from '../http/asyncHandler';
import { requireUserId as requireAuth } from '../auth/controllerHelpers';
import { AppError } from '../errors/errors';
import { parseAcceptLanguage } from '../http/acceptLanguage';
import userService from '../services/user.service';
import googleMapTilesService from '../services/googleMapTiles.service';
import geocodingService from '../services/geocoding.service';
import googleMapsImportService from '../services/googleMapsImport.service';
import {
  GOOGLE_MAP_TYPES,
  commitTakeoutSchema,
  resolveGoogleUrlSchema,
  testGoogleMapsSettingsSchema,
  updateGoogleMapsSettingsSchema,
  type GoogleMapType,
} from '../types/googleMaps.types';

/** The browser's Accept-Language, validated, so results come back in the user's language. */
const languageOf = (req: Request) => parseAcceptLanguage(req.headers['accept-language']);

export const googleMapsController = {
  getSettings: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const settings = await userService.getGoogleMapsSettings(userId);
    res.json({ status: 'success', data: settings });
  }),

  updateSettings: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const data = updateGoogleMapsSettingsSchema.parse(req.body);
    const settings = await userService.updateGoogleMapsSettings(userId, data);
    if (data.apiKey !== undefined) {
      googleMapTilesService.invalidateUserSessions(userId);
    }
    res.json({ status: 'success', data: settings });
  }),

  clearKey: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const settings = await userService.clearGoogleMapsKey(userId);
    googleMapTilesService.invalidateUserSessions(userId);
    res.json({ status: 'success', data: settings });
  }),

  testConnection: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const parsed = testGoogleMapsSettingsSchema.parse(req.body ?? {});
    const result = await googleMapTilesService.testApiKey(userId, parsed.apiKey);
    res.json({ status: 'success', data: result });
  }),

  getTile: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const rawMapType = String(req.params.mapType || 'roadmap');
    if (!GOOGLE_MAP_TYPES.includes(rawMapType as GoogleMapType)) {
      throw new AppError('Invalid map type.', 400);
    }
    const theme = req.params.theme === 'dark' ? 'dark' : 'light';
    const z = Number.parseInt(String(req.params.z), 10);
    const x = Number.parseInt(String(req.params.x), 10);
    const y = Number.parseInt(String(req.params.y), 10);

    const { data, contentType } = await googleMapTilesService.getTile(
      userId,
      rawMapType as GoogleMapType,
      theme,
      z,
      x,
      y
    );

    res.setHeader('Content-Type', contentType);
    // Private image served with the sign-in cookie: same-site (not helmet's cross-origin) keeps
    // other sites from embedding it, while localhost:3000/5173 -> :5000 still loads.
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(data);
  }),

  searchPlaces: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 5;
    const biasLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : undefined;
    const biasLng = typeof req.query.lng === 'string' ? Number(req.query.lng) : undefined;

    const result = await geocodingService.searchPlaces(userId, q, {
      limit: Number.isFinite(limit) ? limit : 5,
      biasLat: biasLat !== undefined && Number.isFinite(biasLat) ? biasLat : undefined,
      biasLng: biasLng !== undefined && Number.isFinite(biasLng) ? biasLng : undefined,
      language: languageOf(req),
    });
    res.json({ status: 'success', data: result });
  }),

  reverseGeocode: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon ?? req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new AppError('Valid lat and lon coordinates are required.', 400);
    }
    const result = await geocodingService.reverseGeocode(userId, lat, lon, {
      language: languageOf(req),
    });
    res.json({ status: 'success', data: result });
  }),

  resolveGoogleUrl: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const { url, tripId } = resolveGoogleUrlSchema.parse(req.body);
    const place = await geocodingService.resolveGoogleMapsUrl(userId, url, { language: languageOf(req) });
    if (tripId === undefined) {
      res.json({ status: 'success', data: place });
      return;
    }
    const duplicateOf = await googleMapsImportService.findDuplicateOnTrip(userId, tripId, {
      name: place.name,
      googlePlaceId: place.googlePlaceId,
      latitude: place.latitude,
      longitude: place.longitude,
      address: place.displayName,
    });
    res.json({ status: 'success', data: { ...place, duplicateOf } });
  }),

  previewTakeout: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const tripId = Number.parseInt(String(req.body?.tripId ?? req.query?.tripId ?? ''), 10);
    if (!Number.isInteger(tripId) || tripId <= 0) {
      throw new AppError('A valid tripId is required.', 400);
    }
    const file = req.file;
    if (!file || !file.buffer) {
      throw new AppError('Upload a Google Takeout JSON or CSV file.', 400);
    }
    const content = file.buffer.toString('utf8');
    const preview = await googleMapsImportService.previewTakeoutImport(
      userId,
      tripId,
      content,
      file.originalname || 'takeout.json'
    );
    res.json({ status: 'success', data: preview });
  }),

  commitTakeout: asyncHandler(async (req: Request, res: Response) => {
    const userId = requireAuth(req);
    const parsed = commitTakeoutSchema.parse(req.body);
    const result = await googleMapsImportService.commitTakeoutImport(
      userId,
      parsed.tripId,
      parsed.places,
      { resolveMissingCoordinates: parsed.resolveMissingCoordinates, language: languageOf(req) }
    );
    res.status(201).json({ status: 'success', data: result });
  }),
};

export default googleMapsController;
