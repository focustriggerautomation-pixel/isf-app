/**
 * S7 search (HDP-07 L2). Uses the pack's pre-built index (no heavy work at start-up, HDP-30 P-02).
 * Scores each document by the share of the question's words it contains, weighted so rare words
 * count more. Accepts the top passage only when it is clearly ahead; otherwise offers the top 3.
 */
import { searchTokens } from '@isf/shared/src/helpdesk/pack';
import type { Thresholds } from '../../config';
import { stem, STOP_WORDS } from '../../text';
import type { LoadedPack } from '../../types';
import { audienceAllows } from '../s10-guard';

export interface SearchHit {
  ref: string;
  kind: 'answer' | 'content';
  score: number;
}

export type SearchResult =
  | { kind: 'hit'; hit: SearchHit }
  | { kind: 'choices'; hits: SearchHit[] }
  | { kind: 'none'; code: 'NO_RESULT' | 'INDEX_MISSING'; topic: string };

function visible(pack: LoadedPack, ref: string, kind: 'answer' | 'content', audience: string): boolean {
  const item =
    kind === 'answer' ? pack.body.answers.find((a) => a.answerId === ref) : pack.body.content.find((c) => c.id === ref);
  return !!item && audienceAllows(item.audience, audience);
}

/** The pack's index keyed by stem, built once per pack. */
const stemmed = new WeakMap<LoadedPack, Record<string, number[]>>();
function stemIndex(pack: LoadedPack): Record<string, number[]> {
  let idx = stemmed.get(pack);
  if (!idx) {
    idx = {};
    for (const [term, list] of Object.entries(pack.body.searchIndex.terms)) {
      const k = stem(term);
      idx[k] = [...new Set([...(idx[k] ?? []), ...list])];
    }
    stemmed.set(pack, idx);
  }
  return idx;
}

export function search(text: string, pack: LoadedPack, audience: string, t: Thresholds): SearchResult {
  const { docs } = pack.body.searchIndex;
  const terms = stemIndex(pack);
  const tokens = [
    ...new Set(
      searchTokens(text)
        .filter((w) => !STOP_WORDS.has(w))
        .map(stem),
    ),
  ];
  // Topic guess for unmatched counts: only a word from the pack's own approved vocabulary, never a raw
  // word the user typed (a name or number would otherwise end up in a counter; HDP-18).
  const known = tokens.filter((tok) => terms[tok]?.length).sort((a, b) => terms[a]!.length - terms[b]!.length);
  const topic = known[0] ?? 'none';
  if (docs.length === 0) return { kind: 'none', code: 'INDEX_MISSING', topic };
  if (tokens.length === 0) return { kind: 'none', code: 'NO_RESULT', topic };

  const weight = (tok: string) => Math.log(1 + docs.length / (terms[tok]?.length ?? docs.length));
  const total = tokens.reduce((n, tok) => n + weight(tok), 0) || 1;
  const scores = new Map<number, number>();
  for (const tok of tokens) for (const d of terms[tok] ?? []) scores.set(d, (scores.get(d) ?? 0) + weight(tok) / total);

  const hits = [...scores.entries()]
    .map(([i, score]) => ({ ref: docs[i]!.ref, kind: docs[i]!.kind, score }))
    .filter((h) => visible(pack, h.ref, h.kind, audience))
    .sort((a, b) => b.score - a.score);
  const [best, next] = hits;
  if (!best || best.score < t.l2Choose) return { kind: 'none', code: 'NO_RESULT', topic };
  if (best.score >= t.l2Accept && best.score - (next?.score ?? 0) >= t.l2Margin) return { kind: 'hit', hit: best };
  return { kind: 'choices', hits: hits.filter((h) => h.score >= t.l2Choose).slice(0, 3) };
}
