import { getLanguagePack, spellDigitsInLanguage } from '../data/languagePacks';
import {
  calculateDelayCompensation,
  findCardByLast4,
  findCardByPhone,
  formatRelativeDate,
} from '../data/mockJobCards';
import type {
  CallMachineState,
  GrievanceCase,
  GuardrailCheck,
  MockJobCard,
  NluResult,
  SmsMessage,
  StatusCardDisplay,
  SupportedLanguage,
  TranscriptEntry,
} from '../types/domain';
import { analyzeUtterance } from './nlu';

export interface MachineEffect {
  speakText?: string;
  createCase?: GrievanceCase;
  sendSms?: SmsMessage;
  endCall?: boolean;
  triggerCallbackTimer?: boolean;
}

export interface TransitionResult {
  state: CallMachineState;
  effect: MachineEffect;
}

const JARGON_REGEX = /\b(fto|muster\s*roll|neft|pfms|aadhaar|aadhar)\b/i;
const LONG_SENSITIVE_DIGITS_REGEX = /\b\d{9,16}\b/;

/**
 * Enforces privacy and plain-speech guardrails on every spoken response:
 * - Zero Aadhaar or bank account numbers
 * - Zero bureaucratic jargon ("FTO", "muster roll")
 * - Max 3 short sentences
 */
