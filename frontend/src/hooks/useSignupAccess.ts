import { useEffect, useState } from 'react';
import authService from '../services/auth.service';
import type { OidcConfig } from '../types/auth';

export interface SignupAccess {
  /** False until the server has answered (or when it could not be asked). */
  known: boolean;
  /** Someone with no account can create one with a password. */
  canRegister: boolean;
  /** Someone with no account can get one by signing in with SSO. */
  canSignUpWithSso: boolean;
  /** Nobody can sign themselves up: an existing user has to invite them to the server. */
  closed: boolean;
  /** Passwords are off; signing in is SSO only. */
  ssoOnly: boolean;
}

/** What the server's public sign-in config says about how a new person gets an account. */
export function signupAccessFrom(config: OidcConfig | null): SignupAccess {
  if (!config) return { known: false, canRegister: true, canSignUpWithSso: false, closed: false, ssoOnly: false };
  const ssoOnly = config.enabled && config.passwordLoginDisabled;
  const canSignUpWithSso = config.enabled && config.autoProvision === true;
  const canRegister = !ssoOnly && config.registrationDisabled !== true;
  return { known: true, canRegister, canSignUpWithSso, closed: !canRegister && !canSignUpWithSso, ssoOnly };
}

/** Reads the same public config as the login page; an unreachable server leaves everything open. */
export function useSignupAccess(enabled = true): SignupAccess {
  const [config, setConfig] = useState<OidcConfig | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    authService
      .getOidcConfig()
      .then((data) => {
        if (!cancelled) setConfig(data);
      })
      .catch(() => {
        if (!cancelled) setConfig(null);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return signupAccessFrom(config);
}
