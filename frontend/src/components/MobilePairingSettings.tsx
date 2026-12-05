import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import mobilePairingService from '../services/mobilePairing.service';
import { resolvePairingServerUrl } from '../utils/pairingServerUrl';
import { getApiErrorMessage } from '../lib/errors';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

interface ActivePairing {
  qrDataUrl: string;
  serverUrl: string;
  expiresAtMs: number;
}

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function MobilePairingSettings() {
  const [pairing, setPairing] = useState<ActivePairing | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => stopTimer, [stopTimer]);

  const handleHide = useCallback(() => {
    stopTimer();
    setPairing(null);
  }, [stopTimer]);

  const handleGenerate = async () => {
    setIsWorking(true);
    setError(null);
    try {
      const token = await mobilePairingService.createPairingToken();
      const serverUrl = resolvePairingServerUrl(token.serverUrl, window.location.origin);
      const qrDataUrl = await QRCode.toDataURL(
        JSON.stringify({ serverUrl, pairingToken: token.pairingToken }),
        { errorCorrectionLevel: 'M', margin: 2, width: 280 }
      );
      const expiresAtMs = new Date(token.expiresAt).getTime();
      setPairing({ qrDataUrl, serverUrl, expiresAtMs });
      setRemainingMs(expiresAtMs - Date.now());

      stopTimer();
      timerRef.current = setInterval(() => {
        const left = expiresAtMs - Date.now();
        if (left <= 0) {
          // An expired code is worthless; take it off screen rather than
          // leave a QR that will fail when scanned.
          handleHide();
        } else {
          setRemainingMs(left);
        }
      }, 1000);
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, "Couldn't create a pairing code. Try again."));
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <SettingsPanel
      title="Mobile app"
      description="Sign in to the Travel Life companion app by scanning a code. It sets the server address and your account in one step, with no password to type on your phone."
    >
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}

      {pairing && (
        <div className="mb-4 flex flex-col items-center gap-3">
          <div className="rounded-xl border border-gray-200 bg-white p-3 dark:border-dusk-700">
            <img
              src={pairing.qrDataUrl}
              alt="Pairing QR code for the Travel Life mobile app"
              width={280}
              height={280}
            />
          </div>
          <p className="text-sm text-charcoal dark:text-warm-gray" aria-live="polite">
            Expires in <span className="font-mono">{formatRemaining(remainingMs)}</span> · works once
          </p>
          <p className="text-sm text-slate dark:text-dusk-400 break-all text-center">
            Server: <span className="font-mono text-xs">{pairing.serverUrl}</span>
          </p>
          <Notice tone="warning" className="w-full">
            <p>
              <strong>Treat this code like a password.</strong> Anyone who scans it in the next few
              minutes is signed in as you. Do not share a screenshot of it.
            </p>
          </Notice>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleGenerate}
          disabled={isWorking}
          className="btn btn-primary btn-sm"
        >
          {isWorking ? 'Generating…' : pairing ? 'Generate new code' : 'Pair mobile app'}
        </button>
        {pairing && (
          <button
            type="button"
            onClick={handleHide}
            className="btn-ghost-sm"
          >
            Hide code
          </button>
        )}
      </div>
    </SettingsPanel>
  );
}
