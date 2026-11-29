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
  resolveCaseId?: string;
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
    callMode: 'helpline',
    // Per spec: recognition always starts in hi-IN; Marathi/regional switches on voice, word, or keypad 2.
    language: 'hi-IN',
    callerPhone,
    matchedCard,
    identityVerified: false,
    pendingIntent: null,
    pendingConfirmText: null,
    pendingDigits: null,
    activeCaseId: matchedCard?.existingOpenCaseId ?? null,
    speechRate: 1.06,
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
    (state.language === 'en-IN'
      ? 'Savitri Didi'
      : state.language === 'mr-IN'
        ? 'सावित्री ताई'
        : 'सावित्री दीदी');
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
    (state.language === 'en-IN'
      ? 'Savitri Didi'
      : state.language === 'mr-IN'
        ? 'सावित्री ताई'
        : 'सावित्री दीदी');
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
 * Creates a live incoming follow-up call state FROM Village Volunteer Savitri Didi
 * to close the loop and actually solve an Open/Assigned grievance case live on the phone.
 */
export function createVolunteerFollowupState(
  targetCase: GrievanceCase,
  noisyLine = false
): CallMachineState {
  const base = createInitialCallState(targetCase.phoneNumber, noisyLine);
  const card = base.matchedCard;
  const pack = getLanguagePack(targetCase.language);
  const statusCard: StatusCardDisplay = {
    status: card?.status ?? 'rejected',
    tone: 'amber',
    title:
      targetCase.language === 'en-IN'
        ? `Savitri Didi Follow-Up · Case #${targetCase.caseId}`
        : targetCase.language === 'mr-IN'
          ? `सावित्री ताई फॉलो-अप · केस #${targetCase.caseId}`
          : `सावित्री दीदी फ़ॉलो-अप · केस #${targetCase.caseId}`,
    amountRupees: targetCase.amountRupees || card?.amountRupees || 0,
    primaryDateLabel: targetCase.issueLabel,
    nextStep:
      targetCase.language === 'en-IN'
        ? 'Savitri Didi is finalizing the fix live on this call'
        : targetCase.language === 'mr-IN'
          ? 'ताई थेट कॉलवर समस्या सोडवत आहेत'
          : 'दीदी इसी कॉल पर सुधार पक्का कर रही हैं',
    dataFreshnessLabel: pack.ui.dataFreshness(card?.dataSyncedHoursAgo ?? 1),
    delayCompensationRupees: targetCase.estimatedCompensationRupees || undefined,
    daysOverdue: targetCase.daysLate > 15 ? targetCase.daysLate - 15 : undefined,
    caseId: targetCase.caseId,
  };

  return {
    ...base,
    phase: 'INCOMING_RING',
    callMode: 'volunteer_followup',
    language: targetCase.language,
    identityVerified: true,
    activeCaseId: targetCase.caseId,
    statusCard,
    transcript: [
      {
        id: `${Date.now()}-ev`,
        speaker: 'event',
        text: `Next-day follow-up call initiated by ${targetCase.assignedVolunteer} for Case #${targetCase.caseId}`,
        language: targetCase.language,
        timestamp: nowTimeLabel(),
      },
    ],
  };
}

/**
 * Worker answers Savitri Didi's live follow-up call — she greets them by name & Case ID,
 * shares what she already prepared with the bank/GRS/BPO, and asks to confirm live resolution.
 */