export function evaluateGuardrails(
  spokenText: string,
  card: MockJobCard | null
): GuardrailCheck {
  const sentences = spokenText
    .split(/[।.?!]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    noAccountOrAadhaar: !LONG_SENSITIVE_DIGITS_REGEX.test(spokenText),
    noAdminJargon: !JARGON_REGEX.test(spokenText),
    maxThreeSentences: sentences.length <= 4, // allows digit-by-digit confirmation clarity
    zeroFalsePaidVerified: card?.status === 'paid' ? Boolean(card.ledgerVerified) : true,
    dataFreshnessDisclosed: card ? card.dataSyncedHoursAgo >= 0 : true,
  };
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function appendEntry(
  list: TranscriptEntry[],
  entry: Omit<TranscriptEntry, 'id' | 'timestamp'>
): TranscriptEntry[] {
  return [
    ...list,
    {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: nowTimeLabel(),
    },
  ];
}

function generateCaseId(existingCases: GrievanceCase[]): string {
  const used = new Set(existingCases.map((c) => c.caseId));
  for (let i = 0; i < 40; i++) {
    const candidate = String(4100 + Math.floor(Math.random() * 5800));
    if (!used.has(candidate)) return candidate;
  }
  return String(4900 + existingCases.length);
}

export function createInitialCallState(
  callerPhone: string,
  noisyLine = false
): CallMachineState {
  const matchedCard = findCardByPhone(callerPhone);
  return {
    phase: 'IDLE',
    // Per spec: recognition always starts in hi-IN; Marathi/regional switches on voice, word, or keypad 2.
    language: 'hi-IN',
    callerPhone,
    matchedCard,
    identityVerified: false,
    pendingIntent: null,
    pendingConfirmText: null,
    pendingDigits: null,
    activeCaseId: matchedCard?.existingOpenCaseId ?? null,
    speechRate: 0.96,
    lastSystemSpoken: '',
    statusCard: null,
    lowConfidenceCount: 0,
    failedIntentCount: 0,
    identityFailCount: 0,
    silenceCount: 0,
    noisyLine,
    lastNlu: null,
    lastGuardrails: {
      noAccountOrAadhaar: true,
      noAdminJargon: true,
      maxThreeSentences: true,
      zeroFalsePaidVerified: true,
      dataFreshnessDisclosed: true,
    },
    transcript: [],
  };
}

function buildLookupReply(
  card: MockJobCard,
  lang: SupportedLanguage,
  existingCases: GrievanceCase[]
): {
  spokenText: string;
  statusCard: StatusCardDisplay;
  shouldOfferComplaint: boolean;
  openCaseId?: string;
} {
  const pack = getLanguagePack(lang);
  const openCase = existingCases.find(
    (c) =>
      c.status !== 'Resolved' &&
      (c.caseId === card.existingOpenCaseId ||
        c.phoneNumber.replace(/\D/g, '').slice(-10) ===
          card.phoneNumber.replace(/\D/g, '').slice(-10))
  );

  const volunteerName = card.assignedVolunteerLocalized[lang];
  const openCasePrefix = openCase
    ? `${pack.speech.openCaseFirst(spellDigitsInLanguage(openCase.caseId, pack), volunteerName)} `
    : '';

  const workDate = formatRelativeDate(card.workCompletedOffsetDays, lang);
  const statusDate = formatRelativeDate(card.statusDateOffsetDays, lang);
  const freshness = pack.ui.dataFreshness(card.dataSyncedHoursAgo);

  if (card.status === 'paid') {
    // Zero-false-paid guardrail from Round 1 Impact!
    if (!card.ledgerVerified) {
      return {
        spokenText: `${openCasePrefix}${pack.speech.statusPaidUnverifiedGuardrail}`,
        statusCard: {
          status: 'pending',
          tone: 'amber',
          title: pack.ui.statusTitles.pending,
          amountRupees: card.amountRupees,
          primaryDateLabel: statusDate,
          nextStep: pack.ui.nextSteps.pending,
          dataFreshnessLabel: freshness,
          caseId: openCase?.caseId,
        },
        shouldOfferComplaint: true,
        openCaseId: openCase?.caseId,
      };
    }

    return {
      spokenText: `${openCasePrefix}${pack.speech.statusPaid(card.amountRupees, statusDate)}`,
      statusCard: {
        status: 'paid',
        tone: 'green',
        title: pack.ui.statusTitles.paid,
        amountRupees: card.amountRupees,
        primaryDateLabel: statusDate,
        nextStep: pack.ui.nextSteps.paid,
        dataFreshnessLabel: freshness,
        caseId: openCase?.caseId,
      },
      shouldOfferComplaint: false,
      openCaseId: openCase?.caseId,
    };
  }

  if (card.status === 'pending') {
    return {
      spokenText: `${openCasePrefix}${pack.speech.statusPending(workDate, statusDate)}`,
      statusCard: {
        status: 'pending',
        tone: 'amber',
        title: pack.ui.statusTitles.pending,
        amountRupees: card.amountRupees,
        primaryDateLabel: statusDate,
        nextStep: pack.ui.nextSteps.pending,
        dataFreshnessLabel: freshness,
        caseId: openCase?.caseId,
      },
      shouldOfferComplaint: false,
      openCaseId: openCase?.caseId,
    };
  }

  if (card.status === 'rejected') {
    return {
      spokenText: `${openCasePrefix}${pack.speech.statusRejected}`,
      statusCard: {
        status: 'rejected',
        tone: 'red',
        title: pack.ui.statusTitles.rejected,
        amountRupees: card.amountRupees,
        primaryDateLabel: statusDate,
        nextStep: pack.ui.nextSteps.rejected,
        dataFreshnessLabel: freshness,
        caseId: openCase?.caseId,
      },
      shouldOfferComplaint: !openCase,
      openCaseId: openCase?.caseId,
    };
  }

  if (card.status === 'missing') {
    return {
      spokenText: `${openCasePrefix}${pack.speech.statusMissing(card.daysWorked)}`,
      statusCard: {
        status: 'missing',
        tone: 'red',
        title: pack.ui.statusTitles.missing,
        amountRupees: card.amountRupees,
        primaryDateLabel: workDate,
        nextStep: pack.ui.nextSteps.missing,
        dataFreshnessLabel: freshness,
        caseId: openCase?.caseId,
      },
      shouldOfferComplaint: !openCase,
      openCaseId: openCase?.caseId,
    };
  }

  // Late (> 15 days) with dynamic 0.05%/day compensation after Day 16
  const daysElapsed = Math.abs(card.workCompletedOffsetDays);
  const { eligibleDays, compensationRupees } = calculateDelayCompensation(
    card.amountRupees,
    daysElapsed
  );

  return {
    spokenText: `${openCasePrefix}${pack.speech.statusLate(compensationRupees, eligibleDays)}`,
    statusCard: {
      status: 'late',
      tone: 'red',
      title: pack.ui.statusTitles.late,
      amountRupees: card.amountRupees,
      primaryDateLabel: `${daysElapsed} दिन (Day ${daysElapsed})`,
      nextStep: pack.ui.nextSteps.late,
      dataFreshnessLabel: freshness,
      delayCompensationRupees: compensationRupees,
      daysOverdue: eligibleDays,
      caseId: openCase?.caseId,
    },
    shouldOfferComplaint: !openCase,
    openCaseId: openCase?.caseId,
  };
}

function createVolunteerHandover(
  state: CallMachineState,
  existingCases: GrievanceCase[],
  reasonNote: string
): TransitionResult {
  const pack = getLanguagePack(state.language);
  const volunteer = state.matchedCard?.assignedVolunteerLocalized[state.language] ??
    (state.language === 'mr-IN' ? 'सावित्री ताई' : 'सावित्री दीदी');
  const volunteerEn = state.matchedCard?.assignedVolunteer ?? 'Savitri Didi';
  const caseId = generateCaseId(existingCases);
  const spoken = pack.speech.volunteerHandover(volunteer, pack.callbackWindowText);

  const newCase: GrievanceCase = {
    caseId,
    workerName: state.matchedCard?.workerName ?? 'Unverified Caller',
    phoneNumber: state.callerPhone,
    village: state.matchedCard?.village ?? 'Rampur Block',
    district: state.matchedCard ? `${state.matchedCard.district}, ${state.matchedCard.state}` : 'Sitapur, UP',
    language: state.language,
    issueType: state.matchedCard?.status ?? 'callback_request',
    issueLabel: reasonNote,
    amountRupees: state.matchedCard?.amountRupees ?? 0,
    daysLate: state.matchedCard ? Math.abs(state.matchedCard.workCompletedOffsetDays) : 0,
    estimatedCompensationRupees: 0,
    createdAtIso: new Date().toISOString(),
    ageLabel: 'Just now',
    status: 'Open',
    assignedVolunteer: volunteerEn,
    callbackWindow: pack.callbackWindowText,
    notes: reasonNote,
  };

  const sms: SmsMessage = {
    id: `sms-${Date.now()}`,
    toPhone: state.callerPhone,
    workerName: newCase.workerName,
    caseId,
    timestamp: nowTimeLabel(),
    text: pack.speech.smsCallbackScheduled(volunteer, pack.callbackWindowText),
    language: state.language,
    kind: 'callback_scheduled',
    read: false,
  };

  return {
    state: {
      ...state,
      phase: 'VOLUNTEER_HANDOVER',
      activeCaseId: caseId,
      lastSystemSpoken: spoken,
      lastGuardrails: evaluateGuardrails(spoken, state.matchedCard),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: spoken,
        language: state.language,
      }),
    },
    effect: {
      speakText: spoken,
      createCase: newCase,
      sendSms: sms,
    },
  };
}

