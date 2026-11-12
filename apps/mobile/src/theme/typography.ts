import type { TextStyle } from 'react-native';

export type TextVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'subtitle'
  | 'eyebrow'
  | 'body'
  | 'bodyStrong'
  | 'label'
  | 'button'
  | 'badge'
  | 'caption'
  | 'figure'
  | 'person';

/**
 * Inter for the whole interface, as in most work apps: screen titles,
 * headings, text, buttons and labels. Libre Baskerville, the event website's
 * serif, is kept for the event's own name and edition (display, subtitle).
 * Each weight is its own font file (loaded in app/_layout.tsx), so styles pick
 * a family instead of setting fontWeight — Android cannot synthesise weights
 * for bundled fonts.
 */
export const fonts = {
  serif: 'LibreBaskerville_700Bold',
  serifRegular: 'LibreBaskerville_400Regular',
  serifItalic: 'LibreBaskerville_400Regular_Italic',
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemiBold: 'Inter_600SemiBold',
  sansBold: 'Inter_700Bold',
} as const;

/** Sizes scale with the user's font-size setting; never disable font scaling. */
export const typography: Record<TextVariant, TextStyle> = {
  /** The event name on hero cards (website serif). */
  display: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 38 },
  /** Screen titles: the serif speaks for the event (canvas "Screen title", Baskerville 28/34). */
  title: { fontFamily: fonts.serifRegular, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  /** Section headings: Inter does the work (canvas "Section", Inter 600 17/22). */
  heading: { fontFamily: fonts.sansSemiBold, fontSize: 17, lineHeight: 22 },
  /** A person or a place: "Arjun Rao", "Convention Hall B" (canvas, Baskerville 22/28). */
  person: { fontFamily: fonts.serifRegular, fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
  /** Italic serif line under a hero title ("Startup Jathara @ Dandakaranya"). */
  subtitle: { fontFamily: fonts.serifItalic, fontSize: 18, lineHeight: 26 },
  /** Small, widely tracked uppercase label above a heading. */
  eyebrow: { fontFamily: fonts.sansBold, fontSize: 11, lineHeight: 16, letterSpacing: 2.4, textTransform: 'uppercase' },
  body: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.sansSemiBold, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: fonts.sansSemiBold, fontSize: 14, lineHeight: 20 },
  button: { fontFamily: fonts.sansBold, fontSize: 16, lineHeight: 20, letterSpacing: 0.1 },
  badge: { fontFamily: fonts.sansSemiBold, fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
  caption: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18 },
  /** Big numbers on dashboard cards. */
  figure: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
};
