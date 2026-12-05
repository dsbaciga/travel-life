import { useEffect, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import pushService, { urlBase64ToUint8Array } from '../services/push.service';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function getApiErrorMessage(err: unknown): string | undefined {
  if (err && typeof err === 'object' && 'response' in err) {
    const response = (err as { response?: { data?: { message?: string } } }).response;
    return response?.data?.message;
  }
  return undefined;
}

/**
 * Settings card for enabling/disabling Web Push notifications.
 * Handles unsupported browsers, denied permission, and servers where
 * VAPID keys are not configured.
 */
export default function PushNotificationSettings() {
  const supported = isPushSupported();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [serverConfigured, setServerConfigured] = useState(false);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>(
    supported ? Notification.permission : 'default'
  );
  const [subscribed, setSubscribed] = useState(false);

  const refreshSubscriptionState = useCallback(async () => {
    if (!supported) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      setSubscribed(Boolean(subscription));
    } catch {
      setSubscribed(false);
    }
  }, [supported]);

  useEffect(() => {
    const load = async () => {
      try {
        if (supported) {
          const keyInfo = await pushService.getPublicKey();
          setServerConfigured(keyInfo.configured);
          setPublicKey(keyInfo.publicKey);
          await refreshSubscriptionState();
        }
      } catch (err) {
        console.error('Failed to load push notification settings:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [supported, refreshSubscriptionState]);

  const handleEnable = async () => {
    if (!publicKey) return;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') {
        toast.error('Notification permission was not granted');
        return;
      }

      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        toast.error(
          'Service worker is not registered. Push notifications only work in the installed/production app.'
        );
        return;
      }

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      await pushService.subscribe(subscription.toJSON());
      setSubscribed(true);
      toast.success('Push notifications enabled');
    } catch (err) {
      console.error('Failed to enable push notifications:', err);
      toast.error(getApiErrorMessage(err) || "Couldn't enable push notifications. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await pushService.unsubscribe(endpoint);
      }
      setSubscribed(false);
      toast.success('Push notifications disabled');
    } catch (err) {
      console.error('Failed to disable push notifications:', err);
      toast.error(getApiErrorMessage(err) || "Couldn't disable push notifications. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    setBusy(true);
    try {
      await pushService.sendTest();
      toast.success('Test notification sent');
    } catch (err) {
      console.error('Failed to send test notification:', err);
      toast.error(getApiErrorMessage(err) || "Couldn't send test notification. Try again.");
    } finally {
      setBusy(false);
    }
  };

  let content: React.ReactNode;
  let status: { label: string; tone: 'on' | 'off' | 'warning' } | undefined;
  if (!supported) {
    content = (
      <Notice tone="info">
        Push notifications are not supported in this browser.
      </Notice>
    );
  } else if (loading) {
    content = (
      <p className="text-sm text-slate dark:text-dusk-400">Loading…</p>
    );
  } else if (!serverConfigured) {
    status = { label: 'Not set up', tone: 'off' };
    content = (
      <Notice tone="warning">
        Push notifications are not configured on this server. Set the{' '}
        <code className="font-mono text-xs">VAPID_PUBLIC_KEY</code>,{' '}
        <code className="font-mono text-xs">VAPID_PRIVATE_KEY</code>, and{' '}
        <code className="font-mono text-xs">VAPID_SUBJECT</code> environment variables on
        the backend to enable them.
      </Notice>
    );
  } else if (permission === 'denied') {
    status = { label: 'Blocked', tone: 'warning' };
    content = (
      <Notice tone="warning">
        Notifications are blocked for this site. Allow notifications in your
        browser settings, then reload this page.
      </Notice>
    );
  } else {
    status = subscribed ? { label: 'On', tone: 'on' } : { label: 'Off', tone: 'off' };
    content = (
      <div className="space-y-4">
        <p className="text-sm text-charcoal dark:text-warm-gray">
          {subscribed
            ? 'Push notifications are enabled on this device.'
            : 'Push notifications are disabled on this device.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {subscribed ? (
            <>
              <button
                type="button"
                onClick={handleSendTest}
                disabled={busy}
                className="btn-ghost-sm"
              >
                Send test notification
              </button>
              <button
                type="button"
                onClick={handleDisable}
                disabled={busy}
                className="btn-link-danger-sm"
              >
                Disable
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleEnable}
              disabled={busy}
              className="btn btn-primary btn-sm"
            >
              Enable push notifications
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <SettingsPanel
      title="Push notifications"
      description="Get notified on this device about upcoming trips and tracked flight status changes, even when the app is closed."
      status={status}
    >
      {content}
    </SettingsPanel>
  );
}
