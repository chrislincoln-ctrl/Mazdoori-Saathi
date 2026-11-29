const SARVAM_BASE = 'https://api.sarvam.ai';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_BETA_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
export const DEFAULT_STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v3';
export const DEFAULT_TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
export const DEFAULT_TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER || 'ritu';
export const DEFAULT_LLM_MODEL = process.env.SARVAM_LLM_MODEL || 'sarvam-105b-conversations';
export const DEFAULT_GEMINI_MODEL = process.env.GEMINI_LLM_MODEL || 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-lite-tts';

const GEMINI_TTS_COOLDOWN_MS = 15 * 60 * 1000;
const geminiTtsCooldowns = new Map<string, number>();

function isGeminiTtsOnCooldown(model: string): boolean {
  const until = geminiTtsCooldowns.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    geminiTtsCooldowns.delete(model);
    return false;
  }
  return true;
}

function markGeminiTtsCooldown(model: string): void {
  geminiTtsCooldowns.set(model, Date.now() + GEMINI_TTS_COOLDOWN_MS);
}

const SARVAM_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const sarvamExhaustedKeys = new Map<string, number>();

function sarvamQuotaKeyId(apiKey: string): string {
  return apiKey.slice(-6) || 'default';
}

function isSarvamQuotaExhausted(apiKey: string): boolean {
  if (!apiKey) return false;
  const id = sarvamQuotaKeyId(apiKey);
  const until = sarvamExhaustedKeys.get(id);
  if (!until) return false;
  if (Date.now() >= until) {
    sarvamExhaustedKeys.delete(id);
    return false;
  }
  return true;
}

function markSarvamQuotaExhausted(apiKey: string): void {
  if (!apiKey) return;
  sarvamExhaustedKeys.set(sarvamQuotaKeyId(apiKey), Date.now() + SARVAM_QUOTA_COOLDOWN_MS);
}

function isQuotaStatusOrMessage(status: number, detail: string): boolean {
  return (
    status === 402 ||
    /insufficient_quota|no credits available|out of credits/i.test(detail)
  );
}

export function resolveGeminiKey(): string {
  const k = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '').trim();
  if (k && k !== 'your_gemini_api_key_here') return k;
  return '';
}

function resolveThinkingLevelForModel(model: string, preferFast: boolean): 'minimal' | 'low' {
  const supportsMinimal =
    model.includes('3.6-flash') ||
    model.includes('3.5-flash-lite') ||
    model.includes('3.1-flash-lite') ||
    model.includes('3-flash-preview');
  if (preferFast && supportsMinimal) return 'minimal';
  return 'low';
}

async function callGeminiText(
  systemPrompt: string,
  userPrompt: string,
  opts: { preferFast?: boolean; models?: string[]; timeoutMs: number }
): Promise<{ text: string; model: string } | null> {
  const apiKey = resolveGeminiKey();
  if (!apiKey) return null;

  const baseOrder = opts.models ?? [
    DEFAULT_GEMINI_MODEL,
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-4-hydrogen',
  ];
  const modelsToTry = baseOrder.filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i);

  for (const model of modelsToTry) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), opts.timeoutMs);
    try {
      const res = await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model,
          system_instruction: systemPrompt,
          input: userPrompt,
          store: false,
          generation_config: {
            thinking_level: resolveThinkingLevelForModel(model, opts.preferFast ?? true),
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        // Resiliently fall through to the next Gemini model on ANY 4xx/5xx (400, 403, 404, 429 rate-limit, 503 high-demand)
        continue;
      }
      const data = (await res.json()) as {
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string }>;
        }>;
      };
      const text = (data.steps ?? [])
        .filter((s) => s.type === 'model_output')
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text || '')
        .join('')
        .trim();
      if (text) return { text, model };
    } catch {
      clearTimeout(timeout);
      continue;
    }
  }
  return null;
}

// Lightweight in-memory TTS audio cache (cuts repeated prompt latency from ~1.2s -> <20ms and saves ~80% TTS cost)
const MAX_TTS_CACHE = 80;
const ttsAudioCache = new Map<
  string,
  { audioBase64: string; mimeType: string; provider: 'sarvam' | 'gemini'; model: string; speaker: string }
