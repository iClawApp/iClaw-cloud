/**
 * Auto keywords for gallery search — derived from fields users already fill in.
 */

export function buildTemplateSearchTokens(fields: {
  title: string;
  tagline: string;
  category: string;
  forWhom: string;
}): string[] {
  const raw = [fields.title, fields.tagline, fields.category, fields.forWhom].join(' ');
  const tokens = new Set<string>();
  for (const part of raw.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    const word = part.trim();
    if (word.length >= 2) tokens.add(word);
  }
  return [...tokens].slice(0, 40);
}
