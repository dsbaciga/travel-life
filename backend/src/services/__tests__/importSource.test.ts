import { friendlyTextName, sourceKindFromPath, storedExtensionFor } from '../_shared/importSource';

jest.mock('file-type', () => ({ __esModule: true, fileTypeFromBuffer: async () => undefined }), { virtual: true });

describe('importSource', () => {
  it('picks the reader from the stored extension, old extensionless/odd paths being PDFs', () => {
    expect(sourceKindFromPath('pdfs/1/a.txt')).toBe('text');
    expect(sourceKindFromPath('pdfs/1/a.JPG')).toBe('image');
    expect(sourceKindFromPath('pdfs/1/a.pdf')).toBe('pdf');
    expect(sourceKindFromPath('pdfs/1/legacy')).toBe('pdf');
    expect(storedExtensionFor('image')).toBe('.jpg');
  });

  it('names pasted text after its first non-empty line, shortened', () => {
    expect(friendlyTextName('\n\n  Hotel   Lisboa  \nmore')).toBe('Pasted text: Hotel Lisboa');
    expect(friendlyTextName('x'.repeat(200)).length).toBeLessThan(70);
    expect(friendlyTextName('   \n ')).toBe('Pasted text');
  });
});
