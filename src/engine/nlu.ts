import type {
  CallMachineState,
  IntentType,
  MockJobCard,
  NluResult,
  SupportedLanguage,
  UnderstandResult,
} from '../types/domain';

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const SPOKEN_DIGIT_WORDS: Record<string, string> = {
  // English
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  // Hindi & Hinglish & Marathi
  'शून्य': '0',
  shunya: '0',
  sifr: '0',
  'एक': '1',
  ek: '1',
  'दो': '2',
  do: '2',
  'दोन': '2',
  don: '2',
  'तीन': '3',
  teen: '3',
  tin: '3',
  'चार': '4',
  chaar: '4',
  char: '4',
  'पाँच': '5',
  'पांच': '5',
  'पाच': '5',
  paanch: '5',
  pach: '5',
  'छह': '6',
  'छे': '6',
  'सहा': '6',
  chhah: '6',
  chhe: '6',
  saha: '6',
  'सात': '7',
  saat: '7',
  sat: '7',
  'आठ': '8',
  aath: '8',
  ath: '8',
  'नौ': '9',
  'नऊ': '9',
  nau: '9',
  nav: '9',
};

/**
 * Extracts digits from English numerals, Devanagari numerals,
 * and spoken Hindi/Marathi/English number words.
 */
export function extractDigitsFromSpeech(input: string): string {
  const mappedDevanagari = input.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
  const directDigits = mappedDevanagari.replace(/\D/g, '');
  if (directDigits.length >= 4) {
    return directDigits.slice(-4);
  }

  const tokens = mappedDevanagari
    .toLowerCase()
    .replace(/[.,?!।-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const collected: string[] = [];
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      collected.push(...token.split(''));
    } else if (SPOKEN_DIGIT_WORDS[token]) {
      collected.push(SPOKEN_DIGIT_WORDS[token]);
    }
  }
  return collected.join('');
}

const LANGUAGE_TRIGGERS: Array<{ lang: SupportedLanguage; patterns: RegExp[] }> = [
  {
    lang: 'mr-IN',
    patterns: [
      /\bmarathi\b/i,
      /मराठी/,
      /माझे\s*पैसे/,
      /मजुरी/,
      /पगार/,
      /आले\s*नाहीत/,
      /तुम्ही/,
      /पुन्हा\s*सांगा/,
      /हळू\s*बोला/,
      /बरोबर\s*आहे/,
      /होय/,
      /बँक|कागदपत्र|आहे|नाही|किती|माझ्या|न्यावी|लागतील/,
    ],
  },
  {
    lang: 'bn-IN',
    patterns: [/\bbengali\b/i, /\bbangla\b/i, /বাংলা/, /[\u0980-\u09FF]/],
  },
  {
    lang: 'te-IN',
    patterns: [/\btelugu\b/i, /తెలుగు/, /[\u0C00-\u0C7F]/],
  },
  {
    lang: 'ta-IN',
    patterns: [/\btamil\b/i, /தமிழ்/, /[\u0B80-\u0BFF]/],
  },
  {
    lang: 'en-IN',
    patterns: [/\benglish\b/i, /अंग्रेज़ी|अंग्रेजी|इंग्लिश/],
  },
  {
    lang: 'hi-IN',
    patterns: [/\bhindi\b/i, /हिन्दी/, /हिंदी/],
  },
];

const HINGLISH_OR_REGIONAL_LATIN_REGEX =
  /\b(mera|mere|meri|paisa|paise|nahi|nahin|aaya|aayi|aaye|kya|hai|hain|kab|milega|milegi|bhai|didi|haan|han|theek|thik|kar|karo|batao|bataiye|bata\s+do|kar\s+do|de\s+do|jaana|jana|chahiye|kaam|mazdoori|majduri|majuri|bhugtan|hamar|aail|mein|ka|ki|ke|ko|hoon|hun|shuru|lagao|baje|din|kal|aaj|saathi|sathi|kaha|kahan|kaise|kyun|kyon|bol|bolo|suno|dheere|phir|dobara|shikayat|darj|aami|amar|taka|bangla|majhe|pagaar)\b/i;

