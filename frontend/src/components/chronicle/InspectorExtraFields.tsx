import { useQuery } from '@tanstack/react-query';
import TimezoneSelect from '../TimezoneSelect';
import customItemService from '../../services/customItem.service';
import userService from '../../services/user.service';
import { TRANSPORTATION_TYPES } from '../../types/transportation';
import { LODGING_TYPES } from '../../types/lodging';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, type ExpenseCategory } from '../../types/expense';
import { titleCase } from '../../utils/dayAgenda';
import type { InspectorFormState, getFieldSupport } from './inspectorForm';

type Fields = ReturnType<typeof getFieldSupport>;

interface SectionProps {
  uid: string;
  fields: Fields;
  form: InspectorFormState;
  setField: <K extends keyof InspectorFormState>(key: K, value: InspectorFormState[K]) => void;
}

const labelClass = 'block font-semibold text-slate dark:text-dusk-400 mb-1';
const inputClass = 'input w-full text-xs';

/** Mode, stay type and the names a transport runs between. Sits right under the title. */
export function InspectorKindFields({ uid, fields, form, setField }: SectionProps) {
  if (!fields.transport && !fields.stayType && !fields.customType) return null;
  return (
    <>
      {fields.transport && (
        <>
          <div>
            <label htmlFor={`${uid}-mode`} className={labelClass}>
              Mode
            </label>
            <select
              id={`${uid}-mode`}
              value={form.transportType}
              onChange={(e) => setField('transportType', e.target.value)}
              className={inputClass}
            >
              {TRANSPORTATION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {titleCase(type)}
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
            {LODGING_TYPES.map((type) => (
              <option key={type} value={type}>
                {titleCase(type)}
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
    </div>
  );
}

/** End or arrival time, and the time zone the times are read in. */
export function InspectorTimingFields({ uid, fields, form, setField }: SectionProps) {
  if (!fields.endAt && !fields.transport && !fields.timezone) return null;
  return (
    <>
      {fields.endAt && (
        <div>
          <label htmlFor={`${uid}-end`} className={labelClass}>
            End time
          </label>
          <input
            id={`${uid}-end`}
            type="datetime-local"
            value={form.endAt}
            onChange={(e) => setField('endAt', e.target.value)}
            className={inputClass}
          />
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
            className={inputClass}
          />
        </div>
      )}
      {fields.timezone && (
        <TimezoneSelect
          id={`${uid}-timezone`}
          value={form.timezone}
          onChange={(value) => setField('timezone', value)}
          label="Time zone"
          helpText=""
          compact
        />
      )}
    </>
  );
}

/** Category, booking details and the transport's carrier. Sits above the notes. */
export function InspectorDetailFields({ uid, fields, form, setField }: SectionProps) {
  return (
    <>
      {fields.category && fields.description && (
        <>
          <ActivityCategorySelect uid={uid} form={form} setField={setField} />
          <div>
            <label htmlFor={`${uid}-description`} className={labelClass}>
              Description
            </label>
            <textarea
              id={`${uid}-description`}
              rows={2}
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
              className={inputClass}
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
            {EXPENSE_CATEGORIES.map((category: ExpenseCategory) => (
              <option key={category} value={category}>
                {EXPENSE_CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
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
            {fields.bookingReference ? 'Booking reference' : 'Confirmation number'}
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

      {fields.orderAgain && (
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.orderAgain}
            onChange={(e) => setField('orderAgain', e.target.checked)}
            className="rounded accent-primary-600 dark:accent-gold"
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
  const { data: user } = useQuery({
    queryKey: ['user', 'me'],
    queryFn: () => userService.getMe(),
  });
  const categories = user?.activityCategories ?? [];
  const known = categories.some((category) => category.name === form.category);
  return (
    <div>
      <label htmlFor={`${uid}-category`} className={labelClass}>
        Category
      </label>
      <select
        id={`${uid}-category`}
        value={form.category}
        onChange={(e) => setField('category', e.target.value)}
        className={inputClass}
      >
        <option value="">No category</option>
        {/* A category the user has since removed still shows, so saving does not silently drop it. */}
        {form.category && !known && <option value={form.category}>{form.category}</option>}
        {categories.map((category) => (
          <option key={category.name} value={category.name}>
            {category.emoji} {category.name}
          </option>
        ))}
      </select>
    </div>
  );
}