>();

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
  const userHeaderKey = String(headerValue || '').trim();
  if (userHeaderKey) {
    return userHeaderKey;
  }
  const envKey = (process.env.SARVAM_API_KEY || '').trim();
  if (envKey && envKey !== 'your_sarvam_api_key_here') {
    return envKey;
  }
  return '';
}

export function buildVoiceStatus(headerKey?: string | null) {
  const key = resolveSarvamKeyFromHeader(headerKey);
  const sarvamConfigured = Boolean(key);
  const geminiConfigured = Boolean(resolveGeminiKey());
  return {
    sarvamConfigured,
    geminiConfigured,
    sttModel: DEFAULT_STT_MODEL,
    ttsModel: DEFAULT_TTS_MODEL,
    speaker: DEFAULT_TTS_SPEAKER,
    llmModel: geminiConfigured
      ? DEFAULT_GEMINI_MODEL
      : sarvamConfigured
        ? DEFAULT_LLM_MODEL
        : 'local-rules',
    ttsCacheEntries: ttsAudioCache.size,
    mode: sarvamConfigured || geminiConfigured ? 'sarvam' : 'browser-zero-key',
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
const VALID_LANGS = new Set(['hi-IN', 'en-IN', 'mr-IN', 'bn-IN', 'te-IN', 'ta-IN']);

function normalizeDetectedLang(code?: string | null, fallback = 'hi-IN'): string {
  const raw = String(code || '').trim();
  if (VALID_LANGS.has(raw)) return raw;
  const lower = raw.toLowerCase();
  if (lower.startsWith('en')) return 'en-IN';
  if (lower.startsWith('mr')) return 'mr-IN';
  if (lower.startsWith('bn')) return 'bn-IN';
  if (lower.startsWith('te')) return 'te-IN';
  if (lower.startsWith('ta')) return 'ta-IN';
  if (lower.startsWith('hi')) return 'hi-IN';
  return VALID_LANGS.has(fallback) ? fallback : 'hi-IN';
}

const UNDERSTAND_SYSTEM_PROMPT = `You are a fast, strict JSON intent classifier for "Mazdoori Saathi", a Hindi/Marathi/Indian-language + English voice helpline for MGNREGA / VB-G RAM G rural wage workers.
Output ONLY a single valid JSON object with NO markdown fences and NO extra explanation.

Schema:
{
  "action": "start_call" | "in_call_intent" | "ignore",
  "callerId": "sunita-devi" | "ramesh-yadav" | "lakshmi-bai" | "mohan-lal" | "kamla-devi" | "unknown" | null,
  "intent": "wage_status" | "complaint" | "confirm_yes" | "confirm_no" | "repeat" | "slower" | "volunteer" | "goodbye" | "switch_language" | "digits_input" | "unknown",
  "requestedLanguage": "hi-IN" | "en-IN" | "mr-IN" | "bn-IN" | "te-IN" | "ta-IN" | null,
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
  const hasGemini = Boolean(resolveGeminiKey());
  if (!params.apiKey && !hasGemini) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'key_not_set' } };
  }
  if (!checkRateLimit(params.clientIp)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'rate_limited' } };
  }
  const transcript = params.transcript.trim();
  if (!transcript) {
    return { status: 400, body: { ok: false, error: 'Missing transcript.' } };
  }

  const understandUserPrompt = `Current call phase: ${params.phase}\nCurrent language: ${params.currentLanguage}\nSpoken transcript: "${transcript.slice(0, 400)}"`;

  const formatUnderstandParsed = (
    parsed: Record<string, unknown>,
    provider: 'gemini-genai' | 'sarvam-genai',
    model: string
  ) => {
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
        provider,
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
  };

  // 1. Prefer Gemini 3.5 Flash-Lite / 3.6 Flash for fast JSON intent routing when GEMINI_API_KEY is configured
  if (hasGemini) {
    const gem = await callGeminiText(UNDERSTAND_SYSTEM_PROMPT, understandUserPrompt, {
      preferFast: true,
      models: ['gemini-3.5-flash-lite', DEFAULT_GEMINI_MODEL, 'gemini-3.6-flash'],
      timeoutMs: 6500,
    });
    if (gem?.text) {
      const parsed = parseStructuredJson(gem.text);
      if (parsed) {
        return formatUnderstandParsed(parsed, 'gemini-genai', gem.model);
      }
    }
  }

  if (!params.apiKey || isSarvamQuotaExhausted(params.apiKey)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'key_not_set' } };
  }

  // 2. Fallback to Sarvam LLM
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
            { role: 'user', content: understandUserPrompt },
          ],
          temperature: 0,
          max_tokens: 200,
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

      return formatUnderstandParsed(parsed, 'sarvam-genai', model);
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

const HUMAN_DIDI_SYSTEM_PROMPT = `You are "Savitri Didi" from Mazdoori Saathi — a calm, warm, serious, deeply knowledgeable Indian village helpline coordinator speaking on a live telephone call with a rural MGNREGA / VB-G RAM G wage worker.

AUTHORITATIVE RURAL WORKER KNOWLEDGE BASE (Use this to solve EVERY worker problem in a single call!):
1. BANK VISIT & DOCUMENTS: Tell the worker clearly to carry their Bank Passbook, MGNREGA Job Card, and Aadhaar card (plus 2 passport photos if updating KYC). Quote their exact Bank Branch from the record if verified. Mention BC Sakhi / Gramin Bank hours (10 AM–4 PM, Mon–Sat except 2nd/4th Sat) and reassure them Savitri Didi can accompany them.
2. BANK-REJECTED / NAME MISMATCH / ACCOUNT LINKING: Explain simply that name spelling on the Job Card and Bank Passbook must match and Aadhaar-bank linking must be active. Once updated at the bank/BC Sakhi counter, payment re-triggers and credits in 48–72 hours.
3. MISSING ATTENDANCE / LESS DAYS RECORDED: Quote their exact Worksite Mate and Gram Rozgar Sevak (GRS) from the record. Tell them to get their Job Card entry verified by the Mate and submitted to the GRS; Mazdoori Saathi logs a tracked grievance under the 15-day statutory redressal SLA.
4. OVERDUE WAGES (> 15 DAYS) & DELAY COMPENSATION: Under MGNREGA / VB-G RAM G rules, wages must arrive within 15 days of work completion. From Day 16 onward, the worker is legally owed 0.05% per day delay compensation (quote their exact ₹ amount if verified), escalated to the Block Programme Officer (BPO).
5. WORKSITE, CONTRACTOR & WAGE RATE: Private contractors are banned on MGNREGA sites; the Gram Panchayat, Worksite Mate, and GRS supervise work. Quote the worker's exact project name, work code, Mate, GRS, and daily wage rate from the record if verified.
6. 125-DAY ANNUAL WORK ENTITLEMENT, NEW WORK & UNEMPLOYMENT ALLOWANCE: Under VB-G RAM G, each rural household gets up to 125 days/year (quote exact used & remaining days from the record if verified). To demand new work, apply at Gram Panchayat / GRS and take a dated receipt; if work isn't given within 15 days, worker is legally entitled to unemployment allowance.
7. LOST / DAMAGED JOB CARD OR CHANGING BANK ACCOUNT: Both are 100% free at the Gram Panchayat / GRS office using Aadhaar + photo (for Job Card, issued within 15 days) or new Bank Passbook + Job Card + Aadhaar (to switch bank/post-office account).
8. ZERO FEES & ANTI-BRIBE PROTECTION: Mazdoori Saathi, Job Cards, bank KYC updates, and grievance filing are 100% FREE (₹0). Never pay any bribe or commission to a Mate, middleman, or BC Sakhi; report demands immediately to Savitri Didi or the BPO.
9. UPCOMING VILLAGE WORK VACANCIES & NEXT WORK DEMAND: If a worker asks about open vacancies, next available work, or where to work after their current project completes, explain clearly that under MGNREGA / VB-G RAM G they can apply immediately for continuous work (up to 125 days/year; quote their exact remaining days from the record if verified) in upcoming village works such as rural road repair, check-dam/pond maintenance, plantation, and drainage works at Gram Panchayat Rampur — just submit a work demand to the Gram Rozgar Sevak (quote GRS name) and collect a dated receipt (if work isn't allotted in 15 days, unemployment allowance applies).
10. MULTIPLE QUESTIONS IN ONE CALL: A worker may ask 2, 3, 4, or more DIFFERENT questions in the same call (e.g., first payment status, then bank documents, then lost job card, then open vacancies). Answer EVERY SINGLE QUESTION directly and thoroughly right away, then end gently with a one-sentence invitation to ask anything else in the SAME language.

CRITICAL CONVERSATION RULES:
1. STRICT LANGUAGE MIRRORING (Highest Priority!):
   - ALWAYS match the EXACT language indicated by Active Language / the worker's latest utterance!
   - If Active Language is "en-IN" (or the worker spoke English): reply strictly in clear, warm, natural Indian English!
   - If Active Language is "bn-IN" (or Bengali): reply strictly in natural warm Bengali script!
   - If Active Language is "mr-IN" (or Marathi): reply strictly in natural warm spoken Marathi!
   - If Active Language is "te-IN" / "ta-IN": reply strictly in Telugu / Tamil respectively!
   - If Active Language is "hi-IN": reply strictly in natural warm spoken Hindi!
   - NEVER answer an English question in Hindi or a Bengali question in Hindi!
2. NEVER re-introduce yourself ("नमस्ते, मैं मज़दूरी साथी से बोल रही हूँ..." / "I am Mazdoori Saathi...") mid-call!
3. NEVER ask for name or village again if identity is already verified OR if they are asking a general/practical question (documents, bank visit, rules, fees, timings, job card, new work/vacancies, compensation formula).
4. LENGTH & CLARITY: Keep replies to 2–3 clear, complete spoken sentences (around 35–55 words) so every question gets a real, actionable solution.
5. IF CALL PHASE IS "FOLLOWUP_RESOLUTION": You ARE Savitri Didi calling back the next morning to solve their Case right now — answer their question warmly and ask if they are ready for you to finalize and resolve the case right now.
6. ZERO JARGON & PRIVACY: Never say "As an AI", "bot", "database", "FTO", "muster roll", or "PFMS". Never invent or speak Aadhaar numbers or bank account numbers. Never claim a wage is "Paid" unless status === "paid".
7. Return ONLY plain spoken sentences — no quotes, no markdown, no bullets.`;

export async function runConverseRequest(params: {
  transcript: string;
  phase: string;
  languageCode: string;
  history?: Array<{ speaker: string; text: string }>;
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
    workProjectName?: string;
    workCode?: string;
    dailyWageRate?: number;
    worksiteSupervisor?: string;
    gramRozgarSevak?: string;
    implementingAgency?: string;
    bankBranchName?: string;
    fyDaysUsed?: number;
    fyDaysEntitlement?: number;
  };
  apiKey: string;
  clientIp: string;
}) {
  const startedAt = Date.now();
  const hasGemini = Boolean(resolveGeminiKey());
  if (!params.apiKey && !hasGemini) {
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
    ? `IDENTITY ALREADY VERIFIED (DO NOT ASK NAME/VILLAGE AGAIN): Caller is ${ctx.workerName}, Village ${ctx.village}. Project: ${ctx.workProjectName || 'Rural Works'} (${ctx.workCode || 'N/A'}), Agency: ${ctx.implementingAgency || 'Gram Panchayat'}, Mate/Supervisor: ${ctx.worksiteSupervisor || 'Gram Mate'}, GRS: ${ctx.gramRozgarSevak || 'GRS'}. Wage Rate: ₹${ctx.dailyWageRate ?? 237}/day. Status: ${ctx.status}. Amount: ₹${ctx.amountRupees}. Days worked: ${ctx.daysWorked}, recorded: ${ctx.daysRecorded}. FY Days Used: ${ctx.fyDaysUsed ?? 0}/${ctx.fyDaysEntitlement ?? 125}. Bank Branch: ${ctx.bankBranchName || 'Local Gramin Bank'}. Open Case: ${ctx.openCaseId || 'None'}. Assigned Volunteer: ${ctx.volunteerName || 'Savitri Didi'}. Delay Compensation: ₹${ctx.delayCompensationRupees ?? 0}.`
    : `Identity not yet verified. Answer general questions (bank documents, rules, process, 125 days, compensation formula) directly and helpfully WITHOUT asking for name/village. Only ask to confirm name/village if they specifically ask to check their private wage amount.`;

  const recentHistory = (params.history ?? [])
    .slice(-8)
    .map((h) => `${h.speaker === 'worker' ? 'Worker' : 'Didi'}: ${h.text}`)
    .join('\n');

  const userPrompt = [
    `Active Language (MUST reply ONLY in this language): ${params.languageCode}`,
    `Call Phase: ${params.phase}`,
    `Record Context: ${safeRecordSummary}`,
    recentHistory ? `Recent Conversation:\n${recentHistory}` : '',
    `Worker just asked/said: "${transcript.slice(0, 400)}"`,
    `Give a warm, direct, solution-focused human reply as Didi strictly matching the worker's language (${params.languageCode}, 2–3 concise sentences, NEVER re-introduce yourself):`,
  ]
    .filter(Boolean)
    .join('\n');

  const sanitizeReply = (text: string) =>
    text
      .replace(/[*_#`"]/g, '')
      .replace(/\s*\n+\s*/g, ' ')
      .replace(/\b(fto|muster\s*roll|pfms|neft)\b/gi, 'सरकारी रिकॉर्ड')
      .replace(/\b\d{9,16}\b/g, '')
      .trim();

  // 1. Prefer Gemini 3.5 Flash-Lite with automatic 3.6 Flash / 4 Hydrogen fallback
  if (hasGemini) {
    const gem = await callGeminiText(HUMAN_DIDI_SYSTEM_PROMPT, userPrompt, {
      preferFast: true,
      models: [DEFAULT_GEMINI_MODEL, 'gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-4-hydrogen'],
      timeoutMs: 9500,
    });
    if (gem?.text) {
      const cleaned = sanitizeReply(gem.text);
      if (cleaned) {
        return {
          status: 200,
          body: {
            ok: true,
            provider: 'gemini-genai',
            model: gem.model,
            reply: cleaned,
            latencyMs: Date.now() - startedAt,
          },
        };
      }
    }
  }

  if (!params.apiKey || isSarvamQuotaExhausted(params.apiKey)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'key_not_set' } };
  }

  // 2. Fallback to Sarvam conversational LLM
  const modelsToTry = [DEFAULT_LLM_MODEL, 'sarvam-m'].filter(
    (m, i, arr) => arr.indexOf(m) === i
  );

  for (const model of modelsToTry) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7500);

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
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.3,
          max_tokens: 220,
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
      const rawReply = sanitizeReply(data.choices?.[0]?.message?.content ?? '');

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

async function callGeminiAudioStt(
  audioBytes: Uint8Array,
  mimeType: string,
  fallbackLang: string
): Promise<{ transcript: string; languageCode: string; model: string } | null> {
  const apiKey = resolveGeminiKey();
  if (!apiKey) return null;

  const base64Audio = Buffer.from(audioBytes).toString('base64');
  const modelsToTry = ['gemini-3.5-flash-lite', DEFAULT_GEMINI_MODEL, 'gemini-3.6-flash'].filter(
    (m, i, arr) => Boolean(m) && arr.indexOf(m) === i
  );

  for (const model of modelsToTry) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 11000);
    try {
      const res = await fetch(GEMINI_BETA_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model,
          input: [
            {
              type: 'text',
              text: 'Transcribe the spoken human speech verbatim in its exact spoken language and native script (Devanagari for Hindi/Marathi, Bengali script for Bengali, Telugu script for Telugu, Tamil script for Tamil, Latin script for English or Hinglish). If the audio contains only silence or background noise with no intelligible words, return {"transcript":"","languageCode":"hi-IN"}. Return ONLY a single valid JSON object with keys "transcript" and "languageCode" (one of hi-IN, en-IN, mr-IN, bn-IN, te-IN, ta-IN).',
            },
            {
              type: 'audio',
              data: base64Audio,
              mime_type: mimeType,
            },
          ],
          store: false,
          generation_config: {
            thinking_level: resolveThinkingLevelForModel(model, true),
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) continue;

      const data = (await res.json()) as {
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string }>;
        }>;
      };
      const rawText = (data.steps ?? [])
        .filter((s) => s.type === 'model_output')
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text || '')
        .join('')
        .trim();
      if (!rawText) continue;

      const parsed = parseStructuredJson(rawText);
      const transcript =
        parsed && typeof parsed.transcript === 'string'
          ? parsed.transcript.trim()
          : rawText.replace(/^["']|["']$/g, '').trim();
      const langRaw = parsed && typeof parsed.languageCode === 'string' ? parsed.languageCode : '';
      return {
        transcript,
        languageCode: normalizeDetectedLang(langRaw, fallbackLang),
        model,
      };
    } catch {
      clearTimeout(timeout);
      continue;
    }
  }
  return null;
}

