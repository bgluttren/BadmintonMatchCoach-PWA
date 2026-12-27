import React, { useEffect, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Database,
  ExternalLink,
  Link2,
  MoreHorizontal,
  Share,
  Smartphone,
} from 'lucide-react';
import { useI18n } from '../i18n';
import {
  detectInAppBrowser,
  getBreakoutTargetUrl,
  InAppBrowserInfo,
} from '../utils/inAppBrowser';

const DISMISS_KEY = 'badminton_match_coach_iab_dismissed_v1';

export const InAppBrowserBreakout: React.FC = () => {
  const { t } = useI18n();
  const [info, setInfo] = useState<InAppBrowserInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const detected = detectInAppBrowser();
    setInfo(detected);
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === '1') {
        setDismissed(true);
      }
    } catch {
      // Ignore sessionStorage restrictions
    }
  }, []);

  if (!info || !info.isInApp || dismissed) {
    return null;
  }

  const breakoutUrl = info.targetUrl || getBreakoutTargetUrl();

  const handleCopyUrl = async () => {
    let success = false;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(breakoutUrl);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success) {
      try {
        const input = document.createElement('textarea');
        input.value = breakoutUrl;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.top = '0';
        input.style.left = '-9999px';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.focus();
        input.select();
        input.setSelectionRange(0, breakoutUrl.length);
        success = document.execCommand('copy');
        document.body.removeChild(input);
      } catch {
        success = false;
      }
    }

    if (success) {
      setCopyFailed(false);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2800);
    } else {
      setCopyFailed(true);
    }
  };

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore
    }
    setDismissed(true);
  };

  const appName =
    !info.appName || info.appName === 'In-App Browser'
      ? t('breakout.inAppBrowser')
      : info.appName;
  const isWhatsApp = info.appName === 'WhatsApp';
  const isIOS = info.platform === 'ios';
  const isAndroid = info.platform === 'android';
  const browserLabel = isIOS
    ? t('breakout.descriptionBrowserIOS')
    : t('breakout.descriptionBrowserAndroid');
  const shortBrowser = isIOS ? 'Safari' : 'Chrome';

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-[#051A15]/95 p-4 backdrop-blur-md"
      onPointerDown={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
    >
      <div className="setup-scroll-surface max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-500/40 bg-[#0B241E] p-5 shadow-2xl sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-400/15 text-amber-300">
            <Smartphone className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              {t('breakout.openedInside', { appName })}
            </div>
            <h2 className="font-display text-2xl font-bold leading-tight text-white">
              {t('breakout.title')}
            </h2>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-emerald-100/85">
          {t('breakout.descriptionPrefix')}{' '}
          <strong className="text-white">{t('common.appName')}</strong>{' '}
          {t('breakout.descriptionMiddle', { appName })}{' '}
          <strong className="text-white">{browserLabel}</strong>{' '}
          {t('breakout.descriptionSuffix')}
        </p>

        {info.hasSharedMatch && (
          <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-100">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              {isAndroid && info.hashTooLongForIntent
                ? t('breakout.sharedMatchTooLongForIntent', {
                    browser: shortBrowser,
                  })
                : t('breakout.sharedMatchPreserved', {
                    browser: shortBrowser,
                  })}
            </span>
          </div>
        )}

        {/* Why breakout matters (IndexedDB + PWA) */}
        <div className="mt-4 space-y-2 rounded-2xl border border-emerald-900/80 bg-[#061814] p-3.5 text-xs text-emerald-100/80">
          <div className="flex items-start gap-2.5">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              <strong className="text-white">{t('breakout.idbTitle')}</strong>{' '}
              {t('breakout.idbDesc', { appName })}
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <Compass className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              <strong className="text-white">{t('breakout.pwaTitle')}</strong>{' '}
              {t('breakout.pwaDesc')}
            </span>
          </div>
        </div>

        {/* Platform-specific breakout steps */}
        <div className="mt-4 rounded-2xl border border-emerald-800/70 bg-[#071E18] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-emerald-300">
            {t('breakout.howToOpen', {
              browser: isIOS ? 'Safari' : t('breakout.browser'),
            })}
          </div>
          {isIOS ? (
            <>
              <ol className="mt-2 space-y-1.5 text-xs text-emerald-100/90">
                {isWhatsApp ? (
                  <>
                    <li className="flex items-start gap-2">
                      <span className="font-mono font-bold text-emerald-300">1.</span>
                      <span>
                        {t('breakout.iosWhatsAppStep1Pre')}{' '}
                        <Share className="mx-0.5 inline h-3.5 w-3.5 text-white" />{' '}
                        {t('breakout.iosWhatsAppStep1Mid')}{' '}
                        <Compass className="mx-0.5 inline h-3.5 w-3.5 text-white" />{' '}
                        {t('breakout.iosWhatsAppStep1Post')}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono font-bold text-emerald-300">2.</span>
                      <span>
                        {t('breakout.iosWhatsAppStep2Pre')}{' '}
                        <strong className="text-white">
                          {t('breakout.iosWhatsAppStep2Bold1')}
                        </strong>
                        {t('breakout.iosWhatsAppStep2Mid')}{' '}
                        <strong className="text-white">
                          {t('breakout.iosWhatsAppStep2Bold2')}
                        </strong>
                        .
                      </span>
                    </li>
                  </>
                ) : (
                  <>
                    <li className="flex items-start gap-2">
                      <span className="font-mono font-bold text-emerald-300">1.</span>
                      <span>
                        {t('breakout.iosMetaStep1Pre')}{' '}
                        <MoreHorizontal className="mx-0.5 inline h-4 w-4 text-white" />{' '}
                        {t('breakout.iosMetaStep1Post')}
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono font-bold text-emerald-300">2.</span>
                      <span>
                        {t('breakout.iosMetaStep2Pre')}{' '}
                        <strong className="text-white">
                          {t('breakout.iosMetaStep2Bold')}
                        </strong>
                        {t('breakout.iosMetaStep2Post')}
                      </span>
                    </li>
                  </>
                )}
              </ol>
              {!isWhatsApp && (
                <p className="mt-2.5 text-[11px] leading-relaxed text-emerald-200/70">
                  {t('breakout.iosGenericTip', { appName })}
                </p>
              )}
            </>
          ) : (
            <ol className="mt-2 space-y-1.5 text-xs text-emerald-100/90">
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-emerald-300">1.</span>
                <span>
                  {t('breakout.androidStep1Pre')}{' '}
                  <strong className="text-white">
                    {t('breakout.androidStep1Bold')}
                  </strong>{' '}
                  {t('breakout.androidStep1Mid')}{' '}
                  <MoreHorizontal className="mx-0.5 inline h-4 w-4 text-white" />{' '}
                  {t('breakout.androidStep1Post')}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono font-bold text-emerald-300">2.</span>
                <span>
                  {t('breakout.androidStep2Pre')}{' '}
                  <strong className="text-white">
                    {t('breakout.androidStep2Bold1')}
                  </strong>{' '}
                  {t('breakout.androidStep2Mid')}{' '}
                  <strong className="text-white">
                    {t('breakout.androidStep2Bold2')}
                  </strong>
                  .
                </span>
              </li>
            </ol>
          )}
        </div>

        {/* Manual copy fallback if Clipboard API and execCommand are both blocked */}
        {copyFailed && (
          <div className="mt-3 rounded-xl border border-amber-400/40 bg-[#061814] p-3">
            <p className="text-[11px] text-amber-200">
              {t('breakout.copiedManualHint')}
            </p>
            <input
              type="text"
              readOnly
              value={breakoutUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-2 w-full rounded-lg border border-emerald-700/70 bg-[#0B241E] px-2.5 py-1.5 font-mono text-[11px] text-emerald-100 select-all"
            />
          </div>
        )}

        {/* Actions */}
        <div className="mt-5 space-y-2.5">
          {isAndroid && info.androidIntentUrl && (
            <a
              href={info.androidIntentUrl}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg transition-colors hover:bg-emerald-400 active:scale-[0.98]"
            >
              <ExternalLink className="h-4 w-4" />
              {t('breakout.openInSystemBrowser')}
            </a>
          )}

          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold transition-colors active:scale-[0.98] ${
              isAndroid && info.androidIntentUrl
                ? 'border border-emerald-700/80 bg-[#061814] text-emerald-200 hover:bg-emerald-950'
                : 'bg-emerald-500 text-slate-950 shadow-lg hover:bg-emerald-400'
            }`}
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 stroke-[2.5]" />
                {t('breakout.linkCopied', {
                  browser: shortBrowser,
                })}
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                {info.hasSharedMatch
                  ? t('breakout.copySharedMatchLink', {
                      browser: isIOS ? 'Safari' : t('breakout.browser'),
                    })
                  : t('breakout.copyLink', {
                      browser: isIOS ? 'Safari' : t('breakout.browser'),
                    })}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDismiss}
            className="flex min-h-[40px] w-full items-center justify-center rounded-xl text-xs font-medium text-emerald-100/60 hover:text-emerald-100"
          >
            {t('breakout.continueAnyway', { appName })}
          </button>
        </div>
      </div>
    </div>
  );
};
