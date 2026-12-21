/** Polish plural of "słowo": 1 słowo, 2–4 słowa (not 12–14), otherwise słów */
export function slowaWord(n: number): string {
  const a = Math.abs(n);
  if (a === 1) return 'słowo';
  const last = a % 10, last2 = a % 100;
  return last >= 2 && last <= 4 && !(last2 >= 12 && last2 <= 14) ? 'słowa' : 'słów';
}
