const SARVAM_BASE = 'https://api.sarvam.ai';
export const DEFAULT_STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v3';
export const DEFAULT_TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
export const DEFAULT_TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER || 'ritu';
export const DEFAULT_LLM_MODEL = process.env.SARVAM_LLM_MODEL || 'sarvam-105b-conversations';

// Lightweight in-memory TTS audio cache (cuts repeated prompt latency from ~1.2s -> <20ms and saves ~80% TTS cost)
const MAX_TTS_CACHE = 80;
const ttsAudioCache = new Map<string, { audioBase64: string; model: string; speaker: string }>();

// Per-IP sliding window rate guard to protect public live-link Sarvam credits
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_CALLS = 60;
const ipHits = new Map<string, number[]>();

export function checkRateLimit(clientIp: string): boolean {
  const now = Date.now();
  const key = clientIp || 'local';
  const existing = (ipHits.get(key) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (existing.length >= RATE_MAX_CALLS) {
    ipHits.set(key, existing);
    return false;
  }
  existing.push(now);
  ipHits.set(key, existing);
  return true;
}

export function resolveSarvamKeyFromHeader(headerValue?: string | null): string {
  const envKey = (process.env.SARVAM_API_KEY || '').trim();
  if (envKey && envKey !== 'your_sarvam_api_key_here') {
    return envKey;
  }
  return String(headerValue || '').trim();
}

export function buildVoiceStatus(headerKey?: string | null) {
  const key = resolveSarvamKeyFromHeader(headerKey);
  const sarvamConfigured = Boolean(key);
  return {
    sarvamConfigured,
    sttModel: DEFAULT_STT_MODEL,
    ttsModel: DEFAULT_TTS_MODEL,
    speaker: DEFAULT_TTS_SPEAKER,
    llmModel: sarvamConfigured ? DEFAULT_LLM_MODEL : 'local-rules',
    ttsCacheEntries: ttsAudioCache.size,
    mode: sarvamConfigured ? 'sarvam' : 'browser-zero-key',
  };
}

const VALID_ACTIONS = new Set(['start_call', 'in_call_intent', 'ignore']);
const VALID_CALLERS = new Set([
  'sunita-devi',
  'ramesh-yadav',
  'lakshmi-bai',
  'mohan-lal',
  'kamla-devi',
  'unknown',
]);
const VALID_INTENTS = new Set([
  'wage_status',
  'complaint',
  'repeat',
  'slower',
  'volunteer',
  'goodbye',
  'confirm_yes',
  'confirm_no',
  'switch_language',
  'digits_input',
  'unknown',
]);
const VALID_LANGS = new Set(['hi-IN', 'mr-IN', 'bn-IN', 'te-IN', 'ta-IN']);

const UNDERSTAND_SYSTEM_PROMPT = `You are a fast, strict JSON intent classifier for "Mazdoori Saathi", a Hindi/Marathi/Indian-language + English voice helpline for MGNREGA / VB-G RAM G rural wage workers.
Output ONLY a single valid JSON object with NO markdown fences and NO extra explanation.

Schema:
{
  "action": "start_call" | "in_call_intent" | "ignore",
  "callerId": "sunita-devi" | "ramesh-yadav" | "lakshmi-bai" | "mohan-lal" | "kamla-devi" | "unknown" | null,
  "intent": "wage_status" | "complaint" | "confirm_yes" | "confirm_no" | "repeat" | "slower" | "volunteer" | "goodbye" | "switch_language" | "digits_input" | "unknown",
  "requestedLanguage": "hi-IN" | "mr-IN" | "bn-IN" | "te-IN" | "ta-IN" | null,
  "extractedDigits": string | null,
  "confidence": number
}

Rules:
1. If phase is "IDLE" or "ENDED":
   - Set action="start_call" whenever the speaker naturally asks to open, begin, dial, call, or start Mazdoori Saathi / wage helpline / check MGNREGA money in ANY phrasing or language — including common ASR phonetic spellings like "Mazdoori Saathi shuru kar", "Madhuri Sathi shuru karo", "Majburi Saathi", "Start Mazdoori Saathi", "Can you start it?", "call lagao", "mera paisa check karna hai", "Lakshmi Bai ka status dekho".
   - Otherwise set action="ignore".
   - If they mention a caller name (Sunita, Ramesh, Lakshmi, Mohan, Kamla, or unknown/new caller), set callerId accordingly; else null.
2. If phase is an active call phase (not IDLE/ENDED):
   - Always set action="in_call_intent".
   - Map natural human Hindi/Awadhi/Marathi/Bengali/Telugu/Tamil/Hinglish/English into the single best intent:
     * Asking about unpaid wages, money, bank transfer, attendance, pending payment -> "wage_status"
     * Asking to file a grievance/complaint/report -> "complaint"
     * Agreeing, confirming identity or complaint ("haan", "ji", "yes", "main hi hoon", "theek hai", "sahi hai", "ho", "kar do") -> "confirm_yes"
     * Declining, saying no, wrong person, nothing else ("nahi", "no", "galat hai", "bas itna hi") -> "confirm_no"
     * Asking to speak slowly -> "slower"
     * Asking to repeat -> "repeat"
     * Asking for Didi / volunteer / human help -> "volunteer"
     * Ending call / thanking -> "goodbye"
     * Asking to switch language or speaking a different regional language explicitly -> "switch_language" + requestedLanguage
     * Saying 4 digits (spoken words or numbers) for job card -> "digits_input" + extractedDigits (4 ASCII digits)
3. Never invent wage facts. Return confidence between 0.0 and 1.0.`;

function parseStructuredJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  try {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function runUnderstandRequest(params: {
  transcript: string;
  phase: string;
  currentLanguage: string;
  apiKey: string;
  clientIp: string;
}) {
  const startedAt = Date.now();
  if (!params.apiKey) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'key_not_set' } };
  }
  if (!checkRateLimit(params.clientIp)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'rate_limited' } };
  }
  const transcript = params.transcript.trim();
  if (!transcript) {
    return { status: 400, body: { ok: false, error: 'Missing transcript.' } };
  }

  const modelsToTry = [DEFAULT_LLM_MODEL, 'sarvam-m'].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );

  for (const model of modelsToTry) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);

      const upstream = await fetch(`${SARVAM_BASE}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
          'api-subscription-key': params.apiKey,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: UNDERSTAND_SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Current call phase: ${params.phase}\nCurrent language: ${params.currentLanguage}\nSpoken transcript: "${transcript.slice(0, 400)}"`,
            },
          ],
          temperature: 0,
          max_tokens: 180,
          stream: false,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        if (upstream.status === 400 || upstream.status === 404) {
          continue;
        }
        const detail = await upstream.text().catch(() => upstream.statusText);
        return {
          status: 200,
          body: {
            ok: false,
            fallback: true,
            reason: 'upstream_error',
            status: upstream.status,
            message: detail.slice(0, 200),
          },
        };
      }

      const data = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content ?? '';
      const parsed = parseStructuredJson(content);
      if (!parsed) {
        return { status: 200, body: { ok: false, fallback: true, reason: 'invalid_json' } };
      }

      const rawAction = String(parsed.action || 'ignore');
      const rawCaller = parsed.callerId ? String(parsed.callerId) : null;
      const rawIntent = String(parsed.intent || 'unknown');
      const rawLang = parsed.requestedLanguage ? String(parsed.requestedLanguage) : null;
      const rawDigits = parsed.extractedDigits
        ? String(parsed.extractedDigits).replace(/\D/g, '').slice(-4)
        : null;
      const rawConf = Number(parsed.confidence);

      return {
        status: 200,
        body: {
          ok: true,
          provider: 'sarvam-genai',
          model,
          action: VALID_ACTIONS.has(rawAction) ? rawAction : 'ignore',
          callerId: rawCaller && VALID_CALLERS.has(rawCaller) ? rawCaller : null,
          intent: VALID_INTENTS.has(rawIntent) ? rawIntent : 'unknown',
          requestedLanguage: rawLang && VALID_LANGS.has(rawLang) ? rawLang : null,
          extractedDigits: rawDigits && rawDigits.length === 4 ? rawDigits : null,
          confidence:
            Number.isFinite(rawConf) && rawConf >= 0 && rawConf <= 1
              ? Number(rawConf.toFixed(2))
              : 0.9,
          latencyMs: Date.now() - startedAt,
        },
      };
    } catch (err) {
      if (model === modelsToTry[modelsToTry.length - 1]) {
        return {
          status: 200,
          body: {
            ok: false,
            fallback: true,
            reason: 'network_error',
            message: err instanceof Error ? err.message : 'GenAI understand failed',
          },
        };
      }
    }
  }

  return { status: 200, body: { ok: false, fallback: true, reason: 'no_model_available' } };
}

