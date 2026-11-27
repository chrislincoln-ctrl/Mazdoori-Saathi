import { CheckCircle2, KeyRound, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import type { VoiceProviderMode, VoiceStatusResponse } from '../types/domain';

interface VoiceSettingsModalProps {
  open: boolean;
  onClose: () => void;
  serverStatus: VoiceStatusResponse;
  activeMode: VoiceProviderMode;
  sessionKey: string;
  onSaveSettings: (mode: VoiceProviderMode, sessionKey: string) => Promise<void>;
}

export function VoiceSettingsModal({
  open,
  onClose,
  serverStatus,
  activeMode,
  sessionKey,
  onSaveSettings,
}: VoiceSettingsModalProps) {
  const [draftMode, setDraftMode] = useState<VoiceProviderMode>(activeMode);
  const [draftKey, setDraftKey] = useState(sessionKey);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const canUseSarvam = serverStatus.sarvamConfigured || draftKey.trim().length > 8;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const targetMode = draftMode === 'sarvam' && canUseSarvam ? 'sarvam' : 'browser-zero-key';
      await onSaveSettings(targetMode, draftKey.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Voice Engine Settings"
    >
      <div className="w-full max-w-lg rounded-3xl border border-[var(--border-strong)] bg-[var(--surface-paper)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--ink-primary)]">
              Voice Adapter Configuration
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Pluggable speech architecture: zero-key local browser voice by default, or upgraded
              Sarvam AI (Saaras STT + Bulbul TTS).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--ink-secondary)] hover:bg-[var(--surface-elevated)]"
            aria-label="Close voice settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setDraftMode('browser-zero-key')}
              className={`rounded-2xl border p-3.5 text-left transition-colors ${
                draftMode === 'browser-zero-key'
                  ? 'border-[var(--brand-green)] bg-[var(--brand-green-soft)]'
                  : 'border-[var(--border-subtle)] bg-white hover:border-[var(--border-strong)]'
              }`}
            >
              <p className="text-sm font-bold text-[var(--ink-primary)]">
                Browser Zero-Key Mode
              </p>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Web Speech API + speechSynthesis + DTMF + Type-to-Speak. Requires zero secret keys.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDraftMode('sarvam')}
              className={`rounded-2xl border p-3.5 text-left transition-colors ${
                draftMode === 'sarvam'
                  ? 'border-[var(--brand-green)] bg-[var(--brand-green-soft)]'
                  : 'border-[var(--border-subtle)] bg-white hover:border-[var(--border-strong)]'
              }`}
            >
              <p className="text-sm font-bold text-[var(--ink-primary)]">
                Sarvam AI (Saaras + Bulbul)
              </p>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Natural Indian Didi TTS ({serverStatus.ttsModel}) &amp; code-mixed Indian STT (
                {serverStatus.sttModel}).
              </p>
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5">
            {serverStatus.sarvamConfigured ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#14532D]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    SARVAM_API_KEY detected on server — Saaras STT &amp; Bulbul TTS ready.
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Conversational Brain:{' '}
                  <strong className="text-[var(--ink-primary)]">
                    {serverStatus.geminiConfigured
                      ? `Gemini (${serverStatus.llmModel || 'gemini-3.5-flash-lite'}) + Sarvam fallback`
                      : `${serverStatus.llmModel || 'sarvam-105b-conversations'} (add GEMINI_API_KEY in env to upgrade to Gemini 3.5 Flash-Lite)`}
                  </strong>
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    SARVAM_API_KEY not set in server environment — zero-key browser voice is active.
                  </span>
                </div>
                <label className="block text-xs font-semibold text-[var(--ink-primary)]">
                  Optional local-session Sarvam API key (never saved to disk):
                  <div className="mt-1.5 flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[var(--ink-muted)]" />
                    <input
                      type="password"
                      value={draftKey}
                      onChange={(e) => setDraftKey(e.target.value)}
                      placeholder="sk_... (leave blank to stay in zero-key mode)"
                      className="flex-1 rounded-xl border border-[var(--border-strong)] bg-white px-3 py-1.5 text-xs text-[var(--ink-primary)]"
                    />
                  </div>
                </label>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-bold text-[var(--ink-secondary)] hover:bg-[var(--surface-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--brand-green)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-hover)] disabled:opacity-50"
            >
              {saving ? 'Applying...' : 'Apply Voice Mode'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
