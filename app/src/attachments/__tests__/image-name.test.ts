/** @jest-environment node */
// Ime slike: format Photo-GGGG-MM-DD_HH-mm-ss.jpg sa dvocifrenim poljima.
import { imageFileName } from '@/attachments/image-name';

describe('ime slike', () => {
  it('ima datum i vrijeme sa dvocifrenim poljima', () => {
    expect(imageFileName(new Date(2026, 11, 4, 13, 3, 21))).toBe('Photo-2026-12-04_13-03-21.jpg');
    expect(imageFileName(new Date(2026, 0, 9, 7, 5, 0))).toBe('Photo-2026-01-09_07-05-00.jpg');
  });
});
