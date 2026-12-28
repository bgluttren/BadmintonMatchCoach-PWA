import { en } from './en';
import { sv } from './sv';
import { de } from './de';
import { fr } from './fr';
import { LanguagePackMeta } from './index';

export const BUILTIN_PACKS: Record<string, Record<string, unknown>> = {
  en: en as unknown as Record<string, unknown>,
  sv: sv as unknown as Record<string, unknown>,
  de: de as unknown as Record<string, unknown>,
  fr: fr as unknown as Record<string, unknown>,
};

export const BUILTIN_METAS: LanguagePackMeta[] = [
  {
    code: 'en',
    name: 'English',
    nativeName: 'English',
  },
  {
    code: 'sv',
    name: 'Swedish',
    nativeName: 'Svenska',
  },
  {
    code: 'de',
    name: 'German',
    nativeName: 'Deutsch',
  },
  {
    code: 'fr',
    name: 'French',
    nativeName: 'Français',
  },
];
