import {
  AudioWaveform,
  Mic,
  MicOff,
  Play,
  Radio,
  RotateCcw,
  Settings2,
  Sparkles,
  Square,
  UserRound,
  VolumeX,
  Waves,
} from 'lucide-react';
import { MOCK_JOB_CARDS, UNKNOWN_CALLER_PHONE } from '../data/mockJobCards';
import type { VoiceProviderMode } from '../types/domain';

interface DemoTopBarProps {
  selectedCallerPhone: string;
  onSelectCaller: (phone: string) => void;
  noisyLine: boolean;
  onToggleNoisyLine: () => void;
  handsFreeEnabled: boolean;
  handsFreeStatus: string;
  onToggleHandsFree: () => void;
  walkthroughRunning: boolean;
  walkthroughStepLabel: string;
  walkthroughProgress: number;
  onToggleWalkthrough: () => void;
  voiceMode: VoiceProviderMode;
  sarvamConfigured: boolean;
  onOpenVoiceSettings: () => void;
  onResetDemo: () => void;
}

export function DemoTopBar({
  selectedCallerPhone,
  onSelectCaller,
  noisyLine,
  onToggleNoisyLine,
  handsFreeEnabled,
  handsFreeStatus,
  onToggleHandsFree,
  walkthroughRunning,
  walkthroughStepLabel,
  walkthroughProgress,
  onToggleWalkthrough,
  voiceMode,
  sarvamConfigured,
  onOpenVoiceSettings,
  onResetDemo,
}: DemoTopBarProps) {
  return (
    <header className="relative z-20 border-b border-[var(--border-subtle)] bg-[var(--surface-paper)]">
      <div className="mx-auto max-w-[1440px] px-4 py-3 sm:px-6">
        {/* Top Row: Identity + Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-green)] text-[var(--ink-inverse)] shadow-sm">
              <AudioWaveform className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-xl">
                  Mazdoori Saathi
                </h1>
                <span className="font-script text-base font-bold text-[var(--brand-green)]">
                  मज़दूरी साथी
                </span>
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                Voice-first missed-call wage helpline for MGNREGA / VB-G RAM G workers
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 1-Click Hands-Free Automated Voice Toggle */}
            <button
              type="button"
              onClick={onToggleHandsFree}
              aria-pressed={handsFreeEnabled}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-sm transition-colors ${
                handsFreeEnabled
                  ? 'border-[var(--brand-green)] bg-[var(--brand-green)] text-white hover:bg-[var(--brand-green-hover)]'
                  : 'border-emerald-300 bg-emerald-50 text-[#14532D] hover:bg-emerald-100'
              }`}
              title="Enable 100% hands-free voice launch and continuous auto-listening"
            >
              {handsFreeEnabled ? (
                <Mic className="h-3.5 w-3.5 animate-pulse" />
              ) : (
                <MicOff className="h-3.5 w-3.5" />
              )}
              <span>Hands-Free: {handsFreeEnabled ? 'On' : 'Off'}</span>
            </button>

            {/* Voice Provider Pill */}
            <button
              type="button"
              onClick={onOpenVoiceSettings}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                voiceMode === 'sarvam'
                  ? 'border-emerald-300 bg-emerald-50 text-[#14532D] hover:bg-emerald-100'
                  : 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:bg-[#ebe1d0]'
              }`}
              title="Configure Voice Adapter (Browser Zero-Key or Sarvam AI)"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>
                {voiceMode === 'sarvam'
                  ? 'Sarvam AI (Voice + GenAI)'
                  : sarvamConfigured
                    ? 'Browser Mode (Sarvam Ready)'
                    : 'Zero-Key Browser Voice'}
              </span>
            </button>

            {/* Noisy Line Simulator Toggle */}
            <button
              type="button"
              onClick={onToggleNoisyLine}
              aria-pressed={noisyLine}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                noisyLine
                  ? 'border-amber-500 bg-amber-100 text-amber-950 shadow-sm'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-paper)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {noisyLine ? (
                <Waves className="h-3.5 w-3.5 text-amber-700" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>Noisy line: {noisyLine ? 'On' : 'Off'}</span>
            </button>

            {/* 90-Second Automated Walkthrough Button */}
            <button
              type="button"
              onClick={onToggleWalkthrough}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-sm transition-colors ${
                walkthroughRunning
                  ? 'bg-red-700 text-white hover:bg-red-800'
                  : 'bg-[var(--brand-marigold)] text-white hover:bg-[#b45309]'
              }`}
            >
              {walkthroughRunning ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop walkthrough</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play 90-second walkthrough</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] px-2.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              title="Reset localStorage cases & SMS inbox"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>

        {/* Hands-Free Live Banner */}
        {handsFreeEnabled && !walkthroughRunning && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50/85 px-3.5 py-2 text-xs text-[#14532D]">
            <span className="inline-flex items-center gap-2 font-bold">
              <Sparkles className="h-3.5 w-3.5 text-[var(--brand-marigold)]" />
              <span>{handsFreeStatus}</span>
            </span>
            <span className="text-[11px] font-medium opacity-85">
              Zero button clicks needed — auto-detects speech pause and replies
            </span>
          </div>
        )}

        {/* Live Walkthrough Progress Banner */}
        {walkthroughRunning && (
          <div className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2">
            <div className="flex items-center justify-between gap-3 text-xs font-semibold text-amber-950">
              <span className="flex items-center gap-2">
                <Radio className="h-3.5 w-3.5 animate-pulse text-amber-700" />
                Guided 90-second demo: {walkthroughStepLabel}
              </span>
              <span>{Math.round(walkthroughProgress)}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-200">
              <div
                className="h-full rounded-full bg-[var(--brand-marigold)] transition-transform duration-300"
                style={{
                  width: '100%',
                  transform: `scaleX(${Math.max(0.04, walkthroughProgress / 100)})`,
                  transformOrigin: 'left',
                }}
              />
            </div>
          </div>
        )}

        {/* Row 2: Demo Caller Presets */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)]/70 pt-2.5">
          <span className="mr-1 text-xs font-semibold text-[var(--ink-secondary)]">
            Demo callers:
          </span>
          {MOCK_JOB_CARDS.map((card) => {
            const active = selectedCallerPhone === card.phoneNumber;
            const toneClasses =
              card.status === 'paid'
                ? 'border-emerald-300 bg-emerald-50/70 text-[#14532D]'
                : card.status === 'pending'
                  ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                  : 'border-rose-300 bg-rose-50/70 text-rose-950';

            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelectCaller(card.phoneNumber)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--brand-green)] bg-[var(--brand-green)] text-white shadow-sm'
                    : `${toneClasses} hover:brightness-95`
                }`}
              >
                <UserRound className="h-3 w-3 opacity-80" />
                <span className="font-semibold">{card.workerName}</span>
                <span className={`text-[11px] ${active ? 'text-emerald-100' : 'opacity-75'}`}>
                  ({card.demoTag})
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => onSelectCaller(UNKNOWN_CALLER_PHONE)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              selectedCallerPhone === UNKNOWN_CALLER_PHONE
                ? 'border-[var(--brand-green)] bg-[var(--brand-green)] text-white shadow-sm'
                : 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:bg-[#e9dfd0]'
            }`}
          >
            <UserRound className="h-3 w-3 opacity-80" />
            <span className="font-semibold">Unknown Number</span>
            <span
              className={`text-[11px] ${
                selectedCallerPhone === UNKNOWN_CALLER_PHONE ? 'text-emerald-100' : 'opacity-75'
              }`}
            >
              (4-Digit)
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
