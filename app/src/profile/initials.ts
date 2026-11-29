// Inicijali za avatar kad nema fotografije: dva slova imena ako je jedna riječ;
// prvo slovo imena i prvo slovo prezimena ako ima više riječi. Nadimak kao rezerva.
export function profileInitials(fullName: string, nickname: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const nick = nickname.trim();
  if (nick) return nick.slice(0, 2).toUpperCase();
  return 'A';
}
