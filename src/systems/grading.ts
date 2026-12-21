// Grading typed and ordered answers. Kind to learners: case, punctuation, extra spaces and the kind of
// quotation marks never matter. A typed answer that is right except for missing diacritics (zolty for żółty)
// counts, with a reminder of the proper spelling.

export type Verdict = { ok: true; exact: boolean; expected: string } | { ok: false; expected: string };

/** lower case, no punctuation, single spaces */
export function normalize(s: string): string {
  return s
    .toLocaleLowerCase('pl')
    .replace(/[.,!?;:„”"“'‘’«»()…–—-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** strip diacritics with the language's own table (ą→a, ł→l...) */
export function fold(s: string, table: Record<string, string>): string {
  return [...s].map(c => table[c] ?? c).join('');
}

export function gradeTyped(input: string, answers: string[], table: Record<string, string>): Verdict {
  const got = normalize(input);
  const expected = answers[0];
  if (!got) return { ok: false, expected };
  for (const a of answers) if (normalize(a) === got) return { ok: true, exact: true, expected: a };
  const folded = fold(got, table);
  for (const a of answers) if (fold(normalize(a), table) === folded) return { ok: true, exact: false, expected: a };
  return { ok: false, expected };
}

/** the tiles of an order test: the sentence split into words, without the final punctuation */
export function tiles(answer: string): string[] {
  return answer.replace(/[.!?…]+$/, '').split(/\s+/).filter(Boolean);
}

export function gradeOrder(picked: string[], answer: string, also: string[] = []): Verdict {
  const said = normalize(picked.join(' '));
  const ok = [answer, ...also].some(a => normalize(a) === said);
  return ok ? { ok: true, exact: true, expected: answer } : { ok: false, expected: answer };
}

/** Fisher–Yates; `rand` is injectable for tests */
export function shuffle<T>(list: T[], rand = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
