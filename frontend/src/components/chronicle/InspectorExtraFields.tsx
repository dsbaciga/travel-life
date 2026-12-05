import { useQuery } from '@tanstack/react-query';
import TimezoneSelect from '../TimezoneSelect';
import customItemService from '../../services/customItem.service';
import userService from '../../services/user.service';
import activityService from '../../services/activity.service';
import LoyaltyProgramField from '../LoyaltyProgramField';
import DietaryTagSelector from '../DietaryTagSelector';
import MarkdownEditor from '../MarkdownEditor';
import ManageItemTypesButton from './ManageItemTypesButton';
import FieldError from './FieldError';
import { fieldErrorProps } from './fieldErrorProps';
import {
  EXPENSE_CATEGORY_OPTIONS,
  STAY_TYPE_OPTIONS,
  TRANSPORT_TYPE_OPTIONS,
} from './chronicleOptions';
import type { InspectorFormState, getFieldSupport } from './inspectorForm';

type Fields = ReturnType<typeof getFieldSupport>;

interface SectionProps {
  uid: string;
  fields: Fields;
  form: InspectorFormState;
  setField: <K extends keyof InspectorFormState>(key: K, value: InspectorFormState[K]) => void;
  /** Validation messages by field, shown under the field. */
  errors?: Partial<Record<keyof InspectorFormState, string>>;
}

interface DetailSectionProps extends SectionProps {
  /** Stay: the stay already carries an address, so it can be read or cleared here. */
  hasSavedAddress?: boolean;
  tripId: number;
  /** The id of the item being edited, so it is never offered as its own parent. */
  entityId: number;
}

const labelClass = 'label text-xs mb-1';
const inputClass = 'input w-full text-sm';

