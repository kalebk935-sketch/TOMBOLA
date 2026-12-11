/** Normalise un numéro congolais vers +243XXXXXXXXX. Renvoie null si invalide. */
export function normalizeDrcPhone(input: string): string | null {
  let d = input.replace(/[\s.\-()]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('243')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^[89]\d{8}$/.test(d) ? `+243${d}` : null;
}

/** Masque pour affichage public : +243 81 *** **67 */
export const maskPhone = (p: string) => `${p.slice(0, 4)} ${p.slice(4, 6)} *** **${p.slice(-2)}`;