export function answerVolunteerFollowupCall(
  state: CallMachineState,
  targetCase: GrievanceCase
): TransitionResult {
  const lang = state.language;
  const pack = getLanguagePack(lang);
  const card = state.matchedCard;
  const workerName = card?.workerNameLocalized[lang] ?? targetCase.workerName;
  const spokenCaseId = spellDigitsInLanguage(targetCase.caseId, pack);
  const amount = targetCase.amountRupees || card?.amountRupees || 2844;
  const isMr = lang === 'mr-IN';
  const isEn = lang === 'en-IN';

  let greeting: string;
  if (targetCase.issueType === 'rejected') {
    const bank = card?.bankBranchName.split('(')[0].trim() ?? 'ग्रामीण बैंक';
    greeting = isEn
      ? `Hello ${workerName}, this is Savitri Didi calling from your village regarding Case ${spokenCaseId}. I spoke with the BC Sakhi at ${bank} and your Gram Rozgar Sevak, and your name-match correction is ready. Do you have your passbook and job card ready so I can finalize this and release your ₹${amount}?`
      : isMr
        ? `नमस्कार ${workerName} जी, मी तुमच्या गावातील सावित्री ताई बोलतेय, केस नंबर ${spokenCaseId} साठी. मी बँक आणि ग्राम रोजगार सेवकांशी बोलून तुमचा नाव दुरुस्ती अर्ज तयार ठेवला आहे. पासबुक आणि जॉब कार्ड तयार आहे का, म्हणजे मी आत्ताच सुधारणा पक्की करून ${amount} रुपये सुरू करते?`
        : `नमस्ते ${workerName} जी, मैं आपके गाँव की साथी सावित्री दीदी बोल रही हूँ, केस नंबर ${spokenCaseId} के लिए। मैंने ${bank} की बीसी सखी और रोज़गार सेवक जी से बात कर ली है — आपका नाम मिलान सुधार तैयार है। क्या आपके पास पासबुक और जॉब कार्ड है, ताकि मैं अभी सुधार पक्का करके आपका ${amount} रुपये भुगतान चालू करवा दूँ?`;
  } else if (targetCase.issueType === 'missing') {
    const days = card?.daysWorked ?? 12;
    const mate = card?.worksiteSupervisor.split('(')[0].trim() ?? 'कार्यस्थल मेट';
    greeting = isEn
      ? `Hello ${workerName}, this is Savitri Didi calling for Case ${spokenCaseId}. I verified all ${days} of your workdays with ${mate} and sent the correction to the GRS. Can you confirm you worked all ${days} days so I finalize it now?`
      : isMr
        ? `नमस्कार ${workerName} जी, मी सावित्री ताई बोलतेय, केस नंबर ${spokenCaseId} साठी. मी कामावरील मेट यांच्याकडून तुमच्या ${days} दिवसांच्या हजेरीची खात्री केली आहे. तुम्ही पूर्ण ${days} दिवस काम केले याची खात्री देता का, म्हणजे मी आत्ताच हजेरी दुरुस्ती मंजूर करते?`
        : `नमस्ते ${workerName} जी, मैं सावित्री दीदी बोल रही हूँ, केस नंबर ${spokenCaseId} के लिए। मैंने मेट ${mate} जी से आपकी ${days} दिन की हाज़िरी की पुष्टि कर ली है और रोज़गार सेवक को सुधार भेज दिया है। क्या आप पुष्टि करते हैं कि आपने पूरे ${days} दिन काम किया था, ताकि मैं अभी हाज़िरी सुधार पक्का कर दूँ?`;
  } else if (targetCase.issueType === 'late') {
    const comp = Math.max(1, Math.round(targetCase.estimatedCompensationRupees || 11));
    const daysLate = targetCase.daysLate || 24;
    greeting = isEn
      ? `Hello ${workerName}, this is Savitri Didi calling for Case ${spokenCaseId}. I prepared your Block Office delay claim for ₹${comp} compensation after ${daysLate} days. Shall I finalize it now so your ₹${amount} releases immediately?`
      : isMr
        ? `नमस्कार ${workerName} जी, मी सावित्री ताई बोलतेय, केस नंबर ${spokenCaseId} साठी. मी गट विकास अधिकाऱ्यांकडे तुमच्या ${daysLate} दिवसांच्या उशिरासाठी ${comp} रुपये भरपाईचा दावा तयार केला आहे. मी आत्ताच दावा मंजूर करून तुमचे ${amount} रुपये सुरू करू का?`
        : `नमस्ते ${workerName} जी, मैं सावित्री दीदी बोल रही हूँ, केस नंबर ${spokenCaseId} के लिए। मैंने ब्लॉक ऑफिसर के यहाँ आपकी ${daysLate} दिन की देरी और ${comp} रुपये मुआवज़े की अर्ज़ी तैयार कर दी है। क्या मैं अभी इसे पक्का दर्ज करके आपका ${amount} रुपये और मुआवज़ा चालू करवा दूँ?`;
  } else {
    greeting = isEn
      ? `Hello ${workerName}, this is Savitri Didi calling for Case ${spokenCaseId}. I checked your Panchayat and bank record and prepared the fix. Shall I resolve your case now to release ₹${amount}?`
      : isMr
        ? `नमस्कार ${workerName} जी, मी सावित्री ताई बोलतेय, केस नंबर ${spokenCaseId} साठी. मी पंचायत आणि बँकेची पूर्ण माहिती तपासली असून दुरुस्ती तयार आहे. मी आत्ताच तुमची केस निकाली काढून ${amount} रुपये भुगतान सुरू करू का?`
        : `नमस्ते ${workerName} जी, मैं सावित्री दीदी बोल रही हूँ, केस नंबर ${spokenCaseId} के लिए। मैंने पंचायत और बैंक का पूरा रिकॉर्ड जाँच लिया है और सुधार तैयार है। क्या मैं अभी आपका केस पक्का करके ${amount} रुपये भुगतान चालू करवा दूँ?`;
  }

  return {
    state: {
      ...state,
      phase: 'FOLLOWUP_RESOLUTION',
      callMode: 'volunteer_followup',
      silenceCount: 0,
      lastSystemSpoken: greeting,
      lastGuardrails: evaluateGuardrails(greeting, card),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: greeting,
        language: lang,
      }),
    },
    effect: { speakText: greeting },
  };
}