/** Mode, stay type and the names a transport runs between. Sits right under the title. */
export function InspectorKindFields({ uid, fields, form, setField }: SectionProps) {
  if (!fields.transport && !fields.stayType && !fields.customType) return null;
  return (
    <>
      {fields.transport && (
        <>
          <div>
            <label htmlFor={`${uid}-mode`} className={labelClass}>
              Type
            </label>
            <select
              id={`${uid}-mode`}
              value={form.transportType}
              onChange={(e) => setField('transportType', e.target.value)}
              className={inputClass}
            >
              {TRANSPORT_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`${uid}-from-name`} className={labelClass}>
                From
              </label>
              <input
                id={`${uid}-from-name`}
                type="text"
                value={form.fromName}
                onChange={(e) => setField('fromName', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor={`${uid}-to-name`} className={labelClass}>
                To
              </label>
              <input
                id={`${uid}-to-name`}
                type="text"
                value={form.toName}
                onChange={(e) => setField('toName', e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </>
      )}
      {fields.stayType && (
        <div>
          <label htmlFor={`${uid}-stay-type`} className={labelClass}>
            Stay type
          </label>
          <select
            id={`${uid}-stay-type`}
            value={form.stayType}
            onChange={(e) => setField('stayType', e.target.value)}
            className={inputClass}
          >
            {STAY_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {fields.customType && <CustomTypeSelect uid={uid} form={form} setField={setField} />}
    </>
  );
}

function CustomTypeSelect({
  uid,
  form,
  setField,
}: Pick<SectionProps, 'uid' | 'form' | 'setField'>) {
  const { data: types = [] } = useQuery({
    queryKey: ['customItemTypes'],
    queryFn: () => customItemService.getTypes(),
  });
  return (
    <div>
      <label htmlFor={`${uid}-custom-type`} className={labelClass}>
        Item type
      </label>
      <select
        id={`${uid}-custom-type`}
        value={form.customTypeId ?? ''}
        onChange={(e) => setField('customTypeId', e.target.value ? Number(e.target.value) : null)}
        className={inputClass}
      >
        <option value="">No type</option>
        {types.map((type) => (
          <option key={type.id} value={type.id}>
            {type.name}
          </option>
        ))}
      </select>
      <ManageItemTypesButton className="btn-link-sm mt-1" />
    </div>
  );
}

/** End or arrival time, and the time zone the times are read in. */
export function InspectorTimingFields({ uid, fields, form, setField, errors }: SectionProps) {
  if (!fields.endAt && !fields.transport && !fields.timezone) return null;
  const endError = fieldErrorProps(`${uid}-end-error`, errors?.endAt);
  const arrivalError = fieldErrorProps(`${uid}-arrival-error`, errors?.arrivalAt);
  return (
    <>
      {fields.endAt && (
        <div>
          <label htmlFor={`${uid}-end`} className={labelClass}>
            {form.allDay ? 'End day' : 'End time'}
          </label>
          {/* An all-day item ends on a day, not at a time: the end is saved as the last minute of it. */}
          <input
            id={`${uid}-end`}
            type={form.allDay ? 'date' : 'datetime-local'}
            value={form.allDay ? form.endAt.slice(0, 10) : form.endAt}
            onChange={(e) =>
              setField('endAt', form.allDay && e.target.value ? `${e.target.value}T23:59` : e.target.value)
            }
            className={`${inputClass} ${endError.errorClass}`}
            aria-invalid={endError['aria-invalid']}
            aria-describedby={endError['aria-describedby']}
          />
          <FieldError id={`${uid}-end-error`} message={errors?.endAt} />
        </div>
      )}
      {fields.transport && (
        <div>
          <label htmlFor={`${uid}-arrival`} className={labelClass}>
            Arrival time
          </label>
          <input
            id={`${uid}-arrival`}
            type="datetime-local"
            value={form.arrivalAt}
            onChange={(e) => setField('arrivalAt', e.target.value)}
            className={`${inputClass} ${arrivalError.errorClass}`}
            aria-invalid={arrivalError['aria-invalid']}
            aria-describedby={arrivalError['aria-describedby']}
          />
          <FieldError id={`${uid}-arrival-error`} message={errors?.arrivalAt} />
        </div>
      )}
      {fields.timezone && (
        <TimezoneSelect
          id={`${uid}-timezone`}
          value={form.timezone}
          onChange={(value) => setField('timezone', value)}
          label={fields.transport ? 'Departure time zone' : 'Time zone'}
          helpText=""
          compact
        />
      )}
      {fields.transport && (
        <TimezoneSelect
          id={`${uid}-arrival-timezone`}
          value={form.arrivalTimezone}
          onChange={(value) => setField('arrivalTimezone', value)}
          label="Arrival time zone"
          emptyLabel="Same as the departure"
          helpText=""
          compact
        />
      )}
    </>
  );
}

/** Category, booking details and the transport's carrier. Sits above the notes. */
export function InspectorDetailFields({
  uid,
  fields,
  form,
  setField,
  tripId,
  entityId,
  hasSavedAddress,
}: DetailSectionProps) {
  return (
    <>
      {fields.category && fields.description && (
        <>
          <ActivityCategorySelect uid={uid} form={form} setField={setField} />
          <div>
            <label htmlFor={`${uid}-description`} className={labelClass}>
              Description
            </label>
            <MarkdownEditor
              id={`${uid}-description`}
              rows={2}
              value={form.description}
              onChange={(value) => setField('description', value)}
              compact
            />
          </div>
        </>
      )}

      {fields.category && !fields.description && (
        <div>
          <label htmlFor={`${uid}-expense-category`} className={labelClass}>
            Category
          </label>
          <select
            id={`${uid}-expense-category`}
            value={form.category}
            onChange={(e) => setField('category', e.target.value)}
            className={inputClass}
          >
            {EXPENSE_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {fields.address && hasSavedAddress && (
        <div>
          <label htmlFor={`${uid}-address`} className={labelClass}>
            Address
          </label>
          <input
            id={`${uid}-address`}
            type="text"
            autoComplete="off"
            value={form.address}
            onChange={(e) => setField('address', e.target.value)}
            className={inputClass}
          />
          <p className="mt-1 text-slate dark:text-dusk-400">
            Kept from before. New stays take their address from the linked place.
          </p>
        </div>
      )}

      {fields.transport && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${uid}-carrier`} className={labelClass}>
              Carrier
            </label>
            <input
              id={`${uid}-carrier`}
              type="text"
              value={form.carrier}
              onChange={(e) => setField('carrier', e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor={`${uid}-vehicle`} className={labelClass}>
              Flight or vehicle number
            </label>
            <input
              id={`${uid}-vehicle`}
              type="text"
              value={form.vehicleNumber}
              onChange={(e) => setField('vehicleNumber', e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      )}

      {(fields.confirmationNumber || fields.bookingReference) && (
        <div>
          <label htmlFor={`${uid}-confirmation`} className={labelClass}>
            Confirmation number
          </label>
          <input
            id={`${uid}-confirmation`}
            type="text"
            value={fields.bookingReference ? form.bookingReference : form.confirmationNumber}
            onChange={(e) =>
              setField(fields.bookingReference ? 'bookingReference' : 'confirmationNumber', e.target.value)
            }
            className={inputClass}
          />
        </div>
      )}

      {fields.bookingUrl && (
        <div>
          <label htmlFor={`${uid}-url`} className={labelClass}>
            {fields.customType ? 'Link' : 'Booking link'}
          </label>
          <input
            id={`${uid}-url`}
            type="url"
            inputMode="url"
            value={form.bookingUrl}
            onChange={(e) => setField('bookingUrl', e.target.value)}
            placeholder="https://"
            className={inputClass}
          />
        </div>
      )}

      {fields.loyalty && (
        <LoyaltyProgramField
          kind={fields.transport ? 'transportation' : 'lodging'}
          name={fields.transport ? form.carrier : form.name}
          vehicleNumber={fields.transport ? form.vehicleNumber : undefined}
          transportType={fields.transport ? form.transportType : undefined}
          value={form.loyaltyProgramId}
          onChange={(id) => setField('loyaltyProgramId', id)}
        />
      )}

      {fields.parent && (
        <ParentActivitySelect
          uid={uid}
          tripId={tripId}
          entityId={entityId}
          form={form}
          setField={setField}
        />
      )}

      {fields.dietaryTags && (
        <div>
          <span className={labelClass}>Dietary options</span>
          <DietaryTagSelector
            selectedTags={form.dietaryTags}
            onChange={(tags) => setField('dietaryTags', tags)}
            compact
          />
        </div>
      )}

      {fields.orderAgain && (
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.orderAgain}
            onChange={(e) => setField('orderAgain', e.target.checked)}
            className="focus-ring rounded accent-primary-600 dark:accent-gold"
          />
          <span className="font-semibold text-slate dark:text-dusk-400">Would order again</span>
        </label>
      )}
    </>
  );
}

function ActivityCategorySelect({
  uid,
  form,
  setField,
}: Pick<SectionProps, 'uid' | 'form' | 'setField'>) {
  return (
    <ActivityCategoryField
      id={`${uid}-category`}
      value={form.category}
      onChange={(value) => setField('category', value)}
    />
  );
}

/** The activity category picker, from the user's own categories. Shared with the composer. */
export function ActivityCategoryField({
  id,
  value,
  onChange,
  compact = true,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  const { data: user } = useQuery({
    queryKey: ['user', 'me'],
    queryFn: () => userService.getMe(),
  });
  const categories = user?.activityCategories ?? [];
  const known = categories.some((category) => category.name === value);
  return (
    <div>
      <label htmlFor={id} className={compact ? labelClass : 'label'}>
        Category
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={compact ? inputClass : 'input w-full'}
      >
        <option value="">No category</option>
        {/* A category the user has since removed still shows, so saving does not silently drop it. */}
        {value && !known && <option value={value}>{value}</option>}
        {categories.map((category) => (
          <option key={category.name} value={category.name}>
            {category.emoji} {category.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * The activity this one sits under. Offers the trip's top-level activities, as the full form does:
 * never the activity itself, and none that sit under another one, so no chain or loop can form.
 * An activity that already has sub-activities cannot itself move under another.
 */
function ParentActivitySelect({
  uid,
  tripId,
  entityId,
  form,
  setField,
}: Pick<SectionProps, 'uid' | 'form' | 'setField'> & { tripId: number; entityId: number }) {
  const { data: activities = [] } = useQuery({
    queryKey: ['activities', tripId],
    queryFn: () => activityService.getActivitiesByTrip(tripId),
  });
  const hasChildren = activities.some((activity) => activity.parentId === entityId);
  const options = activities.filter(
    (activity) => activity.id !== entityId && (!activity.parentId || activity.id === form.parentId)
  );
  if (options.length === 0 && form.parentId == null) return null;
  return (
    <div>
      <label htmlFor={`${uid}-parent`} className={labelClass}>
        Parent activity
      </label>
      <select
        id={`${uid}-parent`}
        value={form.parentId ?? ''}
        disabled={hasChildren}
        onChange={(e) => setField('parentId', e.target.value ? Number(e.target.value) : null)}
        className={inputClass}
      >
        <option value="">No parent (top level)</option>
        {options.map((activity) => (
          <option key={activity.id} value={activity.id}>
            {activity.name}
          </option>
        ))}
      </select>
      {hasChildren && (
        <p className="mt-1 text-slate dark:text-dusk-400">
          Other activities sit under this one, so it stays at the top level.
        </p>
      )}
    </div>
  );
}
