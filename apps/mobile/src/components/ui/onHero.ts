import { createContext, useContext } from 'react';

/**
 * True inside a hero section (Card tone="hero"). Text and controls read it
 * to switch to their onHero colours, so screens never pass colours into a
 * hero section by hand.
 */
const OnHeroContext = createContext(false);

export const OnHeroProvider = OnHeroContext.Provider;

export const useOnHero = (): boolean => useContext(OnHeroContext);
