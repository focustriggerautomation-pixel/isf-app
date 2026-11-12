/**
 * S9 AI step (HDP-07 L4, HDP-20). Built but switched off: the AI provider is undecided (OS-30,
 * HQ-07) and CF-01 defaults to off. Even when a pack's `features.aiStepEnabled` is true, no provider
 * is wired, so this stage only records that it was skipped. When a provider is approved, it is
 * added here behind the same signature: approved passages in, cited answer out, checker after.
 */
import type { LoadedPack } from '../../types';

export type AiResult = { kind: 'skipped'; code: 'DISABLED' | 'NO_PROVIDER' };

export function aiStep(pack: LoadedPack): AiResult {
  return { kind: 'skipped', code: pack.body.features.aiStepEnabled ? 'NO_PROVIDER' : 'DISABLED' };
}