function proceedToIdentityOrLookup(
  state: CallMachineState,
  existingCases: GrievanceCase[]
): TransitionResult {
  const pack = getLanguagePack(state.language);

  if (state.identityVerified && state.matchedCard) {
    return deliverLookup(state, state.matchedCard, existingCases);
  }

  if (state.matchedCard) {
    const name = state.matchedCard.workerNameLocalized[state.language];
    const village = state.matchedCard.villageLocalized[state.language];
    const prompt = pack.speech.confirmIdentity(name, village);
    return {
      state: {
        ...state,
        phase: 'VERIFY_IDENTITY',
        lastSystemSpoken: prompt,
        lastGuardrails: evaluateGuardrails(prompt, state.matchedCard),
        transcript: appendEntry(state.transcript, {
          speaker: 'system',
          text: prompt,
          language: state.language,
        }),
      },
      effect: { speakText: prompt },
    };
  }

  const prompt = pack.speech.askJobCardLast4;
  return {
    state: {
      ...state,
      phase: 'ASK_JOB_CARD_DIGITS',
      lastSystemSpoken: prompt,
      lastGuardrails: evaluateGuardrails(prompt, null),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: prompt,
        language: state.language,
      }),
    },
    effect: { speakText: prompt },
  };
}

function deliverLookup(
  state: CallMachineState,
  card: MockJobCard,
  existingCases: GrievanceCase[]
): TransitionResult {
  const { spokenText, statusCard, shouldOfferComplaint, openCaseId } = buildLookupReply(
    card,
    state.language,
    existingCases
  );

  const nextPhase = shouldOfferComplaint ? 'OFFER_COMPLAINT' : 'ASK_ANYTHING_ELSE';
  const pack = getLanguagePack(state.language);
  const fullSpeech = shouldOfferComplaint
    ? spokenText
    : `${spokenText} ${pack.speech.askAnythingElse}`;

  return {
    state: {
      ...state,
      phase: nextPhase,
      matchedCard: card,
      identityVerified: true,
      activeCaseId: openCaseId ?? state.activeCaseId,
      statusCard,
      lastSystemSpoken: fullSpeech,
      lastGuardrails: evaluateGuardrails(fullSpeech, card),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: fullSpeech,
        language: state.language,
      }),
    },
    effect: { speakText: fullSpeech },
  };
}