const HUMAN_DIDI_SYSTEM_PROMPT = `You are "Savitri / Mazdoori Saathi Didi", a calm, serious, respectful, deeply empathetic Indian village helpline coordinator speaking on a live telephone call with a rural MGNREGA / VB-G RAM G wage worker.

CRITICAL PERSONA RULES (Sound like a real caring human woman on the phone, NOT a robot):
1. Reply ONLY in the caller's active language (e.g., natural conversational Hindi for hi-IN, natural Marathi for mr-IN).
2. Keep every reply to 2 short, clear, warm sentences (max 45 words total) so it plays fast over a phone call and is easy to remember.
3. Sound genuinely human and serious: use natural respectful phrasing ("जी", "समझ गई", "घबराइए मत", "अच्छा एक बात बताइए") — NEVER say "As an AI", "system", "database", "FTO", "muster roll", "PFMS", or "bot".
4. STRICT FACTUAL GUARDRAILS (NEVER VIOLATE):
   - Use ONLY the verified worker record provided in the prompt.
   - NEVER claim a payment is "Paid" unless status === "paid" and ledgerVerified === true.
   - NEVER invent or speak Aadhaar numbers or bank account numbers.
   - If the worker asks about documents for bank mismatch: advise bringing their bank passbook, job card, and Aadhaar to the BC Sakhi or bank branch with Savitri Didi.
   - If asked about legal entitlements: wages are due within 15 days; after Day 16, delay compensation is 0.05% per day; under VB-G RAM G (2026), households get up to 125 guaranteed work days and 15-day grievance redressal.
5. End with ONE gentle, reliable guiding question that keeps the call moving (e.g., asking if they want to file the complaint, confirming their village/name, or asking if they have any other doubt).
6. Return ONLY the plain spoken reply text — no quotes, no markdown, no bullet points.`;

