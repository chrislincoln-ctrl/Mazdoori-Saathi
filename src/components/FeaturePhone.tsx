import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BatteryFull,
  CheckCircle2,
  Clock,
  MessageSquareText,
  Mic,
  MicOff,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  Send,
  ShieldCheck,
  Signal,
  Volume2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { getLanguagePack, LANGUAGE_PACKS } from '../data/languagePacks';
import { HELPLINE_NUMBER } from '../data/mockJobCards';
import type {
  CallMachineState,
  GrievanceCase,
  SmsMessage,
  SupportedLanguage,
  VoiceProviderMode,
} from '../types/domain';
import { VoiceWaveform } from './VoiceWaveform';

interface FeaturePhoneProps {
  callState: CallMachineState;
  callbackCountdown: number;
  isListening: boolean;
  isSpeaking: boolean;
  isChecking: boolean;
  interimText: string;
  micLevel: number;
  micNotice: string | null;
  callSeconds: number;
  voiceMode: VoiceProviderMode;
  geminiModelLabel: string | null;
  pendingFollowupCase: GrievanceCase | null;
  followupAutoCountdown: number | null;
  handsFreeEnabled: boolean;
  wakeInterim: string;
  smsMessages: SmsMessage[];
  onToggleHandsFree: () => void;
  onStartMissedCall: () => void;
  onStartVolunteerFollowup: (caseItem?: GrievanceCase) => void;
  onCancelFollowupAuto: () => void;
  onFastForwardCallback: () => void;
  onAnswerCall: () => void;
  onEndCall: () => void;
  onMicPress: () => void;
  onTypingStateChange: (typing: boolean) => void;
  onSubmitUtterance: (text: string) => void;
  onPressDtmf: (digit: string) => void;
  onRepeatSpeech: () => void;
  onToggleSlowSpeed: () => void;
  onSwitchLanguage: (lang: SupportedLanguage) => void;
  onMarkSmsRead: () => void;
}

