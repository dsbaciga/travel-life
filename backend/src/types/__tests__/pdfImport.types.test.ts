import { importTextSchema, acceptAllSchema, MAX_IMPORT_TEXT_CHARS } from '../pdfImport.types';

describe('importTextSchema', () => {
  it('accepts text up to the limit', () => {
    expect(importTextSchema.safeParse({ text: 'a'.repeat(MAX_IMPORT_TEXT_CHARS) }).success).toBe(true);
  });
  it('refuses text over the limit', () => {
    const result = importTextSchema.safeParse({ text: 'a'.repeat(MAX_IMPORT_TEXT_CHARS + 1) });
    expect(result.success).toBe(false);
  });
  it('refuses empty and whitespace-only text', () => {
    expect(importTextSchema.safeParse({ text: '' }).success).toBe(false);
    expect(importTextSchema.safeParse({ text: '  \n\t ' }).success).toBe(false);
  });
  it('refuses a non-string and a bad trip id', () => {
    expect(importTextSchema.safeParse({ text: 5 }).success).toBe(false);
    expect(importTextSchema.safeParse({ text: 'x', tripId: -1 }).success).toBe(false);
  });
});

describe('acceptAllSchema', () => {
  const newTrip = { title: 'Lisbon', startDate: '2027-03-12', endDate: '2027-03-14' };
  it('needs exactly one of tripId and newTrip', () => {
    expect(acceptAllSchema.safeParse({}).success).toBe(false);
    expect(acceptAllSchema.safeParse({ tripId: 1, newTrip }).success).toBe(false);
    expect(acceptAllSchema.safeParse({ tripId: 1 }).success).toBe(true);
    expect(acceptAllSchema.safeParse({ newTrip }).success).toBe(true);
  });
  it('rejects a trip that ends before it starts, and a blank title', () => {
    expect(acceptAllSchema.safeParse({ newTrip: { ...newTrip, endDate: '2027-03-01' } }).success).toBe(false);
    expect(acceptAllSchema.safeParse({ newTrip: { ...newTrip, title: '   ' } }).success).toBe(false);
  });
});
