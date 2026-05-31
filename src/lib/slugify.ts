/**
 * Build a URL-safe slug from a human title (incl. Ukrainian Cyrillic).
 * Used internally — never shown in the create-role form.
 */

const CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  є: 'ie',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  ї: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
  ю: 'iu',
  я: 'ia',
  ы: 'y',
  э: 'e',
  ё: 'io',
  ъ: '',
};

export function slugifyTitle(title: string): string {
  let out = '';
  const normalized = title.trim().normalize('NFKC').toLowerCase();
  for (const ch of normalized) {
    if (CYRILLIC[ch]) {
      out += CYRILLIC[ch];
      continue;
    }
    if (/[a-z0-9]/.test(ch)) {
      out += ch;
      continue;
    }
    if (/\s|[-_./,;:!?'"()]+/.test(ch) || ch === '—' || ch === '«' || ch === '»') {
      if (!out.endsWith('-')) out += '-';
    }
  }
  out = out.replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  if (out.length < 2) return 'role';
  return out.slice(0, 56);
}

/** Append -2, -3, … until `isTaken` is false. */
export async function allocateUniqueSlug(
  title: string,
  isTaken: (slug: string) => Promise<boolean>,
): Promise<string> {
  const base = slugifyTitle(title);
  if (!(await isTaken(base))) return base;
  for (let n = 2; n < 10_000; n++) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, Math.max(2, 64 - suffix.length))}${suffix}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error('could not allocate unique slug');
}