const KEYPAD_KEYS: Array<{ digit: string; sub: string }> = [
  { digit: '1', sub: 'हाँ / Status' },
  { digit: '2', sub: 'मराठी / Didi' },
  { digit: '3', sub: 'नहीं / No' },
  { digit: '4', sub: 'फिर से' },
  { digit: '5', sub: 'धीरे / Slow' },
  { digit: '6', sub: 'MNO' },
  { digit: '7', sub: 'PQRS' },
  { digit: '8', sub: 'TUV' },
  { digit: '9', sub: 'WXYZ' },
  { digit: '*', sub: 'Repeat' },
  { digit: '0', sub: 'Slow' },
  { digit: '#', sub: 'Send' },
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getContextualHint(phase: CallMachineState['phase'], lang: SupportedLanguage): string | null {
  const isMr = lang === 'mr-IN';
  const isEn = lang === 'en-IN';
  const isBn = lang === 'bn-IN';
  switch (phase) {
    case 'AWAIT_INTENT':
      if (isEn) return 'Say: “Where is my payment?” · Or press 2 for Marathi';
      if (isBn) return 'বলুন: “আমার টাকা আসেনি” · বাংলায় বা অন্য ভাষায় বলুন';
      return isMr
        ? 'उदाहरण: “माझे पैसे आले नाहीत” · किंवा हिंदीसाठी HI दाबा'
        : 'बोलें: “मेरा पैसा नहीं आया” · या मराठी के लिए 2 दबाएँ';
    case 'CONFIRM_INTENT':
    case 'VERIFY_IDENTITY':
    case 'CONFIRM_JOB_CARD_DIGITS':
    case 'OFFER_COMPLAINT':
      if (isEn) return 'Say: “Yes” / “No” · or press Keypad 1 (Yes) / 3 (No)';
      if (isBn) return 'বলুন: “হ্যাঁ” / “না” · অথবা 1 (হ্যাঁ) / 3 (না) চাপুন';
      return isMr
        ? 'बोला: “हो” / “नाही” · किंवा कीपॅड 1 (हो) / 3 (नाही)'
        : 'बोलें: “हाँ” / “नहीं” · या कीपैड 1 (हाँ) / 3 (नहीं)';
    case 'ASK_JOB_CARD_DIGITS':
      if (isEn) return 'Say the last 4 digits of your Job Card (e.g. 7412) or press keypad';
      return isMr
        ? 'जॉब कार्डचे शेवटचे 4 अंक बोला (उदा. 7412) किंवा कीपॅड दाबा'
        : 'आख़िरी 4 अंक बोलें (जैसे: 7412) या कीपैड से दबाएँ';
    case 'KEYPAD_FALLBACK':
      if (isEn) return 'Press 1 (Wage status) · 2 (Talk to Didi) · 3 (No)';
      return isMr
        ? 'कीपॅड दाबा: 1 (मजुरी माहिती) · 2 (ताईंशी बोला)'
        : 'कीपैड दबाएँ: 1 (मज़दूरी स्थिति) · 2 (दीदी से बात)';
    case 'FOLLOWUP_RESOLUTION':
      if (isEn) return 'Say: “Yes, go ahead” (or ask any question) · Press 1 (Resolve) / 3 (No)';
      return isMr
        ? 'बोला: “हो, तयार आहे” (किंवा कोणताही प्रश्न विचारा) · कीपॅड 1 (सोडवा) / 3 (नाही)'
        : 'बोलें: “हाँ, तैयार है — ठीक कर दीजिए” (या कोई भी सवाल पूछें) · कीपैड 1 (हाँ) / 3 (नहीं)';
    case 'ASK_ANYTHING_ELSE':
      if (isEn) return 'Ask any next question · Or say “No” / press 3 to finish';
      if (isBn) return 'আরও প্রশ্ন বলুন · অথবা “না” / 3 চাপুন';
      return isMr
        ? 'पुढचा प्रश्न विचारा · किंवा “नाही” / 3 दाबा'
        : 'दूसरा सवाल पूछें · या “नहीं” / कीपैड 3 दबाएँ';
    default:
      return null;
  }
}

export function FeaturePhone({
  callState,
  callbackCountdown,
  isListening,
  isSpeaking,
  isChecking,
  interimText,
  micLevel,
  micNotice,
  callSeconds,
  voiceMode,
  geminiModelLabel,
  pendingFollowupCase,
  followupAutoCountdown,
  handsFreeEnabled,
  wakeInterim,
  smsMessages,
  onToggleHandsFree,
  onStartMissedCall,
  onStartVolunteerFollowup,
  onCancelFollowupAuto,
  onFastForwardCallback,
  onAnswerCall,
  onEndCall,
  onMicPress,
  onTypingStateChange,
  onSubmitUtterance,
  onPressDtmf,
  onRepeatSpeech,
  onToggleSlowSpeed,
  onSwitchLanguage,
  onMarkSmsRead,
}: FeaturePhoneProps) {
  const [typedInput, setTypedInput] = useState('');
  const [digitBuffer, setDigitBuffer] = useState('');
  const [showSmsDrawer, setShowSmsDrawer] = useState(false);

  const pack = getLanguagePack(callState.language);
  const unreadSmsCount = smsMessages.filter((m) => !m.read).length;

  const isInActiveCall =
    callState.phase !== 'IDLE' &&
    callState.phase !== 'DIALING_MISSED' &&
    callState.phase !== 'CALLBACK_WAIT' &&
    callState.phase !== 'INCOMING_RING' &&
    callState.phase !== 'ENDED';

  const waveMode =
    callState.phase === 'DIALING_MISSED' || callState.phase === 'INCOMING_RING'
      ? 'ringing'
      : isChecking
        ? 'checking'
        : isListening
          ? 'listening'
          : isSpeaking
            ? 'speaking'
            : 'idle';

  const handleKeypadClick = (digit: string) => {
    if (callState.phase === 'IDLE' || callState.phase === 'ENDED') {
      if (digit === '#') {
        onStartMissedCall();
      } else {
        onPressDtmf(digit);
      }
      return;
    }

    if (digit === '*') {
      onRepeatSpeech();
      return;
    }
    if (digit === '0' && callState.phase !== 'ASK_JOB_CARD_DIGITS') {
      onToggleSlowSpeed();
      return;
    }

    if (callState.phase === 'ASK_JOB_CARD_DIGITS') {
      if (digit === '#') {
        if (digitBuffer.length === 4) {
          onSubmitUtterance(digitBuffer);
          setDigitBuffer('');
        }
        return;
      }
      if (/^\d$/.test(digit)) {
        const next = (digitBuffer + digit).slice(-4);
        setDigitBuffer(next);
        onPressDtmf(digit);
        if (next.length === 4) {
          window.setTimeout(() => {
            onSubmitUtterance(next);
            setDigitBuffer('');
          }, 220);
        }
      }
      return;
    }

    onPressDtmf(digit);
  };

  const handleTypeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = typedInput.trim();
    if (!cleaned) return;
    onTypingStateChange(false);
    onSubmitUtterance(cleaned);
    setTypedInput('');
  };

  return (
    <section className="flex flex-col items-center gap-4">
      {/* Realistic Feature Phone Bezel */}
      <div className="handset-shell w-full max-w-[408px] rounded-[36px] border border-white/10 p-4 text-white">
        {/* Earpiece Grill & Model Label */}
        <div className="mb-3 flex flex-col items-center gap-1.5">
          <div className="h-1.5 w-16 rounded-full bg-black/65 shadow-inner" />
          <div className="flex w-full items-center justify-between px-2 text-[11px] text-emerald-100/70">
            <span className="font-semibold tracking-wide">BharatPhone 4G</span>
            <button
              type="button"
              onClick={() => {
                setShowSmsDrawer((v) => !v);
                onMarkSmsRead();
              }}
              className="relative inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-white/15"
            >
              <MessageSquareText className="h-3 w-3" />
              <span>SMS ({smsMessages.length})</span>
              {unreadSmsCount > 0 && (
                <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-black">
                  {unreadSmsCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* High-Contrast Warm Ivory LCD Screen */}
        <div className="relative overflow-hidden rounded-[22px] border-2 border-black/50 bg-[var(--surface-paper)] text-[var(--ink-primary)] shadow-inner">
          {/* Phone Status Bar */}
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--brand-green)] px-3.5 py-1.5 text-[11px] font-medium text-emerald-50">
            <div className="flex items-center gap-1.5">
              <Signal className="h-3.5 w-3.5" />
              <span>{callState.noisyLine ? '2G Noisy · Noise-Filter ON' : 'BharatVoice · Free'}</span>
            </div>
            <div className="flex items-center gap-2">
              {isInActiveCall && (
                <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px]">
                  {formatDuration(callSeconds)}
                </span>
              )}
              <BatteryFull className="h-3.5 w-3.5" />
            </div>
          </div>

          {/* Language Switcher Strip inside screen */}
          <div className="flex items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1.5">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              Language:
            </span>
            <div className="flex items-center gap-1">
              {(Object.keys(LANGUAGE_PACKS) as SupportedLanguage[]).map((code) => {
                const lp = LANGUAGE_PACKS[code];
                const active = callState.language === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onSwitchLanguage(code)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--brand-green)] text-white'
                        : 'bg-white text-[var(--ink-secondary)] hover:bg-emerald-50'
                    }`}
                    title={`${lp.englishName} (${lp.isFullScripted ? 'Full script' : 'Language pack'})`}
                  >
                    {lp.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Screen Body */}
          <div className="relative min-h-[365px] p-4">
            {/* SMS Drawer Overlay */}
            <AnimatePresence>
              {showSmsDrawer && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  transition={{ duration: 0.2 }}
                  className="absolute inset-0 z-20 flex flex-col bg-[var(--surface-paper)] p-3.5"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                    <div className="flex items-center gap-2">
                      <MessageSquareText className="h-4 w-4 text-[var(--brand-green)]" />
                      <span className="text-sm font-bold text-[var(--ink-primary)]">
                        Feature-Phone SMS Inbox
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSmsDrawer(false)}
                      className="rounded-lg p-1 text-[var(--ink-secondary)] hover:bg-[var(--surface-elevated)]"
                      aria-label="Close SMS inbox"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="thin-scroll mt-3 flex-1 space-y-2.5 overflow-y-auto pr-1">
                    {smsMessages.length === 0 ? (
                      <p className="py-10 text-center text-xs text-[var(--ink-muted)]">
                        No SMS yet. File a complaint or resolve a case in the Volunteer Console to
                        receive an instant confirmation SMS here.
                      </p>
                    ) : (
                      smsMessages.map((sms) => (
                        <div
                          key={sms.id}
                          className={`rounded-xl border p-3 text-xs ${
                            sms.kind === 'case_resolved'
                              ? 'border-emerald-300 bg-emerald-50 text-[#14532D]'
                              : 'border-amber-300 bg-amber-50 text-amber-950'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold opacity-80">
                            <span>MD-SAATHI</span>
                            <span>{sms.timestamp}</span>
                          </div>
                          <p className="font-script text-sm font-semibold leading-relaxed">
                            {sms.text}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* STATE 1: IDLE / READY TO DIAL MISSED CALL */}
            {(callState.phase === 'IDLE' || callState.phase === 'ENDED') && (
              <div className="flex h-full min-h-[330px] flex-col justify-between text-center">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3.5 text-left">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Active caller handset
                    </span>
                    <span className="rounded-full bg-[var(--brand-green-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand-green)]">
                      {callState.matchedCard ? callState.matchedCard.demoTag : 'Unknown SIM'}
                    </span>
                  </div>
                  <p className="mt-1 text-base font-bold text-[var(--ink-primary)]">
                    {callState.matchedCard
                      ? `${callState.matchedCard.workerName} (${callState.matchedCard.workerNameLocalized['hi-IN']})`
                      : 'Unknown Caller (Ask last 4 digits)'}
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {callState.callerPhone} ·{' '}
                    {callState.matchedCard
                      ? `${callState.matchedCard.village}, ${callState.matchedCard.state}`
                      : 'Try Job Card: 7412, 3056, 6290, 9183, 5540'}
                  </p>
                </div>

                {callState.phase === 'ENDED' && callState.lastSystemSpoken && (
                  <div className="my-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-left">
                    <p className="text-[11px] font-semibold text-emerald-900">Call ended</p>
                    <p className="font-script mt-0.5 text-sm text-[#14532D]">
                      {callState.lastSystemSpoken}
                    </p>
                  </div>
                )}

                {/* Next-Day Savitri Didi Follow-Up Callback Banner (Closes the Loop Live!) */}
                {pendingFollowupCase && (
                  <div className="my-2 rounded-2xl border border-amber-300 bg-amber-50/90 p-2.5 text-left">
                    {followupAutoCountdown !== null ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
                            <PhoneIncoming className="h-3.5 w-3.5 animate-bounce text-[var(--brand-green)]" />
                            Next-Day Callback · Case #{pendingFollowupCase.caseId}
                          </span>
                          <span className="rounded-md bg-amber-200 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-950">
                            Ringing in {followupAutoCountdown}s
                          </span>
                        </div>
                        <p className="font-script text-[11.5px] font-medium text-amber-900">
                          {pendingFollowupCase.assignedVolunteer} is calling {pendingFollowupCase.workerName} to solve the wage issue live!
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => onStartVolunteerFollowup(pendingFollowupCase)}
                            className="flex-1 rounded-xl bg-[var(--brand-green)] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[var(--brand-green-hover)]"
                          >
                            Ring Now
                          </button>
                          <button
                            type="button"
                            onClick={onCancelFollowupAuto}
                            className="rounded-xl border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                          >
                            Skip
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onStartVolunteerFollowup(pendingFollowupCase)}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div>
                          <p className="text-xs font-extrabold text-amber-950">
                            ⏩ Simulate {pendingFollowupCase.assignedVolunteer} Callback (Case #
                            {pendingFollowupCase.caseId})
                          </p>
                          <p className="font-script text-[11px] text-amber-900/90">
                            Answer Didi&apos;s next-day call or say “Savitri Didi call” to resolve live
                          </p>
                        </div>
                        <span className="shrink-0 rounded-lg bg-[var(--brand-green)] px-2.5 py-1 text-[11px] font-bold text-white">
                          Ring Now
                        </span>
                      </button>
                    )}
                  </div>
                )}

                <div className="my-3 space-y-2">
                  <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Toll-Free Missed Call Number
                  </p>
                  <p className="font-mono text-2xl font-extrabold tracking-wider text-[var(--brand-green)]">
                    {HELPLINE_NUMBER}
                  </p>
                  <p className="font-script text-sm text-[var(--ink-secondary)]">
                    मुफ़्त मिस्ड कॉल दें — 5 सेकंड में दीदी वापस कॉल करेंगी
                  </p>
                </div>

                {/* Hands-Free Voice Launch Prompt */}
                <button
                  type="button"
                  onClick={onToggleHandsFree}
                  className={`mb-2.5 flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    handsFreeEnabled
                      ? 'border-emerald-400 bg-emerald-50 text-[#14532D]'
                      : 'border-amber-300 bg-amber-50/80 text-amber-950 hover:bg-amber-100/70'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Mic
                      className={`h-4 w-4 shrink-0 ${
                        handsFreeEnabled ? 'animate-pulse text-[var(--brand-green)]' : 'text-amber-700'
                      }`}
                    />
                    <div>
                      <p className="font-bold">
                        {handsFreeEnabled
                          ? 'Hands-Free Armed · बोलकर शुरू करें'
                          : 'Enable Hands-Free Voice (1-Click)'}
                      </p>
                      <p className="font-script text-[11px] opacity-85">
                        {handsFreeEnabled
                          ? wakeInterim
                            ? `Heard: “${wakeInterim}”`
                            : 'Say “Mazdoori Saathi shuru kar” (real village users just give a missed call)'
                          : 'Zero-click browser demo mode (rural users simply dial a missed call)'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                      handsFreeEnabled ? 'bg-[var(--brand-green)] text-white' : 'bg-amber-200 text-amber-950'
                    }`}
                  >
                    {handsFreeEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onStartMissedCall}
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[var(--brand-green)] px-5 py-3.5 text-base font-bold text-white shadow-md transition-colors hover:bg-[var(--brand-green-hover)]"
                >
                  <PhoneCall className="h-5 w-5" />
                  <span>Give Missed Call · मिस्ड कॉल दें</span>
                </button>
              </div>
            )}

            {/* STATE 2: DIALING MISSED CALL (2 RINGS & DROP) */}
            {callState.phase === 'DIALING_MISSED' && (
              <div className="flex min-h-[330px] flex-col items-center justify-center gap-4 text-center">
                <motion.div
                  animate={{ scale: [1, 1.12, 1] }}
                  transition={{ repeat: Infinity, duration: 1.1 }}
                  className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--brand-green-soft)] text-[var(--brand-green)]"
                >
                  <PhoneCall className="h-9 w-9" />
                </motion.div>
                <div>
                  <p className="text-lg font-extrabold text-[var(--ink-primary)]">
                    Dialing {HELPLINE_NUMBER}
                  </p>
                  <p className="font-script mt-1 text-sm text-[var(--ink-secondary)]">
                    2 बार घंटी बजकर कॉल अपने आप कटेगी (मुफ़्त)...
                  </p>
                </div>
                <VoiceWaveform mode="ringing" noisy={false} />
              </div>
            )}

            {/* STATE 3: MISSED CALL RECEIVED — 5 SECOND CALLBACK COUNTDOWN */}
            {callState.phase === 'CALLBACK_WAIT' && (
              <div className="flex min-h-[330px] flex-col items-center justify-center gap-4 text-center">
                <div className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-[var(--brand-marigold)] bg-[var(--brand-marigold-soft)] text-2xl font-extrabold text-amber-950">
                  {callbackCountdown}s
                </div>
                <div className="space-y-1.5">
                  <p className="text-base font-extrabold text-[var(--brand-green)]">
                    Missed call received. Calling you back.
                  </p>
                  <p className="font-script text-sm font-semibold text-[var(--ink-primary)]">
                    {pack.ui.missedCallReceived}
                  </p>
                  <p className="font-script text-xs text-[var(--ink-secondary)]">
                    {pack.ui.callingBackIn(callbackCountdown)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onFastForwardCallback}
                  className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[#e8decb]"
                >
                  Ring now (skip wait)
                </button>
              </div>
            )}

            {/* STATE 4: INCOMING CALLBACK — TAP ANSWER */}
            {callState.phase === 'INCOMING_RING' && (
              <div className="flex min-h-[330px] flex-col items-center justify-between py-4 text-center">
                <div className="space-y-1">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                      callState.callMode === 'volunteer_followup'
                        ? 'bg-amber-100 text-amber-950'
                        : 'bg-emerald-100 text-[#14532D]'
                    }`}
                  >
                    <PhoneIncoming className="h-3.5 w-3.5" />
                    {callState.callMode === 'volunteer_followup'
                      ? `Next-Day Follow-Up · Case #${callState.activeCaseId ?? ''}`
                      : 'Incoming Callback'}
                  </span>
                  <h2 className="font-script mt-2 text-2xl font-extrabold text-[var(--ink-primary)]">
                    {callState.callMode === 'volunteer_followup'
                      ? callState.language === 'mr-IN'
                        ? 'सावित्री ताई · Village Saathi'
                        : 'सावित्री दीदी · Village Saathi'
                      : 'मज़दूरी साथी'}
                  </h2>
                  <p className="text-sm font-semibold text-[var(--ink-secondary)]">
                    {callState.callMode === 'volunteer_followup'
                      ? 'Live Resolution Call · Answer to fix your wage issue now'
                      : pack.ui.incomingCallback}
                  </p>
                </div>

                <motion.div
                  animate={{ scale: [1, 1.09, 1], rotate: [0, -6, 6, 0] }}
                  transition={{ repeat: Infinity, duration: 1.2 }}
                  className="flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-[var(--brand-green)] shadow-inner"
                >
                  <Phone className="h-11 w-11" />
                </motion.div>

                <div className="flex w-full gap-3">
                  <button
                    type="button"
                    onClick={onEndCall}
                    className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-red-700"
                  >
                    <PhoneOff className="h-4 w-4" />
                    <span>Decline</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAnswerCall}
                    className="flex flex-[1.5] items-center justify-center gap-2 rounded-2xl bg-[var(--brand-green)] px-4 py-3.5 text-base font-bold text-white shadow-md hover:bg-[var(--brand-green-hover)]"
                  >
                    <Phone className="h-5 w-5" />
                    <span>Answer · उठाएँ</span>
                  </button>
                </div>
              </div>
            )}

            {/* STATE 5: ACTIVE VOICE CALL SCREEN */}
            {isInActiveCall && (
              <div className="flex min-h-[330px] flex-col justify-between gap-3">
                {/* Live Call Status Header + Waveform */}
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 font-bold ${
                        isListening
                          ? 'text-[#D97706]'
                          : isChecking
                            ? 'text-emerald-800'
                            : 'text-[var(--brand-green)]'
                      }`}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span className="font-script">
                        {isChecking
                          ? pack.ui.checkingLabel
                          : isListening
                            ? pack.ui.listeningLabel
                            : isSpeaking
                              ? pack.ui.speakingLabel
                              : 'Ready — बोलिए'}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {callState.callMode === 'volunteer_followup' && (
                        <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-950">
                          Savitri Didi · #{callState.activeCaseId}
                        </span>
                      )}
                      <span
                        className="rounded-md bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-secondary)]"
                        title={
                          voiceMode === 'sarvam' && geminiModelLabel
                            ? `Voice: Sarvam Saaras/Bulbul · Brain: Gemini (${geminiModelLabel})`
                            : undefined
                        }
                      >
                        {callState.speechRate < 0.8
                          ? 'Slow 0.72x'
                          : voiceMode === 'sarvam' && geminiModelLabel
                            ? 'Sarvam + Gemini'
                            : 'Calm Didi'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-1.5">
                    <VoiceWaveform mode={waveMode} noisy={callState.noisyLine} />
                  </div>

                  {isListening && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="text-[10px] font-bold text-[var(--ink-secondary)]">Mic</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                        <div
                          className="h-full rounded-full bg-[var(--brand-marigold)] transition-transform duration-75"
                          style={{
                            width: '100%',
                            transform: `scaleX(${Math.max(0.04, micLevel)})`,
                            transformOrigin: 'left',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {interimText && (
                    <p className="font-script mt-1 text-center text-xs font-medium text-amber-800">
                      “{interimText}”
                    </p>
                  )}
                </div>

                {/* Large High-Contrast Devanagari / Regional Live Captions (MotionSites blur-fade reveal) */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={callState.lastSystemSpoken}
                    initial={{ opacity: 0, y: 6, filter: 'blur(3px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.25 }}
                    className="rounded-2xl border border-[var(--border-strong)] bg-white p-3.5 shadow-sm"
                    aria-live="polite"
                  >
                    <p className="font-script text-[18px] font-bold leading-relaxed text-[var(--ink-primary)]">
                      {callState.lastSystemSpoken}
                    </p>
                    {getContextualHint(callState.phase, callState.language) && (
                      <p className="font-script mt-1.5 border-t border-[var(--border-subtle)]/80 pt-1.5 text-[11.5px] font-semibold text-[var(--brand-green)]">
                        {getContextualHint(callState.phase, callState.language)}
                      </p>
                    )}
                    {digitBuffer && (
                      <p className="mt-1.5 font-mono text-sm font-bold text-[var(--brand-marigold)]">
                        Job card digits: {digitBuffer.padEnd(4, '•')}
                      </p>
                    )}
                  </motion.div>
                </AnimatePresence>

                {/* Color-Coded Wage Status Card (Green / Amber / Red) */}
                {callState.statusCard && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className={`rounded-2xl border p-3.5 ${
                      callState.statusCard.tone === 'green'
                        ? 'border-[var(--status-paid-border)] bg-[var(--status-paid-bg)] text-[var(--status-paid-ink)]'
                        : callState.statusCard.tone === 'amber'
                          ? 'border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-ink)]'
                          : 'border-[var(--status-alert-border)] bg-[var(--status-alert-bg)] text-[var(--status-alert-ink)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {callState.statusCard.tone === 'green' ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                        ) : callState.statusCard.tone === 'amber' ? (
                          <Clock className="h-4 w-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                        )}
                        <span className="font-script text-sm font-extrabold">
                          {callState.statusCard.title}
                        </span>
                      </div>
                      <span className="text-base font-extrabold">
                        ₹{callState.statusCard.amountRupees.toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="mt-2 space-y-1 text-xs">
                      <p className="font-script font-medium">
                        {callState.statusCard.primaryDateLabel} · {callState.statusCard.nextStep}
                      </p>
                      {callState.statusCard.delayCompensationRupees !== undefined &&
                        callState.statusCard.delayCompensationRupees > 0 && (
                          <p className="font-semibold">
                            Delay compensation (0.05%/day × {callState.statusCard.daysOverdue}d): ₹
                            {callState.statusCard.delayCompensationRupees.toFixed(2)}
                          </p>
                        )}
                      <div className="flex flex-wrap items-center justify-between gap-1 pt-1 text-[11px] opacity-85">
                        <span className="inline-flex items-center gap-1 font-script">
                          <ShieldCheck className="h-3 w-3" />
                          {callState.statusCard.dataFreshnessLabel}
                        </span>
                        {callState.statusCard.caseId && (
                          <span className="rounded bg-black/10 px-1.5 py-0.5 font-mono font-bold">
                            Case #{callState.statusCard.caseId}
                          </span>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* Primary Voice Action Row: Full-Width Pulsing Mic + Keypad 4/5 Legend */}
                <div className="space-y-1.5 pt-1">
                  <motion.button
                    type="button"
                    onClick={onMicPress}
                    whileTap={{ scale: 0.95 }}
                    className={`relative flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold text-white shadow-md transition-colors ${
                      isListening
                        ? 'bg-[var(--brand-marigold)] ring-4 ring-amber-400/40'
                        : 'bg-[var(--brand-green)] hover:bg-[var(--brand-green-hover)]'
                    }`}
                    title={
                      isSpeaking
                        ? 'Tap to interrupt Didi (Barge-in) and speak'
                        : 'Tap to speak in Hindi, Marathi, or Hinglish'
                    }
                  >
                    {isListening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                    <span>
                      {isListening
                        ? handsFreeEnabled
                          ? 'Auto-Listening'
                          : voiceMode === 'sarvam'
                            ? 'Stop & Send'
                            : 'Listening...'
                        : isSpeaking
                          ? 'Barge-in · बीच में बोलें'
                          : 'Speak · बोलें'}
                    </span>
                  </motion.button>
                  <p className="font-script text-center text-[11px] font-semibold text-[var(--ink-secondary)]">
                    {callState.language === 'en-IN'
                      ? `Key 4: Repeat · Key 5: ${
                          callState.speechRate < 0.8 ? 'Normal Speed (0.72x ON)' : 'Slow Down'
                        } · Key 3: No`
                      : callState.language === 'bn-IN'
                        ? `4: আবার শুনুন · 5: ${
                            callState.speechRate < 0.8 ? 'স্বাভাবিক গতি' : 'ধীরে বলুন'
                          } · 3: না`
                        : callState.language === 'mr-IN'
                          ? `कीपॅड 4: पुन्हा ऐका · 5: ${
                              callState.speechRate < 0.8 ? 'सामान्य वेग' : 'हळू बोला'
                            } · 3: नाही`
                          : `कीपैड 4: फिर से सुनें · 5: ${
                              callState.speechRate < 0.8 ? 'सामान्य गति' : 'धीरे बोलें'
                            } · 3: नहीं`}
                  </p>
                </div>

                {callState.phase === 'VOLUNTEER_HANDOVER' && pendingFollowupCase && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-amber-950">
                        {followupAutoCountdown !== null
                          ? `⏩ Fast-forwarding to Savitri Didi's callback (${followupAutoCountdown}s)...`
                          : `⏩ Ready to show Savitri Didi's next-day callback`}
                      </span>
                      <button
                        type="button"
                        onClick={() => onStartVolunteerFollowup(pendingFollowupCase)}
                        className="shrink-0 rounded-lg bg-[var(--brand-green)] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[var(--brand-green-hover)]"
                      >
                        Ring Now
                      </button>
                    </div>
                  </div>
                )}

                {micNotice && (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                    {micNotice}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Hardware Call / Hangup Row */}
        <div className="mt-3.5 grid grid-cols-3 gap-2.5 px-1">
          <button
            type="button"
            onClick={
              callState.phase === 'INCOMING_RING'
                ? onAnswerCall
                : isInActiveCall
                  ? onMicPress
                  : onStartMissedCall
            }
            className="flex h-10 items-center justify-center rounded-xl bg-emerald-700 text-white shadow hover:bg-emerald-600"
            aria-label="Call or Answer"
          >
            <Phone className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRepeatSpeech}
            disabled={!isInActiveCall}
            className="handset-key flex h-10 items-center justify-center rounded-xl text-xs font-bold text-emerald-100 disabled:opacity-45"
          >
            OK
          </button>
          <button
            type="button"
            onClick={onEndCall}
            disabled={callState.phase === 'IDLE'}
            className="flex h-10 items-center justify-center rounded-xl bg-red-700 text-white shadow hover:bg-red-600 disabled:opacity-40"
            aria-label="Hang up call"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>

        {/* Working Feature-Phone DTMF Keypad */}
        <div className="mt-2.5 grid grid-cols-3 gap-2 px-1">
          {KEYPAD_KEYS.map((key) => (
            <button
              key={key.digit}
              type="button"
              onClick={() => handleKeypadClick(key.digit)}
              className="handset-key flex h-11 flex-col items-center justify-center rounded-xl text-white hover:bg-[#35453c]"
            >
              <span className="text-base font-bold leading-none">{key.digit}</span>
              <span className="mt-0.5 text-[9px] font-medium text-emerald-200/75">{key.sub}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Type-to-Speak & Quick Hindi/Marathi/Hinglish Utterances (Zero-Mic Accessibility Fallback) */}
      <div className="w-full max-w-[408px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-[var(--ink-primary)]">
            Speak or simulate worker voice
          </p>
          <span className="text-[11px] text-[var(--ink-muted)]">
            Hindi · English · Marathi · Bengali
          </span>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {pack.ui.quickUtterances.map((item) => (
            <button
              key={item.text}
              type="button"
              disabled={!isInActiveCall}
              onClick={() => onSubmitUtterance(item.text)}
              className="font-script rounded-full border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:border-[var(--brand-green)] hover:bg-[var(--brand-green-soft)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {item.label}
            </button>
          ))}
          {callState.phase === 'FOLLOWUP_RESOLUTION' && (
            <>
              <button
                type="button"
                onClick={() =>
                  onSubmitUtterance(
                    callState.language === 'mr-IN'
                      ? 'हो, तयार आहे — दुरुस्ती पक्की करा'
                      : 'हाँ, तैयार है — ठीक कर दीजिए'
                  )
                }
                className="font-script rounded-full border border-emerald-400 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-[#14532D] hover:bg-emerald-100"
              >
                {callState.language === 'mr-IN'
                  ? 'हो, तयार आहे — समस्या सोडवा'
                  : 'हाँ, तैयार है — ठीक कर दीजिए'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onSubmitUtterance(
                    callState.language === 'mr-IN'
                      ? 'पैसे किती दिवसांत खात्यात येतील?'
                      : 'पैसा कितने दिन में खाते में आ जाएगा?'
                  )
                }
                className="font-script rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                {callState.language === 'mr-IN'
                  ? 'पैसे किती दिवसांत येतील?'
                  : 'पैसा कितने दिन में आएगा?'}
              </button>
            </>
          )}
          {callState.phase === 'ASK_JOB_CARD_DIGITS' && (
            <button
              type="button"
              onClick={() => onSubmitUtterance('सात चार एक दो')}
              className="font-script rounded-full border border-amber-400 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              सात चार एक दो (7412)
            </button>
          )}
          <button
            type="button"
            disabled={!isInActiveCall}
            onClick={() => onSubmitUtterance('payment pending hai kya')}
            className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--brand-green)] hover:text-[var(--brand-green)] disabled:opacity-45"
          >
            “payment pending hai kya”
          </button>
        </div>

        <form onSubmit={handleTypeSubmit} className="mt-2.5 flex gap-2">
          <input
            type="text"
            value={typedInput}
            onFocus={() => {
              if (isInActiveCall) onTypingStateChange(true);
            }}
            onBlur={() => {
              if (!typedInput.trim()) onTypingStateChange(false);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setTypedInput(val);
              if (isInActiveCall) onTypingStateChange(val.length > 0);
            }}
            disabled={!isInActiveCall}
            placeholder={
              isInActiveCall
                ? 'Type query (Didi waits silently) & press Enter...'
                : 'Start & answer a call to speak or type...'
            }
            className="font-script flex-1 rounded-xl border border-[var(--border-strong)] bg-white px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] disabled:bg-[var(--surface-elevated)] disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!isInActiveCall || !typedInput.trim()}
            className="inline-flex items-center justify-center rounded-xl bg-[var(--brand-green)] px-3.5 py-2 text-white transition-colors hover:bg-[var(--brand-green-hover)] disabled:opacity-40"
            aria-label="Send simulated speech"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