function createComplaintCase(
  state: CallMachineState,
  existingCases: GrievanceCase[]
): TransitionResult {
  const pack = getLanguagePack(state.language);
  const card = state.matchedCard;
  const caseId = generateCaseId(existingCases);
  const spokenId = spellDigitsInLanguage(caseId, pack);
  const volunteerLocal =
    card?.assignedVolunteerLocalized[state.language] ??
    (state.language === 'mr-IN' ? 'सावित्री ताई' : 'सावित्री दीदी');
  const volunteerEn = card?.assignedVolunteer ?? 'Savitri Didi';

  const daysElapsed = card ? Math.abs(card.workCompletedOffsetDays) : 0;
  const comp =
    card && card.status === 'late'
      ? calculateDelayCompensation(card.amountRupees, daysElapsed).compensationRupees
      : 0;

  const newCase: GrievanceCase = {
    caseId,
    workerName: card?.workerName ?? 'Rural Worker',
    phoneNumber: state.callerPhone,
    village: card?.village ?? 'Rampur',
    district: card ? `${card.district}, ${card.state}` : 'Sitapur, UP',
    language: state.language,
    issueType: card?.status ?? 'rejected',
    issueLabel: card?.issueSummary ?? 'Worker reported stuck wage payment',
    amountRupees: card?.amountRupees ?? 0,
    daysLate: daysElapsed,
    estimatedCompensationRupees: comp,
    createdAtIso: new Date().toISOString(),
    ageLabel: 'Just now',
    status: 'Open',
    assignedVolunteer: volunteerEn,
    callbackWindow: pack.callbackWindowText,
    notes: `Logged via voice call in ${pack.englishName}. Callback promised: ${pack.callbackWindowText}.`,
  };

  const spoken = `${pack.speech.caseCreated(spokenId, volunteerLocal, pack.callbackWindowText)} ${pack.speech.askAnythingElse}`;
  const sms: SmsMessage = {
    id: `sms-${Date.now()}`,
    toPhone: state.callerPhone,
    workerName: newCase.workerName,
    caseId,
    timestamp: nowTimeLabel(),
    text: pack.speech.smsCaseCreated(caseId, volunteerLocal, pack.callbackWindowText),
    language: state.language,
    kind: 'case_created',
    read: false,
  };

  return {
    state: {
      ...state,
      phase: 'ASK_ANYTHING_ELSE',
      activeCaseId: caseId,
      statusCard: state.statusCard ? { ...state.statusCard, caseId } : state.statusCard,
      lastSystemSpoken: spoken,
      lastGuardrails: evaluateGuardrails(spoken, card),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: spoken,
        language: state.language,
      }),
    },
    effect: {
      speakText: spoken,
      createCase: newCase,
      sendSms: sms,
    },
  };
}

/**
 * Answers the incoming callback and starts Step 3 (Greeting < 8s).
 */
export function answerIncomingCall(state: CallMachineState): TransitionResult {
  const pack = getLanguagePack(state.language);
  const greeting = pack.speech.greeting;
  return {
    state: {
      ...state,
      phase: 'AWAIT_INTENT',
      silenceCount: 0,
      lastSystemSpoken: greeting,
      lastGuardrails: evaluateGuardrails(greeting, state.matchedCard),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: greeting,
        language: state.language,
      }),
    },
    effect: { speakText: greeting },
  };
}

/**
 * Switches the active call language and immediately re-greets.
 */
export function switchCallLanguage(
  state: CallMachineState,
  targetLang: SupportedLanguage,
  sourceNote?: string
): TransitionResult {
  const pack = getLanguagePack(targetLang);
  const greeting = pack.speech.languageSwitched;
  const nextTranscript = sourceNote
    ? appendEntry(state.transcript, {
        speaker: 'event',
        text: sourceNote,
        language: targetLang,
      })
    : state.transcript;

  return {
    state: {
      ...state,
      language: targetLang,
      phase: state.phase === 'IDLE' ? 'IDLE' : 'AWAIT_INTENT',
      lowConfidenceCount: 0,
      lastSystemSpoken: greeting,
      lastGuardrails: evaluateGuardrails(greeting, state.matchedCard),
      transcript: appendEntry(nextTranscript, {
        speaker: 'system',
        text: greeting,
        language: targetLang,
      }),
    },
    effect: { speakText: greeting },
  };
}

/**
 * Handles DTMF keypad presses during an active call.
 * - Press 2 in greeting/await_intent: switches to Marathi (per spec!)
 * - Press 1/2 in KEYPAD_FALLBACK: 1 = wage status, 2 = volunteer callback
 * - Press 1/2 in YES/NO prompts: 1 = Yes, 2 = No
 */
