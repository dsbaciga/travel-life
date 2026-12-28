import type { ReactNode } from 'react';
import { CollapsibleSection } from '../FormSection';
import ManageItemTypesButton from './ManageItemTypesButton';
import TimezoneSelect from '../TimezoneSelect';
import Icon from '../ui/Icon';
import FieldError from './FieldError';
import { fieldErrorProps } from './fieldErrorProps';
import { ActivityCategoryField } from './InspectorExtraFields';
import type { CustomItemType } from '../../types/customItem';
import {
  ITEM_TYPES,
  addDays,
  type ComposerItemType,
} from './chronicleComposerConfig';

interface ComposerTypeSwitcherProps {
  itemType: ComposerItemType;
  showCosts?: boolean;
  onChangeType: (type: ComposerItemType) => void;
}

export function ComposerTypeSwitcher({
  itemType,
  showCosts = true,
  onChangeType,
}: ComposerTypeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Item type"
      className={`grid grid-cols-4 ${showCosts ? 'sm:grid-cols-7' : 'sm:grid-cols-6'} gap-1.5`}
    >
      {ITEM_TYPES.filter((t) => showCosts || t.id !== 'expense').map((t) => {
        const active = t.id === itemType;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeType(t.id)}
            aria-pressed={active}
            className={`focus-ring flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
              active
                ? 'border-primary-500/50 bg-primary-50 text-primary-700 dark:border-gold/40 dark:bg-gold/15 dark:text-gold'
                : 'border-gray-200 bg-cream text-slate hover:border-primary-300 dark:border-dusk-700 dark:bg-navy-900 dark:text-dusk-300 dark:hover:border-dusk-500'
            }`}
          >
            <Icon name={t.icon} size={16} />
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface ComposerTransportArrivalProps {
  date: string;
  arrivalDate: string;
  arrivalTime: string;
  arrivalErrorMsg?: string;
  labelClass: string;
  onArrivalDateChange: (val: string) => void;
  onArrivalTimeChange: (val: string) => void;
}

export function ComposerTransportArrival({
  date,
  arrivalDate,
  arrivalTime,
  arrivalErrorMsg,
  labelClass,
  onArrivalDateChange,
  onArrivalTimeChange,
}: ComposerTransportArrivalProps) {
  const arrivalError = fieldErrorProps('composer-arrival-error', arrivalErrorMsg);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label htmlFor="composer-arrival-date" className={labelClass}>
          Arrival day
        </label>
        <input
          id="composer-arrival-date"
          type="date"
          min={date || undefined}
          value={arrivalDate || date}
          onChange={(e) => onArrivalDateChange(e.target.value)}
          className={`input w-full ${arrivalError.errorClass}`}
          aria-invalid={arrivalError['aria-invalid']}
          aria-describedby={arrivalError['aria-describedby']}
        />
      </div>
      <div>
        <label htmlFor="composer-arrival-time" className={labelClass}>
          Arrival time (optional)
        </label>
        <input
          id="composer-arrival-time"
          type="time"
          value={arrivalTime}
          onChange={(e) => onArrivalTimeChange(e.target.value)}
          className={`input w-full tabular-nums ${arrivalError.errorClass}`}
          aria-invalid={arrivalError['aria-invalid']}
          aria-describedby={arrivalError['aria-describedby']}
        />
      </div>
      <div className="sm:col-span-2 -mt-2">
        <FieldError id="composer-arrival-error" message={arrivalErrorMsg} />
      </div>
    </div>
  );
}

interface ComposerLodgingCheckOutProps {
  date: string;
  checkOutDate: string;
  checkOutTime: string;
  checkOutErrorMsg?: string;
  labelClass: string;
  onCheckOutDateChange: (val: string) => void;
  onCheckOutTimeChange: (val: string) => void;
}

export function ComposerLodgingCheckOut({
  date,
  checkOutDate,
  checkOutTime,
  checkOutErrorMsg,
  labelClass,
  onCheckOutDateChange,
  onCheckOutTimeChange,
}: ComposerLodgingCheckOutProps) {
  const checkOutError = fieldErrorProps('composer-checkout-error', checkOutErrorMsg);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label htmlFor="composer-checkout-date" className={labelClass}>
          Check-out day
        </label>
        <input
          id="composer-checkout-date"
          type="date"
          min={date ? addDays(date, 1) : undefined}
          value={checkOutDate}
          onChange={(e) => onCheckOutDateChange(e.target.value)}
          className={`input w-full ${checkOutError.errorClass}`}
          aria-invalid={checkOutError['aria-invalid']}
          aria-describedby={checkOutError['aria-describedby']}
        />
        <FieldError id="composer-checkout-error" message={checkOutErrorMsg} />
      </div>
      <div>
        <label htmlFor="composer-checkout-time" className={labelClass}>
          Check-out time
        </label>
        <input
          id="composer-checkout-time"
          type="time"
          value={checkOutTime}
          onChange={(e) => onCheckOutTimeChange(e.target.value)}
          className="input w-full tabular-nums"
        />
      </div>
    </div>
  );
}

interface ComposerCustomFieldsProps {
  customTypes: CustomItemType[];
  customTypeId: number | null;
  confirmation: string;
  url: string;
  labelClass: string;
  onCustomTypeChange: (id: number | null) => void;
  onConfirmationChange: (val: string) => void;
  onUrlChange: (val: string) => void;
}

export function ComposerCustomFields({
  customTypes,
  customTypeId,
  confirmation,
  url,
  labelClass,
  onCustomTypeChange,
  onConfirmationChange,
  onUrlChange,
}: ComposerCustomFieldsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label htmlFor="composer-custom-type" className={labelClass}>
          Custom item type
        </label>
        <select
          id="composer-custom-type"
          value={customTypeId ?? ''}
          onChange={(e) => onCustomTypeChange(e.target.value ? Number(e.target.value) : null)}
          className="input w-full"
        >
          <option value="">No type</option>
          {customTypes.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
        </select>
        <ManageItemTypesButton className="btn-link-sm mt-1" />
      </div>
      <div>
        <label htmlFor="composer-confirmation" className={labelClass}>
          Confirmation number
        </label>
        <input
          id="composer-confirmation"
          type="text"
          value={confirmation}
          onChange={(e) => onConfirmationChange(e.target.value)}
          className="input w-full"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="composer-url" className={labelClass}>
          Link
        </label>
        <input
          id="composer-url"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="https://"
          className="input w-full"
        />
      </div>
    </div>
  );
}

interface ComposerMoreDetailsProps {
  isExpanded: boolean;
  onToggle: () => void;
  itemType: ComposerItemType;
  hasActivityEnd: boolean;
  hasZone: boolean;
  hasActivityExtras: boolean;
  hasReference: boolean;
  referenceUp: boolean;
  timezone: string;
  arrivalTimezone: string;
  category: string;
  onTimezoneChange: (val: string) => void;
  onArrivalTimezoneChange: (val: string) => void;
  onCategoryChange: (val: string) => void;
  endTimeField: ReactNode;
  referenceField: ReactNode;
}

export function ComposerMoreDetails({
  isExpanded,
  onToggle,
  itemType,
  hasActivityEnd,
  hasZone,
  hasActivityExtras,
  hasReference,
  referenceUp,
  timezone,
  arrivalTimezone,
  category,
  onTimezoneChange,
  onArrivalTimezoneChange,
  onCategoryChange,
  endTimeField,
  referenceField,
}: ComposerMoreDetailsProps) {
  return (
    <CollapsibleSection title="More details" isExpanded={isExpanded} onToggle={onToggle}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {hasActivityEnd && endTimeField}
        {hasZone && (
          <TimezoneSelect
            id="composer-timezone"
            value={timezone}
            onChange={onTimezoneChange}
            label={itemType === 'transportation' ? 'Departure time zone' : 'Time zone'}
            helpText=""
            compact
          />
        )}
        {hasZone && itemType === 'transportation' && (
          <TimezoneSelect
            id="composer-arrival-timezone"
            value={arrivalTimezone}
            onChange={onArrivalTimezoneChange}
            label="Arrival time zone"
            emptyLabel="Same as the departure"
            helpText=""
            compact
          />
        )}
        {hasActivityExtras && (
          <ActivityCategoryField
            id="composer-activity-category"
            value={category}
            onChange={onCategoryChange}
            compact={false}
          />
        )}
        {hasReference && !referenceUp && referenceField}
      </div>
    </CollapsibleSection>
  );
}
