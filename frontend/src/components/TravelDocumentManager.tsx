import { useState, useEffect } from 'react';
import Icon from './ui/Icon';
import travelDocumentService from '../services/travelDocument.service';
import type {
  TravelDocument,
  DocumentType,
  CreateTravelDocumentInput,
  ExpirationStatus,
} from '../types/travelDocument';
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABELS,
  getExpirationStatusLabel,
  getDocumentTypeIcon,
} from '../types/travelDocument';
import toast from 'react-hot-toast';
import { useFormReset } from '../hooks/useFormReset';
import { useSubmitLock } from "../hooks/useSubmitLock";
import { useConfirmDialog } from '../hooks/useConfirmDialog';
import Modal from './Modal';
import EmptyState from './EmptyState';
import LoadingSpinner from './LoadingSpinner';
import SettingsPanel from './settings/SettingsPanel';
import Notice from './ui/Notice';

interface DocumentFormData {
  type: DocumentType;
  issuingCountry: string;
  documentNumber: string;
  issueDate: string;
  expiryDate: string;
  name: string;
  notes: string;
  isPrimary: boolean;
  alertDaysBefore: number;
  /** Edit-only: explicitly erase the stored document number */
  clearDocumentNumber: boolean;
}

const initialFormState: DocumentFormData = {
  type: 'PASSPORT',
  issuingCountry: '',
  documentNumber: '',
  issueDate: '',
  expiryDate: '',
  name: '',
  notes: '',
  isPrimary: false,
  alertDaysBefore: 180,
  clearDocumentNumber: false,
};

// Common countries list for quick selection
const COMMON_COUNTRIES = [
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Germany',
  'France',
  'Japan',
  'China',
  'India',
  'Brazil',
  'Mexico',
  'Spain',
  'Italy',
  'South Korea',
  'Netherlands',
];

/** Tinted pill for a document's expiry status. */
function expirationPillClasses(status: ExpirationStatus | undefined): string {
  switch (status) {
    case 'expired':
    case 'critical':
      return 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-200';
    case 'warning':
    case 'caution':
      return 'bg-amber-50 text-amber-800 dark:bg-amber-900/20 dark:text-amber-200';
    case 'valid':
    default:
      return 'bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-200';
  }
}

const CHECKBOX_CLASSES =
  'rounded border-gray-300 text-primary-600 focus:ring-primary-500 dark:border-dusk-600 dark:bg-navy-900 dark:focus:ring-gold/60';