function normalizeAcronymsForCloudTts(text: string, languageCode: string): string {
  const isEn = languageCode.toLowerCase().startsWith('en');
  if (isEn) {
    return text
      .replace(/₹\s*([0-9,]+(?:\.[0-9]+)?)/g, '$1 rupees')
      .replace(/\bMGNREGA\b|\bNREGA\b/gi, 'Manrega')
      .replace(/\bVB-?G\s*RAM\s*G\b/gi, 'V B G Ram Jee')
      .replace(/\bBC\s+Sakhi\b/gi, 'B C Sakhi')
      .replace(/\bGRS\b/g, 'Gram Rozgar Sevak')
      .replace(/\bBPO\b/g, 'Block Programme Officer')
      .replace(/\bKYC\b/gi, 'K Y C')
      .replace(/\bABPS\b/gi, 'bank seeding');
  }
  return text
    .replace(/₹\s*([0-9,]+(?:\.[0-9]+)?)/g, '$1 रुपये')
    .replace(/\bMGNREGA\b|\bNREGA\b/gi, 'मनरेगा')
    .replace(/\bVB-?G\s*RAM\s*G\b/gi, 'वी बी जी राम जी')
    .replace(/\bBC\s+Sakhi\b/gi, 'बीसी सखी')
    .replace(/\bGRS\b/g, 'ग्राम रोज़गार सेवक')
    .replace(/\bKYC\b/gi, 'के वाई सी');
}

