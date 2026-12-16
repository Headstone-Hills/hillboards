/** Words people use for things the catalog calls something else. */
const ALSO: Record<string, string> = { couch: 'sofa', tv: 'television', refrigerator: 'fridge', wc: 'toilet' };

/** Does every word of `query` appear in `text`? An empty query matches everything. */
export function matches(query: string, text: string): boolean {
  const t = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w) || (!!ALSO[w] && t.includes(ALSO[w])));
}
