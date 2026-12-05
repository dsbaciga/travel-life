import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import userService, {
  type LinkIngestSettingsResponse,
} from "../services/user.service";
import { useConfirmDialog } from "../hooks/useConfirmDialog";
import SettingsPanel from "./settings/SettingsPanel";
import Notice from "./ui/Notice";

/**
 * Settings card for saved-link email ingest.
 *
 * Forwarding a link to the ingest mailbox creates a saved link in the inbox.
 * A message is only accepted if its From address is recognised — the account's
 * own email, or one of the extra addresses managed here.
 *
 * The mailbox itself is server-level config (IMAP_USER) and is shown read-only.
 */
export default function LinkIngestSettings() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();

  const [settings, setSettings] = useState<LinkIngestSettingsResponse | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newSender, setNewSender] = useState("");

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const data = await userService.getLinkIngestSettings();
        if (active) setSettings(data);
      } catch {
        if (active) toast.error("Couldn't load link ingest settings. Try again.");
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, []);

  const persist = async (senders: string[]) => {
    setSaving(true);
    try {
      const updated = await userService.updateLinkIngestSettings(senders);
      setSettings(updated);
      return true;
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn't save trusted senders. Try again."
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async () => {
    if (!settings) return;

    const address = newSender.trim().toLowerCase();
    if (!address) return;

    if (address === settings.accountEmail.toLowerCase()) {
      toast.error("Your account email is always trusted, so there's no need to add it.");
      return;
    }
    if (settings.linkIngestSenders.includes(address)) {
      toast.error("That address is already trusted");
      return;
    }

    const ok = await persist([...settings.linkIngestSenders, address]);
    if (ok) {
      setNewSender("");
      toast.success("Trusted sender added");
    }
  };

  const handleRemove = async (address: string) => {
    if (!settings) return;

    const confirmed = await confirm({
      title: "Remove trusted sender",
      message: `Links forwarded from ${address} are no longer accepted.`,
      confirmLabel: "Remove sender",
      variant: "danger",
    });
    if (!confirmed) return;

    const ok = await persist(
      settings.linkIngestSenders.filter((entry) => entry !== address)
    );
    if (ok) toast.success("Trusted sender removed");
  };

  const title = "Link ingest";
  const description =
    "Forward a link to the ingest mailbox and it appears in your saved-links inbox.";

  if (loading) {
    return (
      <SettingsPanel title={title} description={description}>
        <p className="text-sm text-slate dark:text-dusk-400">Loading…</p>
      </SettingsPanel>
    );
  }

  if (!settings) return null;

  return (
    <SettingsPanel
      title={title}
      description={description}
      status={
        settings.ingestEnabled
          ? { label: "Connected", tone: "on" }
          : { label: "Not set up", tone: "off" }
      }
    >
      {!settings.ingestEnabled ? (
        <Notice tone="warning" className="mb-4">
          <p>
            Email ingest is not configured on the server. Set{" "}
            <code className="font-mono text-xs">IMAP_USER</code> and{" "}
            <code className="font-mono text-xs">IMAP_PASSWORD</code> to enable it.
          </p>
        </Notice>
      ) : (
        <div className="mb-4 rounded-xl border border-gray-200 bg-cream p-3 dark:border-dusk-700 dark:bg-navy-900">
          <p className="eyebrow text-slate dark:text-dusk-400">
            Forward links to
          </p>
          <p className="font-mono text-xs text-charcoal dark:text-white mt-1 break-all">
            {settings.ingestMailbox}
          </p>
        </div>
      )}

      <div>
        <label className="label" htmlFor="link-ingest-sender">
          Trusted senders
        </label>
        <p className="text-xs text-slate dark:text-dusk-400 mb-2">
          Mail is only accepted from these addresses. Your account address (
          <span className="font-mono break-all">{settings.accountEmail}</span>) is always
          trusted.
        </p>

        {settings.linkIngestSenders.length > 0 && (
          <ul className="space-y-2 mb-3">
            {settings.linkIngestSenders.map((address) => (
              <li
                key={address}
                className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-1 dark:border-dusk-700"
              >
                <span className="font-mono text-xs text-charcoal dark:text-warm-gray break-all">
                  {address}
                </span>
                <button
                  type="button"
                  className="btn-link-danger-sm flex-shrink-0"
                  onClick={() => handleRemove(address)}
                  disabled={saving}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-2">
          <input
            type="email"
            className="input flex-1"
            id="link-ingest-sender"
            placeholder="work-address@example.com"
            value={newSender}
            onChange={(e) => setNewSender(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (!saving) handleAdd();
              }
            }}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleAdd}
            disabled={saving || !newSender.trim()}
          >
            Add
          </button>
        </div>
      </div>

      <p className="mt-4 text-xs text-slate dark:text-dusk-400">
        A From address can be forged, so treat the mailbox address itself as the
        real secret and avoid sharing it.
      </p>

      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
