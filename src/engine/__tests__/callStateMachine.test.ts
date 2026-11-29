import { describe, expect, it } from 'vitest';
import {
  calculateDelayCompensation,
  getInitialSeedCases,
  MOCK_JOB_CARDS,
  UNKNOWN_CALLER_PHONE,
} from '../../data/mockJobCards';
import {
  answerIncomingCall,
  answerVolunteerFollowupCall,
  createInitialCallState,
  createVolunteerFollowupState,
  evaluateGuardrails,
  handleDtmfDigit,
  handleSilenceTimeout,
  handleWorkerSpeech,
} from '../callStateMachine';
import {
  analyzeUtterance,
  answerWorkerQuestionLocally,
  detectWakeActionLocal,
  extractDigitsFromSpeech,
  isVolunteerFollowupTrigger,
  shouldRouteToConversationalAI,
} from '../nlu';

describe('Mazdoori Saathi — Multilingual NLU & Number Parser', () => {
  it('maps Hindi, Hinglish, Awadhi, and Marathi wage phrases to wage_status', () => {
    const phrases = [
      'मेरा पैसा नहीं आया',
      'mazdoori kab milegi',
      'payment pending hai kya',
      'bank mein nahi aaya bhugtan',
      'hamar paisa nahi aail',
    ];
    for (const text of phrases) {
      const res = analyzeUtterance(text, { currentLanguage: 'hi-IN', noisyLine: false });
      expect(res.intent).toBe('wage_status');
      expect(res.confidence).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('switches language when Marathi is spoken or named', () => {
    const byName = analyzeUtterance('मराठी', { currentLanguage: 'hi-IN', noisyLine: false });
    expect(byName.intent).toBe('switch_language');
    expect(byName.requestedLanguage).toBe('mr-IN');

    const byWords = analyzeUtterance('माझे पैसे आले नाहीत', {
      currentLanguage: 'hi-IN',
      noisyLine: false,
    });
    expect(byWords.intent).toBe('switch_language');
    expect(byWords.requestedLanguage).toBe('mr-IN');
  });

  it('extracts 4 digits from Hindi spoken words, Devanagari digits, and English digits', () => {
    expect(extractDigitsFromSpeech('सात चार एक दो')).toBe('7412');
    expect(extractDigitsFromSpeech('४८२१')).toBe('4821');
    expect(extractDigitsFromSpeech('my card is 3056')).toBe('3056');
    expect(extractDigitsFromSpeech('four eight two one')).toBe('4821');
  });

  it('recognizes natural Hindi/Hinglish/English wake phrases, phonetic variants, and optional caller names', () => {
    expect(detectWakeActionLocal('Mazdoori Saathi ko shuru kar').action).toBe('start_call');
    expect(detectWakeActionLocal('Madhuri Sathi shuru karo').action).toBe('start_call');
    expect(detectWakeActionLocal('Majburi saathi start').action).toBe('start_call');
    expect(detectWakeActionLocal('Can you start the Mazdoori Saathi?').action).toBe('start_call');
    const lakshmiLaunch = detectWakeActionLocal('Lakshmi Bai ka call lagao');
    expect(lakshmiLaunch.action).toBe('start_call');
    expect(lakshmiLaunch.callerId).toBe('lakshmi-bai');
    expect(detectWakeActionLocal('the weather looks sunny today').action).toBe('ignore');
  });
});

describe('Mazdoori Saathi — 8-Step Call State Machine & Guardrails', () => {
  it('runs Sunita Devi (Rejected) end to end: identity gate -> rejected diagnosis -> case creation + SMS', () => {
    const seed = getInitialSeedCases();
    let state = createInitialCallState(MOCK_JOB_CARDS[0].phoneNumber, false);

    // Step 3: Answer -> Greeting
    const greet = answerIncomingCall(state);
    state = greet.state;
    expect(greet.effect.speakText).toContain('नमस्कार, मैं मज़दूरी साथी');
    expect(state.phase).toBe('AWAIT_INTENT');

    // Step 4: Worker asks -> Confirm before acting
    const asked = handleWorkerSpeech(state, 'मेरा पैसा नहीं आया', seed);
    state = asked.state;
    expect(state.phase).toBe('CONFIRM_INTENT');
    expect(asked.effect.speakText).toContain('सही है');

    // Confirm intent -> Step 5 Identity Gate (reveals NO wage status before "हाँ")
    const confirmIntent = handleWorkerSpeech(state, 'हाँ', seed);
    state = confirmIntent.state;
    expect(state.phase).toBe('VERIFY_IDENTITY');
    expect(confirmIntent.effect.speakText).toContain('सुनीता देवी');
    expect(state.statusCard).toBeNull();

    // Confirm identity -> Step 6 Rejected Wage Status
    const verified = handleWorkerSpeech(state, 'हाँ', seed);
    state = verified.state;
    expect(state.phase).toBe('OFFER_COMPLAINT');
    expect(state.statusCard?.status).toBe('rejected');
    expect(state.statusCard?.tone).toBe('red');
    expect(verified.effect.speakText).toContain('बैंक ने पैसा लौटा दिया');

    // Verify privacy & plain speech guardrails
    const guard = evaluateGuardrails(verified.effect.speakText ?? '', state.matchedCard);
    expect(guard.noAccountOrAadhaar).toBe(true);
    expect(guard.noAdminJargon).toBe(true);

    // Step 7: Worker says "हाँ" -> Creates 4-digit case, reads ID digit-by-digit, sends SMS
    const filed = handleWorkerSpeech(state, 'हाँ', seed);
    state = filed.state;
    expect(filed.effect.createCase).toBeDefined();
    expect(filed.effect.sendSms).toBeDefined();
    expect(filed.effect.createCase?.caseId).toMatch(/^\d{4}$/);
    expect(filed.effect.speakText).toContain('कल सुबह दस से बारह बजे');
    expect(state.phase).toBe('ASK_ANYTHING_ELSE');

    // Step 8: Worker says "नहीं" -> Ends call cleanly
    const closed = handleWorkerSpeech(state, 'नहीं', seed);
    expect(closed.state.phase).toBe('ENDED');
    expect(closed.effect.endCall).toBe(true);
  });

  it('tells Kamla Devi (Late + Open Case #4821) her open case status first and computes 0.05%/day delay compensation', () => {
    const seed = getInitialSeedCases();
    const kamla = MOCK_JOB_CARDS.find((c) => c.id === 'kamla-devi')!;
    const comp = calculateDelayCompensation(kamla.amountRupees, 24);
    expect(comp.eligibleDays).toBe(8);
    expect(comp.compensationRupees).toBeCloseTo(9.48, 2);

    let state = answerIncomingCall(createInitialCallState(kamla.phoneNumber, false)).state;
    state = handleWorkerSpeech(state, 'mazdoori kab milegi', seed).state;
    state = handleWorkerSpeech(state, 'हाँ', seed).state;
    const lookup = handleWorkerSpeech(state, 'हाँ', seed);

    expect(lookup.effect.speakText).toContain('सावित्री दीदी');
    expect(lookup.effect.speakText).toContain('चार, आठ, दो, एक');
    expect(lookup.state.statusCard?.status).toBe('late');
    expect(lookup.state.statusCard?.delayCompensationRupees).toBeCloseTo(9.48, 2);
  });

  it('handles Ramesh Yadav (Pending), Mohan Lal (Missing), and Lakshmi Bai (Paid in Marathi via DTMF 2)', () => {
    const seed = getInitialSeedCases();

    // Ramesh Yadav (Pending -> Amber)
    const ramesh = MOCK_JOB_CARDS.find((c) => c.id === 'ramesh-yadav')!;
    let rState = answerIncomingCall(createInitialCallState(ramesh.phoneNumber, false)).state;
    rState = handleWorkerSpeech(rState, 'payment pending hai kya', seed).state;
    rState = handleWorkerSpeech(rState, 'हाँ', seed).state;
    const rOut = handleWorkerSpeech(rState, 'हाँ', seed);
    expect(rOut.state.statusCard?.status).toBe('pending');
    expect(rOut.state.statusCard?.tone).toBe('amber');

    // Mohan Lal (Missing -> Red + Complaint Offer)
    const mohan = MOCK_JOB_CARDS.find((c) => c.id === 'mohan-lal')!;
    let mState = answerIncomingCall(createInitialCallState(mohan.phoneNumber, false)).state;
    mState = handleWorkerSpeech(mState, 'मेरा पैसा नहीं आया', seed).state;
    mState = handleWorkerSpeech(mState, 'हाँ', seed).state;
    const mOut = handleWorkerSpeech(mState, 'हाँ', seed);
    expect(mOut.state.statusCard?.status).toBe('missing');
    expect(mOut.state.phase).toBe('OFFER_COMPLAINT');

    // Lakshmi Bai (Marathi switch via Keypad 2 -> Paid -> Green)
    const lakshmi = MOCK_JOB_CARDS.find((c) => c.id === 'lakshmi-bai')!;
    let lState = answerIncomingCall(createInitialCallState(lakshmi.phoneNumber, false)).state;
    const switched = handleDtmfDigit(lState, '2', seed);
    expect(switched.state.language).toBe('mr-IN');
    lState = handleWorkerSpeech(switched.state, 'माझे पैसे आले नाहीत', seed).state;
    lState = handleWorkerSpeech(lState, 'हो', seed).state;
    const lOut = handleWorkerSpeech(lState, 'हो', seed);
    expect(lOut.state.statusCard?.status).toBe('paid');
    expect(lOut.state.statusCard?.tone).toBe('green');
    expect(lOut.effect.speakText).toContain('जमा झाले आहेत');
  });

  it('verifies unknown caller via last-4 job-card digits in Hindi words and hands over after 2 failures', () => {
    const seed = getInitialSeedCases();
    let state = answerIncomingCall(createInitialCallState(UNKNOWN_CALLER_PHONE, false)).state;
    state = handleWorkerSpeech(state, 'मेरा पैसा नहीं आया', seed).state;
    state = handleWorkerSpeech(state, 'हाँ', seed).state;
    expect(state.phase).toBe('ASK_JOB_CARD_DIGITS');

    const digitsTurn = handleWorkerSpeech(state, 'सात चार एक दो', seed);
    expect(digitsTurn.state.phase).toBe('CONFIRM_JOB_CARD_DIGITS');
    expect(digitsTurn.effect.speakText).toContain('सात, चार, एक, दो');

    const confirmed = handleWorkerSpeech(digitsTurn.state, 'हाँ', seed);
    expect(confirmed.state.matchedCard?.workerName).toBe('Sunita Devi');
    expect(confirmed.state.statusCard?.status).toBe('rejected');

    // 2 invalid digit failures -> volunteer handover
    let badState = answerIncomingCall(createInitialCallState(UNKNOWN_CALLER_PHONE, false)).state;
    badState = handleWorkerSpeech(badState, 'मेरा पैसा नहीं आया', seed).state;
    badState = handleWorkerSpeech(badState, 'हाँ', seed).state;
    badState = handleWorkerSpeech(badState, 'कुछ समझ नहीं आया', seed).state;
    const handover = handleWorkerSpeech(badState, 'नहीं पता', seed);
    expect(handover.state.phase).toBe('VOLUNTEER_HANDOVER');
    expect(handover.effect.createCase).toBeDefined();
  });

  it('recovers from noisy line (< 0.6 confidence): reprompt -> keypad fallback -> volunteer callback', () => {
    const seed = getInitialSeedCases();
    let state = answerIncomingCall(createInitialCallState(MOCK_JOB_CARDS[0].phoneNumber, true)).state;

    // 1st low-confidence turn
    const turn1 = handleWorkerSpeech(state, 'मेरा पैसा नहीं आया', seed);
    expect(turn1.state.lastNlu?.confidence).toBeLessThan(0.6);
    expect(turn1.effect.speakText).toContain('आवाज़ साफ़ नहीं आई');
    expect(turn1.state.lowConfidenceCount).toBe(1);

    // 2nd low-confidence turn -> offers keypad 1 / 2
    const turn2 = handleWorkerSpeech(turn1.state, 'पैसा कब आएगा', seed);
    expect(turn2.state.phase).toBe('KEYPAD_FALLBACK');
    expect(turn2.effect.speakText).toContain('1 दबाइए');

    // Option A: Pressing 1 recovers cleanly into identity check
    const recovered = handleDtmfDigit(turn2.state, '1', seed);
    expect(recovered.state.phase).toBe('VERIFY_IDENTITY');

    // Option B: 3rd noisy turn without keypad -> logs volunteer callback
    const turn3 = handleWorkerSpeech(turn2.state, 'आवाज़ कट रही है', seed);
    expect(turn3.state.phase).toBe('VOLUNTEER_HANDOVER');
    expect(turn3.effect.createCase).toBeDefined();
  });

  it('handles 6s silence reprompt, 12s silence callback & end, slow command, and repeat command', () => {
    const seed = getInitialSeedCases();
    let state = answerIncomingCall(createInitialCallState(MOCK_JOB_CARDS[0].phoneNumber, false)).state;

    const slow = handleWorkerSpeech(state, 'धीरे बोलिए', seed);
    expect(slow.state.speechRate).toBeLessThan(0.8);

    const rep = handleWorkerSpeech(slow.state, 'फिर से', seed);
    expect(rep.effect.speakText).toBe(slow.state.lastSystemSpoken);

    const sil6 = handleSilenceTimeout(rep.state, seed);
    expect(sil6.state.silenceCount).toBe(1);
    expect(sil6.state.phase).not.toBe('ENDED');

    const sil12 = handleSilenceTimeout(sil6.state, seed);
    expect(sil12.state.phase).toBe('ENDED');
    expect(sil12.effect.endCall).toBe(true);
    expect(sil12.effect.createCase).toBeDefined();
  });

  it('closes the loop with Savitri Didi follow-up callback that resolves the case live on the phone', () => {
    const seed = getInitialSeedCases();
    const targetCase = seed.find((c) => c.status !== 'Resolved')!;

    expect(isVolunteerFollowupTrigger('Savitri Devi call')).toBe(true);
    expect(isVolunteerFollowupTrigger('Savitri Didi call lagao')).toBe(true);
    expect(isVolunteerFollowupTrigger('मेरा पैसा नहीं आया')).toBe(false);

    // 1. Phone rings with Savitri Didi's follow-up call
    const ringing = createVolunteerFollowupState(targetCase, false);
    expect(ringing.phase).toBe('INCOMING_RING');
    expect(ringing.callMode).toBe('volunteer_followup');
    expect(ringing.activeCaseId).toBe(targetCase.caseId);

    // 2. Worker answers -> Savitri Didi explains what she prepared & asks to finalize
    const answered = answerVolunteerFollowupCall(ringing, targetCase);
    expect(answered.state.phase).toBe('FOLLOWUP_RESOLUTION');
    expect(answered.effect.speakText).toContain('सावित्री');
    expect(answered.state.lastGuardrails.noAdminJargon).toBe(true);

    // 3. Worker confirms ("हाँ, तैयार है — ठीक कर दीजिए") -> case resolves LIVE + green status card!
    const resolved = handleWorkerSpeech(answered.state, 'हाँ, तैयार है — ठीक कर दीजिए', seed);
    expect(resolved.state.phase).toBe('ASK_ANYTHING_ELSE');
    expect(resolved.effect.resolveCaseId).toBe(targetCase.caseId);
    expect(resolved.state.statusCard?.tone).toBe('green');
    expect(resolved.state.statusCard?.title).toContain('Problem Resolved');
  });

  it('routes multi-question follow-ups in a single call to conversational AI and never re-speaks initial greeting', () => {
    const seed = getInitialSeedCases();
    const sunita = MOCK_JOB_CARDS[0];

    const verifiedOffer = {
      phase: 'OFFER_COMPLAINT' as const,
      identityVerified: true,
      noisyLine: false,
      callMode: 'helpline' as const,
    };
    const verifiedAnythingElse = {
      phase: 'ASK_ANYTHING_ELSE' as const,
      identityVerified: true,
      noisyLine: false,
      callMode: 'helpline' as const,
    };
    const unverifiedAwait = {
      phase: 'AWAIT_INTENT' as const,
      identityVerified: false,
      noisyLine: false,
      callMode: 'helpline' as const,
    };

    // Exact user-reported failure case (both English & Sarvam Devanagari codemix!) + 3rd/4th questions
    const exactEng =
      'There is one more problem and the problem is I am traveling to the bank tomorrow. What documents do I need to carry?';
    const exactCodemix = 'एक और प्रॉब्लम है, कल बैंक जा रहा हूँ, कौन से डॉक्यूमेंट ले जाने हैं?';
    const thirdQ = 'मेरे काम के मेट कौन हैं और इस साल कितने दिन का काम बचा है?';
    const fourthQ = 'मेरा जॉब कार्ड खो गया है, नया कैसे बनेगा?';

    for (const q of [exactEng, exactCodemix, thirdQ, fourthQ]) {
      const nlu = analyzeUtterance(q, { currentLanguage: 'hi-IN', noisyLine: false });
      expect(shouldRouteToConversationalAI(q, verifiedOffer, nlu.intent)).toBe(true);
      expect(shouldRouteToConversationalAI(q, verifiedAnythingElse, nlu.intent)).toBe(true);
    }

    // First-time unverified wage check must stay in deterministic verification/lookup flow
    for (const wageQ of ['Where is my payment check?', 'मेरा पैसा नहीं आया', 'payment pending hai kya']) {
      const nlu = analyzeUtterance(wageQ, { currentLanguage: 'hi-IN', noisyLine: false });
      expect(shouldRouteToConversationalAI(wageQ, unverifiedAwait, nlu.intent)).toBe(false);
    }

    // Core short control commands must still stay deterministic
    expect(shouldRouteToConversationalAI('हाँ', verifiedOffer, 'confirm_yes')).toBe(false);
    expect(shouldRouteToConversationalAI('नहीं', verifiedAnythingElse, 'confirm_no')).toBe(false);
    expect(shouldRouteToConversationalAI('फिर से', verifiedAnythingElse, 'repeat')).toBe(false);

    // Local deterministic FAQ fallback also answers bank docs, mate, lost job card & remaining days
    const docAnswer = answerWorkerQuestionLocally(exactEng, 'hi-IN', sunita, true);
    expect(docAnswer).toContain('पासबुक');
    expect(docAnswer).toContain('जॉब कार्ड');
    expect(docAnswer).toContain('आधार');

    const mateAnswer = answerWorkerQuestionLocally(thirdQ, 'hi-IN', sunita, true);
    expect(mateAnswer).toContain(sunita.worksiteSupervisor);

    const cardAnswer = answerWorkerQuestionLocally(fourthQ, 'hi-IN', sunita, true);
    expect(cardAnswer).toContain('मुफ़्त');

    // ASK_ANYTHING_ELSE must NEVER re-speak "नमस्ते, मज़दूरी साथी से बोल रही हूँ"
    let s = answerIncomingCall(createInitialCallState(sunita.phoneNumber, false)).state;
    s = handleWorkerSpeech(s, 'मेरा पैसा नहीं आया', seed).state;
    s = handleWorkerSpeech(s, 'हाँ', seed).state;
    s = handleWorkerSpeech(s, 'हाँ', seed).state; // OFFER_COMPLAINT
    s = handleWorkerSpeech(s, 'नहीं', seed).state; // ASK_ANYTHING_ELSE
    const yesAnother = handleWorkerSpeech(s, 'हाँ', seed);
    expect(yesAnother.state.phase).toBe('ASK_ANYTHING_ELSE');
    expect(yesAnother.effect.speakText).not.toContain('मज़दूरी साथी');
    expect(yesAnother.effect.speakText).toContain('बताइए');
  });

  it('supports keypad 4 (Repeat) & 5 (Slow toggle), 3s silence keypad prompt, and live STT in noisy line mode', () => {
    const seed = getInitialSeedCases();
    const sunita = MOCK_JOB_CARDS[0];
    let state = answerIncomingCall(createInitialCallState(sunita.phoneNumber, true)).state;

    // 1. Keypad 4 repeats lastSystemSpoken; Keypad 5 toggles speechRate 0.96 -> 0.72 -> 0.96
    const rep4 = handleDtmfDigit(state, '4', seed);
    expect(rep4.effect.speakText).toBe(state.lastSystemSpoken);

    const slow5 = handleDtmfDigit(rep4.state, '5', seed);
    expect(slow5.state.speechRate).toBeLessThan(0.8);
    expect(slow5.effect.speakText).toContain('धीरे');

    const normal5 = handleDtmfDigit(slow5.state, '5', seed);
    expect(normal5.state.speechRate).toBeGreaterThan(0.9);

    // 2. First silence timeout announces Keypad 4 & 5 options clearly
    const silPrompt = handleSilenceTimeout(normal5.state, seed);
    expect(silPrompt.effect.speakText).toContain('4');
    expect(silPrompt.effect.speakText).toContain('5');

    // 3. Noisy line with real Sarvam STT (providerConfidence >= 0.6) MUST NOT drop valid speech!
    const cleanSpeechInNoise = analyzeUtterance('मेरा पैसा नहीं आया', {
      currentLanguage: 'hi-IN',
      noisyLine: true,
      providerConfidence: 0.91,
    });
    expect(cleanSpeechInNoise.noisyDegraded).toBe(false);
    expect(cleanSpeechInNoise.confidence).toBeGreaterThanOrEqual(0.85);
    expect(
      shouldRouteToConversationalAI(
        'What documents do I need to carry?',
        {
          phase: 'ASK_ANYTHING_ELSE',
          identityVerified: true,
          noisyLine: true,
          callMode: 'helpline',
        },
        'unknown',
        cleanSpeechInNoise.confidence
      )
    ).toBe(true);

    // 4. Simulated un-mic'd noisy turn (providerConfidence undefined) still degrades < 0.6 cleanly
    const simulatedNoise = analyzeUtterance('मेरा पैसा नहीं आया', {
      currentLanguage: 'hi-IN',
      noisyLine: true,
    });
    expect(simulatedNoise.noisyDegraded).toBe(true);
    expect(simulatedNoise.confidence).toBeLessThan(0.6);
  });

  it('fixes noisy-line open vacancy question drop, supports keypad 3 = No, and mirrors English/Bengali/Marathi automatically', () => {
    const seed = getInitialSeedCases();

    // 1. Exact user-reported noisy-line prompt MUST preserve Sarvam STT confidence & route to Gemini in English!
    const vacancyQ =
      'After this current contract thing is completed, is there any open vacancy where I can work to get a wage?';
    const nlu = analyzeUtterance(vacancyQ, {
      currentLanguage: 'hi-IN',
      noisyLine: true,
      providerConfidence: 0.92,
    });
    expect(nlu.noisyDegraded).toBe(false);
    expect(nlu.confidence).toBeGreaterThanOrEqual(0.85);
    expect(nlu.detectedLanguage).toBe('en-IN');
    expect(
      shouldRouteToConversationalAI(
        vacancyQ,
        {
          phase: 'OFFER_COMPLAINT',
          identityVerified: true,
          noisyLine: true,
          callMode: 'helpline',
        },
        nlu.intent,
        nlu.confidence
      )
    ).toBe(true);

    // Local English FAQ fallback must answer open vacancy & upcoming works cleanly
    const engFaq = answerWorkerQuestionLocally(vacancyQ, 'en-IN', MOCK_JOB_CARDS[0], true);
    expect(engFaq).toContain('83 workdays remaining');
    expect(engFaq).toContain('Gram Rozgar Sevak');

    // 2. Auto-language detection across English, Hinglish (hi-IN), Bengali, and Marathi
    expect(
      analyzeUtterance('What documents should I carry to the bank?', {
        currentLanguage: 'hi-IN',
        noisyLine: false,
      }).detectedLanguage
    ).toBe('en-IN');
    expect(
      analyzeUtterance('payment pending hai kya', {
        currentLanguage: 'hi-IN',
        noisyLine: false,
      }).detectedLanguage
    ).toBe('hi-IN');
    expect(
      analyzeUtterance('আমার ব্যাংকের কাগজপত্র কি লাগবে?', {
        currentLanguage: 'hi-IN',
        noisyLine: false,
      }).detectedLanguage
    ).toBe('bn-IN');
    expect(
      analyzeUtterance('बँकेत कोणती कागदपत्रे न्यावी लागतील?', {
        currentLanguage: 'hi-IN',
        noisyLine: false,
      }).detectedLanguage
    ).toBe('mr-IN');

    // 3. Keypad 3 = "नहीं" (No) on confirmation phases without losing digit entry
    let s = answerIncomingCall(createInitialCallState(MOCK_JOB_CARDS[0].phoneNumber, false)).state;
    s = handleWorkerSpeech(s, 'मेरा पैसा नहीं आया', seed).state;
    s = handleWorkerSpeech(s, 'हाँ', seed).state;
    s = handleWorkerSpeech(s, 'हाँ', seed).state; // OFFER_COMPLAINT
    const declinedComplaint = handleDtmfDigit(s, '3', seed);
    expect(declinedComplaint.state.phase).toBe('ASK_ANYTHING_ELSE');
    expect(declinedComplaint.effect.createCase).toBeUndefined();

    const endedVia3 = handleDtmfDigit(declinedComplaint.state, '3', seed);
    expect(endedVia3.state.phase).toBe('ENDED');
    expect(endedVia3.effect.endCall).toBe(true);
  });

  it('resolves FOLLOWUP_RESOLUTION for natural confirmations like "Okay yes, do my job" and long passbook confirmations', () => {
    const seed = getInitialSeedCases();
    const targetCase = seed.find((c) => c.status !== 'Resolved')!;
    const answered = answerVolunteerFollowupCall(createVolunteerFollowupState(targetCase, false), targetCase).state;

    // 1. "Okay yes, do my job" -> auto-mirrors to en-IN, must NOT hijack into chat, and resolves live!
    const enNlu = analyzeUtterance('Okay yes, do my job', {
      currentLanguage: answered.language,
      noisyLine: false,
    });
    expect(enNlu.detectedLanguage).toBe('en-IN');
    expect(enNlu.intent).toBe('confirm_yes');
    expect(
      shouldRouteToConversationalAI(
        'Okay yes, do my job',
        answered,
        enNlu.intent,
        enNlu.confidence
      )
    ).toBe(false);

    const enResolved = handleWorkerSpeech({ ...answered, language: 'en-IN' }, 'Okay yes, do my job', seed);
    expect(enResolved.effect.resolveCaseId).toBe(targetCase.caseId);
    expect(enResolved.state.statusCard?.tone).toBe('green');
    expect(enResolved.state.statusCard?.title).toContain('Problem Resolved!');

    // 2. Longer confirmations mentioning passbook / job card must still trigger FOLLOWUP_RESOLUTION!
    const longEn = 'Yes, I have my passbook and job card ready, please fix it';
    const longEnNlu = analyzeUtterance(longEn, { currentLanguage: 'hi-IN', noisyLine: false });
    expect(
      shouldRouteToConversationalAI(longEn, answered, longEnNlu.intent, longEnNlu.confidence)
    ).toBe(false);

    const longHi = 'हाँ, पासबुक और जॉब कार्ड तैयार है, ठीक कर दीजिए';
    const longHiNlu = analyzeUtterance(longHi, { currentLanguage: 'hi-IN', noisyLine: false });
    expect(
      shouldRouteToConversationalAI(longHi, answered, longHiNlu.intent, longHiNlu.confidence)
    ).toBe(false);
  });

  it('mirrors English cleanly in Zero-Key Browser mode including Devanagari-transliterated English STT and pure English prompts', () => {
    const seed = getInitialSeedCases();

    // 1. Chrome hi-IN Web Speech often transcribes spoken English in Devanagari script!
    const devEnPayment = analyzeUtterance('वेयर इज़ माई पेमेंट', {
      currentLanguage: 'hi-IN',
      noisyLine: false,
    });
    expect(devEnPayment.detectedLanguage).toBe('en-IN');
    expect(devEnPayment.intent).toBe('wage_status');

    const devEnDocs = 'व्हाट डॉक्यूमेंट्स डू आई नीड टू कैरी टू द बैंक';
    const devEnDocsNlu = analyzeUtterance(devEnDocs, {
      currentLanguage: 'hi-IN',
      noisyLine: false,
    });
    expect(devEnDocsNlu.detectedLanguage).toBe('en-IN');
    const faqReply = answerWorkerQuestionLocally(devEnDocs, 'en-IN', MOCK_JOB_CARDS[0], true);
    expect(faqReply).toContain('Bank Passbook');

    // 1b. Contractor/supervisor query in both Latin English and Chrome hi-IN Devanagari English
    const verifiedCtx = {
      phase: 'OFFER_COMPLAINT' as const,
      identityVerified: true,
      noisyLine: false,
      callMode: 'helpline' as const,
    };
    const unverifiedCtx = {
      phase: 'AWAIT_INTENT' as const,
      identityVerified: false,
      noisyLine: false,
      callMode: 'helpline' as const,
    };
    for (const q of ["What is my contractor's name?", 'व्हाट इस माय कॉन्ट्रैक्टर्स नेम', 'व्हाट इज़ माई कांट्रेक्टर नेम']) {
      const qNlu = analyzeUtterance(q, { currentLanguage: 'hi-IN', noisyLine: false });
      expect(qNlu.detectedLanguage).toBe('en-IN');
      expect(shouldRouteToConversationalAI(q, verifiedCtx, qNlu.intent)).toBe(true);
      expect(shouldRouteToConversationalAI(q, unverifiedCtx, qNlu.intent)).toBe(true);

      const verifiedAns = answerWorkerQuestionLocally(q, 'en-IN', MOCK_JOB_CARDS[0], true);
      expect(verifiedAns).toContain('Rameshwar Prasad');
      expect(verifiedAns).toContain('Anil Kumar Verma');

      const unverifiedAns = answerWorkerQuestionLocally(q, 'en-IN', MOCK_JOB_CARDS[0], false);
      expect(unverifiedAns).toContain('Private contractors are not permitted');
    }

    // 2. Everyday English flows end-to-end with zero Hindi Devanagari mixed into English replies
    let s = answerIncomingCall(createInitialCallState(MOCK_JOB_CARDS[0].phoneNumber, false)).state;
    const t1 = handleWorkerSpeech(s, 'My payment is not received yet', seed);
    expect(t1.state.language).toBe('en-IN');
    expect(t1.effect.speakText).not.toMatch(/[\u0900-\u097F]/);

    const t2 = handleWorkerSpeech(t1.state, 'Yes please', seed);
    expect(t2.state.language).toBe('en-IN');
    expect(t2.effect.speakText).not.toMatch(/[\u0900-\u097F]/);

    const t3 = handleWorkerSpeech(t2.state, 'Yes', seed);
    expect(t3.state.language).toBe('en-IN');
    expect(t3.effect.speakText).not.toMatch(/[\u0900-\u097F]/);
  });
});
