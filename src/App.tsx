import { useCallback, useEffect, useRef, useState } from 'react';
import { DemoTopBar } from './components/DemoTopBar';
import { FeaturePhone } from './components/FeaturePhone';
import { VoiceSettingsModal } from './components/VoiceSettingsModal';
import { VolunteerConsole } from './components/VolunteerConsole';
import { getLanguagePack } from './data/languagePacks';
import { MOCK_JOB_CARDS, UNKNOWN_CALLER_PHONE } from './data/mockJobCards';
import {
  answerIncomingCall,
  answerVolunteerFollowupCall,
  createInitialCallState,
  createVolunteerFollowupState,
  handleDtmfDigit,
  handleSilenceTimeout,
  handleWorkerSpeech,
  switchCallLanguage,
  type TransitionResult,
} from './engine/callStateMachine';
import {
  analyzeUtterance,
  answerWorkerQuestionLocally,
  detectWakeActionLocal,
  isVolunteerFollowupTrigger,
  shouldRouteToConversationalAI,
} from './engine/nlu';
import type {
  CallMachineState,
  CaseStatus,
  GrievanceCase,
  SmsMessage,
  SupportedLanguage,
  VoiceProviderMode,
  VoiceStatusResponse,
} from './types/domain';
import {
  loadCases,
  loadSmsMessages,
  resetDemoStorage,
  saveCases,
  saveSmsMessages,
} from './utils/storage';
import { telephonyAudio } from './voice/audioEffects';
import { voiceAdapter } from './voice/voiceAdapter';

function resolveCallerPhoneFromId(callerId: string | null): string | null {
  if (!callerId) return null;
  if (callerId === 'unknown') return UNKNOWN_CALLER_PHONE;
  return MOCK_JOB_CARDS.find((c) => c.id === callerId)?.phoneNumber ?? null;
}

const HOLDING_ACK_PHRASES: Record<SupportedLanguage, string> = {
  'hi-IN': 'जी, लाइन पर बने रहिए, मैं अभी आपका समाधान देख कर बताती हूँ।',
  'en-IN': 'Sure, please stay on the line, I am checking the best solution for you right now.',
  'mr-IN': 'हो, लाइनवर थांबा, मी आत्ताच तुमची माहिती पाहून सांगते.',
  'bn-IN': 'হ্যাঁ, লাইনে থাকুন, আমি এখনই দেখে বলছি।',
  'te-IN': 'అవును, లైన్‌లో ఉండండి, ఇప్పుడే చూసి చెబుతాను.',
  'ta-IN': 'சரி, லைனில் இருங்கள், இப்போதே பார்த்து சொல்கிறேன்.',
};