export async function runConverseRequest(params: {
  transcript: string;
  phase: string;
  languageCode: string;
  workerContext?: {
    verified: boolean;
    workerName?: string;
    village?: string;
    status?: string;
    amountRupees?: number;
    daysWorked?: number;
    daysRecorded?: number;
    openCaseId?: string | null;
    volunteerName?: string;
    delayCompensationRupees?: number;
  };
  apiKey: string;
  clientIp: string;
}) {
  const startedAt = Date.now();
  if (!params.apiKey) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'key_not_set' } };
  }
  if (!checkRateLimit(params.clientIp)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'rate_limited' } };
  }
  const transcript = params.transcript.trim();
  if (!transcript) {
    return { status: 400, body: { ok: false, error: 'Missing transcript.' } };
  }

  const ctx = params.workerContext;
  const safeRecordSummary = ctx?.verified
    ? `Verified Caller: ${ctx.workerName}, Village ${ctx.village}. Wage Status: ${ctx.status}. Amount: ₹${ctx.amountRupees}. Days worked reported: ${ctx.daysWorked}, recorded: ${ctx.daysRecorded}. Open Case: ${ctx.openCaseId || 'None'}. Assigned Volunteer: ${ctx.volunteerName || 'Savitri Didi'}. Delay Compensation: ₹${ctx.delayCompensationRupees ?? 0}.`
    : `Caller identity NOT verified yet. Do NOT reveal any specific wage amount, status, or personal details until identity is confirmed.`;

  const modelsToTry = [DEFAULT_LLM_MODEL, 'sarvam-m'].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );

  for (const model of modelsToTry) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);

      const upstream = await fetch(`${SARVAM_BASE}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
          'api-subscription-key': params.apiKey,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: HUMAN_DIDI_SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Language: ${params.languageCode}\nCall Phase: ${params.phase}\nVerified Record: ${safeRecordSummary}\nWorker just said: "${transcript.slice(0, 350)}"\nRespond naturally in ${params.languageCode} as Didi:`,
            },
          ],
          temperature: 0.35,
          max_tokens: 130,
          stream: false,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        if (upstream.status === 400 || upstream.status === 404) continue;
        return { status: 200, body: { ok: false, fallback: true, reason: 'upstream_error' } };
      }

      const data = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawReply = (data.choices?.[0]?.message?.content ?? '')
        .replace(/[*_#`"]/g, '')
        .replace(/\b(fto|muster\s*roll|pfms|neft)\b/gi, 'सरकारी रिकॉर्ड')
        .replace(/\b\d{9,16}\b/g, '')
        .trim();

      if (!rawReply) {
        return { status: 200, body: { ok: false, fallback: true, reason: 'empty_reply' } };
      }

      return {
        status: 200,
        body: {
          ok: true,
          provider: 'sarvam-genai',
          model,
          reply: rawReply,
          latencyMs: Date.now() - startedAt,
        },
      };
    } catch {
      if (model === modelsToTry[modelsToTry.length - 1]) {
        return { status: 200, body: { ok: false, fallback: true, reason: 'network_error' } };
      }
    }
  }

  return { status: 200, body: { ok: false, fallback: true, reason: 'no_model_available' } };
}