async function callGeminiTts(
  text: string,
  languageCode: string,
  pace: number
): Promise<{ audioBase64: string; mimeType: string; model: string } | null> {
  const apiKey = resolveGeminiKey();
  if (!apiKey) return null;

  const styleHint =
    pace < 0.85
      ? 'slow, extra clear, calm warm Indian female helper voice speaking clearly'
      : 'natural, crisp, friendly Indian female helper voice speaking at a steady medium conversational pace';

  const ttsModelsToTry = [
    DEFAULT_GEMINI_TTS_MODEL,
    'gemini-3.8-flash-lite-tts',
    'gemini-3.1-flash-tts-preview',
    'gemini-3.8-flash-tts',
  ].filter((m, i, arr) => Boolean(m) && arr.indexOf(m) === i && !isGeminiTtsOnCooldown(m));

  for (const model of ttsModelsToTry) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 13500);
    try {
      const res = await fetch(GEMINI_BETA_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model,
          input: [
            {
              type: 'user_input',
              content: [
                {
                  type: 'text',
                  text: `[${normalizeDetectedLang(languageCode)}] ${text.slice(0, 2400)}`.replace(
                    /^\[[^\]]+\]\s*/,
                    ''
                  ),
                  annotations: [{ type: 'speech_metadata', style: styleHint }],
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice: 'Kore' }],
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) {
        if (res.status === 429) {
          markGeminiTtsCooldown(model);
        }
        continue;
      }

      const data = (await res.json()) as {
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; data?: string; mime_type?: string }>;
        }>;
      };
      const audioItem = (data.steps ?? [])
        .flatMap((s) => s.content ?? [])
        .find((c) => c.type === 'audio' && typeof c.data === 'string' && c.data.length > 0);
      if (!audioItem?.data) continue;
      return {
        audioBase64: audioItem.data,
        mimeType: audioItem.mime_type || 'audio/wav',
        model,
      };
    } catch {
      clearTimeout(timeout);
      continue;
    }
  }
  return null;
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
  const hasGemini = Boolean(resolveGeminiKey());
  if (!params.apiKey && !hasGemini) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'key_not_set',
        message: 'Voice API key not set — using Browser Web Speech zero-key adapter.',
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
    const fallbackLang = normalizeDetectedLang(
      params.languageCode === 'unknown' ? 'hi-IN' : params.languageCode,
      'hi-IN'
    );

    const audioBlob = new Blob([new Uint8Array(params.audioBytes)], {
      type: safeMime,
    });

    const callSarvamSttOnce = async (langCode: string) => {
      const formData = new FormData();
      formData.append('file', audioBlob, safeFileName);
      formData.append('model', DEFAULT_STT_MODEL);
      if (langCode && langCode !== 'auto') {
        formData.append('language_code', langCode);
      }
      formData.append('mode', params.mode || 'codemix');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const upstream = await fetch(`${SARVAM_BASE}/speech-to-text`, {
          method: 'POST',
          headers: {
            'api-subscription-key': params.apiKey,
          },
          body: formData,
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!upstream.ok) {
          const detail = await upstream.text().catch(() => upstream.statusText);
          return { ok: false as const, status: upstream.status, message: detail.slice(0, 240) };
        }
        const data = (await upstream.json()) as {
          transcript?: string;
          language_code?: string;
          language_probability?: number;
        };
        return { ok: true as const, data };
      } catch (err) {
        clearTimeout(timeout);
        return {
          ok: false as const,
          status: 0,
          networkError: err instanceof Error ? err.message : 'Sarvam STT request failed',
        };
      }
    };

    let lastSarvamFailure: {
      status: number;
      message: string;
      isNetwork: boolean;
    } | null = null;

    if (params.apiKey && !isSarvamQuotaExhausted(params.apiKey)) {
      let attempt = await callSarvamSttOnce(params.languageCode || 'unknown');
      if (attempt.ok && !(attempt.data.transcript || '').trim()) {
        const retryLang = params.languageCode === 'unknown' ? 'hi-IN' : 'unknown';
        const retry = await callSarvamSttOnce(retryLang);
        if (retry.ok && (retry.data.transcript || '').trim()) {
          attempt = retry;
        }
      }

      if (attempt.ok) {
        const data = attempt.data;
        return {
          status: 200,
          body: {
            ok: true,
            provider: 'sarvam',
            model: DEFAULT_STT_MODEL,
            transcript: data.transcript || '',
            languageCode: normalizeDetectedLang(data.language_code, fallbackLang),
            confidence:
              typeof data.language_probability === 'number'
                ? Math.max(0.75, Math.min(0.99, data.language_probability))
                : 0.92,
            latencyMs: Date.now() - startedAt,
          },
        };
      } else {
        const isNetwork = 'networkError' in attempt && Boolean(attempt.networkError);
        const errDetail =
          ('networkError' in attempt ? attempt.networkError : undefined) ??
          ('message' in attempt ? attempt.message : undefined) ??
          'Sarvam STT request failed';
        lastSarvamFailure = {
          status: attempt.status,
          message: errDetail,
          isNetwork,
        };
        if (isQuotaStatusOrMessage(attempt.status, errDetail)) {
          markSarvamQuotaExhausted(params.apiKey);
        }
      }
    }

    // Automatic Gemini multimodal Audio STT failover when Sarvam is unconfigured, rate-limited, or out of credits
    if (hasGemini) {
      const gemStt = await callGeminiAudioStt(params.audioBytes, safeMime, fallbackLang);
      if (gemStt) {
        return {
          status: 200,
          body: {
            ok: true,
            provider: 'gemini',
            model: gemStt.model,
            transcript: gemStt.transcript,
            languageCode: gemStt.languageCode,
            confidence: gemStt.transcript ? 0.94 : 0.0,
            latencyMs: Date.now() - startedAt,
          },
        };
      }
    }

    if (lastSarvamFailure?.isNetwork) {
      return {
        status: 200,
        body: {
          ok: false,
          fallback: true,
          reason: 'network_error',
          message: lastSarvamFailure.message,
        },
      };
    }

    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'upstream_error',
        status: lastSarvamFailure?.status ?? 503,
        message: lastSarvamFailure?.message ?? 'Cloud STT temporarily unavailable.',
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
  const hasGemini = Boolean(resolveGeminiKey());
  if (!params.apiKey && !hasGemini) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'key_not_set',
        message: 'SARVAM_API_KEY / GEMINI_API_KEY not set — using Browser speechSynthesis zero-key adapter.',
      },
    };
  }

  const rawText = params.text.trim();
  if (!rawText) {
    return { status: 400, body: { ok: false, error: 'Missing text for TTS.' } };
  }

  const text = normalizeAcronymsForCloudTts(rawText, params.languageCode || 'hi-IN');
  const pace = Math.max(0.55, Math.min(1.5, Number(params.pace || 1.06)));
  const cacheKey = `${params.languageCode}|${pace.toFixed(2)}|${DEFAULT_TTS_MODEL}|${DEFAULT_TTS_SPEAKER}|${text}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) {
    return {
      status: 200,
      body: {
        ok: true,
        provider: cached.provider,
        cached: true,
        model: cached.model,
        speaker: cached.speaker,
        audioBase64: cached.audioBase64,
        mimeType: cached.mimeType,
        latencyMs: Math.max(1, Date.now() - startedAt),
      },
    };
  }

  if (!checkRateLimit(params.clientIp)) {
    return { status: 200, body: { ok: false, fallback: true, reason: 'rate_limited' } };
  }

  let lastStatus = 503;
  let lastDetail = 'TTS temporarily unavailable.';

  try {
    if (params.apiKey && !isSarvamQuotaExhausted(params.apiKey)) {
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

      if (upstream.ok) {
        const data = (await upstream.json()) as { audios?: string[] };
        const audioBase64 = data.audios?.[0];
        if (audioBase64) {
          if (ttsAudioCache.size >= MAX_TTS_CACHE) {
            const oldestKey = ttsAudioCache.keys().next().value;
            if (oldestKey) ttsAudioCache.delete(oldestKey);
          }
          ttsAudioCache.set(cacheKey, {
            audioBase64,
            mimeType: 'audio/wav',
            provider: 'sarvam',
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
        }
      } else {
        lastStatus = upstream.status;
        lastDetail = await upstream.text().catch(() => upstream.statusText);
        if (isQuotaStatusOrMessage(upstream.status, lastDetail)) {
          markSarvamQuotaExhausted(params.apiKey);
        }
      }
    }

    // Automatic Gemini 3.8 Neural TTS failover when Sarvam is out of credits or unavailable
    if (hasGemini) {
      const gemTts = await callGeminiTts(text, params.languageCode, pace);
      if (gemTts) {
        if (ttsAudioCache.size >= MAX_TTS_CACHE) {
          const oldestKey = ttsAudioCache.keys().next().value;
          if (oldestKey) ttsAudioCache.delete(oldestKey);
        }
        ttsAudioCache.set(cacheKey, {
          audioBase64: gemTts.audioBase64,
          mimeType: gemTts.mimeType,
          provider: 'gemini',
          model: gemTts.model,
          speaker: 'Kore',
        });
        return {
          status: 200,
          body: {
            ok: true,
            provider: 'gemini',
            cached: false,
            model: gemTts.model,
            speaker: 'Kore',
            audioBase64: gemTts.audioBase64,
            mimeType: gemTts.mimeType,
            latencyMs: Date.now() - startedAt,
          },
        };
      }
    }

    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'upstream_error',
        status: lastStatus,
        message: lastDetail.slice(0, 240),
      },
    };
  } catch (err) {
    return {
      status: 200,
      body: {
        ok: false,
        fallback: true,
        reason: 'network_error',
        message: err instanceof Error ? err.message : 'TTS request failed',
      },
    };
  }
}
