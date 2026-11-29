/** @jest-environment node */
import { profileInitials } from '@/profile/initials';

describe('inicijali profila', () => {
  it('jedna riječ: prva dva slova imena', () => {
    expect(profileInitials('Arnel', '')).toBe('AR');
  });

  it('ime i prezime: prvo slovo imena i prvo slovo prezimena', () => {
    expect(profileInitials('Arnel Kovačević', '')).toBe('AK');
    expect(profileInitials('  ana   maria  lukić ', '')).toBe('AL');
  });

  it('bez imena: nadimak, pa "A"', () => {
    expect(profileInitials('', 'Mika')).toBe('MI');
    expect(profileInitials('', '')).toBe('A');
  });
});
