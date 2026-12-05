import { useState } from 'react';
import Icon from './ui/Icon';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import loyaltyProgramService, { LOYALTY_PROGRAMS_QUERY_KEY } from '../services/loyaltyProgram.service';
import {
  LOYALTY_PROGRAM_TYPES,
  LOYALTY_PROGRAM_TYPE_LABELS,
  getLoyaltyProgramTypeIcon,
  maskMembershipNumber,
} from '../types/loyaltyProgram';
import type {
  LoyaltyProgram,
  LoyaltyProgramType,
  CreateLoyaltyProgramInput,
} from '../types/loyaltyProgram';
import { useFormReset } from '../hooks/useFormReset';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import Modal from './Modal';
import EmptyState from './EmptyState';
import LoadingSpinner from './LoadingSpinner';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

interface ProgramFormData {
  name: string;
  type: LoyaltyProgramType;
  providerName: string;
  providerCode: string;
  alliance: string;
  /** Comma-separated in the form, stored as a list */
  aliases: string;
  membershipNumber: string;
  tier: string;
  pointsBalance: string;
  notes: string;
}

const initialFormState: ProgramFormData = {
  name: '',
  type: 'AIRLINE',
  providerName: '',
  providerCode: '',
  alliance: '',
  aliases: '',
  membershipNumber: '',
  tier: '',
  pointsBalance: '',
  notes: '',
};

const labelClass = 'label';

function parseAliases(raw: string): string[] {
  return raw
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);
}