export default function TravelDocumentManager() {
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [documents, setDocuments] = useState<TravelDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState<DocumentFormData>(initialFormState);
  const [editingDocumentId, setEditingDocumentId] = useState<number | null>(null);
  const [showDocumentForm, setShowDocumentForm] = useState(false);

  const { resetForm, openCreateForm, openEditForm } = useFormReset({
    initialState: initialFormState,
    setFormData,
    setEditingId: setEditingDocumentId,
    setShowForm: setShowDocumentForm,
  });

  useEffect(() => {
    loadDocuments();
  }, []);

  const loadDocuments = async () => {
    try {
      const docs = await travelDocumentService.getAll();
      setDocuments(docs);
    } catch {
      toast.error("Couldn't load travel documents. Try again.");
    } finally {
      setLoading(false);
    }
  };

  // A second click while the first submit is still running (the request, then a list
  // reload, happen before the modal closes) would add the same thing twice.
  const { isSubmitting, run } = useSubmitLock();

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    return run(() => performCreate(e));
  };

  const performCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const input: CreateTravelDocumentInput = {
        type: formData.type,
        issuingCountry: formData.issuingCountry,
        name: formData.name,
        documentNumber: formData.documentNumber || undefined,
        issueDate: formData.issueDate || undefined,
        expiryDate: formData.expiryDate || undefined,
        notes: formData.notes || undefined,
        isPrimary: formData.isPrimary,
        alertDaysBefore: formData.alertDaysBefore,
      };

      await travelDocumentService.create(input);
      toast.success('Document added');
      resetForm();
      loadDocuments();
    } catch {
      toast.error("Couldn't add document. Try again.");
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDocumentId) return;

    try {
      await travelDocumentService.update(editingDocumentId, {
        type: formData.type,
        issuingCountry: formData.issuingCountry,
        name: formData.name,
        // Responses mask the stored number, so the field starts empty on edit.
        // Only send it when the user typed a replacement, or explicitly asked to
        // clear it — otherwise omit so the backend leaves the column untouched.
        documentNumber: formData.clearDocumentNumber
          ? null
          : formData.documentNumber
            ? formData.documentNumber
            : undefined,
        issueDate: formData.issueDate || null,
        expiryDate: formData.expiryDate || null,
        notes: formData.notes || null,
        isPrimary: formData.isPrimary,
        alertDaysBefore: formData.alertDaysBefore,
      });
      toast.success('Document updated');
      resetForm();
      loadDocuments();
    } catch {
      toast.error("Couldn't update document. Try again.");
    }
  };

  const handleDelete = async (doc: TravelDocument) => {
    const confirmed = await confirm({
      title: 'Delete document',
      message: `"${doc.name}" is deleted. You can't undo this.`,
      confirmLabel: 'Delete document',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      await travelDocumentService.delete(doc.id);
      toast.success('Document deleted');
      loadDocuments();
    } catch {
      toast.error("Couldn't delete document. Try again.");
    }
  };

  const startEdit = (doc: TravelDocument) => {
    openEditForm(doc.id, {
      type: doc.type,
      issuingCountry: doc.issuingCountry,
      documentNumber: '', // Don't populate masked value
      issueDate: doc.issueDate || '',
      expiryDate: doc.expiryDate || '',
      name: doc.name,
      notes: doc.notes || '',
      isPrimary: doc.isPrimary,
      alertDaysBefore: doc.alertDaysBefore,
      clearDocumentNumber: false,
    });
  };

  // Group documents by type
  const groupedDocuments = documents.reduce((acc, doc) => {
    if (!acc[doc.type]) {
      acc[doc.type] = [];
    }
    acc[doc.type].push(doc);
    return acc;
  }, {} as Record<DocumentType, TravelDocument[]>);

  if (loading) {
    return (
      <SettingsPanel title="Travel documents">
        <LoadingSpinner label="Loading documents…" className="py-6" />
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title="Travel documents"
      actions={
        documents.length > 0 ? (
          <button
            type="button"
            onClick={openCreateForm}
            className="btn btn-primary whitespace-nowrap btn-sm"
          >
            <Icon name="add" size={16} />
            <span className="sm:hidden">Add</span>
            <span className="hidden sm:inline">Add document</span>
          </button>
        ) : undefined
      }
    >
      {/* Privacy notice */}
      <Notice title="Privacy note" className="mb-4">
        <p>
          Document numbers are optional and stored securely. Only the last 4 characters are ever
          displayed in the interface.
        </p>
      </Notice>

      {/* Document Form Modal */}
      <Modal
        isOpen={showDocumentForm}
        onClose={resetForm}
        title={editingDocumentId ? 'Edit document' : 'Add travel document'}
        icon={getDocumentTypeIcon(formData.type)}
        maxWidth="lg"
        formId="document-form"
        focusFirstInput
        animate
        footer={
          <>
            <button type="button" onClick={resetForm} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" form="document-form" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : `${editingDocumentId ? 'Update' : 'Add'} document`}
            </button>
          </>
        }
      >
        <form
          id="document-form"
          onSubmit={editingDocumentId ? handleUpdate : handleCreate}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="doc-type" className="label">
                Document type *
              </label>
              <select
                id="doc-type"
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value as DocumentType })}
                className="input"
                required
              >
                {DOCUMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {DOCUMENT_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="doc-country" className="label">
                Issuing country *
              </label>
              <input
                type="text"
                id="doc-country"
                list="countries-list"
                value={formData.issuingCountry}
                onChange={(e) => setFormData({ ...formData, issuingCountry: e.target.value })}
                className="input"
                placeholder="e.g., United States"
                maxLength={100}
                required
              />
              <datalist id="countries-list">
                {COMMON_COUNTRIES.map((country) => (
                  <option key={country} value={country} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label htmlFor="doc-name" className="label">
              Name or description *
            </label>
            <input
              type="text"
              id="doc-name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="input"
              placeholder="e.g., Main passport, Schengen visa"
              maxLength={500}
              required
            />
          </div>

          <div>
            <label htmlFor="doc-number" className="label">
              Document number (optional)
            </label>
            <input
              type="text"
              id="doc-number"
              value={formData.documentNumber}
              onChange={(e) => setFormData({ ...formData, documentNumber: e.target.value })}
              className="input"
              placeholder={editingDocumentId ? 'Leave empty to keep existing' : 'e.g., AB1234567'}
              maxLength={255}
              disabled={formData.clearDocumentNumber}
            />
            <p className="mt-1 text-xs text-slate dark:text-dusk-400">
              Only the last 4 characters will be displayed for privacy.
            </p>
            {editingDocumentId && (
              <label className="flex items-center mt-2">
                <input
                  type="checkbox"
                  checked={formData.clearDocumentNumber}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      clearDocumentNumber: e.target.checked,
                      documentNumber: e.target.checked ? '' : formData.documentNumber,
                    })
                  }
                  className={CHECKBOX_CLASSES}
                />
                <span className="ml-2 text-sm text-charcoal dark:text-warm-gray">
                  Remove the saved document number
                </span>
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="doc-issue-date" className="label">
                Issue date
              </label>
              <input
                type="date"
                id="doc-issue-date"
                value={formData.issueDate}
                onChange={(e) => setFormData({ ...formData, issueDate: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="doc-expiry-date" className="label">
                Expiry date
              </label>
              <input
                type="date"
                id="doc-expiry-date"
                value={formData.expiryDate}
                onChange={(e) => setFormData({ ...formData, expiryDate: e.target.value })}
                className="input"
              />
            </div>
          </div>

          <div>
            <label htmlFor="doc-alert-days" className="label">
              Alert days before expiry
            </label>
            <select
              id="doc-alert-days"
              value={formData.alertDaysBefore}
              onChange={(e) => setFormData({ ...formData, alertDaysBefore: parseInt(e.target.value) })}
              className="input"
            >
              <option value={30}>30 days (1 month)</option>
              <option value={60}>60 days (2 months)</option>
              <option value={90}>90 days (3 months)</option>
              <option value={180}>180 days (6 months)</option>
              <option value={270}>270 days (9 months)</option>
              <option value={365}>365 days (1 year)</option>
            </select>
          </div>

          <div>
            <label htmlFor="doc-notes" className="label">
              Notes
            </label>
            <textarea
              id="doc-notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="input"
              rows={3}
              placeholder="Additional notes…"
              maxLength={1000}
            />
          </div>

          <div>
            <label className="flex items-center">
              <input
                type="checkbox"
                checked={formData.isPrimary}
                onChange={(e) => setFormData({ ...formData, isPrimary: e.target.checked })}
                className={CHECKBOX_CLASSES}
              />
              <span className="ml-2 text-sm text-charcoal dark:text-warm-gray">
                Primary document of this type
              </span>
            </label>
            <p className="mt-1 ml-6 text-xs text-slate dark:text-dusk-400">
              Primary documents are used for trip validation checks.
            </p>
          </div>
        </form>
      </Modal>

      {/* Document List */}
      {documents.length === 0 ? (
        <EmptyState
          icon="document"
          message="No travel documents yet"
          subMessage="Add passports, visas and other documents to track expiry dates."
          actionLabel="Add document"
          onAction={openCreateForm}
        />
      ) : (
        <div className="space-y-6">
          {(Object.entries(groupedDocuments) as [DocumentType, TravelDocument[]][]).map(([type, docs]) => (
            <div key={type}>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-charcoal dark:text-white">
                <Icon name={getDocumentTypeIcon(type)} size={16} />
                {DOCUMENT_TYPE_LABELS[type]}s
                <span className="font-normal tabular-nums text-slate dark:text-dusk-400">
                  ({docs.length})
                </span>
              </h3>
              <ul className="mt-2 divide-y divide-gray-200 dark:divide-dusk-700">
                {docs.map((doc) => (
                  <li key={doc.id} className="py-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <h4 className="min-w-0 break-words font-display text-base font-semibold text-charcoal dark:text-white">
                            {doc.name}
                          </h4>
                          {doc.isPrimary && (
                            <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700 dark:bg-gold/15 dark:text-gold">
                              Primary
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${expirationPillClasses(doc.expirationStatus)}`}
                          >
                            {getExpirationStatusLabel(doc.expirationStatus, doc.daysUntilExpiry)}
                          </span>
                        </div>
                        <div className="space-y-1 text-sm text-charcoal dark:text-warm-gray">
                          <p>
                            <span className="font-medium">Country:</span> {doc.issuingCountry}
                          </p>
                          {doc.documentNumber && (
                            <p>
                              <span className="font-medium">Number:</span>{' '}
                              <span className="tabular-nums">{doc.documentNumber}</span>
                            </p>
                          )}
                          {doc.expiryDate && (
                            <p>
                              <span className="font-medium">Expires:</span>{' '}
                              <span className="tabular-nums">
                                {new Date(doc.expiryDate + 'T00:00:00').toLocaleDateString()}
                              </span>
                            </p>
                          )}
                          {doc.notes && (
                            <p className="mt-1 line-clamp-2 text-xs text-slate dark:text-dusk-400">
                              {doc.notes}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(doc)}
                          className="btn-link-sm"
                          aria-label={`Edit ${doc.name}`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="btn-link-danger-sm"
                          aria-label={`Delete ${doc.name}`}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialogComponent />
    </SettingsPanel>
  );
}
