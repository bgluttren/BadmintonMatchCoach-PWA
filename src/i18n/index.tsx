import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { BUILTIN_METAS, BUILTIN_PACKS } from './builtin';
import { en } from './en';

const ACTIVE_LANG_KEY = 'badminton_match_coach_lang_active_v1';
const CACHED_PACKS_KEY = 'badminton_match_coach_lang_packs_v2';
const SITE_MANIFEST_KEY = 'badminton_match_coach_lang_manifest_v2';

export interface LanguagePackMeta {
  code: string;
  name: string;
  nativeName: string;
  url?: string;
}

export interface StoredLanguagePack {
  meta: LanguagePackMeta;
  dictionary: Record<string, unknown>;
  updatedAt: number;
}

interface ManifestResponse {
  languages?: LanguagePackMeta[];
}

interface I18nContextValue {
  lang: string;
  activeMeta: LanguagePackMeta;
  availableLanguages: LanguagePackMeta[];
  cachedCodes: string[];
  isLoadingLang: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  tList: (key: string) => string[];
  selectLanguage: (code: string) => Promise<{ ok: boolean; error?: string }>;
  loadLanguageFromUrl: (
    url: string
  ) => Promise<{ ok: boolean; meta?: LanguagePackMeta; error?: string }>;
  importLanguageFromFile: (
    file: File
  ) => Promise<{ ok: boolean; meta?: LanguagePackMeta; error?: string }>;
  refreshManifest: () => Promise<LanguagePackMeta[]>;
  downloadEnglishTemplate: () => void;
}

function resolveSiteLocaleUrl(url: string): string {
  return url.startsWith('/locales/')
    ? `${import.meta.env.BASE_URL}${url.slice(1)}`
    : url;
}

function readActiveLangCode(): string {
  try {
    const stored = localStorage.getItem(ACTIVE_LANG_KEY);
    if (stored && BUILTIN_PACKS[stored.toLowerCase()]) {
      return stored.toLowerCase();
    }
    return stored || 'en';
  } catch {
    return 'en';
  }
}

