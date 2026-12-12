/**
 * One page of the glossary or of the spellings: search, filters, order and paging, done here so the
 * browser receives only the rows it shows and the total to page through, however large the table.
 */
import { invalid } from '../common/errors.js';

export enum VocabularySort {
  /** Heard or applied most first: the entries that matter in the calls. */
  MOST_USED = 'MOST_USED',
  /** Heard or applied most recently first; never-used entries last. */
  RECENT = 'RECENT',
  /** Alphabetical by the name (glossary) or by what was heard (spellings). */
  A_TO_Z = 'A_TO_Z',
  /** Added most recently first. */
  NEWEST = 'NEWEST',
}

export interface VocabularyFilter {
  /** Part of the text, in either script, case ignored; several words must all be found. */
  query?: string | null;
  enabled?: boolean | null;
  /** True: only phrases (several words); false: only single words. */
  phrase?: boolean | null;
  /** Glossary only: the language of the name. */
  language?: string | null;
}

export interface Page<T> {
  items: T[];
  /** How many entries match the filter, across all pages. */
  total: number;
  offset: number;
  limit: number;
}

/** What paging needs to know about an entry. */
export interface Entry {
  id: string;
  enabled: boolean;
  isPhrase: boolean;
  language?: string;
  /** The texts the search looks in. */
  texts: string[];
  /** The text it is sorted by alphabetically. */
  name: string;
  used: number;
  lastUsedAt: Date | null;
}

export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 100;

const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase();
const collator = new Intl.Collator(['hi', 'en'], { sensitivity: 'base', numeric: true });

const ORDER: Record<VocabularySort, (a: Entry, b: Entry) => number> = {
  [VocabularySort.MOST_USED]: (a, b) => b.used - a.used || collator.compare(a.name, b.name),
  [VocabularySort.RECENT]: (a, b) =>
    (b.lastUsedAt?.getTime() ?? -Infinity) - (a.lastUsedAt?.getTime() ?? -Infinity) ||
    collator.compare(a.name, b.name),
  [VocabularySort.A_TO_Z]: (a, b) => collator.compare(a.name, b.name) || (a.id < b.id ? -1 : 1),
  // Ids are ULIDs: they sort by the time they were made.
  [VocabularySort.NEWEST]: (a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
};

export function pageOf<T>(
  rows: T[],
  entry: (row: T) => Entry,
  filter: VocabularyFilter | null | undefined,
  sort: VocabularySort | null | undefined,
  offset: number | null | undefined,
  limit: number | null | undefined,
): Page<T> {
  const start = offset ?? 0;
  const size = limit ?? DEFAULT_LIMIT;
  if (!Number.isInteger(start) || start < 0) throw invalid('offset must be 0 or more.');
  if (!Number.isInteger(size) || size < 1 || size > MAX_LIMIT)
    throw invalid(`limit must be between 1 and ${MAX_LIMIT}.`);

  const words = fold(filter?.query ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const language = filter?.language?.trim().toLowerCase();
  const matching = rows
    .map((row) => ({ row, e: entry(row) }))
    .filter(({ e }) => {
      if (filter?.enabled != null && e.enabled !== filter.enabled) return false;
      if (filter?.phrase != null && e.isPhrase !== filter.phrase) return false;
      if (language && e.language !== language) return false;
      if (words.length === 0) return true;
      const haystack = fold(e.texts.join('\n'));
      return words.every((word) => haystack.includes(word));
    });
  matching.sort((a, b) => ORDER[sort ?? VocabularySort.MOST_USED](a.e, b.e));
  return {
    items: matching.slice(start, start + size).map(({ row }) => row),
    total: matching.length,
    offset: start,
    limit: size,
  };
}
