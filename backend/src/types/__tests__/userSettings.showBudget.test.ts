import { describe, it, expect } from '@jest/globals';
import { updateUserSettingsSchema } from '../userSettings.types';

describe('updateUserSettingsSchema showBudget', () => {
  // Checks the parsed value: Zod drops a key it does not know, and the save would still succeed.
  it.each([true, false])('keeps %s', (showBudget) => {
    expect(updateUserSettingsSchema.parse({ showBudget })).toEqual({ showBudget });
  });

  it('is optional, and rejects anything that is not a boolean', () => {
    expect(updateUserSettingsSchema.parse({})).toEqual({});
    expect(updateUserSettingsSchema.safeParse({ showBudget: null }).success).toBe(false);
  });
});