function readCachedPacks(): Record<string, StoredLanguagePack> {
  try {
    localStorage.removeItem('badminton_match_coach_lang_packs_v1');
    localStorage.removeItem('badminton_match_coach_lang_manifest_v1');
    const raw = localStorage.getItem(CACHED_PACKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredLanguagePack>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedPacks(packs: Record<string, StoredLanguagePack>): void {
  try {
    localStorage.setItem(CACHED_PACKS_KEY, JSON.stringify(packs));
  } catch {
    // Ignore quota errors
  }
}

function readCachedManifest(): LanguagePackMeta[] {
  try {
    const raw = localStorage.getItem(SITE_MANIFEST_KEY);
    if (!raw) return BUILTIN_METAS;
    const parsed = JSON.parse(raw) as LanguagePackMeta[];
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : BUILTIN_METAS;
  } catch {
    return BUILTIN_METAS;
  }
}

function writeCachedManifest(list: LanguagePackMeta[]): void {
  try {
    localStorage.setItem(SITE_MANIFEST_KEY, JSON.stringify(list));
  } catch {
    // Ignore
  }
}

function getNestedValue(obj: unknown, path: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function interpolate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`
  );
}

function isValidDictionary(data: unknown): data is Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const record = data as Record<string, unknown>;
  return (
    typeof record.common === 'object' ||
    typeof record.setup === 'object' ||
    typeof record.court === 'object'
  );
}

function inferMetaFromPayload(
  payload: Record<string, unknown>,
  fallbackCode: string
): LanguagePackMeta {
  const rawMeta = payload._meta;
  if (rawMeta && typeof rawMeta === 'object') {
    const m = rawMeta as Record<string, unknown>;
    const code =
      typeof m.code === 'string' && m.code.trim()
        ? m.code.trim().toLowerCase()
        : fallbackCode;
    const name =
      typeof m.name === 'string' && m.name.trim()
        ? m.name.trim()
        : code.toUpperCase();
    const nativeName =
      typeof m.nativeName === 'string' && m.nativeName.trim()
        ? m.nativeName.trim()
        : name;
    return { code, name, nativeName };
  }
  return {
    code: fallbackCode,
    name: fallbackCode.toUpperCase(),
    nativeName: fallbackCode.toUpperCase(),
  };
}

function inferCodeFromPath(pathOrUrl: string): string {
  const match = pathOrUrl.match(/\/([a-z]{2,8}(?:-[a-z0-9]+)?)\.json/i);
  if (match && match[1]) return match[1].toLowerCase();
  const fileMatch = pathOrUrl.match(/^([a-z]{2,8}(?:-[a-z0-9]+)?)\.json$/i);
  if (fileMatch && fileMatch[1]) return fileMatch[1].toLowerCase();
  return `custom_${Date.now().toString(36).slice(-4)}`;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLang] = useState<string>(() => readActiveLangCode());
  const [cachedPacks, setCachedPacks] = useState<
    Record<string, StoredLanguagePack>
  >(() => readCachedPacks());
  const [manifestLanguages, setManifestLanguages] = useState<
    LanguagePackMeta[]
  >(() => readCachedManifest());
  const [isLoadingLang, setIsLoadingLang] = useState(false);

  const refreshManifest = useCallback(async (): Promise<LanguagePackMeta[]> => {
    try {
      const res = await fetch(resolveSiteLocaleUrl('/locales/manifest.json'), {
        cache: 'no-store',
      });
      if (!res.ok) return manifestLanguages;
      const json = (await res.json()) as ManifestResponse;
      if (Array.isArray(json.languages)) {
        const cleaned = json.languages.filter(
          (l) => l && typeof l.code === 'string' && typeof l.name === 'string'
        );
        if (cleaned.length > 0) {
          setManifestLanguages(cleaned);
          writeCachedManifest(cleaned);
          return cleaned;
        }
      }
    } catch {
      // Offline fallback
    }
    return manifestLanguages;
  }, [manifestLanguages]);

  useEffect(() => {
    document.documentElement.lang = lang || 'en';
  }, [lang]);

  const activeDictionary = useMemo<Record<string, unknown>>(() => {
    if (BUILTIN_PACKS[lang]) {
      return BUILTIN_PACKS[lang];
    }
    return (
      cachedPacks[lang]?.dictionary ??
      BUILTIN_PACKS.en ??
      (en as unknown as Record<string, unknown>)
    );
  }, [lang, cachedPacks]);

  const availableLanguages = useMemo<LanguagePackMeta[]>(() => {
    const map = new Map<string, LanguagePackMeta>();
    BUILTIN_METAS.forEach((m) => map.set(m.code, m));
    manifestLanguages.forEach((m) => {
      const code = m.code.toLowerCase();
      map.set(code, { ...m, code });
    });
    Object.values(cachedPacks).forEach((pack) => {
      if (!map.has(pack.meta.code)) {
        map.set(pack.meta.code, pack.meta);
      }
    });
    return Array.from(map.values());
  }, [manifestLanguages, cachedPacks]);

  const activeMeta = useMemo<LanguagePackMeta>(() => {
    return (
      availableLanguages.find((l) => l.code === lang) ??
      cachedPacks[lang]?.meta ??
      BUILTIN_METAS[0]
    );
  }, [availableLanguages, cachedPacks, lang]);

  const cachedCodes = useMemo(
    () => ['en', 'sv', ...Object.keys(cachedPacks)],
    [cachedPacks]
  );

  const activatePack = useCallback(
    (meta: LanguagePackMeta, dictionary: Record<string, unknown>) => {
      const normalizedCode = meta.code.toLowerCase();
      const nextMeta = { ...meta, code: normalizedCode };
      if (BUILTIN_PACKS[normalizedCode]) {
        setLang(normalizedCode);
        try {
          localStorage.setItem(ACTIVE_LANG_KEY, normalizedCode);
        } catch {
          // Ignore
        }
        return;
      }
      setCachedPacks((prev) => {
        const updated = {
          ...prev,
          [normalizedCode]: {
            meta: nextMeta,
            dictionary,
            updatedAt: Date.now(),
          },
        };
        writeCachedPacks(updated);
        return updated;
      });
      setLang(normalizedCode);
      try {
        localStorage.setItem(ACTIVE_LANG_KEY, normalizedCode);
      } catch {
        // Ignore
      }
    },
    []
  );

  const loadLanguageFromUrl = useCallback(
    async (
      url: string,
      overrideMeta?: LanguagePackMeta
    ): Promise<{ ok: boolean; meta?: LanguagePackMeta; error?: string }> => {
      const trimmed = url.trim();
      if (!trimmed) {
        return { ok: false, error: 'URL required' };
      }
      setIsLoadingLang(true);
      try {
        const res = await fetch(trimmed, { cache: 'no-store' });
        if (!res.ok) {
          return { ok: false, error: `HTTP ${res.status}` };
        }
        const json: unknown = await res.json();
        if (!isValidDictionary(json)) {
          return { ok: false, error: 'invalid' };
        }
        const inferred = inferMetaFromPayload(json, inferCodeFromPath(trimmed));
        const finalMeta: LanguagePackMeta = {
          ...(overrideMeta ?? inferred),
          url: trimmed,
        };
        activatePack(finalMeta, json);
        return { ok: true, meta: finalMeta };
      } catch {
        return { ok: false, error: 'fetch_failed' };
      } finally {
        setIsLoadingLang(false);
      }
    },
    [activatePack]
  );

  // On mount, refresh manifest in background without blocking offline usage
  useEffect(() => {
    void refreshManifest();
  }, [refreshManifest]);

  const selectLanguage = useCallback(
    async (code: string): Promise<{ ok: boolean; error?: string }> => {
      const normalized = code.toLowerCase();
      if (BUILTIN_PACKS[normalized]) {
        setLang(normalized);
        try {
          localStorage.setItem(ACTIVE_LANG_KEY, normalized);
        } catch {
          // Ignore
        }
        return { ok: true };
      }

      const existing = cachedPacks[normalized];
      const meta =
        availableLanguages.find((l) => l.code === normalized) ?? existing?.meta;
      const targetUrl = resolveSiteLocaleUrl(
        meta?.url ?? `/locales/${normalized}.json`
      );

      if (navigator.onLine && targetUrl) {
        const result = await loadLanguageFromUrl(targetUrl, meta);
        if (result.ok) {
          return { ok: true };
        }
        if (!existing) {
          return { ok: false, error: result.error };
        }
      }

      if (existing) {
        setLang(normalized);
        try {
          localStorage.setItem(ACTIVE_LANG_KEY, normalized);
        } catch {
          // Ignore
        }
        return { ok: true };
      }

      return { ok: false, error: 'not_found' };
    },
    [cachedPacks, availableLanguages, loadLanguageFromUrl]
  );

  const importLanguageFromFile = useCallback(
    async (
      file: File
    ): Promise<{ ok: boolean; meta?: LanguagePackMeta; error?: string }> => {
      try {
        const text = await file.text();
        const json: unknown = JSON.parse(text);
        if (!isValidDictionary(json)) {
          return { ok: false, error: 'invalid_format' };
        }
        const inferred = inferMetaFromPayload(
          json as Record<string, unknown>,
          inferCodeFromPath(file.name)
        );
        activatePack(inferred, json as Record<string, unknown>);
        return { ok: true, meta: inferred };
      } catch {
        return { ok: false, error: 'parse_failed' };
      }
    },
    [activatePack]
  );

  const downloadEnglishTemplate = useCallback(() => {
    try {
      const dataStr =
        'data:text/json;charset=utf-8,' +
        encodeURIComponent(JSON.stringify(en, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', 'badminton_match_coach_en.json');
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch {
      // Ignore
    }
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      const val = getNestedValue(activeDictionary, key);
      if (typeof val === 'string') {
        return interpolate(val, params);
      }
      const fallbackVal = getNestedValue(
        BUILTIN_PACKS.en ?? en,
        key
      );
      if (typeof fallbackVal === 'string') {
        return interpolate(fallbackVal, params);
      }
      return key;
    },
    [activeDictionary]
  );

  const tList = useCallback(
    (key: string): string[] => {
      const val = getNestedValue(activeDictionary, key);
      if (Array.isArray(val)) {
        return val.map((item) => (typeof item === 'string' ? item : String(item)));
      }
      const fallbackVal = getNestedValue(
        BUILTIN_PACKS.en ?? en,
        key
      );
      if (Array.isArray(fallbackVal)) {
        return fallbackVal.map((item) =>
          typeof item === 'string' ? item : String(item)
        );
      }
      return [];
    },
    [activeDictionary]
  );

  const value = useMemo(
    () => ({
      lang,
      activeMeta,
      availableLanguages,
      cachedCodes,
      isLoadingLang,
      t,
      tList,
      selectLanguage,
      loadLanguageFromUrl,
      importLanguageFromFile,
      refreshManifest,
      downloadEnglishTemplate,
    }),
    [
      lang,
      activeMeta,
      availableLanguages,
      cachedCodes,
      isLoadingLang,
      t,
      tList,
      selectLanguage,
      loadLanguageFromUrl,
      importLanguageFromFile,
      refreshManifest,
      downloadEnglishTemplate,
    ]
  );

    return (
      <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
    );
};

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used-within an I18nProvider');
  }
  (window as unknown as { __I18N__?: unknown }).__I18N__ = context;
  return context;
}
