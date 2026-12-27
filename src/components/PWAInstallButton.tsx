import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isInApp, install } = usePWAInstall();
  const { t } = useI18n();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [showGuide]);

  if (isInstalled || isInApp) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 active:scale-[0.98] whitespace-nowrap shrink-0 sm:min-h-[44px] sm:gap-2 sm:px-4 sm:py-2 sm:text-sm"
      >
        <Download className="h-4 w-4" />
        <span>{t('pwa.installApp')}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-100 transition-colors hover:border-emerald-500/60 hover:bg-emerald-900/60 whitespace-nowrap shrink-0 sm:min-h-[44px] sm:px-3.5 sm:py-2"
      >
        {isIOS ? (
          <Share className="h-3.5 w-3.5 text-emerald-400" />
        ) : (
          <Download className="h-3.5 w-3.5 text-emerald-400" />
        )}
        <span className={isIOS ? '' : 'hidden sm:inline'}>
          {isIOS ? t('pwa.installOnIOS') : t('pwa.installGuideBtn')}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-emerald-800/70 bg-[#0B241E] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-50 leading-snug">
                {isIOS ? t('pwa.iosGuideTitle') : t('pwa.browserGuideTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl bg-emerald-950 text-emerald-200 hover:bg-emerald-900"
                aria-label={t('common.close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <>
                <p className="mt-3 text-sm leading-relaxed text-emerald-100/80">
                  {t('pwa.iosStep1')}{' '}
                  <strong className="text-white">{t('pwa.iosStep1Bold')}</strong>{' '}
                  {t('pwa.iosStep1End')}
                  <br />
                  {t('pwa.iosStep2')}{' '}
                  <strong className="text-white">{t('pwa.iosStep2Bold')}</strong>{' '}
                  {t('pwa.iosStep2End')}
                </p>
                <p className="mt-3 rounded-xl border border-emerald-800/60 bg-[#061814] px-3 py-2 text-xs leading-relaxed text-emerald-200/80">
                  {t('pwa.iosBottomBarTip')}
                </p>
              </>
            ) : (
              <>
                <p className="mt-2.5 text-sm leading-relaxed text-emerald-100/80">
                  {t('pwa.browserGuideIntro')}
                </p>
                <ul className="mt-3.5 space-y-2 rounded-xl border border-emerald-800/60 bg-[#061814] p-3.5 text-xs leading-relaxed text-emerald-100/85">
                  <li>{t('pwa.browserGuideChrome')}</li>
                  <li>{t('pwa.browserGuideSamsung')}</li>
                  <li>{t('pwa.browserGuideFirefox')}</li>
                  <li>{t('pwa.browserGuideSafariMac')}</li>
                </ul>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
