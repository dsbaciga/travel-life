import type { UserPreferences } from '@prisma/client';
import type { AuthResponse } from '../types/auth.types';

interface AuthUserRow {
  id: number;
  username: string;
  email: string;
  avatarUrl: string | null;
  timezone: string | null;
}

/**
 * The `user` object returned by every sign-in path (password, refresh, SSO), so the client sees the
 * same settings however it signed in.
 */
export function buildAuthUser(user: AuthUserRow, prefs: UserPreferences): AuthResponse['user'] {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    avatarUrl: user.avatarUrl,
    timezone: user.timezone,
    measurementSystem: prefs.measurementSystem,
    useCustomMapStyle: prefs.useCustomMapStyle,
    mapProvider: prefs.mapProvider,
    googleMapType: prefs.googleMapType,
    geocodingProvider: prefs.geocodingProvider,
    routingProvider: prefs.routingProvider,
    baseCurrency: prefs.baseCurrency,
    showBudget: prefs.showBudget,
  };
}
