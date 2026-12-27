export type MobilePlatform = 'ios' | 'android' | 'desktop';

export interface InAppBrowserInfo {
  isInApp: boolean;
  appName: string | null;
  platform: MobilePlatform;
  isStandalone: boolean;
  androidIntentUrl: string | null;
  hashTooLongForIntent: boolean;
  targetUrl: string;
  hasSharedMatch: boolean;
}

const MAX_INTENT_QUERY_LENGTH = 3800;
const MATCH_HASH_KEY = 'match=';

let capturedInitialUrl: string | null = null;

/**
 * Captures window.location.href before any mount effect strips #match=... / ?match=...
 * so breaking out of an in-app browser preserves shared match links.
 */
export function captureInitialLaunchUrl(): string {
  if (typeof window === 'undefined') return '';
  if (capturedInitialUrl === null) {
    capturedInitialUrl = window.location.href;
  }
  return capturedInitialUrl;
}

export function getBreakoutTargetUrl(): string {
  if (typeof window === 'undefined') return '';
  return capturedInitialUrl || window.location.href;
}

export function hasSharedMatchInUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.searchParams.has('match') && parsed.searchParams.get('match')) {
      return true;
    }
    const rawHash = parsed.hash.startsWith('#')
      ? parsed.hash.slice(1)
      : parsed.hash;
    const idx = rawHash.indexOf(MATCH_HASH_KEY);
    if (idx === -1) return false;
    const rest = rawHash.slice(idx + MATCH_HASH_KEY.length);
    const ampIdx = rest.indexOf('&');
    const payload = ampIdx === -1 ? rest : rest.slice(0, ampIdx);
    return payload.length > 0;
  } catch {
    return /[#?&]match=[^&#]+/.test(url);
  }
}

export interface AndroidBreakoutResult {
  intentUrl: string | null;
  hashTooLongForIntent: boolean;
}

/**
 * Builds an Android intent:// breakout URL that avoids placing a `#fragment`
 * before `#Intent;...`, because Android's Intent.parseUri() splits on the first `#`
 * and drops/corrupts fragment data. Shared `#match=...` hashes are rewritten to
 * `?match=...` when they fit safely inside standard HTTP URI limits.
 */
export function buildAndroidBreakoutUrl(
  currentUrl: string
): AndroidBreakoutResult {
  try {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { intentUrl: null, hashTooLongForIntent: false };
    }

    const scheme = parsed.protocol.slice(0, -1); // 'http' | 'https'
    const target = new URL(currentUrl);

    if (parsed.hash && parsed.hash !== '#') {
      const rawHash = parsed.hash.startsWith('#')
        ? parsed.hash.slice(1)
        : parsed.hash;
      const matchIdx = rawHash.indexOf(MATCH_HASH_KEY);

      if (matchIdx !== -1) {
        let payload = rawHash.slice(matchIdx + MATCH_HASH_KEY.length);
        const ampIdx = payload.indexOf('&');
        if (ampIdx !== -1) {
          payload = payload.slice(0, ampIdx);
        }

        if (payload) {
          let decoded = payload;
          try {
            decoded = decodeURIComponent(payload);
          } catch {
            decoded = payload;
          }
          target.searchParams.set('match', decoded);
          target.hash = '';

          const pathAndSearch = `${target.pathname}${target.search}`;
          if (pathAndSearch.length > MAX_INTENT_QUERY_LENGTH) {
            return { intentUrl: null, hashTooLongForIntent: true };
          }
        } else {
          target.hash = '';
        }
      } else {
        target.hash = '';
      }
    }

    const hostPathSearch = `${target.host}${target.pathname}${target.search}`;
    const fallbackUrl = encodeURIComponent(currentUrl);
    const intentUrl = `intent://${hostPathSearch}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=${fallbackUrl};end`;

    return { intentUrl, hashTooLongForIntent: false };
  } catch {
    return { intentUrl: null, hashTooLongForIntent: false };
  }
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function detectInAppBrowserFromUserAgent(ua: string): {
  isInApp: boolean;
  appName: string | null;
  platform: MobilePlatform;
} {
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const platform: MobilePlatform = isIOS
    ? 'ios'
    : isAndroid
      ? 'android'
      : 'desktop';

  let appName: string | null = null;

  if (/WhatsApp/i.test(ua)) {
    appName = 'WhatsApp';
  } else if (/Instagram/i.test(ua)) {
    appName = 'Instagram';
  } else if (/Barcelona/i.test(ua)) {
    appName = 'Threads';
  } else if (
    /Messenger|FBAN\/Messenger|FBAN\/Orca|Orca-Android|FB_IAB\/MESSENGER|MessengerLite|FBAN\/EMA/i.test(
      ua
    )
  ) {
    appName = 'Messenger';
  } else if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) {
    appName = 'Facebook';
  } else if (/BytedanceWebview|TikTok|musical_ly|Trill/i.test(ua)) {
    appName = 'TikTok';
  } else if (/Snapchat/i.test(ua)) {
    appName = 'Snapchat';
  } else if (/LinkedInApp/i.test(ua)) {
    appName = 'LinkedIn';
  } else if (/Telegram/i.test(ua)) {
    appName = 'Telegram';
  } else if (/Discord/i.test(ua)) {
    appName = 'Discord';
  } else if (/Viber/i.test(ua)) {
    appName = 'Viber';
  } else if (/MicroMessenger/i.test(ua)) {
    appName = 'WeChat';
  } else if (/Line\//i.test(ua)) {
    appName = 'LINE';
  } else if (/Pinterest/i.test(ua)) {
    appName = 'Pinterest';
  } else if (/Slack/i.test(ua)) {
    appName = 'Slack';
  } else if (/Teams\//i.test(ua)) {
    appName = 'Microsoft Teams';
  } else if (/Twitter|TwitterAndroid/i.test(ua)) {
    appName = 'X (Twitter)';
  } else if (isIOS && /\bGSA\//i.test(ua)) {
    appName = 'Google';
  } else if (isAndroid && /; wv\)/i.test(ua)) {
    appName = 'In-App Browser';
  } else if (
    isIOS &&
    !/(Safari|CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo)\//i.test(ua)
  ) {
    appName = 'In-App Browser';
  }

  return {
    isInApp: appName !== null,
    appName,
    platform,
  };
}

export function detectInAppBrowser(): InAppBrowserInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isInApp: false,
      appName: null,
      platform: 'desktop',
      isStandalone: false,
      androidIntentUrl: null,
      hashTooLongForIntent: false,
      targetUrl: '',
      hasSharedMatch: false,
    };
  }

  const targetUrl = captureInitialLaunchUrl();
  const hasSharedMatch = hasSharedMatchInUrl(targetUrl);
  const ua = navigator.userAgent || '';
  const isStandalone = isStandaloneDisplayMode();
  const { isInApp: uaInApp, appName, platform } =
    detectInAppBrowserFromUserAgent(ua);

  if (isStandalone) {
    return {
      isInApp: false,
      appName: null,
      platform,
      isStandalone: true,
      androidIntentUrl: null,
      hashTooLongForIntent: false,
      targetUrl,
      hasSharedMatch,
    };
  }

  const androidBreakout =
    uaInApp && platform === 'android'
      ? buildAndroidBreakoutUrl(targetUrl)
      : { intentUrl: null, hashTooLongForIntent: false };

  return {
    isInApp: uaInApp,
    appName,
    platform,
    isStandalone: false,
    androidIntentUrl: androidBreakout.intentUrl,
    hashTooLongForIntent: androidBreakout.hashTooLongForIntent,
    targetUrl,
    hasSharedMatch,
  };
}
