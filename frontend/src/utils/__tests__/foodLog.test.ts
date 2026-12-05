import { describe, it, expect } from 'vitest';
import { ratingStars } from '../foodLog';

describe('ratingStars', () => {
  it('renders filled and empty stars', () => {
    expect(ratingStars(4)).toBe('★★★★☆');
  });

  it('clamps out-of-range values', () => {
    expect(ratingStars(9)).toBe('★★★★★');
    expect(ratingStars(-1)).toBe('☆☆☆☆☆');
  });
});