const ENGLISH_CUE_WORDS_REGEX =
  /\b(what|where|when|how|why|which|who|after|before|current|contract|contractors?|supervisor|worksite|manager|name|vacancy|vacancies|open|work|wage|wages|payment|money|paid|rejected|missing|late|pending|account|branch|documents?|carry|bring|travel(?:ing|ling)?|going|tomorrow|please|thank|thanks|check|problem|issue|help|need|can|will|would|should|could|is|are|was|were|has|had|did|been|am|not|dont|don't|didnt|didn't|havent|haven't|received|receive|arrive|arrived|still|status|complaint|register|file|lodge|want|know|about|tell|me|you|your|done|resolve|call|back|just|there|any|this|that|my|the|for|to|do|it|i|have|get|from|bank|card|passbook|ready|days?|fees?|free|speak|english|completed|available|next|project|job|hello|yes|okay|ok|sure|go|ahead|proceed|fix|solve|no|slow|repeat)\b/gi;

// When Chrome's Web Speech API runs in hi-IN mode, spoken English is often transcribed in Devanagari!
const DEVANAGARI_ENGLISH_CUE_REGEX =
  /(?:^|\s)(व्हाट|वॉट|वेयर|व्हेन|व्हाई|हाउ|हू|नेम|डॉक्यूमेंट|डॉक्यूमेंट्स|पेमेंट|मनी|सैलरी|वेज|वेजेज|अकाउंट|कैरी|ब्रिंग|टुमॉरो|नीड|माई|माय|इज़|इस|आर|देयर|कैन|आई|विल|शुड|यस|येस|ओके|प्लीज|प्लीज़|थैंक|थैंक्स|जॉब|वर्क|वर्कसाइट|वेकेंसी|वेकेंसीज|कॉन्ट्रैक्ट|कॉन्ट्रैक्टर|कॉन्ट्रैक्टर्स|कांट्रेक्टर|कांट्रैक्टर|सुपरवाइजर|सुपरवाइज़र|मैनेजर|प्रोजेक्ट|मेनी|डेज|डेज़|प्रॉब्लम|क्वेश्चन|हेल्प|कम्प्लीट|कंप्लीट|अवेलेबल|ब्रांच|स्टेटस|कंप्लेंट|कम्प्लेंट|चेंज|लॉस्ट|मिसिंग|चेक|डू|गेट|फ्रॉम|विद|फॉर|ऑफिस|रिजॉल्व|सॉल्व|फिक्स|रिटर्न|पेंडिंग|रिजेक्टेड|पेड|लेट|नॉट|रिसीव्ड|टेल|मी|अबाउट|अप्लाई|कंपनसेशन|डिले|बैंक)(?:\s|$|[.,?!।])/g;

const PURE_HINDI_GRAMMAR_REGEX =
  /(?:^|\s)(मेरा|मेरी|मेरे|पैसा|पैसे|नहीं|आया|आई|कब|कैसे|कहाँ|कहां|क्या|बताइए|बताओ|दीदी|शिकायत|खाता|खाते|गाँव|गांव|बोल|बोलिए|सुन|सुनिए|ठीक|अच्छा|मज़दूरी|मजदूरी|हाज़िरी|हाजिरी|देरी|मुआवज़ा|मुआवजा|लेकर|जाना|जाऊँ|चाहिए|मिलेगा|मिलेगी|करना|करनी|करूँ|करूं|हूँ|हूं|है|हैं|था|थी|को|की|के|से|में|पर|और|तो|भी|जी|हाँ|हां)(?:\s|$|[.,?!।])/g;

export function detectLanguageFromText(
  text: string,
  currentLang: SupportedLanguage,
  sttDetectedLang?: SupportedLanguage
): { detected: SupportedLanguage; explicitSwitch?: SupportedLanguage } {
  const trimmed = text.trim();

  // 1. Explicit language name request
  if (/\bmarathi\b/i.test(trimmed) || /मराठी/.test(trimmed)) {
    return { detected: 'mr-IN', explicitSwitch: 'mr-IN' };
  }
  if (/\bbengali\b|\bbangla\b/i.test(trimmed) || /বাংলা/.test(trimmed)) {
    return { detected: 'bn-IN', explicitSwitch: 'bn-IN' };
  }
  if (/\btelugu\b/i.test(trimmed) || /తెలుగు/.test(trimmed)) {
    return { detected: 'te-IN', explicitSwitch: 'te-IN' };
  }
  if (/\btamil\b/i.test(trimmed) || /தமிழ்/.test(trimmed)) {
    return { detected: 'ta-IN', explicitSwitch: 'ta-IN' };
  }
  if ((/\benglish\b/i.test(trimmed) || /अंग्रेज़ी|अंग्रेजी|इंग्लिश/.test(trimmed)) && currentLang !== 'en-IN') {
    return { detected: 'en-IN', explicitSwitch: 'en-IN' };
  }
  if ((/\bhindi\b/i.test(trimmed) || /हिन्दी|हिंदी/.test(trimmed)) && currentLang !== 'hi-IN') {
    return { detected: 'hi-IN', explicitSwitch: 'hi-IN' };
  }

  // 2. Full Unicode script detection (Bengali, Telugu, Tamil)
  if (/[\u0980-\u09FF]/.test(trimmed)) {
    return currentLang !== 'bn-IN'
      ? { detected: 'bn-IN', explicitSwitch: 'bn-IN' }
      : { detected: 'bn-IN' };
  }
  if (/[\u0C00-\u0C7F]/.test(trimmed)) {
    return currentLang !== 'te-IN'
      ? { detected: 'te-IN', explicitSwitch: 'te-IN' }
      : { detected: 'te-IN' };
  }
  if (/[\u0B80-\u0BFF]/.test(trimmed)) {
    return currentLang !== 'ta-IN'
      ? { detected: 'ta-IN', explicitSwitch: 'ta-IN' }
      : { detected: 'ta-IN' };
  }

  // 3. Distinctive Marathi phrases (vs Devanagari Hindi)
  const mrRule = LANGUAGE_TRIGGERS.find((t) => t.lang === 'mr-IN')!;
  if (mrRule.patterns.some((rx) => rx.test(trimmed))) {
    return currentLang !== 'mr-IN'
      ? { detected: 'mr-IN', explicitSwitch: 'mr-IN' }
      : { detected: 'mr-IN' };
  }

  // 4. Devanagari text: detect Devanagari-transliterated English from Web Speech hi-IN STT first, else Hindi
  if (/[\u0900-\u097F]/.test(trimmed)) {
    const devEngHits = trimmed.match(DEVANAGARI_ENGLISH_CUE_REGEX) ?? [];
    const pureHindiHits = trimmed.match(PURE_HINDI_GRAMMAR_REGEX) ?? [];
    if (
      (devEngHits.length >= 2 && pureHindiHits.length === 0) ||
      (devEngHits.length >= 3 && devEngHits.length > pureHindiHits.length)
    ) {
      return { detected: 'en-IN' };
    }
  }
  if (currentLang !== 'mr-IN' && /[\u0900-\u097F]/.test(trimmed)) {
    return { detected: 'hi-IN' };
  }
  if (currentLang === 'mr-IN' && /(?:^|\s)(हाँ|हां|नहीं|कैसे|कहाँ|बताइए|पैसा|दीदी)(?:\s|$|[.,?!।])/.test(trimmed)) {
    return { detected: 'hi-IN' };
  }

  // 5. Pure English detection (auto-mirrors to en-IN without hijacking Hinglish -> hi-IN)
  const hasIndicScript = /[\u0900-\u0D7F]/.test(trimmed);
  if (!hasIndicScript && !HINGLISH_OR_REGIONAL_LATIN_REGEX.test(trimmed)) {
    const englishHits = trimmed.match(ENGLISH_CUE_WORDS_REGEX) ?? [];
    if (
      englishHits.length >= 2 ||
      (currentLang === 'en-IN' && /^(yes|no|yeah|nope|hello|thanks?|thank\s+you|repeat|slower)$/i.test(trimmed))
    ) {
      return { detected: 'en-IN' };
    }
  }

  // 6. Honor Sarvam auto-detected language when text cues didn't contradict it
  if (
    sttDetectedLang &&
    (sttDetectedLang === 'hi-IN' ||
      sttDetectedLang === 'en-IN' ||
      sttDetectedLang === 'mr-IN' ||
      sttDetectedLang === 'bn-IN' ||
      sttDetectedLang === 'te-IN' ||
      sttDetectedLang === 'ta-IN')
  ) {
    return { detected: sttDetectedLang };
  }

  return { detected: currentLang };
}

interface IntentRule {
  intent: IntentType;
  patterns: RegExp[];
  baseConfidence: number;
}

const INTENT_RULES: IntentRule[] = [
  {
    intent: 'slower',
    patterns: [
      /धीरे/,
      /स्लो/,
      /dheere/i,
      /dhire/i,
      /slow/i,
      /हळू/,
      /halu/i,
      /ধীরে/,
      /నెమ్మది/,
      /மெதுவாக/,
    ],
    baseConfidence: 0.94,
  },
  {
    intent: 'repeat',
    patterns: [
      /फिर\s*से/,
      /दोबारा/,
      /रिपीट/,
      /phir\s*se/i,
      /fir\s*se/i,
      /dobara/i,
      /repeat/i,
      /again/i,
      /पुन्हा/,
      /আবার/,
      /మళ్ళీ/,
      /மீண்டும்/,
    ],
    baseConfidence: 0.93,
  },
  {
    intent: 'volunteer',
    patterns: [
      /दीदी/,
      /ताई/,
      /स्वयंसेवक/,
      /volunteer/i,
      /didi/i,
      /saathi/i,
      /madad/i,
      /मदद/,
      /इंसान/,
      /बात\s*कर/,
      /agent/i,
      /human/i,
      /অভিযোগ.*দিদি/,
    ],
    baseConfidence: 0.9,
  },
  {
    intent: 'complaint',
    patterns: [
      /शिकायत/,
      /दर्ज/,
      /कंप्लेंट|कम्प्लेंट/,
      /shikayat/i,
      /complaint/i,
      /case/i,
      /तक्रार/,
      /অভিযোগ/,
      /ఫిర్యాదు/,
      /புகார்/,
      /report/i,
    ],
    baseConfidence: 0.92,
  },
  {
    intent: 'goodbye',
    patterns: [
      /धन्यवाद/,
      /शुक्रिया/,
      /बस\s*इतना/,
      /रखती\s*हूँ/,
      /रखता\s*हूँ/,
      /\bbye\b/i,
      /\bthanks?\b/i,
      /thank\s*you/i,
      /कॉल\s*काट/,
      /बंद\s*कर/,
      /ধন্যবাদ/,
      /ధన్యవాదాలు/,
      /நன்றி/,
    ],
    baseConfidence: 0.91,
  },
  {
    intent: 'confirm_yes',
    patterns: [
      /(?:^|\s)हाँ(?:\s|$|[.,?!।])/,
      /(?:^|\s)हां(?:\s|$|[.,?!।])/,
      /जी\s*हाँ/,
      /\bhaan\b/i,
      /\bhan\b/i,
      /\bha\b/i,
      /\bji\b/i,
      /\byes\b/i,
      /\byeah\b/i,
      /\bsahi\s*hai\b/i,
      /सही\s*है/,
      /(?:^|\s)हो(?:\s|$|[.,?!।])/,
      /होय/,
      /बरोबर/,
      /হ্যাঁ/,
      /అవును/,
      /ஆம்/,
      /कर\s*दो/,
      /कर\s*दें/,
      /कर\s*दीजिए/,
      /बिल्कुल/,
      /तैयार\s*है/,
      /तैयार\s*हूँ/,
      /तैयार\s*हूं/,
      /ठीक\s*है/,
      /ठीक\s*कर/,
      /पक्का\s*कर/,
      /तयार\s*आहे/,
      /\btheek\s*hai\b/i,
      /\bthik\s*hai\b/i,
      /\bready\b/i,
      /\bokay\b/i,
      /\bok\b/i,
      /\bkar\s*do\b/i,
      /\bkar\s*dijiye\b/i,
      /\bdo\s+my\s+job\b/i,
      /\bdo\s+it\b/i,
      /\bgo\s+ahead\b/i,
      /\bplease\s+do\b/i,
      /\bproceed\b/i,
      /\bsure\b/i,
      /\bapprove\b/i,
      /\bsolve\b/i,
      /\bfix\s*it\b/i,
      /\bconfirm\b/i,
      /(?:^|\s)(यस|येस|ओके|फिक्स|सॉल्व|कन्फर्म)(?:\s|$|[.,?!।])/,
    ],
    baseConfidence: 0.95,
  },
  {
    intent: 'confirm_no',
    patterns: [
      /(?:^|\s)नहीं(?:\s|$|[.,?!।])/,
      /(?:^|\s)ना(?:\s|$|[.,?!।])/,
      /(?:^|\s)(नो|नॉप)(?:\s|$|[.,?!।])/,
      /\bnahi\b/i,
      /\bnahin\b/i,
      /\bno\b/i,
      /\bnope\b/i,
      /गलत/,
      /नको/,
      /नाही/,
      /না/,
      /కాదు/,
      /இல்லை/,
      /कुछ\s*नहीं/,
      /kuch\s*nahi/i,
    ],
    baseConfidence: 0.94,
  },
  {
    intent: 'wage_status',
    patterns: [
      /पैसा/,
      /पैसे/,
      /मज़दूरी/,
      /मजदूरी/,
      /भुगतान/,
      /खाता/,
      /बैंक/,
      /हाज़िरी/,
      /काम\s*का/,
      /पेमेंट|वेज|वेजेज|मनी|सैलरी|स्टेटस|पेंडिंग|रिजेक्टेड/,
      /paisa/i,
      /paise/i,
      /mazdoori/i,
      /majduri/i,
      /majuri/i,
      /bhugtan/i,
      /bank\s*mein/i,
      /payment/i,
      /pending/i,
      /wage/i,
      /money/i,
      /salary/i,
      /kab\s*mileg/i,
      /nahi\s*aay/i,
      /nahi\s*aail/i,
      /hamar\s*paisa/i,
      /मजुरी/,
      /पगार/,
      /টাকা/,
      /মজুরি/,
      /కూలీ/,
      /డబ్బు/,
      /கூலி/,
      /பணம்/,
    ],
    baseConfidence: 0.91,
  },
];

export interface AnalyzeOptions {
  currentLanguage: SupportedLanguage;
  providerConfidence?: number;
  noisyLine: boolean;
  expectingDigits?: boolean;
  latencyMs?: number;
  sttDetectedLang?: SupportedLanguage;
}

/**
 * Rule-based multilingual & Hinglish code-mixed NLU.
 * Deterministic, fast (<5ms), zero external LLM dependency.
 */
export function analyzeUtterance(rawTranscript: string, options: AnalyzeOptions): NluResult {
  const start = performance.now();
  const normalized = rawTranscript.trim();
  const langCheck = detectLanguageFromText(
    normalized,
    options.currentLanguage,
    options.sttDetectedLang
  );
  const extractedDigits = extractDigitsFromSpeech(normalized);

  // Explicit language switch takes immediate priority
  if (langCheck.explicitSwitch && langCheck.explicitSwitch !== options.currentLanguage) {
    return {
      rawTranscript,
      normalizedTranscript: normalized,
      intent: 'switch_language',
      confidence: options.noisyLine ? 0.88 : 0.96,
      detectedLanguage: langCheck.explicitSwitch,
      requestedLanguage: langCheck.explicitSwitch,
      matchedPhrase: normalized,
      noisyDegraded: false,
      latencyMs: Math.max(1, Math.round(options.latencyMs ?? performance.now() - start)),
    };
  }

  // Digits recognition when verifying unknown caller's job card
  if (options.expectingDigits && extractedDigits.length >= 4) {
    const rawConf = options.providerConfidence ?? 0.93;
    const isDegradedNoisy =
      options.noisyLine &&
      (options.providerConfidence === undefined || options.providerConfidence < 0.6);
    const confidence = isDegradedNoisy ? Math.min(rawConf, 0.52) : rawConf;
    return {
      rawTranscript,
      normalizedTranscript: normalized,
      intent: 'digits_input',
      confidence,
      detectedLanguage: langCheck.detected,
      extractedDigits: extractedDigits.slice(-4),
      matchedPhrase: extractedDigits.slice(-4),
      noisyDegraded: isDegradedNoisy,
      latencyMs: Math.max(1, Math.round(options.latencyMs ?? performance.now() - start)),
    };
  }

  // Note: "मेरा पैसा नहीं आया" contains "नहीं" — check wage_status BEFORE confirm_no when wage keywords exist!
  const wageRule = INTENT_RULES.find((r) => r.intent === 'wage_status')!;
  const hasWageKeyword = wageRule.patterns.some((rx) => rx.test(normalized));

  let matchedIntent: IntentType = 'unknown';
  let matchedPhrase: string | undefined;
  let baseConf = 0.42;

  for (const rule of INTENT_RULES) {
    if (rule.intent === 'confirm_no' && hasWageKeyword) {
      continue;
    }
    const hit = rule.patterns.find((rx) => rx.test(normalized));
    if (hit) {
      matchedIntent = rule.intent;
      matchedPhrase = normalized.match(hit)?.[0] ?? normalized;
      baseConf = rule.baseConfidence;
      break;
    }
  }

  // Fallback check for pure 4-digit input anytime
  if (matchedIntent === 'unknown' && extractedDigits.length >= 4) {
    matchedIntent = 'digits_input';
    matchedPhrase = extractedDigits.slice(-4);
    baseConf = 0.89;
  }

  // If matchedIntent is 'unknown' but Sarvam STT transcribed clearly (providerConfidence >= 0.6),
  // NEVER crush valid speech down to baseConf = 0.42! Preserve providerConfidence so Gemini handles it!
  const combinedConf =
    matchedIntent === 'unknown' &&
    options.providerConfidence !== undefined &&
    options.providerConfidence >= 0.6
      ? options.providerConfidence
      : options.providerConfidence !== undefined
        ? Math.min(baseConf, options.providerConfidence)
        : baseConf;

  // When noisyLine is active, ONLY degrade confidence if providerConfidence is absent
  // (e.g. simulated no-mic noisy test) or genuinely < 0.6 — never discard clean live Sarvam STT!
  const shouldDegrade =
    options.noisyLine &&
    (options.providerConfidence === undefined || options.providerConfidence < 0.6) &&
    matchedIntent !== 'slower' &&
    matchedIntent !== 'repeat';

  const finalConfidence = shouldDegrade
    ? Number((0.41 + ((normalized.length % 13) * 0.01)).toFixed(2))
    : Number(combinedConf.toFixed(2));

  return {
    rawTranscript,
    normalizedTranscript: normalized,
    intent: matchedIntent,
    confidence: finalConfidence,
    detectedLanguage: langCheck.detected,
    extractedDigits: extractedDigits || undefined,
    matchedPhrase,
    noisyDegraded: shouldDegrade,
    latencyMs: Math.max(1, Math.round(options.latencyMs ?? performance.now() - start)),
    nluSource: 'local-rules',
  };
}

const OPEN_QUESTION_REGEX =
  /कागज़|कागज|कागजात|दस्तावेज़|दस्तावेज|डॉक्यूमेंट|डॉक्यूमेंट्स|पेपर|पासबुक|आधार|कैरी|टुमॉरो|वेकेंसी|वेकेंसीज|कॉन्ट्रैक्ट|कॉन्ट्रैक्टर|कॉन्ट्रैक्टर्स|कांट्रेक्टर|कांट्रैक्टर|सुपरवाइजर|सुपरवाइज़र|वर्कसाइट|प्रोजेक्ट|अवेलेबल|लॉस्ट|मिसिंग|कंपनसेशन|अप्लाई|क्वेश्चन|जॉब\s*कार्ड\s*(खो|गुम|नया|कैसे|बदल|नाम|बनवा|ले|साथ)|ठेकेदार|मेट|रोज़गार\s*सेवक|रोजगार\s*सेवक|मुआवज़ा|मुआवजा|कितने\s*दिन|कितना\s*दिन|कितने\s*बजे|कब\s*तक|कैसे\s*मिलेगा|क्या\s*ले\s*जाना|क्या\s*लेकर|क्या\s*ले\s*जाऊ|किस\s*काम|कौन\s*सा\s*काम|क्या\s*करूँ|क्या\s*करूं|कैसे\s*ठीक|समाधान|उपाय|एक\s*और\s*(समस्या|सवाल|प्रॉब्लम|दिक्कत|बात)|दूसरा\s*सवाल|दूसरी\s*समस्या|बैंक\s*(जा|जाना|जाने|वाले|ब्रांच|शाखा|खाता\s*बदल)|ऑफिस|ब्लॉक|प्रधान|सरपंच|शिकायत\s*कैसे|फायदे|लाभ|नियम|अधिकार|फीस|पैसे\s*माँग|रिश्वत|घूस|नया\s*काम|नया\s*प्रोजेक्ट|आगे\s*काम|अगला\s*काम|काम\s*कहाँ\s*मिलेगा|खाली\s*काम|भर्ती|काम\s*चाहिए|बेरोज़गारी|भत्ता|खो\s*गया|गुम\s*हो|स्पेलिंग|नाम\s*गलत|documents?|document|papers?|carry|bring|take\s+with|passbook|aadhaar|aadhar|lost\s+job\s*card|new\s+job\s*card|job\s*card\s*(?:lost|missing|apply|name|carry|bring|needed)|contractor|supervisor|mate|worksite|compensation|how\s+many\s+days|what\s+should\s+i|what\s+do\s+i|how\s+do\s+i|how\s+long|how\s+much\s+time|help\s+me|solution|fix|why\s+is|why\s+was|what\s+can\s+i\s+do|benefits?|rules?|entitlement|bank\s+branch|travel(?:ing|ling)?\s+to\s+(?:the\s+)?bank|going\s+to\s+(?:the\s+)?bank|visit(?:ing)?\s+(?:the\s+)?bank|block\s+office|panchayat|one\s+more\s+(?:problem|question|issue|thing)|another\s+(?:problem|question|issue)|fees?|bribe|free|timings?|hours?|new\s+work|apply\s+for\s+work|unemployment\s+allowance|lost|missing\s+card|change\s+account|spelling|mismatch|vacanc(?:y|ies)|open\s+(?:work|job|position|slot)|next\s+(?:work|project|contract)|contract|after\s+this|completed|where\s+can\s+i\s+work|work\s+available|कागदपत्र|कोणती|न्यावी|लागतील|কাজ|ব্যাংক|কাগজ|কাগজপত্র|পাসবুক|আধার|ক্ষতিপূরণ/i;

const EXPLICIT_COMPLAINT_ACTION_REGEX =
  /शिकायत\s*(दर्ज|लिख|कर)|तक्रार\s*नोंद|file\s+(?:a\s+)?complaint|register\s+(?:a\s+)?complaint|lodge\s+(?:a\s+)?complaint|log\s+(?:a\s+)?case/i;

/**
 * Unified multi-question conversational router:
 * Routes ANY 2nd/3rd/4th follow-up question or open-ended rural problem straight to Didi's AI brain
 * without trapping verified callers inside the single-question state machine.
 */
export function shouldRouteToConversationalAI(
  transcript: string,
  state: Pick<CallMachineState, 'phase' | 'identityVerified' | 'noisyLine' | 'callMode'>,
  localIntent: IntentType,
  resolvedConfidence?: number
): boolean {
  const cleaned = transcript.trim();
  if (!cleaned) return false;
  if (state.noisyLine && (resolvedConfidence === undefined || resolvedConfidence < 0.6)) {
    return false;
  }

  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const hasQuestionCue =
    /[?？]/.test(cleaned) ||
    /क्या|क्यों|कैसे|कहाँ|कहां|कौन|कितने|कितना|कब|\b(what|why|how|where|who|when|which|should|can|do\s+i|need\s+to|is\s+there)\b/i.test(
      cleaned
    );

  if (state.phase === 'FOLLOWUP_RESOLUTION') {
    if ((localIntent === 'confirm_yes' || localIntent === 'confirm_no') && !hasQuestionCue) {
      return false;
    }
    if (localIntent === 'goodbye' || localIntent === 'repeat' || localIntent === 'slower') {
      return false;
    }
    return true;
  }

  // If the speaker switched language mid-sentence WHILE asking a real open question (e.g. Bengali/Marathi bank docs query),
  // route to conversational AI in that new language instead of stopping on a bare language-switch greeting!
  if (OPEN_QUESTION_REGEX.test(cleaned)) {
    if (state.phase === 'OFFER_COMPLAINT' && EXPLICIT_COMPLAINT_ACTION_REGEX.test(cleaned)) {
      return false;
    }
    return true;
  }

  if (
    localIntent === 'repeat' ||
    localIntent === 'slower' ||
    localIntent === 'switch_language' ||
    localIntent === 'goodbye'
  ) {
    return false;
  }

  if (state.phase === 'ASK_JOB_CARD_DIGITS' || state.phase === 'CONFIRM_JOB_CARD_DIGITS') {
    return false;
  }

  if (state.identityVerified) {
    if (
      (localIntent === 'confirm_yes' || localIntent === 'confirm_no') &&
      wordCount <= 4 &&
      !hasQuestionCue
    ) {
      return false;
    }
    if (
      (state.phase === 'OFFER_COMPLAINT' && localIntent === 'complaint' && !hasQuestionCue) ||
      EXPLICIT_COMPLAINT_ACTION_REGEX.test(cleaned)
    ) {
      return false;
    }
    if (localIntent === 'wage_status' && wordCount <= 5 && !hasQuestionCue) {
      return false;
    }
    return true;
  }

  if (state.phase === 'VERIFY_IDENTITY') {
    return false;
  }

  return localIntent === 'unknown' || (hasQuestionCue && wordCount >= 6 && localIntent !== 'wage_status');
}

/**
 * Deterministic rural-worker FAQ fallback so even if cloud LLM times out or in Zero-Key Docker mode,
 * Didi still answers bank documents, worksite details, compensation, fees, job card, and new work questions!
 */
export function answerWorkerQuestionLocally(
  transcript: string,
  lang: SupportedLanguage,
  card: MockJobCard | null,
  verified: boolean
): string | null {
  const text = transcript.trim();
  if (!text) return null;
  const isMr = lang === 'mr-IN';
  const isEn = lang === 'en-IN';
  const isBn = lang === 'bn-IN';
  const branch =
    card?.bankBranchName ??
    (isEn
      ? 'your local Gramin Bank branch'
      : isMr
        ? 'तुमच्या ग्रामीण बँक शाखेत'
        : isBn
          ? 'আপনার নিকটস্থ গ্রামীণ ব্যাংক শাখায়'
          : 'अपनी ग्रामीण बैंक शाखा');

  if (
    /कागज़|कागज|कागजात|दस्तावेज़|दस्तावेज|डॉक्यूमेंट|डॉक्यूमेंट्स|पेपर|पासबुक|आधार|कैरी|टुमॉरो|कागदपत्र|न्यावी|documents?|carry|bring|passbook|travel(?:ing|ling)?\s+to\s+(?:the\s+)?bank|going\s+to\s+(?:the\s+)?bank|কাগজ|পাসবুক|আধার/i.test(
      text
    )
  ) {
    if (isEn) {
      return `Please carry your Bank Passbook, MGNREGA Job Card, and Aadhaar card (plus 2 photos for KYC update) to ${branch}. Ask the BC Sakhi or clerk to verify your name and bank seeding — do you have any other question?`;
    }
    if (isBn) {
      return `ব্যাংকে যাওয়ার সময় আপনার ব্যাংক পাসবুক, জব কার্ড এবং আধার কার্ড অবশ্যই সাথে নিয়ে যান। ${branch}-এ বিসি সখী বা ব্যাংক কর্মচারীর সাথে নাম ও অ্যাকাউন্ট মিলিয়ে নিন — আর কিছু জানতে চান?`;
    }
    return isMr
      ? `बँकेत जाताना तुमचे बँक पासबुक, नरेगा जॉब कार्ड आणि आधार कार्ड नक्की सोबत ठेवा. ${branch} येथील बीसी सखी किंवा बँक कर्मचाऱ्यांना नाव व खाते मिलान तपासायला सांगा — आणखी काही प्रश्न आहे का?`
      : `बैंक जाते समय अपना बैंक पासबुक, मज़दूरी जॉब कार्ड और आधार कार्ड ज़रूर साथ ले जाइए। ${branch} में बीसी सखी या बैंक कर्मचारी से नाम और खाते का मिलान करवा लीजिए — क्या कोई और सवाल है?`;
  }

  if (
    /ठेकेदार|मेट|रोज़गार\s*सेवक|रोजगार\s*सेवक|किस\s*काम|कौन\s*सा\s*काम|कॉन्ट्रैक्टर|कॉन्ट्रैक्टर्स|कांट्रेक्टर|कांट्रैक्टर|सुपरवाइजर|सुपरवाइज़र|वर्कसाइट|प्रोजेक्ट|contractor|supervisor|mate|worksite|project\s+name/i.test(
      text
    )
  ) {
    const alsoDays = /कितने\s*दिन|125|नया\s*काम|vacancy|remaining\s*days|how\s+many\s+days/i.test(text);
    if (verified && card) {
      const left = Math.max(0, card.fyDaysEntitlement - card.fyDaysUsed);
      if (isEn) {
        return `Your project is ${card.workProjectName} (${card.workCode}), supervised by ${card.worksiteSupervisor} and GRS ${card.gramRozgarSevak}, at ₹${card.dailyWageRate}/day.${alsoDays ? ` You still have ${left} workdays remaining out of ${card.fyDaysEntitlement}.` : ''} Anything else I can check for you?`;
      }
      return isMr
        ? `तुमच्या कामाचे नाव ${card.workProjectName} असून कामाचे मेट ${card.worksiteSupervisor} आणि ग्राम रोजगार सेवक ${card.gramRozgarSevak} आहेत.${alsoDays ? ` तुमचे अजून ${left} दिवस शिल्लक आहेत.` : ''} मजुरी दर ₹${card.dailyWageRate} प्रतिदिन आहे — आणखी काही विचारायचे आहे का?`
        : `आपके काम का नाम ${card.workProjectNameLocalized} है, इसके मेट ${card.worksiteSupervisor} और ग्राम रोज़गार सेवक ${card.gramRozgarSevak} जी हैं।${alsoDays ? ` इस साल आपके अभी ${left} दिन के काम का हक़ बाकी है।` : ''} आपकी दैनिक मज़दूरी ${card.dailyWageRate} रुपये है — क्या कोई और सवाल है?`;
    }
    if (isEn) {
      return 'Private contractors are not permitted on these public works; your Gram Panchayat Worksite Mate and Gram Rozgar Sevak manage attendance and worksites. Anything else I can help with?';
    }
    return isMr
      ? 'नरेगा कामावर खाजगी ठेकेदाराला परवानगी नसते; गावातील मेट आणि ग्राम रोजगार सेवक हजेरी व कामाची जबाबदारी पाहतात. आणखी काही विचारायचे आहे का?'
      : 'इस योजना में निजी ठेकेदार की अनुमति नहीं होती; आपके गाँव के कार्यस्थल मेट और ग्राम रोज़गार सेवक हाज़िरी और काम देखते हैं। क्या कोई और सवाल है?';
  }

  if (
    /कितने\s*दिन|125|नया\s*काम|नया\s*प्रोजेक्ट|आगे\s*काम|अगला\s*काम|काम\s*कहाँ\s*मिलेगा|खाली\s*काम|भर्ती|काम\s*चाहिए|बेरोज़गारी|भत्ता|वेकेंसी|वेकेंसीज|कॉन्ट्रैक्ट|अवेलेबल|अप्लाई|how\s+many\s+days|new\s+work|apply\s+for\s+work|entitlement|unemployment|vacanc(?:y|ies)|open\s+(?:work|job|position|slot)|next\s+(?:work|project|contract)|contract|after\s+this|completed|where\s+can\s+i\s+work|work\s+available/i.test(
      text
    )
  ) {
    if (verified && card) {
      const left = Math.max(0, card.fyDaysEntitlement - card.fyDaysUsed);
      if (isEn) {
        return `Under VB-G RAM G, you still have ${left} workdays remaining out of ${card.fyDaysEntitlement} this year, with upcoming village road, pond, and plantation works at ${card.implementingAgency}. Apply to Gram Rozgar Sevak ${card.gramRozgarSevak} and take a dated receipt (if work isn't allotted in 15 days, unemployment allowance applies) — anything else?`;
      }
      if (isBn) {
        return `এই বছরে আপনার মোট ${card.fyDaysEntitlement} দিনের মধ্যে এখনো ${left} দিনের কাজ বাকি আছে। পরবর্তী গ্রামীণ রাস্তা ও পুকুরের কাজের জন্য ${card.gramRozgarSevak}-এর কাছে আবেদন করে তারিখসহ রসিদ নিন — আর কিছু জানতে চান?`;
      }
      return isMr
        ? `या वर्षात तुम्ही ${card.fyDaysUsed} दिवस काम केले आहे आणि अजून ${left} दिवसांच्या कामाचा हक्क शिल्लक आहे. नवीन कामासाठी ग्राम पंचायतीत अर्ज करून तारीख असलेली पावती घ्या — आणखी काही प्रश्न आहे का?`
        : `इस साल आपके ${card.fyDaysUsed} दिन पूरे हो चुके हैं और अभी ${left} दिन के काम का हक़ बाकी है। आगे गाँव के सड़क, तालाब और पौधरोपण कामों के लिए ${card.gramRozgarSevak} को अर्ज़ी देकर तारीख वाली रसीद ज़रूर लें — क्या कोई और सवाल है?`;
    }
    if (isEn) {
      return `Every rural household is entitled to 125 days of guaranteed work per year, including upcoming Gram Panchayat road, pond, and plantation projects. Submit a work request to your Gram Rozgar Sevak and collect a dated receipt — if work is not given within 15 days, you get unemployment allowance. Any other question?`;
    }
    if (isBn) {
      return `প্রতিটি পরিবার বছরে ১২৫ দিনের কাজের অধিকার পায়; গ্রাম পঞ্চায়েতের পরবর্তী কাজের জন্য রোজগার সেবকের কাছে আবেদন করে রসিদ নিন — ১৫ দিনে কাজ না পেলে বেকার ভাতা পাবেন। আর কিছু জানতে চান?`;
    }
    return isMr
      ? 'प्रत्येक कुटुंबाला वर्षातून १२५ दिवसांच्या कामाचा हक्क आहे; ग्राम पंचायतीत कामाची मागणी केल्यावर १५ दिवसांत काम न मिळाल्यास बेरोजगारी भत्ता मिळतो. आणखी काही प्रश्न आहे का?'
      : 'हर परिवार को साल में 125 दिन के काम का अधिकार है; ग्राम पंचायत में काम माँगने के 15 दिन में काम न मिले तो बेरोज़गारी भत्ता मिलता है। क्या कोई और सवाल है?';
  }

  if (/फीस|फ़ीस|रिश्वत|घूस|खर्च|पैसे\s*माँग|ब्राइब|फ्री|fees?|bribe|free|charge/i.test(text)) {
    if (isEn) {
      return 'This service, job cards, bank KYC updates, and grievance filing are 100% free — never pay a rupee or bribe to anyone. Report any demand immediately to Savitri Didi; anything else?';
    }
    return isMr
      ? 'ही सेवा पूर्णपणे मोफत आहे — बँक सुधारणा, जॉब कार्ड किंवा तक्रारीसाठी कोणालाही एक रुपयाही देऊ नका. कोणी पैसे मागितल्यास सावित्री ताईंना लगेच सांगा; आणखी काही प्रश्न आहे का?'
      : 'यह सेवा पूरी तरह मुफ़्त है — बैंक सुधार, जॉब कार्ड या शिकायत के लिए किसी को एक रुपया भी न दें। कोई पैसे माँगे तो तुरंत सावित्री दीदी या ब्लॉक ऑफिसर को बताइए; क्या कोई और सवाल है?';
  }

  if (/मुआवज़ा|मुआवजा|कंपनसेशन|डिले|compensation|delay|15\s*day|पंद्रह\s*दिन/i.test(text)) {
    if (isEn) {
      return 'You have a legal right to receive wages within 15 days of work completion, plus 0.05% per day delay compensation starting Day 16. Do you have any other question?';
    }
    return isMr
      ? 'काम पूर्ण झाल्यापासून १५ दिवसांत मजुरी मिळणे हा तुमचा हक्क आहे; १६व्या दिवसापासून रोज ०.०५ टक्के उशीर भरपाई मिळते. आणखी काही प्रश्न आहे का?'
      : 'काम पूरा होने के 15 दिन के अंदर मज़दूरी मिलना आपका अधिकार है; 16वें दिन से हर दिन 0.05 प्रतिशत देरी का मुआवज़ा मिलता है। क्या कोई और सवाल है?';
  }

  if (/खो\s*गया|गुम|लॉस्ट|lost|job\s*card|जॉब\s*कार्ड/i.test(text)) {
    if (isEn) {
      return 'If your job card is lost, submit Aadhaar and a photo to the Gram Rozgar Sevak or Gram Panchayat for a free duplicate card, issued within 15 days. Anything else?';
    }
    return isMr
      ? 'जॉब कार्ड हरवले असल्यास आधार कार्ड आणि फोटो घेऊन ग्राम रोजगार सेवकांकडे मोफत नवीन किंवा डुप्लिकेट कार्डासाठी अर्ज करा, १५ दिवसांत कार्ड मिळते. आणखी काही प्रश्न आहे का?'
      : 'अगर जॉब कार्ड खो गया है तो आधार कार्ड और फोटो लेकर ग्राम रोज़गार सेवक के पास मुफ़्त नया या डुप्लीकेट कार्ड बनवा सकते हैं, जो 15 दिन में मिल जाता है। क्या कोई और सवाल है?';
  }

  if (/खाता\s*बदल|अकाउंट\s*चेंज|टाइमिंग|टाइमिंग्स|account\s*change|timings?|कितने\s*बजे|hours?|how\s+long|कितने\s*दिन\s*में/i.test(text)) {
    if (isEn) {
      return 'Rural bank branches and BC Sakhi counters open 10 AM to 4 PM, and fixed payments credit within 48 to 72 hours after verification. Anything else I can help with?';
    }
    return isMr
      ? 'बँक आणि बीसी सखी केंद्र सकाळी १० ते दुपारी ४ पर्यंत सुरू असते; दुरुस्ती झाल्यानंतर ४८ ते ७२ तासांत पैसे थेट खात्यात जमा होतात. आणखी काही प्रश्न आहे का?'
      : 'बैंक और बीसी सखी केंद्र सुबह 10 से शाम 4 बजे तक खुलते हैं; सुधार दर्ज होने के 48 से 72 घंटे में पैसा सीधे खाते में आ जाता है। क्या कोई और सवाल है?';
  }

  return null;
}

/**
 * Detects if the caller explicitly asked to trigger Savitri Didi's follow-up resolution call
 * (e.g. "Savitri Devi call", "Savitri Didi call", "Didi ka call lagao", "next day callback").
 */
export function isVolunteerFollowupTrigger(transcript: string): boolean {
  const cleaned = transcript.trim();
  if (!cleaned) return false;
  return /savitri|savithri|savithi|सावित्री|didi\s*(ka\s*)?call|devi\s*(ka\s*)?call|दीदी\s*(का\s*)?कॉल|दीदी\s*बोल|ताई\s*कॉल|follow[\s-]*up\s*call|next\s*day\s*call|call\s*from\s*savitri|callback\s*from\s*didi/i.test(
    cleaned
  );
}

/**
 * Local zero-key fallback wake-phrase & caller classifier so hands-free launch
 * works smoothly both with Sarvam GenAI and in Zero-Key Docker mode.
 */
export function detectWakeActionLocal(transcript: string): UnderstandResult {
  const start = performance.now();
  const text = transcript.trim();
  const lower = text.toLowerCase();

  let callerId: UnderstandResult['callerId'] = null;
  if (/sunita|सुनीता/.test(lower)) callerId = 'sunita-devi';
  else if (/ramesh|रमेश/.test(lower)) callerId = 'ramesh-yadav';
  else if (/lakshmi|laxmi|लक्ष्मी/.test(lower)) callerId = 'lakshmi-bai';
  else if (/mohan|मोहन/.test(lower)) callerId = 'mohan-lal';
  else if (/kamla|कमला|4821/.test(lower)) callerId = 'kamla-devi';
  else if (/unknown|नया|अंजान/.test(lower)) callerId = 'unknown';

  const startPatterns = [
    /mazdoori|majduri|majdoori|majuri|majburi|madhuri|masuri|मज़दूरी|मजदूरी|मजुरी|मजबूरी|माधुरी/i,
    /saathi|sathi|साथी/i,
    /shuru|शुरू|शुरु|चालू|chalu|start|begin|open|launch/i,
    /missed\s*call|मिस्ड\s*कॉल|call\s*laga|कॉल\s*लगा|फोन\s*लगा|helpline/i,
    /mgnrega|nrega|मनरेगा|नरेगा/i,
    /mera\s*paisa|मेरा\s*पैसा|माझे\s*पैसे|wage\s*status|payment\s*status/i,
  ];

  const shouldStart = Boolean(callerId) || startPatterns.some((rx) => rx.test(text));
  const langCheck = detectLanguageFromText(text, 'hi-IN');

  return {
    action: shouldStart ? 'start_call' : 'ignore',
    callerId,
    intent: shouldStart ? 'wage_status' : 'unknown',
    requestedLanguage: langCheck.explicitSwitch ?? null,
    extractedDigits: null,
    confidence: shouldStart ? 0.91 : 0.35,
    provider: 'local-rules',
    latencyMs: Math.max(1, Math.round(performance.now() - start)),
  };
}
