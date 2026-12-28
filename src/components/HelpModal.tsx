import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Hand,
  HelpCircle,
  QrCode,
  Settings2,
  Share2,
  X,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import { useI18n } from '../i18n';
import { HelpGestureKind, HelpGestureVisual } from './HelpGestureVisual';

const APP_SHARE_URL = 'https://luttren.nu/BGL/Badminton';

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenLanguage?: () => void;
  isLanguageOpen?: boolean;
}

export const HelpModal: React.FC<HelpModalProps> = ({
  isOpen,
  onClose,
  onOpenLanguage,
  isLanguageOpen = false,
}) => {
  const { t, tList, lang } = useI18n();
  const [replayCounts, setReplayCounts] = useState<
    Record<HelpGestureKind, number>
  >({
    tap: 0,
    drag: 0,
    holdPause: 0,
    swipeLeft: 0,
    swipeRight: 0,
  });
  const [linkCopied, setLinkCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen || isLanguageOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isLanguageOpen, onClose]);

  if (!isOpen) return null;

  const setupItems = tList('helpModal.sections.setup.items');
  const resultItems = tList('helpModal.sections.result.items');
  const pauseItems = tList('helpModal.sections.pause.items');

  const gestures: HelpGestureKind[] = [
    'tap',
    'drag',
    'holdPause',
    'swipeLeft',
    'swipeRight',
  ];

  const handleReplay = (kind: HelpGestureKind) => {
    setReplayCounts((prev) => ({ ...prev, [kind]: prev[kind] + 1 }));
  };

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(APP_SHARE_URL);
      setLinkCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleNativeShareApp = async () => {
    try {
      await navigator.share({
        title: t('common.appName'),
        text: t('helpModal.sections.shareApp.shareText'),
        url: APP_SHARE_URL,
      });
    } catch {
      // Cancelled or unsupported
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onPointerCancel={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-emerald-800/80 bg-[#0B241E] shadow-2xl">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-emerald-900/70 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="help-modal-title"
                className="font-display text-2xl font-bold leading-tight text-white truncate"
              >
                {t('helpModal.title')}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenLanguage && (
              <button
                type="button"
                onClick={onOpenLanguage}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-800/80 bg-[#061814] px-3 text-xs font-semibold text-emerald-100 transition-colors hover:border-emerald-500 hover:bg-emerald-950"
                aria-label={t('languageModal.buttonLabel')}
              >
                <Globe className="h-4 w-4 text-emerald-400" />
                <span className="font-mono uppercase">{lang}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-emerald-950 text-emerald-200 transition-colors hover:bg-emerald-900"
              aria-label={t('common.close')}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="setup-scroll-surface min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <p className="text-xs leading-relaxed text-emerald-100/75 sm:text-sm">
            {t('helpModal.subtitle')}
          </p>



          {/* 1. Before the Match */}
          <section className="rounded-2xl border border-emerald-900/70 bg-[#061814] p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">
                {t('helpModal.sections.setup.title')}
              </h3>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-emerald-100/80">
              {setupItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/80"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 2. On the Court (Gestures) */}
          <section className="rounded-2xl border border-emerald-900/70 bg-[#061814] p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Hand className="h-4 w-4 shrink-0 text-amber-300" />
              <h3 className="text-sm font-bold text-white">
                {t('helpModal.sections.court.title')}
              </h3>
            </div>
            <div className="space-y-2.5">
              {gestures.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleReplay(key)}
                  className="flex w-full flex-col gap-2.5 rounded-xl border border-emerald-900/60 bg-[#0B241E]/85 p-2.5 text-left transition-colors hover:border-emerald-500/45 active:scale-[0.99] min-[420px]:flex-row min-[420px]:items-center min-[420px]:gap-3.5"
                >
                  <div className="self-center min-[420px]:self-auto">
                    <HelpGestureVisual kind={key} replayKey={replayCounts[key]} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white sm:text-sm">
                      {t(`helpModal.sections.court.items.${key}.label`)}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-emerald-100/75">
                      {t(`helpModal.sections.court.items.${key}.desc`)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 3. Finishing a Rally */}
          <section className="rounded-2xl border border-emerald-900/70 bg-[#061814] p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">
                {t('helpModal.sections.result.title')}
              </h3>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-emerald-100/80">
              {resultItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/80"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 4. Pause Menu & Analysis */}
          <section className="rounded-2xl border border-emerald-900/70 bg-[#061814] p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 shrink-0 text-cyan-300" />
              <h3 className="text-sm font-bold text-white">
                {t('helpModal.sections.pause.title')}
              </h3>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-emerald-100/80">
              {pauseItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300/80"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 5. Share the App (QR Code) */}
          <section className="rounded-2xl border border-emerald-500/35 bg-[#061814] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 shrink-0 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">
                {t('helpModal.sections.shareApp.title')}
              </h3>
            </div>
            <div className="flex flex-col items-center gap-3.5 sm:flex-row sm:items-center">
              <div className="shrink-0 rounded-2xl bg-white p-2.5 shadow-md">
                <QRCodeSVG
                  value={APP_SHARE_URL}
                  size={124}
                  level="M"
                  marginSize={1}
                  bgColor="#FFFFFF"
                  fgColor="#051A15"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                <p className="text-xs leading-relaxed text-emerald-100/80">
                  {t('helpModal.sections.shareApp.desc')}
                </p>
                <div className="rounded-xl border border-emerald-800/70 bg-[#0B241E] px-2.5 py-1.5 font-mono text-[11px] font-medium text-emerald-200 break-all select-text">
                  {APP_SHARE_URL}
                </div>
                <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
                  <button
                    type="button"
                    onClick={() => void handleCopyAppUrl()}
                    className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400"
                  >
                    {linkCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                        {t('shareModal.copiedBtn')}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        {t('shareModal.copyLinkBtn')}
                      </>
                    )}
                  </button>
                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={() => void handleNativeShareApp()}
                      className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-emerald-700/70 bg-[#0B241E] px-3 text-xs font-semibold text-emerald-100 transition-colors hover:border-emerald-400 hover:bg-emerald-950"
                    >
                      <Share2 className="h-3.5 w-3.5 text-emerald-400" />
                      {t('common.shareMatch')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          <p className="rounded-xl border border-emerald-800/60 bg-emerald-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200/90">
            {t('helpModal.tip')}
          </p>

          {/* Copyright & Contact */}
          <div className="border-t border-emerald-900/60 pt-3 text-center text-[11px] leading-relaxed text-emerald-200/70 space-y-1.5">
            <p className="text-emerald-200/60 text-[10px] leading-tight">
              {t('helpModal.disclaimer')}
            </p>
            <div>{t('helpModal.copyright')}</div>
            <a
              href="mailto:bo-goran@luttren.nu"
              className="mt-0.5 inline-block font-mono text-emerald-300 underline decoration-emerald-500/40 underline-offset-2 transition-colors hover:text-emerald-200"
            >
              bo-goran@luttren.nu
            </a>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-emerald-900/75 bg-[#091E19] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl bg-emerald-500 px-4 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
          >
            {t('helpModal.gotIt')}
          </button>
        </div>
      </div>
    </div>
    </MotionConfig>
  );
};
