/**
 * Dietary needs, always shown in words. There is no icon on purpose: the icon set has nothing for
 * nuts, soy, shellfish or sodium, and a picture of a food next to "-free" reads as "contains it".
 */
export const DIETARY_TAGS = [
  { id: 'vegan', label: 'Vegan' },
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'halal', label: 'Halal' },
  { id: 'kosher', label: 'Kosher' },
  { id: 'gluten_free', label: 'Gluten-Free' },
  { id: 'nut_free', label: 'Nut-Free' },
  { id: 'dairy_free', label: 'Dairy-Free' },
  { id: 'shellfish_free', label: 'Shellfish-Free' },
  { id: 'egg_free', label: 'Egg-Free' },
  { id: 'soy_free', label: 'Soy-Free' },
  { id: 'low_sodium', label: 'Low Sodium' },
  { id: 'diabetic_friendly', label: 'Diabetic-Friendly' },
] as const;

export type DietaryTagId = typeof DIETARY_TAGS[number]['id'];
