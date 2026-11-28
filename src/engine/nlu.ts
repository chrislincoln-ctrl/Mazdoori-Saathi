import type {
  IntentType,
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
    ],
  },
  {
    lang: 'bn-IN',
    patterns: [/\bbengali\b/i, /\bbangla\b/i, /বাংলা/, /টাকা/, /মজুরি/, /হ্যাঁ/],
  },
  {
    lang: 'te-IN',
    patterns: [/\btelugu\b/i, /తెలుగు/, /కూలీ/, /డబ్బు/, /అవును/],
  },
  {
    lang: 'ta-IN',
    patterns: [/\btamil\b/i, /தமிழ்/, /கூலி/, /பணம்/, /ஆம்/],
  },
  {
    lang: 'hi-IN',
    patterns: [/\bhindi\b/i, /हिन्दी/, /हिंदी/],
  },
];

export function detectLanguageFromText(
  text: string,
  currentLang: SupportedLanguage
): { detected: SupportedLanguage; explicitSwitch?: SupportedLanguage } {
  const trimmed = text.trim();

  // Explicit language name request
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
  if ((/\bhindi\b/i.test(trimmed) || /हिन्दी|हिंदी/.test(trimmed)) && currentLang !== 'hi-IN') {
    return { detected: 'hi-IN', explicitSwitch: 'hi-IN' };
  }

  // Script & distinctive regional word detection
  for (const trigger of LANGUAGE_TRIGGERS) {
    if (trigger.lang === currentLang) continue;
    if (trigger.patterns.some((rx) => rx.test(trimmed))) {
      return { detected: trigger.lang, explicitSwitch: trigger.lang };
    }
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
      /\bsolve\b/i,
      /\bfix\s*it\b/i,
      /\bconfirm\b/i,
    ],
    baseConfidence: 0.95,
  },
  {
    intent: 'confirm_no',
    patterns: [
      /(?:^|\s)नहीं(?:\s|$|[.,?!।])/,
      /(?:^|\s)ना(?:\s|$|[.,?!।])/,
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
}

/**
 * Rule-based multilingual & Hinglish code-mixed NLU.
 * Deterministic, fast (<5ms), zero external LLM dependency.
 */
export function analyzeUtterance(rawTranscript: string, options: AnalyzeOptions): NluResult {
  const start = performance.now();
  const normalized = rawTranscript.trim();
  const langCheck = detectLanguageFromText(normalized, options.currentLanguage);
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
    const confidence = options.noisyLine ? Math.min(rawConf, 0.52) : rawConf;
    return {
      rawTranscript,
      normalizedTranscript: normalized,
      intent: 'digits_input',
      confidence,
      detectedLanguage: langCheck.detected,
      extractedDigits: extractedDigits.slice(-4),
      matchedPhrase: extractedDigits.slice(-4),
      noisyDegraded: options.noisyLine,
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

  const combinedConf =
    options.providerConfidence !== undefined
      ? Math.min(baseConf, options.providerConfidence)
      : baseConf;

  // Noisy line demo simulation intentionally degrades voice confidence below 0.6
  // (except explicit slow/repeat rescue commands or keypad DTMF which bypasses NLU).
  const shouldDegrade =
    options.noisyLine &&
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
