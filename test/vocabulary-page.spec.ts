import { describe, expect, it } from 'vitest';
import { pageOf, VocabularySort, type Entry } from '../src/vocabulary/page.js';

interface Row {
  id: string;
  source: string;
  target: string;
  enabled?: boolean;
  applied?: number;
  last?: string;
}

const entry = (r: Row): Entry => ({
  id: r.id,
  enabled: r.enabled ?? true,
  isPhrase: r.source.includes(' '),
  texts: [r.source, r.target],
  name: r.source,
  used: r.applied ?? 0,
  lastUsedAt: r.last ? new Date(r.last) : null,
});

const rows: Row[] = [
  { id: '01A', source: 'ओडर', target: 'order', applied: 8, last: '2026-12-01T00:00:00Z' },
  { id: '01B', source: 'ऑर्डर नंबर', target: 'order number', applied: 2, last: '2026-12-05T00:00:00Z' },
  { id: '01C', source: 'तहसील', target: 'tehsil', applied: 8 },
  { id: '01D', source: 'जिला', target: 'zila', enabled: false },
  { id: '01E', source: 'हकीम सुलेमान', target: 'Hakim Suleman', applied: 1 },
];
const ids = (page: { items: Row[] }) => page.items.map((r) => r.id);

describe('a vocabulary page', () => {
  it('is the most used first by default, 25 at a time, with the total', () => {
    const page = pageOf(rows, entry, null, null, null, null);
    expect(ids(page)).toEqual(['01A', '01C', '01B', '01E', '01D']);
    expect(page).toMatchObject({ total: 5, offset: 0, limit: 25 });
  });

  it('pages through with offset and limit; the total stays the whole match', () => {
    const second = pageOf(rows, entry, null, VocabularySort.NEWEST, 2, 2);
    expect(ids(second)).toEqual(['01C', '01B']);
    expect(second.total).toBe(5);
    expect(pageOf(rows, entry, null, null, 10, 2).items).toEqual([]);
  });

  it('searches either script, case ignored, every word', () => {
    expect(ids(pageOf(rows, entry, { query: 'ORDER' }, null, 0, 10))).toEqual(['01A', '01B']);
    expect(ids(pageOf(rows, entry, { query: 'नंबर' }, null, 0, 10))).toEqual(['01B']);
    expect(ids(pageOf(rows, entry, { query: 'order  number' }, null, 0, 10))).toEqual(['01B']);
    expect(ids(pageOf(rows, entry, { query: 'suleman hakim' }, null, 0, 10))).toEqual(['01E']);
    expect(pageOf(rows, entry, { query: 'triphala' }, null, 0, 10).total).toBe(0);
  });

  it('filters on, off, phrases and words', () => {
    expect(ids(pageOf(rows, entry, { enabled: false }, null, 0, 10))).toEqual(['01D']);
    expect(ids(pageOf(rows, entry, { phrase: true }, VocabularySort.A_TO_Z, 0, 10))).toEqual(['01B', '01E']);
    expect(pageOf(rows, entry, { phrase: false, enabled: true }, null, 0, 10).total).toBe(2);
  });

  it('sorts by the last use, never-used last, and alphabetically', () => {
    expect(ids(pageOf(rows, entry, null, VocabularySort.RECENT, 0, 2))).toEqual(['01B', '01A']);
    expect(ids(pageOf(rows, entry, null, VocabularySort.A_TO_Z, 0, 10))).toHaveLength(5);
  });

  it('refuses a bad offset or limit', () => {
    expect(() => pageOf(rows, entry, null, null, -1, 10)).toThrow(/offset/);
    expect(() => pageOf(rows, entry, null, null, 0, 0)).toThrow(/limit/);
    expect(() => pageOf(rows, entry, null, null, 0, 101)).toThrow(/limit/);
  });
});