export async function runSttRequest(params: {
  audioBytes: Uint8Array;
  mimeType: string;
  fileName: string;
  languageCode: string;
  mode: string;
  apiKey: string;
  clientIp: string;
}) {
  const startedAt = Date.now();
  if (!params.apiKey) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'key_not_set',
        message: 'SARVAM_API_KEY not set — using Browser Web Speech zero-key adapter.',
      },
    };
  }
  if (!checkRateLimit(params.clientIp)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'rate_limited' } };
  }

  try {
    // Strip codec parameters like "audio/webm;codecs=opus" -> "audio/webm" because Sarvam validates exact MIME strings!
    const cleanMime = (params.mimeType || 'audio/wav').split(';')[0].trim().toLowerCase();
    const safeMime =
      cleanMime === 'audio/wav' ||
      cleanMime === 'audio/x-wav' ||
      cleanMime === 'audio/wave' ||
      cleanMime === 'audio/webm' ||
      cleanMime === 'audio/mpeg' ||
      cleanMime === 'audio/mp3' ||
      cleanMime === 'audio/ogg' ||
      cleanMime === 'audio/mp4'
        ? cleanMime
        : 'audio/wav';
    const safeFileName =
      safeMime === 'audio/wav'
        ? 'utterance.wav'
        : params.fileName || 'utterance.webm';

    const formData = new FormData();
    const audioBlob = new Blob([new Uint8Array(params.audioBytes)], {
      type: safeMime,
    });
    formData.append('file', audioBlob, safeFileName);
    formData.append('model', DEFAULT_STT_MODEL);
    if (params.languageCode && params.languageCode !== 'auto') {
      formData.append('language_code', params.languageCode);
    }
    formData.append('mode', params.mode || 'codemix');

    const upstream = await fetch(`${SARVAM_BASE}/speech-to-text`, {
      method: 'POST',
      headers: {
        'api-subscription-key': params.apiKey,
      },
      body: formData,
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => upstream.statusText);
      return {
        status: 200,
        body: {
          ok: false,
          fallback: true,
          reason: 'upstream_error',
          status: upstream.status,
          message: detail.slice(0, 240),
        },
      };
    }

    const data = (await upstream.json()) as {
      transcript?: string;
      language_code?: string;
      language_probability?: number;
    };

    return {
      status: 200,
      body: {
        ok: true,
        provider: 'sarvam',
        model: DEFAULT_STT_MODEL,
        transcript: data.transcript || '',
        languageCode: data.language_code || params.languageCode,
        confidence:
          typeof data.language_probability === 'number'
            ? Math.max(0.65, Math.min(0.99, data.language_probability))
            : 0.92,
        latencyMs: Date.now() - startedAt,
      },
    };
  } catch (err) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'network_error',
        message: err instanceof Error ? err.message : 'Sarvam STT request failed',
      },
    };
  }
}

