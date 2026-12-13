import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import DietaryBadges from '../DietaryBadges';

describe('DietaryBadges', () => {
  it('names each need in words', () => {
    render(<DietaryBadges tags={['nut_free', 'shellfish_free']} />);
    expect(screen.getByText('Nut-Free')).toBeInTheDocument();
    expect(screen.getByText('Shellfish-Free')).toBeInTheDocument();
  });

  it('puts the needs that match yours first and marks them with more than colour', () => {
    render(<DietaryBadges tags={['vegan', 'egg_free']} userPreferences={['egg_free']} maxDisplay={1} />);
    expect(screen.getByText('Egg-Free')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Matches your dietary preference' })).toBeInTheDocument();
    expect(screen.getByText('+1')).toHaveAttribute('title', 'Vegan');
  });
});
