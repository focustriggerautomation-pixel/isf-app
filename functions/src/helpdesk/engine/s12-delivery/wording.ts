/**
 * Fixed wording comes from the pack's templates (organiser-approved). A production pack cannot be
 * activated without every template (stage P5), so the defaults below appear only in development
 * and tests. They state no event facts.
 */
import type { HelpdeskTemplateKey } from '@isf/shared/src/helpdesk/pack';
import type { LoadedPack } from '../../types';

const DEVELOPMENT_DEFAULTS: Record<HelpdeskTemplateKey, string> = {
  greeting: 'Hello. Ask me about the event.',
  disclosure: 'Answers come from published event information.',
  refusal: 'I can’t help with that here. Please ask about the event, or contact the help desk.',
  off_topic: 'I can only help with questions about the event.',
  not_published: 'That information is not available or not published yet.',
  choose: 'Which of these did you mean?',
  sign_in: 'Please sign in to the app to see your own information.',
  unavailable: 'Your information is unavailable right now. Please try again later or contact the help desk.',
  no_record: 'I could not find that information for your account.',
  secret_warning: 'Please do not share passwords or codes here. They are not needed and are not stored.',
  handover: 'You can send this to the help desk team.',
  handover_sent: 'Your request was sent to the help desk team.',
  handover_failed: 'Your request was not sent. Please try again, or contact the help desk.',
  error: 'Something went wrong. Please try again, or contact the help desk.',
  wa_verify_prompt: 'To use the help desk on WhatsApp, enter the 6-digit code we just sent you.',
  wa_code_wrong: 'That code is not right. Please check it and try again.',
  wa_locked: 'Too many attempts. Please try again later.',
  wa_verified: 'Thank you, your number is verified for this event.',
  // No promise of a response time (HR-H-05).
  wa_takeover_requested:
    'We have asked a member of the help desk team to reply here. Until then, the automatic help desk keeps answering.',
  wa_opted_out:
    'You will not get updates from us on WhatsApp. You can still ask questions here. Send START to get updates again.',
  wa_opted_in: 'You will get event updates from us on WhatsApp. Send STOP at any time to stop them.',
};

/** Template text in the pack's default language (English only at launch, OS-31). */
export function wording(pack: LoadedPack | null, key: HelpdeskTemplateKey): string {
  if (!pack) return DEVELOPMENT_DEFAULTS[key];
  const lang = pack.body.event.defaultLanguage;
  const text =
    key === 'greeting' || key === 'disclosure' ? pack.body.branding[key][lang] : pack.body.templates[key]?.[lang];
  return text ?? DEVELOPMENT_DEFAULTS[key];
}