export default function LoyaltyProgramManager() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<ProgramFormData>(initialFormState);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<number>>(new Set());

  const { data: programs = [], isLoading, isError } = useQuery<LoyaltyProgram[]>({
    queryKey: LOYALTY_PROGRAMS_QUERY_KEY,
    queryFn: () => loyaltyProgramService.getAll(),
  });

  const { resetForm, openCreateForm, openEditForm } = useFormReset({
    initialState: initialFormState,
    setFormData,
    setEditingId,
    setShowForm,
  });

  const { isSubmitting, run } = useSubmitLock();

  const refresh = () => queryClient.invalidateQueries({ queryKey: LOYALTY_PROGRAMS_QUERY_KEY });

  const parsedPoints = formData.pointsBalance.trim() === '' ? null : Number(formData.pointsBalance);
  const pointsInvalid =
    parsedPoints !== null && (!Number.isInteger(parsedPoints) || parsedPoints < 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pointsInvalid) {
      toast.error('Points balance must be a whole number, 0 or more');
      return;
    }
    return run(() => save());
  };

  const save = async () => {
    const input: CreateLoyaltyProgramInput = {
      name: formData.name.trim(),
      type: formData.type,
      providerName: formData.providerName.trim(),
      providerCode: formData.providerCode.trim() || null,
      alliance: formData.alliance.trim() || null,
      aliases: parseAliases(formData.aliases),
      membershipNumber: formData.membershipNumber.trim(),
      tier: formData.tier.trim() || null,
      pointsBalance: parsedPoints,
      notes: formData.notes.trim() || null,
    };

    try {
      if (editingId) {
        await loyaltyProgramService.update(editingId, input);
        toast.success('Loyalty program updated');
      } else {
        await loyaltyProgramService.create(input);
        toast.success('Loyalty program added');
      }
      resetForm();
      await refresh();
    } catch {
      toast.error(editingId ? "Couldn't update loyalty program. Try again." : "Couldn't add loyalty program. Try again.");
    }
  };

  const handleDelete = async (program: LoyaltyProgram) => {
    const confirmed = await confirm({
      title: 'Delete loyalty program',
      message: `"${program.name}" is deleted. Bookings that used it keep working but lose the link. You can't undo this.`,
      confirmLabel: 'Delete program',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      await loyaltyProgramService.delete(program.id);
      toast.success('Loyalty program deleted');
      await refresh();
    } catch {
      toast.error("Couldn't delete loyalty program. Try again.");
    }
  };

  const startEdit = (program: LoyaltyProgram) => {
    openEditForm(program.id, {
      name: program.name,
      type: program.type,
      providerName: program.providerName,
      providerCode: program.providerCode ?? '',
      alliance: program.alliance ?? '',
      aliases: program.aliases.join(', '),
      membershipNumber: program.membershipNumber,
      tier: program.tier ?? '',
      pointsBalance: program.pointsBalance === null ? '' : String(program.pointsBalance),
      notes: program.notes ?? '',
    });
  };

  const toggleReveal = (id: number) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (isLoading) {
    return (
      <SettingsPanel title="Loyalty programs">
        <LoadingSpinner label="Loading loyalty programs…" className="py-6" />
      </SettingsPanel>
    );
  }

  if (isError) {
    return (
      <SettingsPanel title="Loyalty programs">
        <Notice tone="error">Couldn't load loyalty programs. Try again.</Notice>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title="Loyalty programs"
      actions={
        programs.length > 0 ? (
          <button
            type="button"
            onClick={openCreateForm}
            className="btn btn-primary whitespace-nowrap btn-sm"
          >
            <Icon name="add" size={16} />
            <span className="sm:hidden">Add</span>
            <span className="hidden sm:inline">Add program</span>
          </button>
        ) : undefined
      }
    >
      <Notice title="Privacy note" className="mb-4">
        <p>
          Membership numbers are private to your account. They are never shown to people you share a
          trip with and never appear on public share pages. Flights, trains and stays offer to use a
          matching program when you add them.
        </p>
      </Notice>

      <Modal
        isOpen={showForm}
        onClose={resetForm}
        title={editingId ? 'Edit loyalty program' : 'Add loyalty program'}
        icon={getLoyaltyProgramTypeIcon(formData.type)}
        maxWidth="lg"
        formId="loyalty-program-form"
        focusFirstInput
        animate
        footer={
          <>
            <button type="button" onClick={resetForm} className="btn btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              form="loyalty-program-form"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving…' : `${editingId ? 'Update' : 'Add'} program`}
            </button>
          </>
        }
      >
        <form id="loyalty-program-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lp-type" className={labelClass}>
                Type *
              </label>
              <select
                id="lp-type"
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as LoyaltyProgramType })}
                className="input"
                required
              >
                {LOYALTY_PROGRAM_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {LOYALTY_PROGRAM_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lp-name" className={labelClass}>
                Program name *
              </label>
              <input
                type="text"
                id="lp-name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="input"
                placeholder="e.g., SkyMiles"
                maxLength={255}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lp-provider" className={labelClass}>
                Airline, hotel or brand *
              </label>
              <input
                type="text"
                id="lp-provider"
                value={formData.providerName}
                onChange={(e) => setFormData({ ...formData, providerName: e.target.value })}
                className="input"
                placeholder="e.g., Delta Air Lines"
                maxLength={255}
                required
              />
              <p className="mt-1 text-xs text-slate dark:text-dusk-400">
                Matched against the carrier or hotel name on your bookings.
              </p>
            </div>
            <div>
              <label htmlFor="lp-code" className={labelClass}>
                IATA code
              </label>
              <input
                type="text"
                id="lp-code"
                value={formData.providerCode}
                onChange={(e) => setFormData({ ...formData, providerCode: e.target.value.toUpperCase() })}
                className="input"
                placeholder="e.g., DL"
                maxLength={10}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lp-alliance" className={labelClass}>
                Alliance
              </label>
              <input
                type="text"
                id="lp-alliance"
                value={formData.alliance}
                onChange={(e) => setFormData({ ...formData, alliance: e.target.value })}
                className="input"
                placeholder="e.g., SkyTeam"
                maxLength={100}
              />
            </div>
            <div>
              <label htmlFor="lp-aliases" className={labelClass}>
                Other names
              </label>
              <input
                type="text"
                id="lp-aliases"
                value={formData.aliases}
                onChange={(e) => setFormData({ ...formData, aliases: e.target.value })}
                className="input"
                placeholder="Comma-separated, e.g., Delta, DL"
              />
            </div>
          </div>

          <div>
            <label htmlFor="lp-number" className={labelClass}>
              Membership number *
            </label>
            <input
              type="text"
              id="lp-number"
              value={formData.membershipNumber}
              onChange={(e) => setFormData({ ...formData, membershipNumber: e.target.value })}
              className="input"
              maxLength={100}
              autoComplete="off"
              required
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lp-tier" className={labelClass}>
                Status tier
              </label>
              <input
                type="text"
                id="lp-tier"
                value={formData.tier}
                onChange={(e) => setFormData({ ...formData, tier: e.target.value })}
                className="input"
                placeholder="e.g., Gold"
                maxLength={100}
              />
            </div>
            <div>
              <label htmlFor="lp-points" className={labelClass}>
                Points balance
              </label>
              <input
                type="number"
                id="lp-points"
                value={formData.pointsBalance}
                onChange={(e) => setFormData({ ...formData, pointsBalance: e.target.value })}
                className="input"
                min={0}
                step={1}
                placeholder="Update it by hand when you check"
              />
            </div>
          </div>

          <div>
            <label htmlFor="lp-notes" className={labelClass}>
              Notes
            </label>
            <textarea
              id="lp-notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="input"
              rows={3}
              maxLength={1000}
            />
          </div>
        </form>
      </Modal>

      {programs.length === 0 ? (
        <EmptyState
          icon="ticket"
          message="No loyalty programs yet"
          subMessage="Add your frequent-flyer and hotel membership numbers to have them offered when you add a flight or stay."
          actionLabel="Add program"
          onAction={openCreateForm}
        />
      ) : (
        <ul className="divide-y divide-gray-200 dark:divide-dusk-700">
          {programs.map((program) => {
            const revealed = revealedIds.has(program.id);
            return (
              <li key={program.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Icon name={getLoyaltyProgramTypeIcon(program.type)} size={16} />
                      <h4 className="min-w-0 break-words font-display text-base font-semibold text-charcoal dark:text-white">
                        {program.providerName} - {program.name}
                      </h4>
                      {program.tier && (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
                          {program.tier}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 text-sm text-charcoal dark:text-warm-gray">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">Number:</span>
                        <span className="break-all font-mono tabular-nums">
                          {revealed ? program.membershipNumber : maskMembershipNumber(program.membershipNumber)}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleReveal(program.id)}
                          className="focus-ring rounded text-xs font-semibold text-primary-700 hover:underline dark:text-teal-300"
                          aria-label={`${revealed ? 'Hide' : 'Show'} membership number for ${program.name}`}
                        >
                          {revealed ? 'Hide' : 'Show'}
                        </button>
                      </p>
                      {program.pointsBalance !== null && (
                        <p>
                          <span className="font-medium">Points:</span>{' '}
                          <span className="tabular-nums">{program.pointsBalance.toLocaleString()}</span>
                        </p>
                      )}
                      {program.alliance && (
                        <p>
                          <span className="font-medium">Alliance:</span> {program.alliance}
                        </p>
                      )}
                      {program.notes && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate dark:text-dusk-400">{program.notes}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(program)}
                      className="btn-link-sm"
                      aria-label={`Edit ${program.name}`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(program)}
                      className="btn-link-danger-sm"
                      aria-label={`Delete ${program.name}`}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