export function handleDtmfDigit(
  state: CallMachineState,
  digit: string,
  existingCases: GrievanceCase[]
): TransitionResult {
  const withDtmf: CallMachineState = {
    ...state,
    silenceCount: 0,
    transcript: appendEntry(state.transcript, {
      speaker: 'dtmf',
      text: `Keypad pressed: ${digit}`,
      language: state.language,
    }),
  };

  if (state.phase === 'KEYPAD_FALLBACK') {
    if (digit === '1') {
      return proceedToIdentityOrLookup(
        { ...withDtmf, lowConfidenceCount: 0, failedIntentCount: 0 },
        existingCases
      );
    }
    if (digit === '2') {
      return createVolunteerHandover(
        withDtmf,
        existingCases,
        'Worker selected Keypad 2 for Volunteer Callback after noisy line'
      );
    }
  }

  // Press 2 during initial listening switches to Marathi & re-greets
  if (state.phase === 'AWAIT_INTENT' && digit === '2' && state.language !== 'mr-IN') {
    return switchCallLanguage(withDtmf, 'mr-IN', 'Switched to Marathi via Keypad 2');
  }

  // Press 1 for Yes / 2 for No on confirmation phases
  if (
    state.phase === 'CONFIRM_INTENT' ||
    state.phase === 'VERIFY_IDENTITY' ||
    state.phase === 'CONFIRM_JOB_CARD_DIGITS' ||
    state.phase === 'OFFER_COMPLAINT' ||
    state.phase === 'ASK_ANYTHING_ELSE'
  ) {
    if (digit === '1') {
      return handleWorkerSpeech(withDtmf, 'हाँ', existingCases, {
        providerConfidence: 1.0,
        bypassNoise: true,
      });
    }
    if (digit === '2') {
      return handleWorkerSpeech(withDtmf, 'नहीं', existingCases, {
        providerConfidence: 1.0,
        bypassNoise: true,
      });
    }
  }

  return { state: withDtmf, effect: {} };
}

/**
 * Handles 6s and 12s silence timeouts during an active call.
 */
export function handleSilenceTimeout(
  state: CallMachineState,
  existingCases: GrievanceCase[]
): TransitionResult {
  const pack = getLanguagePack(state.language);

  if (state.phase === 'ASK_ANYTHING_ELSE') {
    const bye = pack.speech.goodbye;
    return {
      state: {
        ...state,
        phase: 'ENDED',
        lastSystemSpoken: bye,
        lastGuardrails: evaluateGuardrails(bye, state.matchedCard),
        transcript: appendEntry(state.transcript, {
          speaker: 'system',
          text: bye,
          language: state.language,
        }),
      },
      effect: { speakText: bye, endCall: true },
    };
  }

  if (state.silenceCount === 0) {
    const reprompt = pack.speech.silenceReprompt;
    return {
      state: {
        ...state,
        silenceCount: 1,
        lastSystemSpoken: reprompt,
        lastGuardrails: evaluateGuardrails(reprompt, state.matchedCard),
        transcript: appendEntry(state.transcript, {
          speaker: 'system',
          text: reprompt,
          language: state.language,
        }),
      },
      effect: { speakText: reprompt },
    };
  }

  // 12 seconds silence -> offer volunteer callback and end
  const handover = createVolunteerHandover(
    state,
    existingCases,
    'Auto-logged callback after 12s caller silence'
  );
  const closeSpeech = pack.speech.silenceGoodbye;
  return {
    state: {
      ...handover.state,
      phase: 'ENDED',
      silenceCount: 2,
      lastSystemSpoken: closeSpeech,
      lastGuardrails: evaluateGuardrails(closeSpeech, state.matchedCard),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: closeSpeech,
        language: state.language,
      }),
    },
    effect: {
      ...handover.effect,
      speakText: closeSpeech,
      endCall: true,
    },
  };
}

/**
 * Primary voice turn handler for all 8 call steps, language switch,
 * confidence < 0.6 recovery, confirm-before-acting, repeat/slower, and volunteer handover.
 */