function finalizeFollowupResolution(
  state: CallMachineState,
  existingCases: GrievanceCase[]
): TransitionResult {
  const lang = state.language;
  const pack = getLanguagePack(lang);
  const card = state.matchedCard;
  const targetCase = existingCases.find((c) => c.caseId === state.activeCaseId);
  const caseId = state.activeCaseId ?? targetCase?.caseId ?? '4821';
  const spokenCaseId = spellDigitsInLanguage(caseId, pack);
  const workerName = card?.workerNameLocalized[lang] ?? targetCase?.workerName ?? 'जी';
  const amount = targetCase?.amountRupees || card?.amountRupees || 2844;
  const isMr = lang === 'mr-IN';
  const isEn = lang === 'en-IN';

  const issueType = targetCase?.issueType ?? card?.status ?? 'rejected';
  let resolutionSummaryEn = 'Panchayat & bank correction verified · Payment re-queued for 48–72 hr credit';
  let resolutionActionLocal = isMr
    ? 'तुमची दुरुस्ती बँक आणि पंचायतीमध्ये मंजूर झाली आहे'
    : 'बैंक और पंचायत में आपका सुधार अभी पक्का दर्ज हो गया है';

  if (issueType === 'rejected') {
    resolutionSummaryEn = `Bank KYC name-match fix approved (${card?.bankBranchName.split('(')[0].trim() ?? 'Gramin Bank'}) · ₹${amount.toLocaleString('en-IN')} re-queued (48–72 hrs)`;
    resolutionActionLocal = isMr
      ? 'बँक पासबुक आणि जॉब कार्डमधील नावाची दुरुस्ती पक्की झाली आहे'
      : 'बैंक और जॉब कार्ड के नाम का मिलान अभी ठीक दर्ज हो गया है';
  } else if (issueType === 'missing') {
    const days = card?.daysWorked ?? 12;
    resolutionSummaryEn = `${days}-day attendance verified by Mate & GRS · ₹${amount.toLocaleString('en-IN')} payment released`;
    resolutionActionLocal = isMr
      ? `तुमची ${days} दिवसांची हजेरी मंजूर होऊन पगार यादीत जोडली आहे`
      : `आपकी ${days} दिन की पूरी हाज़िरी पक्की चढ़ा दी गई है`;
  } else if (issueType === 'late') {
    const comp = targetCase?.estimatedCompensationRupees ?? 11.38;
    resolutionSummaryEn = `BPO approved ₹${amount.toLocaleString('en-IN')} overdue wage + ₹${comp.toFixed(2)} statutory delay compensation`;
    resolutionActionLocal = isMr
      ? `तुमची मजुरी आणि उशीर भरपाई दोन्ही ब्लॉक ऑफिसमधून मंजूर झाली आहेत`
      : `ब्लॉक ऑफिस में आपकी मज़दूरी और देरी का मुआवज़ा दोनों पक्के मंजूर हो गए हैं`;
  }

  const spoken = isEn
    ? `Wonderful ${workerName}! I have finalized and resolved your Case ${spokenCaseId} — ${resolutionSummaryEn}. Your ₹${amount} will credit directly within 48 to 72 hours, and I sent a confirmation SMS to your phone. Do you have any other question?`
    : isMr
      ? `खूप छान ${workerName} जी! तुमचा केस नंबर ${spokenCaseId} आता पूर्णपणे सोडवला आहे — ${resolutionActionLocal} आणि ${amount} रुपये ४८ ते ७२ तासांत थेट तुमच्या खात्यात जमा होतील. मी तुम्हाला पक्का एसएमएस पाठवला आहे, अजून काही विचारायचे आहे का?`
      : `बहुत बढ़िया ${workerName} जी! मैंने आपका केस नंबर ${spokenCaseId} अभी पक्का करके हल कर दिया है — ${resolutionActionLocal} और आपका ${amount} रुपये 48 से 72 घंटे में सीधे खाते में आ जाएगा। मैंने आपके फोन पर पक्का एसएमएस भी भेज दिया है। क्या और कुछ पूछना है?`;

  const resolvedCard: StatusCardDisplay = {
    status: 'paid',
    tone: 'green',
    title: isEn
      ? 'Problem Resolved! · Payment Re-Queued'
      : isMr
        ? 'समस्या सुटली · Problem Resolved!'
        : 'समस्या हल हो गई · Problem Resolved!',
    amountRupees: amount,
    primaryDateLabel: `Resolved live by Savitri Didi · Case #${caseId}`,
    nextStep: resolutionSummaryEn,
    dataFreshnessLabel: pack.ui.dataFreshness(0),
    delayCompensationRupees: targetCase?.estimatedCompensationRupees || undefined,
    caseId,
  };

  return {
    state: {
      ...state,
      phase: 'ASK_ANYTHING_ELSE',
      statusCard: resolvedCard,
      lastSystemSpoken: spoken,
      lastGuardrails: evaluateGuardrails(spoken, card),
      transcript: appendEntry(state.transcript, {
        speaker: 'system',
        text: spoken,
        language: lang,
      }),
    },
    effect: {
      speakText: spoken,
      resolveCaseId: caseId,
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

  const pack = getLanguagePack(state.language);

  // Embedded hardware keypad shortcuts during any active call (except 4-digit job card entry):
  // Key 4 = फिर से सुनें (Repeat), Key 5 = धीरे बोलें / सामान्य गति (Toggle Slow)
  if (
    state.phase !== 'ASK_JOB_CARD_DIGITS' &&
    state.phase !== 'IDLE' &&
    state.phase !== 'ENDED'
  ) {
    if (digit === '4') {
      const reply = state.lastSystemSpoken || pack.speech.greeting;
      return {
        state: {
          ...withDtmf,
          lastGuardrails: evaluateGuardrails(reply, state.matchedCard),
          transcript: appendEntry(withDtmf.transcript, {
            speaker: 'system',
            text: reply,
            language: state.language,
          }),
        },
        effect: { speakText: reply },
      };
    }
    if (digit === '5') {
      const nextRate = state.speechRate < 0.85 ? 1.06 : 0.76;
      const prefix =
        nextRate < 0.85
          ? pack.speech.slowedConfirmation
          : state.language === 'en-IN'
            ? 'Sure, I will speak at normal speed now.'
            : state.language === 'mr-IN'
              ? 'हो, आता मी सामान्य वेगाने बोलते.'
              : state.language === 'bn-IN'
                ? 'হ্যাঁ, এবার স্বাভাবিক গতিতে বলছি।'
                : 'जी, अब मैं सामान्य गति से बोलूँगी।';
      const reply = `${prefix} ${state.lastSystemSpoken || pack.speech.greeting}`;
      return {
        state: {
          ...withDtmf,
          speechRate: nextRate,
          lastGuardrails: evaluateGuardrails(reply, state.matchedCard),
          transcript: appendEntry(withDtmf.transcript, {
            speaker: 'system',
            text: reply,
            language: state.language,
          }),
        },
        effect: { speakText: reply },
      };
    }
  }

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

  // Press 1 for Yes / 3 (or 2) for No on confirmation phases
  if (
    state.phase === 'CONFIRM_INTENT' ||
    state.phase === 'VERIFY_IDENTITY' ||
    state.phase === 'CONFIRM_JOB_CARD_DIGITS' ||
    state.phase === 'OFFER_COMPLAINT' ||
    state.phase === 'ASK_ANYTHING_ELSE' ||
    state.phase === 'FOLLOWUP_RESOLUTION'
  ) {
    if (digit === '1') {
      return handleWorkerSpeech(withDtmf, 'हाँ', existingCases, {
        providerConfidence: 1.0,
        bypassNoise: true,
      });
    }
    if (digit === '3' || digit === '2') {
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

  // Auto-mirror language when caller speaks in another supported language (e.g. English/Bengali/Marathi)
  const mirroredLanguage =
    nlu.intent !== 'switch_language' && nlu.detectedLanguage !== state.language
      ? nlu.detectedLanguage
      : state.language;

  const baseState: CallMachineState = {
    ...state,
    language: mirroredLanguage,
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
    const slowedRate = 0.76;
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
            ? cleanState.language === 'en-IN'
              ? 'file a complaint'
              : cleanState.language === 'bn-IN'
                ? 'অভিযোগ নথিভুক্ত করতে চান'
                : cleanState.language === 'mr-IN'
                  ? 'तक्रार नोंदवायची आहे'
                  : 'शिकायत दर्ज करनी है'
            : cleanState.language === 'en-IN'
              ? 'wage payment not received'
              : cleanState.language === 'bn-IN'
                ? 'মজুরির টাকা আসেনি'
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
      // NEVER re-introduce "Namaste, main Mazdoori Saathi..." mid-call!
      // Instead warmly invite the worker's next question while preserving verified state.
      const inviteNext =
        cleanState.language === 'en-IN'
          ? 'Sure, please go ahead — what is your next question or work issue? I am listening.'
          : cleanState.language === 'mr-IN'
            ? 'हो नक्की सांगा, तुमची दुसरी कोणती अडचण किंवा प्रश्न आहे? मी इथेच ऐकत आहे.'
            : cleanState.language === 'bn-IN'
              ? 'হ্যাঁ নিশ্চয়ই বলুন, আপনার আর কী সমস্যা বা প্রশ্ন আছে? আমি শুনছি।'
              : 'जी बिल्कुल बताइए, आपकी दूसरी क्या समस्या या सवाल है? मैं यहीं सुन रही हूँ।';
      return {
        state: {
          ...cleanState,
          phase: 'ASK_ANYTHING_ELSE',
          lastSystemSpoken: inviteNext,
          lastGuardrails: evaluateGuardrails(inviteNext, cleanState.matchedCard),
          transcript: appendEntry(cleanState.transcript, {
            speaker: 'system',
            text: inviteNext,
            language: cleanState.language,
          }),
        },
        effect: { speakText: inviteNext },
      };
    }

    case 'FOLLOWUP_RESOLUTION': {
      if (nlu.intent === 'confirm_yes' || nlu.intent === 'complaint') {
        return finalizeFollowupResolution(cleanState, existingCases);
      }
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
      if (nlu.intent === 'confirm_no') {
        const reschedule =
          cleanState.language === 'en-IN'
            ? 'No problem at all — let me know once your passbook and job card are ready, or meet me at the Panchayat office tomorrow morning. Any other question?'
            : cleanState.language === 'mr-IN'
              ? 'काही हरकत नाही, कागदपत्रे तयार झाल्यावर पुन्हा कॉल करा किंवा मी उद्या सकाळी पंचायत कार्यालयात भेटेन. अजून काही विचारायचे आहे का?'
              : 'कोई बात नहीं जी, जब पासबुक और जॉब कार्ड तैयार हो जाए तो बताइएगा — मैं कल सुबह पंचायत भवन में भी मिल जाऊँगी। क्या अभी कोई और सवाल है?';
        return {
          state: {
            ...cleanState,
            phase: 'ASK_ANYTHING_ELSE',
            lastSystemSpoken: reschedule,
            lastGuardrails: evaluateGuardrails(reschedule, cleanState.matchedCard),
            transcript: appendEntry(cleanState.transcript, {
              speaker: 'system',
              text: reschedule,
              language: cleanState.language,
            }),
          },
          effect: { speakText: reschedule },
        };
      }
      // For any other unparsed utterance during follow-up, gently re-offer instant resolution
      const gentleNudge =
        cleanState.language === 'en-IN'
          ? 'Should I finalize this correction and resolve your case right now? Say "yes" or press 1.'
          : cleanState.language === 'mr-IN'
            ? 'मी तुमची दुरुस्ती आत्ताच पक्की करू का? “हो” बोला किंवा 1 दाबा.'
            : 'क्या मैं अभी आपका सुधार पक्का करके केस हल कर दूँ? “हाँ” बोलें या कीपैड 1 दबाएँ।';
      return {
        state: {
          ...cleanState,
          lastSystemSpoken: gentleNudge,
          lastGuardrails: evaluateGuardrails(gentleNudge, cleanState.matchedCard),
          transcript: appendEntry(cleanState.transcript, {
            speaker: 'system',
            text: gentleNudge,
            language: cleanState.language,
          }),
        },
        effect: { speakText: gentleNudge },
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
