/**
 * S6 matcher (HDP-07 L1). Compares the normalised question with each answer's question variants and
 * the synonym lists for its intent. Accepts one answer only when it is clearly ahead (D-014a: never
 * guess); close calls return choices. Only answers the caller's audience may see are considered.
 */
import type { PackAnswerItem } from '@isf/shared/src/helpdesk/pack';
import type { Thresholds } from '../../config';
import { normalise, similarity } from '../../text';
import type { LoadedPack } from '../../types';
import { audienceAllows } from '../s10-guard';

export type MatchResult =
  | { kind: 'match'; answer: PackAnswerItem; score: number }
  | { kind: 'ambiguous'; options: PackAnswerItem[] }
  | { kind: 'none' };

/** Prepared phrase lists per answer, cached per pack object. */
const prepared = new WeakMap<LoadedPack, { answer: PackAnswerItem; phrases: string[] }[]>();

function phrasesFor(pack: LoadedPack) {
  let list = prepared.get(pack);
  if (!list) {
    const lang = pack.body.event.defaultLanguage;
    const synonyms = new Map<string, string[]>();
    for (const s of pack.body.synonyms)
      synonyms.set(s.intent, [...(synonyms.get(s.intent) ?? []), ...(s.phrases[lang] ?? [])]);
    list = pack.body.answers.map((answer) => ({
      answer,
      phrases: [...(answer.questions[lang] ?? []), ...(synonyms.get(answer.intent) ?? [])]
        .map(normalise)
        .filter(Boolean),
    }));
    prepared.set(pack, list);
  }
  return list;
}

/**
 * `canLookup` is false for public channels and signed-out users: personal-data answers are still
 * matched for them, so the reply can be the same neutral "sign in to the app" for everyone.
 */
export function match(text: string, pack: LoadedPack, audience: string, t: Thresholds, canLookup = true): MatchResult {
  const q = normalise(text);
  if (!q) return { kind: 'none' };
  const scored = phrasesFor(pack)
    .filter((p) => audienceAllows(p.answer.audience, audience) || (!canLookup && p.answer.requiresLookup !== null))
    .map((p) => ({ answer: p.answer, score: Math.max(0, ...p.phrases.map((ph) => similarity(q, ph))) }))
    .sort((a, b) => b.score - a.score);
  const [best, next] = scored;
  if (!best || best.score < t.l1Choose) return { kind: 'none' };
  if (best.score >= t.l1Accept && best.score - (next?.score ?? 0) >= t.l1Margin) {
    return { kind: 'match', answer: best.answer, score: best.score };
  }
  const close = scored.filter((s) => s.score >= t.l1Choose && best.score - s.score < t.l1Margin * 2).slice(0, 3);
  return close.length > 1 || best.score < t.l1Accept
    ? { kind: 'ambiguous', options: close.map((c) => c.answer) }
    : { kind: 'match', answer: best.answer, score: best.score };
}

/** A menu choice (quick prompt, button, list reply) maps straight to an answer the caller may see. */
export function byId(answerId: string, pack: LoadedPack, audience: string): PackAnswerItem | null {
  const a = pack.body.answers.find((x) => x.answerId === answerId);
  return a && audienceAllows(a.audience, audience) ? a : null;
}

/** Label for an answer when offered as a choice: its first question. */
export const labelOf = (a: PackAnswerItem, lang: string) => a.questions[lang]?.[0] ?? a.intent;