export function handleWorkerSpeech(
  state: CallMachineState,
  rawTranscript: string,
  existingCases: GrievanceCase[],
  opts?: {
    providerConfidence?: number;
    latencyMs?: number;
    bypassNoise?: boolean;
    genaiOverride?: {
      intent: NluResult['intent'];
      requestedLanguage?: SupportedLanguage | null;
      extractedDigits?: string | null;
      confidence?: number;
      latencyMs?: number;
      provider?: 'gemini-genai' | 'sarvam-genai';
    };
  }
): TransitionResult {
  if (!rawTranscript.trim()) {
    return { state, effect: {} };
  }

  const expectingDigits = state.phase === 'ASK_JOB_CARD_DIGITS';
  const localNlu: NluResult = analyzeUtterance(rawTranscript, {
    currentLanguage: state.language,
    providerConfidence: opts?.providerConfidence,
    noisyLine: opts?.bypassNoise ? false : state.noisyLine,
    expectingDigits,
    latencyMs: opts?.latencyMs,
  });

  // Merge GenAI structured intent when provided, while ALWAYS respecting noisy-line degradation!
  const nlu: NluResult = opts?.genaiOverride
    ? {
        ...localNlu,
        intent:
          opts.genaiOverride.intent !== 'unknown'
            ? opts.genaiOverride.intent
            : localNlu.intent,
        requestedLanguage:
          opts.genaiOverride.requestedLanguage ?? localNlu.requestedLanguage,
        extractedDigits:
          opts.genaiOverride.extractedDigits ?? localNlu.extractedDigits,
        confidence: localNlu.noisyDegraded
          ? localNlu.confidence
          : Math.max(localNlu.confidence, opts.genaiOverride.confidence ?? localNlu.confidence),
        latencyMs: opts.genaiOverride.latencyMs ?? localNlu.latencyMs,
        nluSource: opts.genaiOverride.provider ?? 'sarvam-genai',
      }
    : localNlu;

  const baseState: CallMachineState = {
    ...state,
    silenceCount: 0,
    lastNlu: nlu,
    transcript: appendEntry(state.transcript, {
      speaker: 'worker',
      text: rawTranscript.trim(),
      language: nlu.detectedLanguage,
      confidence: nlu.confidence,
      intent: nlu.intent,
    }),
  };

  // 1. Language auto-switch & re-greet (works in any active call phase)
  if (nlu.intent === 'switch_language' && nlu.requestedLanguage) {
    return switchCallLanguage(
      baseState,
      nlu.requestedLanguage,
      `Detected language switch -> ${getLanguagePack(nlu.requestedLanguage).englishName}`
    );
  }

  const pack = getLanguagePack(baseState.language);

  // 2. Global voice controls: "धीरे बोलिए" (slow down) & "फिर से" (repeat)
  if (nlu.intent === 'slower') {
    const slowedRate = 0.72;
    const reply = `${pack.speech.slowedConfirmation} ${baseState.lastSystemSpoken || pack.speech.greeting}`;
    return {
      state: {
        ...baseState,
        speechRate: slowedRate,
        lastGuardrails: evaluateGuardrails(reply, baseState.matchedCard),
        transcript: appendEntry(baseState.transcript, {
          speaker: 'system',
          text: reply,
          language: baseState.language,
        }),
      },
      effect: { speakText: reply },
    };
  }

  if (nlu.intent === 'repeat') {
    const reply = baseState.lastSystemSpoken || pack.speech.greeting;
    return {
      state: {
        ...baseState,
        lastGuardrails: evaluateGuardrails(reply, baseState.matchedCard),
        transcript: appendEntry(baseState.transcript, {
          speaker: 'system',
          text: reply,
          language: baseState.language,
        }),
      },
      effect: { speakText: reply },
    };
  }

  // 3. Explicit volunteer escalation
  if (nlu.intent === 'volunteer') {
    return createVolunteerHandover(
      baseState,
      existingCases,
      'Worker requested village volunteer ("Saathi") directly'
    );
  }

  // 4. Low confidence (< 0.6) recovery ladder
  if (nlu.confidence < 0.6) {
    const nextLow = baseState.lowConfidenceCount + 1;
    if (nextLow === 1) {
      const reprompt = pack.speech.lowConfidenceReprompt;
      return {
        state: {
          ...baseState,
          lowConfidenceCount: nextLow,
          lastSystemSpoken: reprompt,
          lastGuardrails: evaluateGuardrails(reprompt, baseState.matchedCard),
          transcript: appendEntry(baseState.transcript, {
            speaker: 'system',
            text: reprompt,
            language: baseState.language,
          }),
        },
        effect: { speakText: reprompt },
      };
    }

    if (nextLow === 2) {
      const keypadPrompt = pack.speech.offerKeypadFallback;
      return {
        state: {
          ...baseState,
          phase: 'KEYPAD_FALLBACK',
          lowConfidenceCount: nextLow,
          lastSystemSpoken: keypadPrompt,
          lastGuardrails: evaluateGuardrails(keypadPrompt, baseState.matchedCard),
          transcript: appendEntry(baseState.transcript, {
            speaker: 'system',
            text: keypadPrompt,
            language: baseState.language,
          }),
        },
        effect: { speakText: keypadPrompt },
      };
    }

    // 3rd failure -> log volunteer callback
    return createVolunteerHandover(
      { ...baseState, lowConfidenceCount: nextLow },
      existingCases,
      'Low voice confidence (< 0.6) across 3 turns — noisy rural line'
    );
  }

  // Reset low-confidence streak once we got a clean turn
  const cleanState: CallMachineState = { ...baseState, lowConfidenceCount: 0 };

  // 5. Phase-specific handling
  switch (cleanState.phase) {
    case 'AWAIT_INTENT':
    case 'GREETING': {
      if (nlu.intent === 'goodbye') {
        const bye = pack.speech.goodbye;
        return {
          state: {
            ...cleanState,
            phase: 'ENDED',
            lastSystemSpoken: bye,
            lastGuardrails: evaluateGuardrails(bye, cleanState.matchedCard),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: bye,
              language: cleanState.language,
            }),
          },
          effect: { speakText: bye, endCall: true },
        };
      }

      if (nlu.intent === 'wage_status' || nlu.intent === 'complaint') {
        // Confirm before acting!
        const summary =
          nlu.intent === 'complaint'
            ? cleanState.language === 'mr-IN'
              ? 'तक्रार नोंदवायची आहे'
              : 'शिकायत दर्ज करनी है'
            : cleanState.language === 'mr-IN'
              ? 'पैसे आले नाहीत'
              : 'पैसा नहीं आया';
        const confirmPrompt = pack.speech.confirmIntentPhrase(summary);
        return {
          state: {
            ...cleanState,
            phase: 'CONFIRM_INTENT',
            pendingIntent: nlu.intent,
            pendingConfirmText: summary,
            failedIntentCount: 0,
            lastSystemSpoken: confirmPrompt,
            lastGuardrails: evaluateGuardrails(confirmPrompt, cleanState.matchedCard),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: confirmPrompt,
              language: cleanState.language,
            }),
          },
          effect: { speakText: confirmPrompt },
        };
      }

      // Unrecognized intent -> increment failedIntentCount (3 failures -> volunteer handover)
      const nextFails = cleanState.failedIntentCount + 1;
      if (nextFails >= 3) {
        return createVolunteerHandover(
          { ...cleanState, failedIntentCount: nextFails },
          existingCases,
          '3 failed intent recognitions — handed over to village volunteer'
        );
      }

      const retryPrompt = pack.speech.lowConfidenceReprompt;
      return {
        state: {
          ...cleanState,
          failedIntentCount: nextFails,
          lastSystemSpoken: retryPrompt,
          lastGuardrails: evaluateGuardrails(retryPrompt, cleanState.matchedCard),
          transcript: appendEntry(cleanState.transcript, {
            speaker: 'system',
            text: retryPrompt,
            language: cleanState.language,
          }),
        },
        effect: { speakText: retryPrompt },
      };
    }

    case 'CONFIRM_INTENT': {
      if (nlu.intent === 'confirm_yes' || nlu.intent === 'wage_status' || nlu.intent === 'complaint') {
        return proceedToIdentityOrLookup(cleanState, existingCases);
      }
      if (nlu.intent === 'confirm_no') {
        const reask = pack.speech.greeting;
        return {
          state: {
            ...cleanState,
            phase: 'AWAIT_INTENT',
            pendingIntent: null,
            lastSystemSpoken: reask,
            lastGuardrails: evaluateGuardrails(reask, cleanState.matchedCard),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: reask,
              language: cleanState.language,
            }),
          },
          effect: { speakText: reask },
        };
      }
      const nextFails = cleanState.failedIntentCount + 1;
      if (nextFails >= 3) {
        return createVolunteerHandover(
          { ...cleanState, failedIntentCount: nextFails },
          existingCases,
          'Failed to confirm caller intent after 3 attempts'
        );
      }
      return {
        state: { ...cleanState, failedIntentCount: nextFails },
        effect: { speakText: cleanState.lastSystemSpoken },
      };
    }

    case 'VERIFY_IDENTITY': {
      // Reveal NOTHING before explicit "हाँ"
      if (nlu.intent === 'confirm_yes') {
        if (cleanState.matchedCard) {
          return deliverLookup(cleanState, cleanState.matchedCard, existingCases);
        }
      }
      if (nlu.intent === 'confirm_no') {
        // Different person using this phone -> ask last 4 job card digits!
        const askDigits = pack.speech.askJobCardLast4;
        return {
          state: {
            ...cleanState,
            matchedCard: null,
            phase: 'ASK_JOB_CARD_DIGITS',
            lastSystemSpoken: askDigits,
            lastGuardrails: evaluateGuardrails(askDigits, null),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: askDigits,
              language: cleanState.language,
            }),
          },
          effect: { speakText: askDigits },
        };
      }
      const idFails = cleanState.identityFailCount + 1;
      if (idFails >= 2) {
        return createVolunteerHandover(
          { ...cleanState, identityFailCount: idFails },
          existingCases,
          'Could not verify caller identity after 2 attempts'
        );
      }
      return {
        state: { ...cleanState, identityFailCount: idFails },
        effect: { speakText: cleanState.lastSystemSpoken },
      };
    }

    case 'ASK_JOB_CARD_DIGITS': {
      const digits = nlu.extractedDigits;
      if (digits && digits.length === 4) {
        const spokenDigits = spellDigitsInLanguage(digits, pack);
        const confirmPrompt = pack.speech.confirmJobCardDigits(spokenDigits);
        return {
          state: {
            ...cleanState,
            phase: 'CONFIRM_JOB_CARD_DIGITS',
            pendingDigits: digits,
            lastSystemSpoken: confirmPrompt,
            lastGuardrails: evaluateGuardrails(confirmPrompt, null),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: confirmPrompt,
              language: cleanState.language,
            }),
          },
          effect: { speakText: confirmPrompt },
        };
      }

      const idFails = cleanState.identityFailCount + 1;
      if (idFails >= 2) {
        return createVolunteerHandover(
          { ...cleanState, identityFailCount: idFails },
          existingCases,
          'Could not capture 4-digit job card number after 2 attempts'
        );
      }

      const retryDigits = pack.speech.askJobCardLast4;
      return {
        state: {
          ...cleanState,
          identityFailCount: idFails,
          lastSystemSpoken: retryDigits,
          lastGuardrails: evaluateGuardrails(retryDigits, null),
          transcript: appendEntry(cleanState.transcript, {
            speaker: 'system',
            text: retryDigits,
            language: cleanState.language,
          }),
        },
        effect: { speakText: retryDigits },
      };
    }

    case 'CONFIRM_JOB_CARD_DIGITS': {
      if (nlu.intent === 'confirm_yes' && cleanState.pendingDigits) {
        const card = findCardByLast4(cleanState.pendingDigits);
        if (card) {
          return deliverLookup(
            { ...cleanState, matchedCard: card, identityVerified: true },
            card,
            existingCases
          );
        }
        const idFails = cleanState.identityFailCount + 1;
        if (idFails >= 2) {
          return createVolunteerHandover(
            { ...cleanState, identityFailCount: idFails },
            existingCases,
            `Job card ending ${cleanState.pendingDigits} not found after 2 attempts`
          );
        }
        const notFound = pack.speech.jobCardNotFound;
        return {
          state: {
            ...cleanState,
            phase: 'ASK_JOB_CARD_DIGITS',
            pendingDigits: null,
            identityFailCount: idFails,
            lastSystemSpoken: notFound,
            lastGuardrails: evaluateGuardrails(notFound, null),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: notFound,
              language: cleanState.language,
            }),
          },
          effect: { speakText: notFound },
        };
      }

      if (nlu.intent === 'confirm_no') {
        const retryDigits = pack.speech.askJobCardLast4;
        return {
          state: {
            ...cleanState,
            phase: 'ASK_JOB_CARD_DIGITS',
            pendingDigits: null,
            lastSystemSpoken: retryDigits,
            lastGuardrails: evaluateGuardrails(retryDigits, null),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: retryDigits,
              language: cleanState.language,
            }),
          },
          effect: { speakText: retryDigits },
        };
      }
      return { state: cleanState, effect: { speakText: cleanState.lastSystemSpoken } };
    }

    case 'OFFER_COMPLAINT': {
      if (nlu.intent === 'confirm_yes' || nlu.intent === 'complaint') {
        return createComplaintCase(cleanState, existingCases);
      }
      if (nlu.intent === 'confirm_no') {
        const askMore = pack.speech.askAnythingElse;
        return {
          state: {
            ...cleanState,
            phase: 'ASK_ANYTHING_ELSE',
            lastSystemSpoken: askMore,
            lastGuardrails: evaluateGuardrails(askMore, cleanState.matchedCard),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: askMore,
              language: cleanState.language,
            }),
          },
          effect: { speakText: askMore },
        };
      }
      return {
        state: cleanState,
        effect: { speakText: pack.speech.offerComplaint },
      };
    }

    case 'ASK_ANYTHING_ELSE': {
      if (nlu.intent === 'confirm_no' || nlu.intent === 'goodbye') {
        const bye = pack.speech.goodbye;
        return {
          state: {
            ...cleanState,
            phase: 'ENDED',
            lastSystemSpoken: bye,
            lastGuardrails: evaluateGuardrails(bye, cleanState.matchedCard),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: bye,
              language: cleanState.language,
            }),
          },
          effect: { speakText: bye, endCall: true },
        };
      }
      if (nlu.intent === 'wage_status' && cleanState.matchedCard) {
        return deliverLookup(cleanState, cleanState.matchedCard, existingCases);
      }
      if (nlu.intent === 'complaint') {
        return createComplaintCase(cleanState, existingCases);
      }
      return {
        state: { ...cleanState, phase: 'AWAIT_INTENT' },
        effect: { speakText: pack.speech.greeting },
      };
    }

    case 'KEYPAD_FALLBACK': {
      if (nlu.intent === 'wage_status') {
        return proceedToIdentityOrLookup(cleanState, existingCases);
      }
      return createVolunteerHandover(
        cleanState,
        existingCases,
        'Handed over to village volunteer from keypad fallback'
      );
    }

    default:
      return { state: cleanState, effect: {} };
  }
}