export default function App() {
  const [selectedCallerPhone, setSelectedCallerPhone] = useState(MOCK_JOB_CARDS[0].phoneNumber);
  const [callState, setCallState] = useState<CallMachineState>(() =>
    createInitialCallState(MOCK_JOB_CARDS[0].phoneNumber, false)
  );
  const [cases, setCases] = useState<GrievanceCase[]>(() => loadCases());
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(
    () => loadCases()[0]?.caseId ?? null
  );
  const [smsMessages, setSmsMessages] = useState<SmsMessage[]>(() => loadSmsMessages());
  const [consoleTab, setConsoleTab] = useState<'queue' | 'debug' | 'evidence'>('queue');

  const [callbackCountdown, setCallbackCountdown] = useState(5);
  const [followupAutoCountdown, setFollowupAutoCountdown] = useState<number | null>(null);
  const [followupTargetCaseId, setFollowupTargetCaseId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);
  const [lastTtsMeta, setLastTtsMeta] = useState<{
    provider: 'sarvam' | 'gemini' | 'browser';
    cached: boolean;
    latencyMs: number;
  } | null>(null);

  // Hands-free continuous automated voice mode
  const [handsFreeEnabled, setHandsFreeEnabled] = useState(false);
  const [handsFreeStatus, setHandsFreeStatus] = useState(
    'Hands-free armed · Say “Mazdoori Saathi shuru kar” or “Start Mazdoori Saathi”'
  );
  const [wakeInterim, setWakeInterim] = useState('');

  const [serverStatus, setServerStatus] = useState<VoiceStatusResponse>({
    sarvamConfigured: false,
    sttModel: 'saaras:v3',
    ttsModel: 'bulbul:v3',
    speaker: 'ritu',
    llmModel: 'local-rules',
    mode: 'browser-zero-key',
  });
  const [voiceMode, setVoiceMode] = useState<VoiceProviderMode>('browser-zero-key');
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 90-second automated walkthrough state
  const [walkthroughRunning, setWalkthroughRunning] = useState(false);
  const [walkthroughStepLabel, setWalkthroughStepLabel] = useState('');
  const [walkthroughProgress, setWalkthroughProgress] = useState(0);
  const walkthroughAbortRef = useRef<{ aborted: boolean; listeners: Array<() => void> }>({
    aborted: false,
    listeners: [],
  });

  // Live refs for timers & async callbacks
  const callStateRef = useRef(callState);
  callStateRef.current = callState;
  const selectedCallerPhoneRef = useRef(selectedCallerPhone);
  selectedCallerPhoneRef.current = selectedCallerPhone;
  const casesRef = useRef(cases);
  casesRef.current = cases;
  const handsFreeRef = useRef(handsFreeEnabled);
  handsFreeRef.current = handsFreeEnabled;
  const walkthroughRunningRef = useRef(walkthroughRunning);
  walkthroughRunningRef.current = walkthroughRunning;

  const callbackTimerRef = useRef<number | null>(null);
  const followupAutoTimerRef = useRef<number | null>(null);
  const ringIntervalRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const autoListenTimerRef = useRef<number | null>(null);
  const wakeRearmCooldownUntilRef = useRef<number>(0);
  const turnInFlightRef = useRef<boolean>(false);
  const userTypingRef = useRef(false);
  const wakeProcessingRef = useRef(false);
  const latestCreatedCaseIdRef = useRef<string | null>(null);
  const speechDoneResolveRef = useRef<(() => void) | null>(null);
  const speechDonePromiseRef = useRef<Promise<void>>(Promise.resolve());

  const resolveActiveSpeechWait = useCallback(() => {
    const resolve = speechDoneResolveRef.current;
    if (resolve) {
      speechDoneResolveRef.current = null;
      resolve();
    }
  }, []);

  const abortActiveWalkthrough = useCallback(() => {
    walkthroughAbortRef.current.aborted = true;
    const listeners = walkthroughAbortRef.current.listeners.splice(0);
    for (const notify of listeners) {
      notify();
    }
    walkthroughRunningRef.current = false;
    resolveActiveSpeechWait();
  }, [resolveActiveSpeechWait]);

  useEffect(() => {
    saveCases(cases);
  }, [cases]);

  useEffect(() => {
    saveSmsMessages(smsMessages);
  }, [smsMessages]);

  useEffect(() => {
    void voiceAdapter.checkServerStatus().then((status) => {
      setServerStatus(status);
      setVoiceMode(voiceAdapter.getActiveMode());
      if (status.sarvamConfigured || status.geminiConfigured) {
        // Pre-warm instant holding acknowledgements on page load so they play in <10ms on first turn
        voiceAdapter.prewarmTts(HOLDING_ACK_PHRASES['hi-IN'], 'hi-IN', 1.06);
        voiceAdapter.prewarmTts(HOLDING_ACK_PHRASES['en-IN'], 'en-IN', 1.06);
        voiceAdapter.prewarmTts(HOLDING_ACK_PHRASES['mr-IN'], 'mr-IN', 1.06);
      }
    });
    return () => {
      voiceAdapter.stopSpeaking();
      voiceAdapter.stopListening();
      voiceAdapter.stopWakeListener();
      telephonyAudio.setNoisyLineStatic(false);
    };
  }, []);

  const isInActiveCall =
    callState.phase !== 'IDLE' &&
    callState.phase !== 'DIALING_MISSED' &&
    callState.phase !== 'CALLBACK_WAIT' &&
    callState.phase !== 'INCOMING_RING' &&
    callState.phase !== 'ENDED';

  useEffect(() => {
    if (!isInActiveCall) {
      setCallSeconds(0);
      return;
    }
    const id = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isInActiveCall]);

  useEffect(() => {
    // Duck simulated speaker static while mic is actively recording so speakers never drown out real voice!
    telephonyAudio.setNoisyLineStatic(isInActiveCall && callState.noisyLine && !isListening);
  }, [isInActiveCall, callState.noisyLine, isListening]);

  const clearAllCallTimers = useCallback(() => {
    if (callbackTimerRef.current !== null) {
      window.clearInterval(callbackTimerRef.current);
      callbackTimerRef.current = null;
    }
    if (followupAutoTimerRef.current !== null) {
      window.clearInterval(followupAutoTimerRef.current);
      followupAutoTimerRef.current = null;
    }
    setFollowupAutoCountdown(null);
    if (ringIntervalRef.current !== null) {
      window.clearInterval(ringIntervalRef.current);
      ringIntervalRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, []);

  // Forward refs so callbacks can invoke each other cleanly without circular dependency warnings
  const startAutoListenRef = useRef<() => void>(() => {});
  const applyTransitionRef = useRef<(res: TransitionResult) => void>(() => {});
  const updateCaseStatusRef = useRef<(caseId: string, nextStatus: CaseStatus) => void>(() => {});
  const startVolunteerFollowupRef = useRef<
    (caseOrId?: GrievanceCase | string, autoAnswer?: boolean) => void
  >(() => {});
  const scheduleFollowupCountdownRef = useRef<(caseId: string) => void>(() => {});

  const scheduleSilenceTimer = useCallback((phase: CallMachineState['phase']) => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    const shouldWatchSilence =
      phase !== 'IDLE' &&
      phase !== 'DIALING_MISSED' &&
      phase !== 'CALLBACK_WAIT' &&
      phase !== 'INCOMING_RING' &&
      phase !== 'ENDED' &&
      phase !== 'VOLUNTEER_HANDOVER';

    // When Hands-Free VAD or user typing is active, never interrupt with a 6s silence prompt!
    if (
      !shouldWatchSilence ||
      walkthroughRunningRef.current ||
      handsFreeRef.current ||
      userTypingRef.current
    ) {
      return;
    }

    const silenceDelayMs = callStateRef.current.silenceCount === 0 ? 3000 : 8000;
    silenceTimerRef.current = window.setTimeout(() => {
      const res = handleSilenceTimeout(callStateRef.current, casesRef.current);
      applyTransitionRef.current(res);
    }, silenceDelayMs);
  }, []);

  const applyTransition = useCallback(
    (res: TransitionResult) => {
      setCallState(res.state);
      callStateRef.current = res.state;

      if (res.effect.createCase) {
        const created = res.effect.createCase;
        latestCreatedCaseIdRef.current = created.caseId;
        casesRef.current = [created, ...casesRef.current];
        setCases((prev) => [created, ...prev]);
        setSelectedCaseId(created.caseId);
        setFollowupTargetCaseId(created.caseId);
      }

      if (res.effect.resolveCaseId) {
        updateCaseStatusRef.current(res.effect.resolveCaseId, 'Resolved');
        setFollowupTargetCaseId(null);
      }

      if (res.effect.sendSms) {
        const sms = res.effect.sendSms;
        setSmsMessages((prev) => [sms, ...prev]);
        telephonyAudio.playSmsAlert();
      }

      const stillActive =
        !res.effect.endCall &&
        res.state.phase !== 'ENDED' &&
        res.state.phase !== 'IDLE' &&
        res.state.phase !== 'VOLUNTEER_HANDOVER';

      const maybeArmNextDayCallback = () => {
        if (walkthroughRunningRef.current || res.state.callMode === 'volunteer_followup') return;
        const candidateId = res.state.activeCaseId ?? latestCreatedCaseIdRef.current;
        if (!candidateId) return;
        const openCase = casesRef.current.find(
          (c) => c.caseId === candidateId && c.status !== 'Resolved'
        );
        if (openCase) {
          scheduleFollowupCountdownRef.current(openCase.caseId);
        }
      };

      if (res.effect.speakText) {
        const spoken = res.effect.speakText;
        // CRITICAL: Clear any pending auto-listen timer and mark speaking IMMEDIATELY (before async TTS fetch!)
        // so the wake listener or mic NEVER fires while Didi's audio is still fetching or playing!
        if (autoListenTimerRef.current !== null) {
          window.clearTimeout(autoListenTimerRef.current);
          autoListenTimerRef.current = null;
        }
        if (silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
        voiceAdapter.stopWakeListener();
        setIsSpeaking(true);

        resolveActiveSpeechWait();
        let resolveSpeech!: () => void;
        speechDonePromiseRef.current = new Promise<void>((resolve) => {
          resolveSpeech = resolve;
        });
        speechDoneResolveRef.current = resolveSpeech;
        const finishSpeechWait = () => {
          if (speechDoneResolveRef.current === resolveSpeech) {
            speechDoneResolveRef.current = null;
          }
          resolveSpeech();
        };

        if (handsFreeRef.current) {
          setHandsFreeStatus('Didi is speaking... mic will auto-open when she finishes');
        }
        void voiceAdapter
          .speak(spoken, res.state.language, res.state.speechRate, {
            onMeta: (meta) => setLastTtsMeta(meta),
            onStart: () => {
              setIsSpeaking(true);
            },
            onEnd: () => {
              finishSpeechWait();
              setIsSpeaking(false);
              if (!stillActive) {
                // 2.2-second echo cooldown after a call ends so speaker tail NEVER triggers a phantom new call!
                wakeRearmCooldownUntilRef.current = Date.now() + 2200;
                maybeArmNextDayCallback();
              }
              if (userTypingRef.current) {
                // Patiently wait while user is typing; do not disturb!
                return;
              }
              if (stillActive && handsFreeRef.current && !walkthroughRunningRef.current) {
                // 450ms echo-tail buffer so laptop speaker echo never re-triggers the mic!
                autoListenTimerRef.current = window.setTimeout(() => {
                  startAutoListenRef.current();
                }, 450);
              } else if (stillActive) {
                scheduleSilenceTimer(callStateRef.current.phase);
              } else if (handsFreeRef.current) {
                setHandsFreeStatus(
                  'Call complete · Say “Savitri Didi call” for follow-up or “Mazdoori Saathi shuru kar”'
                );
              }
            },
          })
          .finally(() => {
            finishSpeechWait();
          });
      } else if (stillActive) {
        if (handsFreeRef.current && !walkthroughRunningRef.current) {
          autoListenTimerRef.current = window.setTimeout(() => startAutoListenRef.current(), 300);
        } else {
          scheduleSilenceTimer(res.state.phase);
        }
      } else {
        maybeArmNextDayCallback();
      }
    },
    [resolveActiveSpeechWait, scheduleSilenceTimer]
  );
  applyTransitionRef.current = applyTransition;

  const submitWorkerUtterance = useCallback(
    async (
      text: string,
      providerConfidence?: number,
      latencyMs?: number,
      sttDetectedLang?: SupportedLanguage
    ) => {
      const cleaned = text.trim();
      if (!cleaned || turnInFlightRef.current) return;
      turnInFlightRef.current = true;

      // Cancel any pending timers & stop any active playback/mic cleanly before processing turn
      if (autoListenTimerRef.current !== null) {
        window.clearTimeout(autoListenTimerRef.current);
        autoListenTimerRef.current = null;
      }
      if (silenceTimerRef.current !== null) {
        window.clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
      voiceAdapter.stopSpeaking();
      voiceAdapter.stopListening();
      setIsSpeaking(false);
      setIsListening(false);
      setMicLevel(0);
      setIsChecking(true);
      if (handsFreeRef.current) {
        setHandsFreeStatus(`Heard: “${cleaned}” · Understanding...`);
      }

      try {
        const current = callStateRef.current;

        // Voice trigger: if user says "Savitri Devi call" / "Savitri Didi call" during Helpline call,
        // immediately fast-forward to Savitri Didi's live incoming follow-up resolution call!
        if (
          current.callMode !== 'volunteer_followup' &&
          !walkthroughRunningRef.current &&
          isVolunteerFollowupTrigger(cleaned)
        ) {
          setIsChecking(false);
          startVolunteerFollowupRef.current(
            current.activeCaseId ?? latestCreatedCaseIdRef.current ?? undefined,
            handsFreeRef.current
          );
          return;
        }

        // Smart inline identity recognition: if Didi asked to verify identity and the caller mentions
        // their own name, village, or says "हाँ"/"जी"/"yes" (even inside a longer sentence!), verify immediately!
        if (current.phase === 'VERIFY_IDENTITY' && current.matchedCard && !current.identityVerified) {
          const card = current.matchedCard;
          const lowerCleaned = cleaned.toLowerCase();
          const mentionedSelf =
            lowerCleaned.includes(card.workerName.split(' ')[0].toLowerCase()) ||
            lowerCleaned.includes(card.village.toLowerCase()) ||
            cleaned.includes(card.workerNameLocalized['hi-IN'].split(' ')[0]) ||
            cleaned.includes(card.villageLocalized['hi-IN']) ||
            /(?:^|\s)(हाँ|हां|जी|हो|होय|yes|haan|ji|main hi|मैं ही)(?:\s|$|[.,?!।])/i.test(cleaned);

          if (mentionedSelf) {
            const verifiedRes = handleWorkerSpeech(current, 'हाँ', casesRef.current, {
              providerConfidence: 0.98,
              bypassNoise: true,
            });
            setIsChecking(false);
            applyTransition(verifiedRes);
            return;
          }
        }

        const localPreview = analyzeUtterance(cleaned, {
          currentLanguage: current.language,
          providerConfidence,
          noisyLine: current.noisyLine,
          expectingDigits: current.phase === 'ASK_JOB_CARD_DIGITS',
          latencyMs,
          sttDetectedLang,
        });

        // Seamless live language mirroring: detect the exact spoken/typed language and answer back in THAT same language!
        const activeLanguage = localPreview.detectedLanguage;
        const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
        const isPureLangSwitch = localPreview.intent === 'switch_language' && wordCount <= 4;
        const effectiveConfidence = Math.max(localPreview.confidence, providerConfidence ?? 0);

        const workingState: CallMachineState =
          !isPureLangSwitch && activeLanguage !== current.language
            ? { ...current, language: activeLanguage }
            : current;

        if (workingState !== current) {
          setCallState(workingState);
          callStateRef.current = workingState;
        }

        // Unified multi-question conversational router:
        // Answers ANY follow-up question, 2nd/3rd problem, vacancy, bank/document/rule query
        // seamlessly in the SAME call and in the EXACT language the worker spoke!
        const shouldUseHumanConverse =
          !walkthroughRunningRef.current &&
          shouldRouteToConversationalAI(
            cleaned,
            workingState,
            localPreview.intent,
            effectiveConfidence
          );

        // 1. Conversational / multi-question AI path -> Instant holding ack IN PARALLEL with Gemini/Sarvam + TTS!
        if (shouldUseHumanConverse) {
          const holdText = HOLDING_ACK_PHRASES[activeLanguage] ?? HOLDING_ACK_PHRASES['hi-IN'];
          setIsSpeaking(true);
          setInterimText(holdText);
          const holdingDonePromise = voiceAdapter.playCachedHoldingLine(
            holdText,
            activeLanguage,
            workingState.speechRate
          );

          // Only run state-machine intent re-classification on UNVERIFIED unknown turns in AWAIT_INTENT
          let handledByStateMachine = false;
          if (
            !workingState.identityVerified &&
            workingState.phase === 'AWAIT_INTENT' &&
            localPreview.intent === 'unknown'
          ) {
            const aiRes = await voiceAdapter.understandWithGenAI(
              cleaned,
              workingState.phase,
              activeLanguage
            );
            if (
              aiRes &&
              (aiRes.intent === 'wage_status' ||
                aiRes.intent === 'complaint' ||
                aiRes.intent === 'switch_language' ||
                aiRes.intent === 'goodbye')
            ) {
              handledByStateMachine = true;
              await holdingDonePromise;
              setIsSpeaking(false);
              setInterimText('');
              setIsChecking(false);
              const res = handleWorkerSpeech(callStateRef.current, cleaned, casesRef.current, {
                providerConfidence,
                latencyMs,
                genaiOverride: {
                  intent: aiRes.intent,
                  requestedLanguage: aiRes.requestedLanguage,
                  extractedDigits: aiRes.extractedDigits,
                  confidence: aiRes.confidence,
                  latencyMs: aiRes.latencyMs,
                  provider: aiRes.provider === 'gemini-genai' ? 'gemini-genai' : 'sarvam-genai',
                },
              });
              applyTransition(res);
              return;
            }
          }

          if (!handledByStateMachine) {
            const card = workingState.matchedCard;
            const daysElapsed = card ? Math.abs(card.workCompletedOffsetDays) : 0;
            const comp =
              card && card.status === 'late'
                ? Math.round(card.amountRupees * 0.0005 * Math.max(0, daysElapsed - 16) * 100) / 100
                : 0;
            const recentHistory = workingState.transcript
              .filter((t) => t.speaker === 'worker' || t.speaker === 'system')
              .slice(-8)
              .map((t) => ({ speaker: t.speaker, text: t.text }));

            const human = await voiceAdapter.converseAsDidi({
              transcript: cleaned,
              phase: workingState.phase,
              languageCode: activeLanguage,
              history: recentHistory,
              workerContext: card
                ? {
                    verified: workingState.identityVerified,
                    workerName: card.workerNameLocalized[activeLanguage],
                    village: card.villageLocalized[activeLanguage],
                    status: card.status,
                    amountRupees: card.amountRupees,
                    daysWorked: card.daysWorked,
                    daysRecorded: card.daysRecorded,
                    openCaseId: workingState.activeCaseId,
                    volunteerName: card.assignedVolunteerLocalized[activeLanguage],
                    delayCompensationRupees: comp,
                    workProjectName: card.workProjectName,
                    workCode: card.workCode,
                    dailyWageRate: card.dailyWageRate,
                    worksiteSupervisor: card.worksiteSupervisor,
                    gramRozgarSevak: card.gramRozgarSevak,
                    implementingAgency: card.implementingAgency,
                    bankBranchName: card.bankBranchName,
                    fyDaysUsed: card.fyDaysUsed,
                    fyDaysEntitlement: card.fyDaysEntitlement,
                  }
                : { verified: false },
            });

            // Guaranteed local domain FAQ fallback if cloud LLM is offline / zero-key Docker mode
            const finalReply =
              human?.reply ??
              answerWorkerQuestionLocally(
                cleaned,
                activeLanguage,
                card,
                workingState.identityVerified
              );

            if (finalReply) {
              // Pre-warm the real reply audio while holding phrase finishes so handoff is seamless!
              voiceAdapter.prewarmTts(finalReply, activeLanguage, workingState.speechRate);
              await holdingDonePromise;
              setIsSpeaking(false);
              setInterimText('');
              setIsChecking(false);
              const updated: CallMachineState = {
                ...callStateRef.current,
                language: activeLanguage,
                phase:
                  callStateRef.current.phase === 'FOLLOWUP_RESOLUTION'
                    ? 'FOLLOWUP_RESOLUTION'
                    : callStateRef.current.identityVerified
                      ? 'ASK_ANYTHING_ELSE'
                      : callStateRef.current.phase,
                silenceCount: 0,
                failedIntentCount: 0,
                lastSystemSpoken: finalReply,
                lastNlu: {
                  ...localPreview,
                  confidence: Math.max(0.92, effectiveConfidence),
                  noisyDegraded: false,
                  latencyMs: human?.latencyMs ?? 5,
                  nluSource: human?.provider ?? 'local-rules',
                  modelName: human?.model ?? 'rural-faq-fallback',
                },
                transcript: [
                  ...callStateRef.current.transcript,
                  {
                    id: `${Date.now()}-w`,
                    speaker: 'worker',
                    text: cleaned,
                    language: activeLanguage,
                    timestamp: new Date().toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: false,
                    }),
                    confidence: providerConfidence ?? 0.95,
                    intent: localPreview.intent,
                  },
                  {
                    id: `${Date.now()}-s`,
                    speaker: 'system',
                    text: finalReply,
                    language: activeLanguage,
                    timestamp: new Date().toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                      hour12: false,
                    }),
                  },
                ],
              };
              applyTransition({ state: updated, effect: { speakText: finalReply } });
              return;
            }
            await holdingDonePromise;
            setIsSpeaking(false);
            setInterimText('');
          }
        }

        // 2. Fast deterministic path (< 5ms) — play holding line only if we are about to look up a record
        setIsChecking(false);
        const res = handleWorkerSpeech(callStateRef.current, cleaned, casesRef.current, {
          providerConfidence,
          latencyMs,
        });
        applyTransition(res);
      } finally {
        turnInFlightRef.current = false;
      }
    },
    [applyTransition]
  );

  const beginListeningTurn = useCallback(() => {
    const phase = callStateRef.current.phase;
    const canListen =
      phase !== 'IDLE' &&
      phase !== 'DIALING_MISSED' &&
      phase !== 'CALLBACK_WAIT' &&
      phase !== 'INCOMING_RING' &&
      phase !== 'ENDED' &&
      phase !== 'VOLUNTEER_HANDOVER';

    if (!canListen) return;

    setMicNotice(null);
    setInterimText('');
    setIsListening(true);
    if (handsFreeRef.current) {
      setHandsFreeStatus('Listening automatically — just speak naturally (auto-sends on pause)');
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    void voiceAdapter.startListening(
      callStateRef.current.language,
      {
        onInterim: (partial) => setInterimText(partial),
        onLevel: (lvl) => setMicLevel(lvl),
        onNoSpeech: () => {
          setIsListening(false);
          setMicLevel(0);
          setInterimText('');
          if (handsFreeRef.current && !walkthroughRunningRef.current) {
            const res = handleSilenceTimeout(callStateRef.current, casesRef.current);
            applyTransitionRef.current(res);
          }
        },
        onFinal: ({ transcript, confidence, latencyMs, detectedLanguage }) => {
          setIsListening(false);
          setMicLevel(0);
          setInterimText('');
          void submitWorkerUtterance(transcript, confidence, latencyMs, detectedLanguage);
        },
        onError: (msg) => {
          setIsListening(false);
          setInterimText('');
          setMicLevel(0);
          setMicNotice(msg);
        },
        onEnd: () => {
          setIsListening(false);
          setMicLevel(0);
        },
      },
      {
        noSpeechTimeoutMs: callStateRef.current.silenceCount === 0 ? 3500 : 8000,
        noisyLine: callStateRef.current.noisyLine,
      }
    );
  }, [submitWorkerUtterance]);
  startAutoListenRef.current = beginListeningTurn;

  const triggerIncomingRing = useCallback(
    (autoAnswer = false) => {
      clearAllCallTimers();
      setCallState((prev) => {
        const next = { ...prev, phase: 'INCOMING_RING' as const };
        callStateRef.current = next;
        return next;
      });
      telephonyAudio.playIncomingRing();

      if (autoAnswer) {
        if (handsFreeRef.current) {
          setHandsFreeStatus('Incoming callback — auto-answering hands-free...');
        }
        autoListenTimerRef.current = window.setTimeout(() => {
          clearAllCallTimers();
          const res = answerIncomingCall(callStateRef.current);
          applyTransition(res);
        }, 1250);
        return;
      }

      ringIntervalRef.current = window.setInterval(() => {
        telephonyAudio.playIncomingRing();
      }, 2400);
    },
    [applyTransition, clearAllCallTimers]
  );

  const startMissedCall = useCallback(
    (overridePhone?: string, overrideNoisy?: boolean, autoAnswer = false, quickWait = false) => {
      clearAllCallTimers();
      voiceAdapter.stopWakeListener();
      voiceAdapter.stopSpeaking();
      voiceAdapter.stopListening();
      setIsListening(false);
      setIsSpeaking(false);
      setMicNotice(null);

      const targetPhone = overridePhone ?? selectedCallerPhone;
      const noisy = overrideNoisy ?? callStateRef.current.noisyLine;
      const fresh = createInitialCallState(targetPhone, noisy);
      fresh.phase = 'DIALING_MISSED';
      setCallState(fresh);
      callStateRef.current = fresh;

      // Pre-warm Didi's Hindi greeting + holding ack + identity prompt while phone rings so replies play in < 10ms!
      const hiPack = getLanguagePack('hi-IN');
      voiceAdapter.prewarmTts(hiPack.speech.greeting, 'hi-IN', fresh.speechRate);
      voiceAdapter.prewarmTts(HOLDING_ACK_PHRASES['hi-IN'], 'hi-IN', fresh.speechRate);
      voiceAdapter.prewarmTts(HOLDING_ACK_PHRASES['mr-IN'], 'mr-IN', fresh.speechRate);
      if (fresh.matchedCard) {
        const nameHi = fresh.matchedCard.workerNameLocalized['hi-IN'];
        const villHi = fresh.matchedCard.villageLocalized['hi-IN'];
        voiceAdapter.prewarmTts(
          hiPack.speech.confirmIdentity(nameHi, villHi),
          'hi-IN',
          fresh.speechRate
        );
      }

      if (handsFreeRef.current) {
        setHandsFreeStatus('Voice launch matched — dialing free missed call...');
      }

      telephonyAudio.playRingbackPulse();
      window.setTimeout(() => {
        if (callStateRef.current.phase !== 'DIALING_MISSED') return;
        telephonyAudio.playRingbackPulse();
      }, 1050);

      const waitSeconds = quickWait ? 3 : 5;
      window.setTimeout(() => {
        if (callStateRef.current.phase !== 'DIALING_MISSED') return;
        setCallbackCountdown(waitSeconds);
        setCallState((prev) => ({ ...prev, phase: 'CALLBACK_WAIT' }));
        if (handsFreeRef.current) {
          setHandsFreeStatus(`Missed call received — calling back in ${waitSeconds}s...`);
        }

        let remaining = waitSeconds;
        callbackTimerRef.current = window.setInterval(() => {
          remaining -= 1;
          setCallbackCountdown(remaining);
          if (remaining <= 0) {
            triggerIncomingRing(autoAnswer);
          }
        }, 1000);
      }, 2000);
    },
    [clearAllCallTimers, selectedCallerPhone, triggerIncomingRing]
  );

  // Passive background Wake-Word + GenAI Launch Listener when Hands-Free is ON & IDLE/ENDED
  useEffect(() => {
    const idleForWake =
      handsFreeEnabled &&
      !walkthroughRunning &&
      (callState.phase === 'IDLE' || callState.phase === 'ENDED') &&
      !isSpeaking;

    if (!idleForWake) {
      voiceAdapter.stopWakeListener();
      setWakeInterim('');
      return;
    }

    // Respect post-call echo cooldown so Didi's goodbye audio tail NEVER auto-triggers a phantom second call!
    const remainingCooldown = Math.max(0, wakeRearmCooldownUntilRef.current - Date.now());
    let armTimer: number | null = null;

    const startWakeNow = () => {
      setHandsFreeStatus(
        'Hands-free armed · Say “Mazdoori Saathi shuru kar” or “Start Mazdoori Saathi”'
      );

      const started = voiceAdapter.startWakeListener({
        onInterim: (partial) => setWakeInterim(partial),
        onPhrase: async (phrase) => {
          if (wakeProcessingRef.current || Date.now() < wakeRearmCooldownUntilRef.current) return;
          wakeProcessingRef.current = true;
          setWakeInterim(phrase);

          try {
            // Direct voice trigger for Savitri Didi's next-day follow-up resolution call!
            if (isVolunteerFollowupTrigger(phrase)) {
              setWakeInterim('');
              startVolunteerFollowupRef.current(undefined, true);
              return;
            }

            // Fast-path local match first so "Mazdoori Saathi shuru kar" / "Start Mazdoori Saathi" launches in < 5ms!
            const localDecision = detectWakeActionLocal(phrase);
            let decision = localDecision;

            if (decision.action !== 'start_call' && voiceAdapter.getActiveMode() === 'sarvam') {
              setHandsFreeStatus(`Heard “${phrase}” · Checking with Sarvam GenAI...`);
              const aiResult = await voiceAdapter.understandWithGenAI(
                phrase,
                'IDLE',
                callStateRef.current.language
              );
              if (aiResult) {
                decision = aiResult;
              }
            }

            if (decision.action === 'start_call') {
              const matchedPhone = resolveCallerPhoneFromId(decision.callerId);
              const phoneToDial = matchedPhone ?? selectedCallerPhoneRef.current;
              if (matchedPhone) {
                setSelectedCallerPhone(matchedPhone);
              }
              setWakeInterim('');
              startMissedCall(phoneToDial, callStateRef.current.noisyLine, true, true);
            } else {
              setHandsFreeStatus(
                `Heard “${phrase}” · Say “Mazdoori Saathi shuru kar” to start the helpline`
              );
            }
          } finally {
            window.setTimeout(() => {
              wakeProcessingRef.current = false;
            }, 800);
          }
        },
        onError: (msg) => {
          setMicNotice(msg);
          setHandsFreeEnabled(false);
        },
      });

      if (!started) {
        setHandsFreeEnabled(false);
      }
    };

    if (remainingCooldown > 0) {
      armTimer = window.setTimeout(startWakeNow, remainingCooldown);
    } else {
      startWakeNow();
    }

    return () => {
      if (armTimer !== null) window.clearTimeout(armTimer);
      voiceAdapter.stopWakeListener();
    };
  }, [callState.phase, handsFreeEnabled, isSpeaking, startMissedCall, walkthroughRunning]);

  const handleToggleHandsFree = useCallback(() => {
    if (handsFreeRef.current) {
      setHandsFreeEnabled(false);
      voiceAdapter.stopWakeListener();
      voiceAdapter.stopListening();
      setIsListening(false);
      setMicLevel(0);
      setWakeInterim('');
      return;
    }

    setMicNotice(null);
    setHandsFreeEnabled(true);
    handsFreeRef.current = true;

    const phase = callStateRef.current.phase;
    const alreadyInCall =
      phase !== 'IDLE' &&
      phase !== 'DIALING_MISSED' &&
      phase !== 'CALLBACK_WAIT' &&
      phase !== 'INCOMING_RING' &&
      phase !== 'ENDED' &&
      phase !== 'VOLUNTEER_HANDOVER';

    if (alreadyInCall && !isSpeaking) {
      beginListeningTurn();
    }
  }, [beginListeningTurn, isSpeaking]);

  const handleAnswer = useCallback(() => {
    clearAllCallTimers();
    if (callStateRef.current.callMode === 'volunteer_followup') {
      const targetCase =
        casesRef.current.find((c) => c.caseId === callStateRef.current.activeCaseId) ??
        casesRef.current.find((c) => c.status !== 'Resolved') ??
        casesRef.current[0];
      if (targetCase) {
        const res = answerVolunteerFollowupCall(callStateRef.current, targetCase);
        applyTransition(res);
        return;
      }
    }
    const res = answerIncomingCall(callStateRef.current);
    applyTransition(res);
  }, [applyTransition, clearAllCallTimers]);

  const handleAnswerRef = useRef<() => void>(() => {});
  handleAnswerRef.current = handleAnswer;

  const startVolunteerFollowupCall = useCallback(
    (caseOrId?: GrievanceCase | string, autoAnswer = false) => {
      clearAllCallTimers();
      voiceAdapter.stopWakeListener();
      voiceAdapter.stopSpeaking();
      voiceAdapter.stopListening();
      setIsListening(false);
      setIsSpeaking(false);
      setIsChecking(false);
      setMicNotice(null);

      let targetCase: GrievanceCase | undefined;
      if (caseOrId && typeof caseOrId === 'object') {
        targetCase = caseOrId;
      } else if (typeof caseOrId === 'string') {
        targetCase = casesRef.current.find((c) => c.caseId === caseOrId);
      }
      if (!targetCase) {
        const phoneDigits = selectedCallerPhoneRef.current.replace(/\D/g, '').slice(-10);
        targetCase =
          casesRef.current.find(
            (c) =>
              c.status !== 'Resolved' &&
              c.phoneNumber.replace(/\D/g, '').slice(-10) === phoneDigits
          ) ??
          casesRef.current.find((c) => c.status !== 'Resolved') ??
          casesRef.current[0];
      }

      if (!targetCase) {
        const activeCard =
          MOCK_JOB_CARDS.find((c) => c.phoneNumber === selectedCallerPhoneRef.current) ??
          MOCK_JOB_CARDS[0];
        const newCaseId = String(4100 + Math.floor(Math.random() * 5800));
        const syntheticCase: GrievanceCase = {
          caseId: newCaseId,
          workerName: activeCard.workerName,
          phoneNumber: activeCard.phoneNumber,
          village: activeCard.village,
          district: `${activeCard.district}, ${activeCard.state}`,
          language: activeCard.preferredLanguage,
          issueType: activeCard.status,
          issueLabel: activeCard.issueSummary,
          amountRupees: activeCard.amountRupees,
          daysLate: Math.abs(activeCard.workCompletedOffsetDays),
          estimatedCompensationRupees: 0,
          createdAtIso: new Date().toISOString(),
          ageLabel: 'Just now',
          status: 'Assigned',
          assignedVolunteer: activeCard.assignedVolunteer,
          callbackWindow: 'Live follow-up now',
          notes: 'Follow-up resolution call initiated by Savitri Didi.',
        };
        setCases((prev) => [syntheticCase, ...prev]);
        targetCase = syntheticCase;
      }

      // Transition Open -> Assigned when Savitri Didi initiates her callback
      if (targetCase.status === 'Open') {
        updateCaseStatusRef.current(targetCase.caseId, 'Assigned');
      }

      setSelectedCallerPhone(targetCase.phoneNumber);
      setSelectedCaseId(targetCase.caseId);
      setFollowupTargetCaseId(targetCase.caseId);

      const ringState = createVolunteerFollowupState(targetCase, callStateRef.current.noisyLine);
      setCallState(ringState);
      callStateRef.current = ringState;

      // Pre-warm Savitri Didi's personalized opening line while phone rings so answering starts in < 10ms!
      const previewAnswer = answerVolunteerFollowupCall(ringState, targetCase);
      if (previewAnswer.effect.speakText) {
        voiceAdapter.prewarmTts(
          previewAnswer.effect.speakText,
          ringState.language,
          ringState.speechRate
        );
      }

      telephonyAudio.playIncomingRing();
      if (autoAnswer) {
        if (handsFreeRef.current) {
          setHandsFreeStatus(
            `Savitri Didi calling back for Case #${targetCase.caseId} — auto-answering...`
          );
        }
        autoListenTimerRef.current = window.setTimeout(() => {
          handleAnswerRef.current();
        }, 1600);
        return;
      }

      ringIntervalRef.current = window.setInterval(() => {
        telephonyAudio.playIncomingRing();
      }, 2400);
    },
    [clearAllCallTimers]
  );
  startVolunteerFollowupRef.current = startVolunteerFollowupCall;

  const scheduleFollowupCountdown = useCallback(
    (caseId: string) => {
      if (followupAutoTimerRef.current !== null) {
        window.clearInterval(followupAutoTimerRef.current);
        followupAutoTimerRef.current = null;
      }
      setFollowupTargetCaseId(caseId);
      let secs = 5;
      setFollowupAutoCountdown(secs);
      followupAutoTimerRef.current = window.setInterval(() => {
        secs -= 1;
        if (secs <= 0) {
          if (followupAutoTimerRef.current !== null) {
            window.clearInterval(followupAutoTimerRef.current);
            followupAutoTimerRef.current = null;
          }
          setFollowupAutoCountdown(null);
          startVolunteerFollowupRef.current(caseId, handsFreeRef.current);
        } else {
          setFollowupAutoCountdown(secs);
        }
      }, 1000);
    },
    []
  );
  scheduleFollowupCountdownRef.current = scheduleFollowupCountdown;

  const handleCancelFollowupAuto = useCallback(() => {
    if (followupAutoTimerRef.current !== null) {
      window.clearInterval(followupAutoTimerRef.current);
      followupAutoTimerRef.current = null;
    }
    setFollowupAutoCountdown(null);
  }, []);

  const handleEndCall = useCallback(() => {
    clearAllCallTimers();
    resolveActiveSpeechWait();
    voiceAdapter.stopSpeaking();
    voiceAdapter.stopListening();
    telephonyAudio.setNoisyLineStatic(false);
    setIsListening(false);
    setIsSpeaking(false);
    setIsChecking(false);
    setInterimText('');
    setCallState((prev) => ({ ...prev, phase: 'ENDED' }));
  }, [clearAllCallTimers, resolveActiveSpeechWait]);

  const handleTypingStateChange = useCallback(
    (typing: boolean) => {
      userTypingRef.current = typing;
      if (typing) {
        // Pause silence timer & mic listening so Didi waits patiently while user types
        if (silenceTimerRef.current !== null) {
          window.clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = null;
        }
        if (autoListenTimerRef.current !== null) {
          window.clearTimeout(autoListenTimerRef.current);
          autoListenTimerRef.current = null;
        }
        voiceAdapter.stopListening();
        setIsListening(false);
        setMicLevel(0);
        setInterimText('Worker is typing — waiting silently until Enter...');
        if (handsFreeRef.current) {
          setHandsFreeStatus('Worker is typing — Didi is waiting quietly until you press Enter');
        }
      } else {
        setInterimText('');
        if (!isSpeaking && callStateRef.current.phase !== 'ENDED') {
          scheduleSilenceTimer(callStateRef.current.phase);
        }
      }
    },
    [isSpeaking, scheduleSilenceTimer]
  );

  const handleMicPress = useCallback(() => {
    if (isSpeaking) {
      voiceAdapter.stopSpeaking();
      setIsSpeaking(false);
    }

    if (isListening) {
      if (voiceAdapter.getActiveMode() === 'sarvam') {
        voiceAdapter.finishSarvamRecordingNow();
      } else {
        voiceAdapter.stopListening();
      }
      setIsListening(false);
      return;
    }

    beginListeningTurn();
  }, [beginListeningTurn, isListening, isSpeaking]);

  // Spacebar instant barge-in shortcut during active calls (when not typing in an input)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.code !== 'Space' || !isInActiveCall) return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      ev.preventDefault();
      handleMicPress();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleMicPress, isInActiveCall]);

  const handlePressDtmf = useCallback(
    (digit: string) => {
      telephonyAudio.playDtmf(digit);
      if (!isInActiveCall) return;
      voiceAdapter.stopSpeaking();
      voiceAdapter.stopListening();
      setIsSpeaking(false);
      setIsListening(false);
      const res = handleDtmfDigit(callStateRef.current, digit, casesRef.current);
      applyTransition(res);
    },
    [applyTransition, isInActiveCall]
  );

  const handleRepeat = useCallback(() => {
    if (!isInActiveCall) return;
    const text = callStateRef.current.lastSystemSpoken;
    if (!text) return;
    voiceAdapter.stopListening();
    setIsListening(false);
    void voiceAdapter.speak(text, callStateRef.current.language, callStateRef.current.speechRate, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => {
        setIsSpeaking(false);
        if (handsFreeRef.current) {
          autoListenTimerRef.current = window.setTimeout(() => beginListeningTurn(), 350);
        }
      },
    });
  }, [beginListeningTurn, isInActiveCall]);

  const handleToggleSlow = useCallback(() => {
    const nextRate = callStateRef.current.speechRate < 0.85 ? 1.06 : 0.76;
    setCallState((prev) => ({ ...prev, speechRate: nextRate }));
    callStateRef.current = { ...callStateRef.current, speechRate: nextRate };
    if (isInActiveCall && callStateRef.current.lastSystemSpoken) {
      voiceAdapter.stopListening();
      setIsListening(false);
      void voiceAdapter.speak(
        callStateRef.current.lastSystemSpoken,
        callStateRef.current.language,
        nextRate,
        {
          onStart: () => setIsSpeaking(true),
          onEnd: () => {
            setIsSpeaking(false);
            if (handsFreeRef.current) {
              autoListenTimerRef.current = window.setTimeout(() => beginListeningTurn(), 350);
            }
          },
        }
      );
    }
  }, [beginListeningTurn, isInActiveCall]);

  const handleManualLanguageSwitch = useCallback(
    (lang: SupportedLanguage) => {
      if (isInActiveCall) {
        voiceAdapter.stopListening();
        setIsListening(false);
        const res = switchCallLanguage(
          callStateRef.current,
          lang,
          `Language switched to ${getLanguagePack(lang).englishName}`
        );
        applyTransition(res);
      } else {
        setCallState((prev) => ({ ...prev, language: lang }));
      }
    },
    [applyTransition, isInActiveCall]
  );

  const handleSelectCaller = useCallback(
    (phone: string) => {
      clearAllCallTimers();
      voiceAdapter.stopSpeaking();
      voiceAdapter.stopListening();
      setIsListening(false);
      setIsSpeaking(false);
      setSelectedCallerPhone(phone);
      const fresh = createInitialCallState(phone, callStateRef.current.noisyLine);
      setCallState(fresh);
      callStateRef.current = fresh;

      // Pre-warm Didi's Hindi greeting + holding ack + identity prompt while phone rings so replies play in < 10ms!
      const hiPack = getLanguagePack('hi-IN');
      voiceAdapter.prewarmTts(hiPack.speech.greeting, 'hi-IN', fresh.speechRate);
      voiceAdapter.prewarmTts(HOLDING_ACK_PHRASES['hi-IN'], 'hi-IN', fresh.speechRate);
      voiceAdapter.prewarmTts(HOLDING_ACK_PHRASES['mr-IN'], 'mr-IN', fresh.speechRate);
      if (fresh.matchedCard) {
        const nameHi = fresh.matchedCard.workerNameLocalized['hi-IN'];
        const villHi = fresh.matchedCard.villageLocalized['hi-IN'];
        voiceAdapter.prewarmTts(
          hiPack.speech.confirmIdentity(nameHi, villHi),
          'hi-IN',
          fresh.speechRate
        );
      }
    },
    [clearAllCallTimers]
  );

  const handleToggleNoisyLine = useCallback(() => {
    setCallState((prev) => {
      const next = { ...prev, noisyLine: !prev.noisyLine };
      callStateRef.current = next;
      return next;
    });
  }, []);

  const handleUpdateCaseStatus = useCallback((caseId: string, nextStatus: CaseStatus) => {
    setCases((prev) =>
      prev.map((c) => {
        if (c.caseId !== caseId) return c;
        if (nextStatus === 'Resolved' && !c.resolutionSmsSent) {
          const pack = getLanguagePack(c.language);
          const resolvedSms: SmsMessage = {
            id: `sms-res-${Date.now()}`,
            toPhone: c.phoneNumber,
            workerName: c.workerName,
            caseId: c.caseId,
            timestamp: new Date().toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: false,
            }),
            text: pack.speech.smsCaseResolved(c.caseId, c.workerName, c.amountRupees),
            language: c.language,
            kind: 'case_resolved',
            read: false,
          };
          setSmsMessages((old) => [resolvedSms, ...old]);
          telephonyAudio.playSmsAlert();
          return { ...c, status: nextStatus, resolutionSmsSent: true };
        }
        return { ...c, status: nextStatus };
      })
    );
  }, []);
  updateCaseStatusRef.current = handleUpdateCaseStatus;

  const handleMarkSmsRead = useCallback(() => {
    setSmsMessages((prev) => prev.map((m) => ({ ...m, read: true })));
  }, []);

  const handleSaveVoiceSettings = useCallback(
    async (mode: VoiceProviderMode, sessionKey: string) => {
      voiceAdapter.setSessionSarvamKey(sessionKey);
      voiceAdapter.setPreferredMode(mode);
      const status = await voiceAdapter.checkServerStatus();
      setServerStatus(status);
      voiceAdapter.setPreferredMode(mode);
      setVoiceMode(voiceAdapter.getActiveMode());
    },
    []
  );

  const handleResetDemo = useCallback(() => {
    abortActiveWalkthrough();
    setWalkthroughRunning(false);
    setWalkthroughStepLabel('');
    setWalkthroughProgress(0);
    setInterimText('');
    clearAllCallTimers();
    voiceAdapter.stopSpeaking();
    voiceAdapter.stopListening();
    const { cases: seedCases, sms } = resetDemoStorage();
    setCases(seedCases);
    casesRef.current = seedCases;
    latestCreatedCaseIdRef.current = null;
    setSelectedCaseId(seedCases[0]?.caseId ?? null);
    setSmsMessages(sms);
    const fresh = createInitialCallState(MOCK_JOB_CARDS[0].phoneNumber, false);
    setSelectedCallerPhone(MOCK_JOB_CARDS[0].phoneNumber);
    setCallState(fresh);
    callStateRef.current = fresh;
  }, [abortActiveWalkthrough, clearAllCallTimers]);

  const stopWalkthrough = useCallback(() => {
    abortActiveWalkthrough();
    clearAllCallTimers();
    setWalkthroughRunning(false);
    setWalkthroughStepLabel('');
    setWalkthroughProgress(0);
    setInterimText('');
    voiceAdapter.stopSpeaking();
    telephonyAudio.setNoisyLineStatic(false);
  }, [abortActiveWalkthrough, clearAllCallTimers]);

  const startWalkthrough = useCallback(async () => {
    abortActiveWalkthrough();
    clearAllCallTimers();
    voiceAdapter.stopWakeListener();
    voiceAdapter.stopListening();
    voiceAdapter.stopSpeaking();
    setIsListening(false);
    setIsSpeaking(false);
    setInterimText('');

    const token = { aborted: false, listeners: [] as Array<() => void> };
    walkthroughAbortRef.current = token;
    walkthroughRunningRef.current = true;
    setWalkthroughRunning(true);
    setConsoleTab('queue');

    // Start from a clean deterministic baseline so Sunita never gets a stale duplicate-case prefix
    const { cases: seedCases, sms } = resetDemoStorage();
    setCases(seedCases);
    casesRef.current = seedCases;
    setSelectedCaseId(seedCases[0]?.caseId ?? null);
    setSmsMessages(sms);
    latestCreatedCaseIdRef.current = null;
    setFollowupTargetCaseId(null);

    const sunitaCard = MOCK_JOB_CARDS[0];
    const sunitaPhone = sunitaCard.phoneNumber;
    const hiPack = getLanguagePack('hi-IN');

    // Pre-warm Hindi TTS clips during Act 1 missed-call ring so playback starts in < 10ms
    voiceAdapter.prewarmTts(hiPack.speech.greeting, 'hi-IN', 1.06);
    voiceAdapter.prewarmTts(hiPack.speech.confirmIntentPhrase('पैसा नहीं आया'), 'hi-IN', 1.06);
    voiceAdapter.prewarmTts(
      hiPack.speech.confirmIdentity(
        sunitaCard.workerNameLocalized['hi-IN'],
        sunitaCard.villageLocalized['hi-IN']
      ),
      'hi-IN',
      1.06
    );
    voiceAdapter.prewarmTts(hiPack.speech.statusRejected, 'hi-IN', 1.06);
    voiceAdapter.prewarmTts(hiPack.speech.lowConfidenceReprompt, 'hi-IN', 1.06);

    const abortPromise = new Promise<void>((resolve) => {
      if (token.aborted) {
        resolve();
        return;
      }
      token.listeners.push(resolve);
    });

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        if (token.aborted) {
          resolve();
          return;
        }
        const timerId = window.setTimeout(() => {
          resolve();
        }, ms);
        token.listeners.push(() => {
          window.clearTimeout(timerId);
          resolve();
        });
      });

    const waitForSpeech = async (extraBreathMs = 650, maxCapMs = 24000) => {
      if (token.aborted) return;
      await Promise.race([speechDonePromiseRef.current, wait(maxCapMs), abortPromise]);
      if (token.aborted) return;
      await wait(extraBreathMs);
    };

    const runWorkerTurn = async (
      label: string,
      progress: number,
      workerPreview: string,
      utterance: string,
      breathMs = 650
    ) => {
      if (token.aborted) return;
      setWalkthroughStepLabel(label);
      setWalkthroughProgress(progress);
      setInterimText(workerPreview);
      await wait(500);
      if (token.aborted) return;
      setInterimText('');
      await submitWorkerUtterance(utterance);
      await waitForSpeech(breathMs);
    };

    try {
      // Act 1/5: Missed Call -> Callback & Full Greeting
      if (token.aborted) return;
      setWalkthroughStepLabel('1/5 · Sunita dials toll-free missed call -> instant free callback');
      setWalkthroughProgress(8);
      setSelectedCallerPhone(sunitaPhone);
      startMissedCall(sunitaPhone, false, false, true);
      await wait(2300);

      if (token.aborted) return;
      setWalkthroughStepLabel('1/5 · Callback rings -> Sunita answers & hears Didi greeting');
      setWalkthroughProgress(18);
      triggerIncomingRing(false);
      await wait(1200);

      if (token.aborted) return;
      setWalkthroughStepLabel('1/5 · Answered — calm Hindi greeting (full audio)');
      setWalkthroughProgress(26);
      handleAnswer();
      await waitForSpeech(650);

      // Act 2/5: Voice Wage Query -> Confirm-Before-Acting -> Identity Gate
      await runWorkerTurn(
        '2/5 · Sunita asks: “मेरा पैसा नहीं आया” -> confirm before acting',
        36,
        'Sunita: “मेरा पैसा नहीं आया”',
        'मेरा पैसा नहीं आया',
        550
      );

      await runWorkerTurn(
        '2/5 · Worker confirms “हाँ” -> privacy identity check (zero Aadhaar)',
        46,
        'Sunita: “हाँ”',
        'हाँ',
        550
      );

      // Act 3/5: Plain-Speech Diagnosis -> Complaint Filed + Case ID + SMS #1
      await runWorkerTurn(
        '3/5 · Identity verified -> rejected bank wage explained in plain Hindi',
        56,
        'Sunita: “हाँ, मैं ही हूँ”',
        'हाँ',
        650
      );

      await runWorkerTurn(
        '3/5 · Complaint confirmed -> 4-digit Case ID read aloud + SMS #1',
        66,
        'Sunita: “हाँ, शिकायत दर्ज कर दीजिए”',
        'हाँ',
        750
      );

      // Act 4/5: 2G Noisy Line Safety Check + 5/5 Live Guardrails
      if (token.aborted) return;
      setWalkthroughStepLabel('4/5 · 2G Noisy Line test -> < 60% confidence triggers calm reprompt');
      setWalkthroughProgress(76);
      setConsoleTab('debug');
      setCallState((prev) => {
        const next = {
          ...prev,
          noisyLine: true,
          phase: 'AWAIT_INTENT' as const,
          lowConfidenceCount: 0,
        };
        callStateRef.current = next;
        return next;
      });
      setInterimText('2G Noisy Line: “paisa kab milega”');
      await wait(550);
      if (token.aborted) return;
      setInterimText('');
      await submitWorkerUtterance('paisa kab milega');
      await waitForSpeech(700);
      if (token.aborted) return;
      setCallState((prev) => {
        const next = { ...prev, noisyLine: false };
        callStateRef.current = next;
        return next;
      });

      // Act 5/5: Closed-Loop Savitri Didi Live Follow-Up Call -> Problem Solved + Green Card + SMS #2
      if (token.aborted) return;
      setWalkthroughStepLabel(
        '5/5 · Next day — Savitri Didi calls Sunita back from Volunteer Console'
      );
      setWalkthroughProgress(85);
      setConsoleTab('queue');
      startVolunteerFollowupCall(latestCreatedCaseIdRef.current ?? undefined, false);
      await wait(1600);

      if (token.aborted) return;
      setWalkthroughStepLabel('5/5 · Savitri Didi explains Bank KYC fix ready for ₹2,844');
      setWalkthroughProgress(91);
      handleAnswer();
      await waitForSpeech(650);

      await runWorkerTurn(
        '5/5 · Sunita confirms -> Case Resolved, Green Status Card & SMS #2!',
        97,
        'Sunita: “हाँ, ठीक कर दीजिए”',
        'हाँ',
        900
      );

      if (!token.aborted) {
        setWalkthroughProgress(100);
        setWalkthroughStepLabel(
          'Walkthrough complete — Problem Resolved live! Try Hands-Free or any caller.'
        );
        await wait(1800);
      }
    } finally {
      if (walkthroughAbortRef.current === token) {
        walkthroughRunningRef.current = false;
        setWalkthroughRunning(false);
        setInterimText('');
      }
    }
  }, [
    abortActiveWalkthrough,
    clearAllCallTimers,
    handleAnswer,
    startMissedCall,
    startVolunteerFollowupCall,
    submitWorkerUtterance,
    triggerIncomingRing,
  ]);

  const pendingFollowupCase =
    (followupTargetCaseId
      ? cases.find((c) => c.caseId === followupTargetCaseId && c.status !== 'Resolved')
      : null) ??
    cases.find(
      (c) =>
        c.status !== 'Resolved' &&
        c.phoneNumber.replace(/\D/g, '').slice(-10) ===
          selectedCallerPhone.replace(/\D/g, '').slice(-10)
    ) ??
    cases.find((c) => c.status !== 'Resolved') ??
    null;

  return (
    <div className="paper-texture min-h-screen">
      <DemoTopBar
        selectedCallerPhone={selectedCallerPhone}
        onSelectCaller={handleSelectCaller}
        noisyLine={callState.noisyLine}
        onToggleNoisyLine={handleToggleNoisyLine}
        handsFreeEnabled={handsFreeEnabled}
        handsFreeStatus={handsFreeStatus}
        onToggleHandsFree={() => void handleToggleHandsFree()}
        walkthroughRunning={walkthroughRunning}
        walkthroughStepLabel={walkthroughStepLabel}
        walkthroughProgress={walkthroughProgress}
        onToggleWalkthrough={() => {
          if (walkthroughRunning) stopWalkthrough();
          else void startWalkthrough();
        }}
        voiceMode={voiceMode}
        sarvamConfigured={serverStatus.sarvamConfigured}
        onOpenVoiceSettings={() => setSettingsOpen(true)}
        onResetDemo={handleResetDemo}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left Panel: Feature-Phone Call Simulator */}
          <div className="lg:col-span-5 xl:col-span-4">
            <FeaturePhone
              callState={callState}
              callbackCountdown={callbackCountdown}
              isListening={isListening}
              isSpeaking={isSpeaking}
              isChecking={isChecking}
              interimText={interimText}
              micLevel={micLevel}
              micNotice={micNotice}
              callSeconds={callSeconds}
              voiceMode={voiceMode}
              geminiModelLabel={
                serverStatus.geminiConfigured
                  ? serverStatus.llmModel || 'gemini-3.5-flash-lite'
                  : null
              }
              pendingFollowupCase={pendingFollowupCase}
              followupAutoCountdown={followupAutoCountdown}
              handsFreeEnabled={handsFreeEnabled}
              wakeInterim={wakeInterim}
              smsMessages={smsMessages}
              onToggleHandsFree={() => void handleToggleHandsFree()}
              onStartMissedCall={() => startMissedCall(undefined, undefined, handsFreeRef.current)}
              onStartVolunteerFollowup={(caseItem) =>
                startVolunteerFollowupCall(caseItem ?? pendingFollowupCase ?? undefined, false)
              }
              onCancelFollowupAuto={handleCancelFollowupAuto}
              onFastForwardCallback={() => triggerIncomingRing(handsFreeRef.current)}
              onAnswerCall={handleAnswer}
              onEndCall={handleEndCall}
              onMicPress={handleMicPress}
              onTypingStateChange={handleTypingStateChange}
              onSubmitUtterance={(text) => void submitWorkerUtterance(text)}
              onPressDtmf={handlePressDtmf}
              onRepeatSpeech={handleRepeat}
              onToggleSlowSpeed={handleToggleSlow}
              onSwitchLanguage={handleManualLanguageSwitch}
              onMarkSmsRead={handleMarkSmsRead}
            />
          </div>

          {/* Right Panel: Volunteer ("Saathi") Console + NLU Debug View */}
          <div className="lg:col-span-7 xl:col-span-8">
            <VolunteerConsole
              cases={cases}
              selectedCaseId={selectedCaseId}
              onSelectCase={setSelectedCaseId}
              onUpdateCaseStatus={handleUpdateCaseStatus}
              onCallWorkerAsVolunteer={(caseItem) => startVolunteerFollowupCall(caseItem, false)}
              callState={callState}
              voiceMode={voiceMode}
              lastTtsMeta={lastTtsMeta}
              activeTab={consoleTab}
              onChangeTab={setConsoleTab}
            />
          </div>
        </div>
      </main>

      <VoiceSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        serverStatus={serverStatus}
        activeMode={voiceMode}
        sessionKey={voiceAdapter.getSessionSarvamKey()}
        onSaveSettings={handleSaveVoiceSettings}
      />
    </div>
  );
}
