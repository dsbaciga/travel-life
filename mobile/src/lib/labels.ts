import type { EntityType } from '@travel-life/shared';

/**
 * Split a leading emoji off a label ("💬 Phrasebook" -> icon "💬", text "Phrasebook").
 *
 * Android text layout can drop the words that follow a leading emoji when the
 * device's emoji font misbehaves (seen on a Samsung phone: the button kept its
 * width but drew no text). Drawing the icon and the words as separate Text
 * nodes keeps a bad glyph from taking the label down with it.
 *
 * Done by code point rather than with `\p{Extended_Pictographic}` so it does not
 * depend on the JS engine's Unicode property support.
 */

const VARIATION_SELECTOR_16 = 0xfe0f;
const ZERO_WIDTH_JOINER = 0x200d;

function isPictographic(codePoint: number): boolean {
  return (
    (codePoint >= 0x1f000 && codePoint <= 0x1faff) || // emoji and pictograph blocks
    (codePoint >= 0x2600 && codePoint <= 0x27bf) || // misc symbols and dingbats
    (codePoint >= 0x2b00 && codePoint <= 0x2bff) // arrows and stars some emoji live in
  );
}

export interface SplitLabel {
  /** The leading emoji (with any variation selector or joined parts), or null. */
  icon: string | null;
  /** The label without the emoji and the space after it. */
  text: string;
}

export function splitLeadingEmoji(label: string): SplitLabel {
  const first = label.codePointAt(0);
  if (first === undefined || !isPictographic(first)) return { icon: null, text: label };

  let end = first > 0xffff ? 2 : 1;
  // Keep a variation selector and any zero-width-joined parts (family, flag-like sequences).
  for (;;) {
    const next = label.codePointAt(end);
    if (next === VARIATION_SELECTOR_16) {
      end += 1;
    } else if (next === ZERO_WIDTH_JOINER) {
      const joined = label.codePointAt(end + 1);
      if (joined === undefined || !isPictographic(joined)) break;
      end += 1 + (joined > 0xffff ? 2 : 1);
    } else {
      break;
    }
  }

  const text = label.slice(end).trimStart();
  // A label that is only an emoji stays as it is: there are no words to protect.
  return text === '' ? { icon: null, text: label } : { icon: label.slice(0, end), text };
}

const ENTITY_TYPE_LABELS: Readonly<Record<string, string>> = {
  TRANSPORTATION: 'Transport',
  LODGING: 'Stay',
  ACTIVITY: 'Activity',
  LOCATION: 'Place',
};

/** "TRANSPORTATION" -> "Transport"; an unknown type becomes "Custom item"-style title case. */
export function entityTypeLabel(type: string): string {
  const known = ENTITY_TYPE_LABELS[type];
  if (known) return known;
  const words = type.toLowerCase().replace(/_/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : type;
}

/**
 * Names for the groups of linkable items ("Places", "Stays"). Sentence case and the word list's
 * wording; the shared package's own labels ("Locations", "Lodging") are not shown to people.
 */
const LINK_GROUP_LABELS: Readonly<Record<EntityType, string>> = {
  PHOTO: 'Photos',
  LOCATION: 'Places',
  ACTIVITY: 'Activities',
  LODGING: 'Stays',
  TRANSPORTATION: 'Transport',
  JOURNAL_ENTRY: 'Journal',
  PHOTO_ALBUM: 'Albums',
  PDF_IMPORT: 'PDF imports',
  SAVED_LINK: 'Saved links',
  CUSTOM_ITEM: 'Custom items',
};

export function linkGroupLabel(type: EntityType): string {
  return LINK_GROUP_LABELS[type];
}

/** The group name in running text ("Search stays"); an acronym keeps its capitals. */
export function linkGroupLabelInline(type: EntityType): string {
  const label = LINK_GROUP_LABELS[type];
  return /^[A-Z]{2}/.test(label) ? label : label.toLowerCase();
}
