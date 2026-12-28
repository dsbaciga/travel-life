import { lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Modal from './Modal';
import Icon from './ui/Icon';
import Notice from './ui/Notice';
import SegmentedControl from './ui/SegmentedControl';
import LazyDialog from './shared/LazyDialog';
import pdfImportService from '../services/pdfImport.service';
import savedLinkService from '../services/savedLink.service';
import tripService from '../services/trip.service';
import userService from '../services/user.service';
import { getApiErrorMessage } from '../lib/errors';
import { usePdfImportTrackerStore } from '../store/pdfImportTrackerStore';
import { useAddAnythingStore, type AddAnythingPrefill } from '../store/addAnythingStore';
import {
  ADD_FILE_ACCEPT,
  bookingTextOf,
  classifyPayload,
  describeImportError,
  isImageFile,
  initialSheetText,
  linkNotesOf,
  linkUrlOf,
  resolveKind,
  urlFromUriList,
  type AddKind,
} from '../utils/addAnything';

// The CSV wizard brings its own parser, and this sheet is mounted on every page.
const importCsvWizard = () => import('./BulkImportModal');
const BulkImportModal = lazy(importCsvWizard);

const KIND_LABEL: Record<AddKind, string> = {
  booking: 'Booking',
  link: 'Link',
  csv: 'CSV',
};

const SUBMIT_LABEL: Record<AddKind, string> = {
  booking: 'Read it',
  link: 'Save link',
  csv: 'Choose columns',
};

interface CsvHandoff {
  tripId: number;
  file: File;
}

/**
 * The one place to get anything into Travel Life: a PDF or photo of a booking,
 * a link, pasted text, or a CSV. Mounted once at the app root and opened
 * through `useAddAnythingStore`, so every surface (navbar, Inbox, palette, a
 * drop or paste, a phone share) shows the same sheet. It always says what it
 * recognised and sends nothing until the user presses the button.
 */
export default function AddAnythingSheet() {
  const isOpen = useAddAnythingStore((state) => state.isOpen);
  const prefill = useAddAnythingStore((state) => state.prefill);
  const seq = useAddAnythingStore((state) => state.seq);
  const close = useAddAnythingStore((state) => state.close);
  // The CSV wizard outlives the sheet: choosing "Choose columns" closes the sheet and opens it.
  const [csv, setCsv] = useState<CsvHandoff | null>(null);
  const queryClient = useQueryClient();

  return (
    <>
      <Modal isOpen={isOpen} onClose={close} title="Add anything" icon="upload" maxWidth="lg">
        <SheetBody
          key={seq}
          prefill={prefill}
          onClose={close}
          onCsv={(handoff) => {
            setCsv(handoff);
            close();
          }}
        />
      </Modal>
      {csv && (
        <LazyDialog onError={() => setCsv(null)}>
          <BulkImportModal
            isOpen
            onClose={() => setCsv(null)}
            tripId={csv.tripId}
            initialFile={csv.file}
            onComplete={() => {
              queryClient.invalidateQueries({ queryKey: ['trip', csv.tripId] });
              queryClient.invalidateQueries({ queryKey: ['trips'] });
            }}
          />
        </LazyDialog>
      )}
    </>
  );
}

function SheetBody({
  prefill,
  onClose,
  onCsv,
}: {
  prefill: AddAnythingPrefill | null;
  onClose: () => void;
  onCsv: (handoff: CsvHandoff) => void;
}) {
  const queryClient = useQueryClient();
  const trackImport = usePdfImportTrackerStore((state) => state.track);
  // One import at a time: the server refuses a second while the model is busy.
  const importBusy = usePdfImportTrackerStore((state) => state.tracked.length > 0);

  const [file, setFile] = useState<File | null>(prefill?.file ?? null);
  // The textarea is the only source of text and links. A shared link and the words sent with it
  // start out together in it, so editing or clearing it changes what is saved.
  const [text, setText] = useState(() => initialSheetText(prefill));
  const [extraFiles] = useState(prefill?.extraFiles ?? 0);
  const [title] = useState(prefill?.title ?? '');
  const [chosenKind, setChosenKind] = useState<AddKind | null>(prefill?.url && !prefill.file ? 'link' : null);
  const [tripChoice, setTripChoice] = useState<string>(prefill?.tripId ? String(prefill.tripId) : '');
  const [dragOver, setDragOver] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const payload = useMemo(
    () => ({ file, text, title }),
    [file, text, title]
  );
  const classification = useMemo(() => classifyPayload(payload), [payload]);
  const kind = resolveKind(classification, chosenKind);

  const { data: tripsData } = useQuery({
    queryKey: ['trips', 'savedLinkPicker'],
    queryFn: () => tripService.getTrips({ archived: 'all', limit: 200 }),
  });
  const trips = tripsData?.trips ?? [];

  const { data: llm } = useQuery({
    queryKey: ['llmSettings'],
    queryFn: () => userService.getLlmSettings(),
    enabled: kind === 'booking',
    staleTime: 60_000,
  });
  const aiMissing = kind === 'booking' && llm !== undefined && !llm.aiAvailable;

  const tripId = tripChoice ? Number(tripChoice) : undefined;
  const needsTrip = kind === 'csv';

  // Recognised a CSV: fetch the wizard while they pick the trip. A failure is reported when it opens.
  useEffect(() => {
    if (kind === 'csv') importCsvWizard().catch(() => {});
  }, [kind]);

  const canSubmit =
    kind !== null &&
    !classification.problem &&
    !submitting &&
    !(kind === 'booking' && (importBusy || aiMissing)) &&
    !(needsTrip && tripId === undefined);

  const takeFiles = (files: FileList | File[] | null | undefined) => {
    const list = files ? Array.from(files) : [];
    if (list.length === 0) return;
    setFile(list[0]);
    setChosenKind(null);
    if (list.length > 1) toast('Only one file is read at a time. The others were left out.');
  };

  /** A drop inside the sheet: a file, else a link, else dropped text. */
  const takeDrop = (transfer: DataTransfer) => {
    if (transfer.files && transfer.files.length > 0) {
      takeFiles(transfer.files);
      return;
    }
    const dropped = urlFromUriList(transfer.getData('text/uri-list') || '') ?? (transfer.getData('text/plain') || '').trim();
    if (dropped) {
      setFile(null);
      setText(dropped);
      setChosenKind(null);
    }
  };

  const submit = async () => {
    if (!kind || submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    try {
      if (kind === 'csv' && file && tripId !== undefined) {
        onCsv({ tripId, file });
        return;
      }
      if (kind === 'link') {
        const url = linkUrlOf(payload);
        if (!url) {
          toast.error('There is no link to save.');
          return;
        }
        await savedLinkService.createSavedLink({ url, tripId: tripId ?? null, notes: linkNotesOf(payload) });
        const tripTitle = trips.find((t) => t.id === tripId)?.title;
        toast.success(tripTitle ? `Link saved to ${tripTitle}` : 'Link saved to your Inbox');
        queryClient.invalidateQueries({ queryKey: ['savedLinks'] });
        queryClient.invalidateQueries({ queryKey: ['savedLinksInboxCount'] });
        onClose();
        return;
      }
      // Booking: a PDF or photo is uploaded, anything else is read as text.
      if (file) {
        const result = await pdfImportService.uploadFile(file, tripId);
        trackImport(result.id, file.name);
      } else {
        const body = bookingTextOf(payload);
        if (!body) return;
        const result = await pdfImportService.importText(body, tripId);
        trackImport(result.id, 'Pasted text');
      }
      onClose();
    } catch (err) {
      const what = file ? (isImageFile(file) ? 'image' : 'pdf') : 'text';
      toast.error(kind === 'link' ? getApiErrorMessage(err, 'Couldn\'t save the link. Try again.') : describeImportError(err, what));
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const tripOptionLabel =
    kind === 'booking' ? 'Work it out from the dates' : kind === 'link' ? 'No trip (keep it in the Inbox)' : 'Choose a trip';

  return (
    <div
      className="space-y-4"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        takeDrop(e.dataTransfer);
      }}
    >
      <div
        className={`rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
          dragOver
            ? 'border-primary-500 bg-primary-50 dark:border-gold dark:bg-navy-800'
            : 'border-gray-300 dark:border-dusk-600'
        }`}
      >
        <input
          ref={fileInput}
          type="file"
          accept={ADD_FILE_ACCEPT}
          className="hidden"
          aria-label="Choose a file"
          onChange={(e) => {
            takeFiles(e.target.files);
            e.target.value = '';
          }}
        />
        {file ? (
          <div className="flex items-center justify-center gap-3">
            <Icon name="document" size={24} className="text-slate dark:text-warm-gray" />
            <span className="min-w-0 truncate text-sm font-medium text-charcoal dark:text-warm-gray">{file.name}</span>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setChosenKind(null);
              }}
              className="min-h-[44px] min-w-[44px] rounded-lg text-sm text-slate hover:bg-parchment dark:text-warm-gray dark:hover:bg-navy-700"
              aria-label={`Remove ${file.name}`}
            >
              <Icon name="close" size={18} className="mx-auto" />
            </button>
          </div>
        ) : (
          <>
            <p className="text-sm text-charcoal dark:text-warm-gray">Drop a PDF, photo or CSV here</p>
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="btn btn-secondary mt-3"
            >
              Choose a file
            </button>
          </>
        )}
      </div>

      {extraFiles > 0 && (
        <Notice tone="info">
          {extraFiles === 1 ? 'One more file came with this' : `${extraFiles} more files came with this`}. Only one is read at a
          time, so add the rest after this one finishes.
        </Notice>
      )}

      {!file && (
        <div>
          <label htmlFor="add-anything-text" className="label">
            Or paste a link or text
          </label>
          <textarea
            id="add-anything-text"
            className="input min-h-[7rem]"
            placeholder="A link to save, or a booking email to read"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setChosenKind(null);
            }}
          />
        </div>
      )}

      <div aria-live="polite" className="space-y-3">
        {classification.source !== 'empty' && (
          <p className="text-sm text-charcoal dark:text-warm-gray">
            <span className="text-slate dark:text-warm-gray/70">We recognised: </span>
            <span className="font-medium">{classification.label}</span>
          </p>
        )}
        {classification.problem && <Notice tone="warning">{classification.problem}</Notice>}
      </div>

      {classification.available.length > 1 && (
        <div>
          <span className="label">Treat it as</span>
          <SegmentedControl
            ariaLabel="Treat it as"
            options={classification.available.map((value) => ({ value, label: KIND_LABEL[value] }))}
            value={kind ?? classification.available[0]}
            onChange={(value) => setChosenKind(value)}
          />
        </div>
      )}

      {kind && !classification.problem && (
        <div>
          <label htmlFor="add-anything-trip" className="label">
            Trip{needsTrip ? '' : ' (optional)'}
          </label>
          <select
            id="add-anything-trip"
            className="input"
            value={tripChoice}
            onChange={(e) => setTripChoice(e.target.value)}
          >
            <option value="">{tripOptionLabel}</option>
            {trips.map((trip) => (
              <option key={trip.id} value={trip.id}>
                {trip.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {aiMissing && (
        <Notice tone="warning" title="AI isn't set up">
          Reading bookings needs an AI model, and none is connected yet.{' '}
          <Link to="/settings?tab=integrations" onClick={onClose} className="font-medium underline">
            Set up AI in Settings
          </Link>
          . You can still save links.
        </Notice>
      )}

      {kind === 'booking' && importBusy && (
        <Notice tone="info">
          Your last booking is still waiting or being read. You can add the next one when it finishes, or cancel it from its banner.
        </Notice>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={!canSubmit}>
          {submitting ? 'Working…' : kind ? SUBMIT_LABEL[kind] : 'Add'}
        </button>
      </div>
    </div>
  );
}
