/** "★★★★☆" for a 1-5 rating; out-of-range values are clamped. */
export function ratingStars(rating: number): string {
  const n = Math.min(5, Math.max(0, Math.round(rating)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}