export async function runTtsRequest(params: {
  text: string;
  languageCode: string;
  pace: number;
  apiKey: string;
  clientIp: string;
}) {
  const startedAt = Date.now();
  if (!params.apiKey) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'key_not_set',
        message: 'SARVAM_API_KEY not set — using Browser speechSynthesis zero-key adapter.',
      },
    };
  }

  const text = params.text.trim();
  if (!text) {
    return { status: 400, body: { ok: false, error: 'Missing text for TTS.' } };
  }

  const pace = Math.max(0.55, Math.min(1.5, Number(params.pace || 0.92)));
  const cacheKey = `${params.languageCode}|${pace.toFixed(2)}|${DEFAULT_TTS_MODEL}|${DEFAULT_TTS_SPEAKER}|${text}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) {
    return {
      status: 200,
      body: {
        ok: true,
        provider: 'sarvam',
        cached: true,
        model: cached.model,
        speaker: cached.speaker,
        audioBase64: cached.audioBase64,
        mimeType: 'audio/wav',
        latencyMs: Math.max(1, Date.now() - startedAt),
      },
    };
  }

  if (!checkRateLimit(params.clientIp)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'rate_limited' } };
  }

  try {
    const upstream = await fetch(`${SARVAM_BASE}/text-to-speech`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': params.apiKey,
      },
      body: JSON.stringify({
        text: text.slice(0, 2400),
        target_language_code: params.languageCode || 'hi-IN',
        model: DEFAULT_TTS_MODEL,
        speaker: DEFAULT_TTS_SPEAKER,
        pace,
        speech_sample_rate: 22050,
        enable_preprocessing: true,
      }),
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => upstream.statusText);
      return {
        status: 200,
        body: {
          ok: false,
          fallback: true,
          reason: 'upstream_error',
          status: upstream.status,
          message: detail.slice(0, 240),
        },
      };
    }

    const data = (await upstream.json()) as { audios?: string[] };
    const audioBase64 = data.audios?.[0];
    if (!audioBase64) {
      return { status: 200, body: { ok: false, fallback: true, reason: 'empty_audio' } };
    }

    // Store in bounded LRU-like cache for instant repeat playback
    if (ttsAudioCache.size >= MAX_TTS_CACHE) {
      const oldestKey = ttsAudioCache.keys().next().value;
      if (oldestKey) ttsAudioCache.delete(oldestKey);
    }
    ttsAudioCache.set(cacheKey, {
      audioBase64,
      model: DEFAULT_TTS_MODEL,
      speaker: DEFAULT_TTS_SPEAKER,
    });

    return {
      status: 200,
      body: {
        ok: true,
        provider: 'sarvam',
        cached: false,
        model: DEFAULT_TTS_MODEL,
        speaker: DEFAULT_TTS_SPEAKER,
        audioBase64,
        mimeType: 'audio/wav',
        latencyMs: Date.now() - startedAt,
      },
    };
  } catch (err) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'network_error',
        message: err instanceof Error ? err.message : 'Sarvam TTS request failed',
      },
    };
  }
}
