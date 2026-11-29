import type {
  CallPhase,
  SupportedLanguage,
  UnderstandResult,
  VoiceProviderMode,
  VoiceStatusResponse,
} from '../types/domain';

export interface SpeakCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onMeta?: (meta: { provider: 'sarvam' | 'gemini' | 'browser'; cached: boolean; latencyMs: number }) => void;
}

export interface ListenCallbacks {
  onInterim?: (text: string) => void;
  onLevel?: (level: number) => void;
  onSpeechDetected?: () => void;
  onNoSpeech?: () => void;
  onFinal: (result: {
    transcript: string;
    confidence: number;
    latencyMs: number;
    provider: VoiceProviderMode;
    detectedLanguage?: SupportedLanguage;
  }) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionResultEvent {
  resultIndex?: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string; confidence: number };
  }>;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Downsamples Float32 PCM chunks into a crisp, noise-filtered, peak-normalized
 * 16kHz 16-bit mono PCM WAV Blob accepted natively by Sarvam Saaras v3.
 * - Trims dead leading silence (keeps ~400ms pre-roll before speech onset)
 * - Applies a 100Hz high-pass filter to remove DC offset & laptop/fan rumble
 * - Peak-normalizes soft laptop speech up to -2 dBFS (capped at +17 dB) with tanh soft limiting
 */
function encodePcmToWav16k(
  chunks: Float32Array[],
  inputSampleRate: number,
  speechStartChunkIdx = 0
): Blob {
  const startIdx = Math.max(0, speechStartChunkIdx - 5);
  const sliced = chunks.slice(startIdx);
  let totalLength = 0;
  for (const c of sliced) totalLength += c.length;
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const c of sliced) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  const ratio = inputSampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(merged.length / ratio));
  const raw16k = new Float32Array(outLength);

  // 1-pole 100Hz high-pass filter on 16kHz signal (removes hum & DC drift)
  const hpAlpha = 0.96;
  let prevX = 0;
  let prevY = 0;
  let maxAmp = 0;

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += merged[j];
      count += 1;
    }
    const x = count > 0 ? sum / count : merged[start] ?? 0;
    const y = hpAlpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    raw16k[i] = y;
    const absY = Math.abs(y);
    if (absY > maxAmp) maxAmp = absY;
  }

  const gain = maxAmp > 0.004 ? Math.min(7.0, 0.78 / maxAmp) : 1.0;
  const samples = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const amplified = Math.tanh(raw16k[i] * gain);
    const clamped = Math.max(-1, Math.min(1, amplified));
    samples[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let byteOffset = 44;
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(byteOffset, samples[i], true);
    byteOffset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Dual-Adapter Voice Service with Pure-WAV PCM Capture, Minimum-Tracking VAD & GenAI Routing:
 * 1. Sarvam AI Adapter (16kHz WAV -> Saaras STT + Bulbul TTS + sarvam-105b-conversations)
 * 2. Zero-Key Browser Adapter (Web Speech API + speechSynthesis + local rules fallback)
 */
class VoiceAdapterController {
  private currentAudio: HTMLAudioElement | null = null;
  private currentAudioUrl: string | null = null;
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private fallbackTimer: number | null = null;
  private recognition: BrowserSpeechRecognition | null = null;

  private wakeRecognition: BrowserSpeechRecognition | null = null;
  private wakeActive = false;
  private wakeRestartTimer: number | null = null;
  private wakeInterimDebounceTimer: number | null = null;

  private mediaStream: MediaStream | null = null;
  private captureAudioCtx: AudioContext | null = null;
  private captureProcessor: ScriptProcessorNode | null = null;
  private captureSource: MediaStreamAudioSourceNode | null = null;
  private captureStopFn: ((sendAudio: boolean, wasSilent?: boolean) => void) | null = null;
  private recordMaxTimer: number | null = null;

  private sessionSarvamKey = '';
  private preferredMode: VoiceProviderMode = 'browser-zero-key';
  private serverSarvamConfigured = false;
  private serverGeminiConfigured = false;
  private speechGenerationId = 0;
  // Client-side TTS audio cache so pre-warmed greetings & repeated replies start in < 5ms!
  private clientAudioCache = new Map<
    string,
    { audioBase64: string; mimeType: string; provider: 'sarvam' | 'gemini' }
  >();

  setSessionSarvamKey(key: string): void {
    this.sessionSarvamKey = key.trim();
  }

  getSessionSarvamKey(): string {
    return this.sessionSarvamKey;
  }

  setPreferredMode(mode: VoiceProviderMode): void {
    this.preferredMode = mode;
  }

  getActiveMode(): VoiceProviderMode {
    if (
      this.preferredMode === 'sarvam' &&
      (this.serverSarvamConfigured || this.serverGeminiConfigured || this.sessionSarvamKey)
    ) {
      return 'sarvam';
    }
    return 'browser-zero-key';
  }

  isBrowserSttSupported(): boolean {
    return Boolean(getSpeechRecognitionCtor());
  }

  async checkServerStatus(): Promise<VoiceStatusResponse> {
    try {
      const headers: Record<string, string> = {};
      if (this.sessionSarvamKey) {
        headers['x-sarvam-key'] = this.sessionSarvamKey;
      }
      const res = await fetch('/api/voice/status', { headers });
      if (!res.ok) throw new Error('status failed');
      const data = (await res.json()) as VoiceStatusResponse;
      this.serverSarvamConfigured = data.sarvamConfigured;
      this.serverGeminiConfigured = Boolean(data.geminiConfigured);
      if (data.sarvamConfigured || data.geminiConfigured) {
        this.preferredMode = 'sarvam';
      }
      return data;
    } catch {
      this.serverSarvamConfigured = false;
      this.serverGeminiConfigured = false;
      return {
        sarvamConfigured: false,
        geminiConfigured: false,
        sttModel: 'saaras:v3',
        ttsModel: 'bulbul:v3',
        speaker: 'ritu',
        llmModel: 'local-rules',
        mode: 'browser-zero-key',
      };
    }
  }

  /**
   * Pre-warms TTS audio in the background (e.g. during missed-call ring/countdown)
   * so Didi's reply starts in < 5ms with zero dead air!
   */
  prewarmTts(text: string, languageCode: SupportedLanguage, pace = 1.06): void {
    if (this.getActiveMode() !== 'sarvam' || !text.trim()) return;
    const cacheKey = `${languageCode}|${pace.toFixed(2)}|${text.trim()}`;
    if (this.clientAudioCache.has(cacheKey)) return;

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.sessionSarvamKey) {
      headers['x-sarvam-key'] = this.sessionSarvamKey;
    }
    void fetch('/api/voice/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: text.trim(), languageCode, pace }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; provider?: string; audioBase64?: string; mimeType?: string } | null) => {
        if (data?.ok && data.audioBase64) {
          this.clientAudioCache.set(cacheKey, {
            audioBase64: data.audioBase64,
            mimeType: data.mimeType || 'audio/wav',
            provider: data.provider === 'gemini' ? 'gemini' : 'sarvam',
          });
        }
      })
      .catch(() => {});
  }

  /**
   * Generates a natural, empathetic, strictly grounded human-Didi reply via
   * sarvam-105b-conversations for open-ended worker follow-up questions.
   */
  async converseAsDidi(params: {
    transcript: string;
    phase: CallPhase;
    languageCode: SupportedLanguage;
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
  }): Promise<{
    reply: string;
    latencyMs: number;
    provider: 'gemini-genai' | 'sarvam-genai';
    model?: string;
  } | null> {
    if (this.getActiveMode() !== 'sarvam' && !this.serverGeminiConfigured) return null;
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 13500);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.sessionSarvamKey) {
        headers['x-sarvam-key'] = this.sessionSarvamKey;
      }
      const res = await fetch('/api/voice/converse', {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        latencyMs?: number;
        provider?: string;
        model?: string;
      };
      if (!data.ok || !data.reply) return null;
      return {
        reply: data.reply,
        latencyMs: data.latencyMs ?? 450,
        provider: data.provider === 'gemini-genai' ? 'gemini-genai' : 'sarvam-genai',
        model: data.model,
      };
    } catch {
      return null;
    }
  }

  async understandWithGenAI(
    transcript: string,
    phase: CallPhase,
    currentLanguage: SupportedLanguage
  ): Promise<UnderstandResult | null> {
    if (this.getActiveMode() !== 'sarvam' && !this.serverGeminiConfigured) {
      return null;
    }
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.sessionSarvamKey) {
        headers['x-sarvam-key'] = this.sessionSarvamKey;
      }

      const res = await fetch('/api/voice/understand', {
        method: 'POST',
        headers,
        body: JSON.stringify({ transcript, phase, currentLanguage }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) return null;

      const data = (await res.json()) as {
        ok?: boolean;
        provider?: string;
        action?: UnderstandResult['action'];
        callerId?: UnderstandResult['callerId'];
        intent?: UnderstandResult['intent'];
        requestedLanguage?: SupportedLanguage | null;
        extractedDigits?: string | null;
        confidence?: number;
        model?: string;
        latencyMs?: number;
      };
      if (!data.ok || !data.action) return null;

      return {
        action: data.action,
        callerId: data.callerId ?? null,
        intent: data.intent ?? 'unknown',
        requestedLanguage: data.requestedLanguage ?? null,
        extractedDigits: data.extractedDigits ?? null,
        confidence: data.confidence ?? 0.9,
        provider: data.provider === 'gemini-genai' ? 'gemini-genai' : 'sarvam-genai',
        model: data.model,
        latencyMs: data.latencyMs ?? 300,
      };
    } catch {
      return null;
    }
  }

  /**
   * Plays a pre-cached warm holding phrase (< 10ms) immediately when the worker finishes speaking,
   * eliminating the 4-5s dead air while the AI brain & TTS prepare a rich solution!
   * Returns a Promise that resolves once the brief holding line finishes (or immediately if not cached).
   */
  playCachedHoldingLine(text: string, languageCode: SupportedLanguage, pace = 1.06): Promise<void> {
    const cacheKey = `${languageCode}|${pace.toFixed(2)}|${text.trim()}`;
    const localHit = this.clientAudioCache.get(cacheKey);
    if (!localHit) {
      if (this.getActiveMode() !== 'sarvam') {
        this.stopSpeaking();
        return this.speakWithBrowserSynthesis(text, languageCode, pace, this.speechGenerationId);
      }
      return Promise.resolve();
    }

    this.stopSpeaking();
    const myGen = this.speechGenerationId;
    const binaryStr = window.atob(localHit.audioBase64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: localHit.mimeType }));
    this.currentAudioUrl = blobUrl;

    return new Promise<void>((resolve) => {
      const audio = new Audio(blobUrl);
      this.currentAudio = audio;
      const done = () => {
        if (this.currentAudio === audio) this.currentAudio = null;
        if (this.currentAudioUrl === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          this.currentAudioUrl = null;
        }
        resolve();
      };
      audio.onended = () => {
        if (myGen === this.speechGenerationId) done();
        else resolve();
      };
      audio.onerror = done;
      void audio.play().catch(done);
    });
  }

  /** Instant barge-in stop: kills Sarvam audio, browser TTS, and caption fallback timer. */
  stopSpeaking(): void {
    this.speechGenerationId += 1;
    if (this.currentAudio) {
      this.currentAudio.onended = null;
      this.currentAudio.onerror = null;
      this.currentAudio.pause();
      this.currentAudio.src = '';
      this.currentAudio = null;
    }
    if (this.currentAudioUrl) {
      URL.revokeObjectURL(this.currentAudioUrl);
      this.currentAudioUrl = null;
    }
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.activeUtterance = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  async speak(
    text: string,
    language: SupportedLanguage,
    rate: number,
    callbacks?: SpeakCallbacks
  ): Promise<void> {
    this.stopSpeaking();
    const myGen = this.speechGenerationId;
    if (!text.trim()) {
      callbacks?.onEnd?.();
      return;
    }

    if (this.getActiveMode() === 'sarvam') {
      const played = await this.trySarvamTts(text, language, rate, myGen, callbacks);
      if (played || myGen !== this.speechGenerationId) {
        return;
      }
    }

    await this.speakWithBrowserSynthesis(text, language, rate, myGen, callbacks);
  }

  private async trySarvamTts(
    text: string,
    languageCode: SupportedLanguage,
    pace: number,
    genId: number,
    callbacks?: SpeakCallbacks
  ): Promise<boolean> {
    try {
      const cacheKey = `${languageCode}|${pace.toFixed(2)}|${text.trim()}`;
      const localHit = this.clientAudioCache.get(cacheKey);
      let audioBase64 = localHit?.audioBase64;
      let mimeType = localHit?.mimeType || 'audio/wav';
      let resolvedProvider: 'sarvam' | 'gemini' = localHit?.provider ?? 'sarvam';

      if (localHit) {
        callbacks?.onMeta?.({ provider: localHit.provider, cached: true, latencyMs: 3 });
      } else {
        const controller = new AbortController();
        // Allow up to 16s for Sarvam or Gemini neural audio synthesis over slower ISPs
        const timeout = window.setTimeout(() => controller.abort(), 16000);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (this.sessionSarvamKey) {
          headers['x-sarvam-key'] = this.sessionSarvamKey;
        }

        const res = await fetch('/api/voice/tts', {
          method: 'POST',
          headers,
          body: JSON.stringify({ text, languageCode, pace }),
          signal: controller.signal,
        });
        window.clearTimeout(timeout);

        if (genId !== this.speechGenerationId) return true;
        if (!res.ok) return false;

        const data = (await res.json()) as {
          ok?: boolean;
          provider?: string;
          cached?: boolean;
          latencyMs?: number;
          audioBase64?: string;
          mimeType?: string;
        };
        if (!data.ok || !data.audioBase64) return false;
        audioBase64 = data.audioBase64;
        mimeType = data.mimeType || 'audio/wav';
        resolvedProvider = data.provider === 'gemini' ? 'gemini' : 'sarvam';
        this.clientAudioCache.set(cacheKey, {
          audioBase64,
          mimeType,
          provider: resolvedProvider,
        });
        callbacks?.onMeta?.({
          provider: resolvedProvider,
          cached: Boolean(data.cached),
          latencyMs: data.latencyMs ?? 0,
        });
      }

      if (!audioBase64) return false;

      // Decode base64 WAV into a binary Blob URL (far more reliable & faster than huge data: URIs)
      const binaryStr = window.atob(audioBase64);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const audioBlob = new Blob([bytes], { type: mimeType || 'audio/wav' });
      const blobUrl = URL.createObjectURL(audioBlob);
      this.currentAudioUrl = blobUrl;

      return await new Promise<boolean>((resolve) => {
        const audio = new Audio(blobUrl);
        audio.playbackRate =
          resolvedProvider === 'gemini' ? Math.max(0.75, Math.min(1.18, pace)) : 1.0;
        this.currentAudio = audio;
        const releaseUrl = () => {
          if (this.currentAudioUrl === blobUrl) {
            URL.revokeObjectURL(blobUrl);
            this.currentAudioUrl = null;
          }
        };
        audio.onplay = () => callbacks?.onStart?.();
        audio.onended = () => {
          if (this.currentAudio === audio) this.currentAudio = null;
          releaseUrl();
          if (genId === this.speechGenerationId) {
            callbacks?.onEnd?.();
          }
          resolve(true);
        };
        audio.onerror = () => {
          if (this.currentAudio === audio) this.currentAudio = null;
          releaseUrl();
          resolve(false);
        };
        void audio.play().catch(() => {
          if (this.currentAudio === audio) this.currentAudio = null;
          releaseUrl();
          resolve(false);
        });
      });
    } catch {
      return false;
    }
  }

  private normalizeTextForTts(text: string, language: SupportedLanguage): string {
    if (language === 'en-IN') {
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

  private selectBestBrowserVoice(
    voices: SpeechSynthesisVoice[],
    language: SupportedLanguage
  ): SpeechSynthesisVoice | undefined {
    const targetLower = language.toLowerCase();
    const langPrefix = targetLower.split('-')[0];

    const scoreVoice = (v: SpeechSynthesisVoice): number => {
      const vLang = v.lang.toLowerCase();
      const vName = v.name.toLowerCase();
      let score = -1000;

      if (vLang === targetLower) score = 100;
      else if (vLang.startsWith(langPrefix)) score = 60;
      else if (language === 'hi-IN' && vLang === 'en-in') score = 10;
      else return -1000;

      if (/natural|neural/.test(vName)) score += 45;
      if (/google/.test(vName)) score += 35;
      if (/swara|neerja|ananya|heera|kalpana|aditi|raveena|priya|female|samantha|aria|jenny/.test(vName)) {
        score += 20;
      }
      if (!v.localService) score += 8;
      if (/hemant|ravi|prabhat|madhur|david|mark|george/.test(vName)) {
        score -= 25;
      }
      return score;
    };

    let bestVoice: SpeechSynthesisVoice | undefined;
    let bestScore = -999;
    for (const v of voices) {
      const s = scoreVoice(v);
      if (s > bestScore) {
        bestScore = s;
        bestVoice = v;
      }
    }
    return bestVoice;
  }

  private splitIntoSpeechChunks(text: string): string[] {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];
    // Play normal replies (<= 240 chars) as ONE continuous utterance so there are zero inter-sentence pauses!
    if (cleaned.length <= 240) {
      return [cleaned];
    }

    const rawSentences = cleaned.match(/[^।?!.]+[।?!.]*/g) ?? [cleaned];
    const chunks: string[] = [];
    let current = '';

    for (const rawSentence of rawSentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;
      if (current && current.length + sentence.length + 1 > 220) {
        chunks.push(current);
        current = sentence;
      } else {
        current = current ? `${current} ${sentence}` : sentence;
      }
    }
    if (current) chunks.push(current);

    return chunks.length > 0 ? chunks : [cleaned];
  }

  private async getBrowserVoicesWithWait(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
    const initial = synth.getVoices();
    if (initial.length > 0) return initial;
    return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        synth.removeEventListener('voiceschanged', finish);
        resolve(synth.getVoices());
      };
      synth.addEventListener('voiceschanged', finish);
      window.setTimeout(finish, 250);
    });
  }

  private speakSingleBrowserChunk(
    synth: SpeechSynthesis,
    chunk: string,
    language: SupportedLanguage,
    matchedVoice: SpeechSynthesisVoice | undefined,
    rate: number,
    genId: number
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      if (genId !== this.speechGenerationId) {
        resolve();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunk);
      this.activeUtterance = utterance;
      utterance.lang = language;
      utterance.rate = Math.max(0.7, Math.min(1.25, rate));
      utterance.pitch = 1.02;
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      let finished = false;
      const cleanDone = () => {
        if (finished) return;
        finished = true;
        if (this.fallbackTimer !== null) {
          window.clearTimeout(this.fallbackTimer);
          this.fallbackTimer = null;
        }
        if (this.activeUtterance === utterance) {
          this.activeUtterance = null;
        }
        resolve();
      };

      utterance.onend = cleanDone;
      utterance.onerror = cleanDone;
      const maxWaitMs = Math.max(5500, Math.round((chunk.length * 165) / Math.max(0.65, rate)));
      this.fallbackTimer = window.setTimeout(cleanDone, maxWaitMs);
      synth.speak(utterance);
    });
  }

  private async speakWithBrowserSynthesis(
    text: string,
    language: SupportedLanguage,
    rate: number,
    genId: number,
    callbacks?: SpeakCallbacks
  ): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      await new Promise<void>((resolve) => {
        callbacks?.onStart?.();
        const estMs = Math.max(1400, Math.min(4800, text.length * 42));
        this.fallbackTimer = Number(
          globalThis.setTimeout(() => {
            if (genId === this.speechGenerationId) {
              callbacks?.onEnd?.();
            }
            resolve();
          }, estMs)
        );
      });
      return;
    }

    const synth = window.speechSynthesis;
    const voices = await this.getBrowserVoicesWithWait(synth);
    if (genId !== this.speechGenerationId) return;

    const matchedVoice = this.selectBestBrowserVoice(voices, language);
    const normalizedText = this.normalizeTextForTts(text, language);
    const chunks = this.splitIntoSpeechChunks(normalizedText);
    callbacks?.onMeta?.({ provider: 'browser', cached: false, latencyMs: 12 });
    callbacks?.onStart?.();

    for (let i = 0; i < chunks.length; i++) {
      if (genId !== this.speechGenerationId) return;
      await this.speakSingleBrowserChunk(synth, chunks[i], language, matchedVoice, rate, genId);
      if (i < chunks.length - 1 && genId === this.speechGenerationId) {
        await new Promise<void>((r) => window.setTimeout(r, 60));
      }
    }

    if (genId === this.speechGenerationId) {
      callbacks?.onEnd?.();
    }
  }

  /**
   * Reliable Passive Wake Listener with 700ms stabilized-interim trigger + auto-restart.
   * Fires fast even when Chrome's SpeechRecognition delays marking isFinal=true!
   */
  startWakeListener(callbacks: {
    onInterim?: (text: string) => void;
    onPhrase: (transcript: string) => void;
    onError?: (msg: string) => void;
  }): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        'Hands-free wake listening requires Chrome or Edge. You can still tap Give Missed Call and speak live.'
      );
      return false;
    }

    this.stopWakeListener();
    this.wakeActive = true;
    let lastEmittedPhrase = '';
    let lastEmittedAt = 0;

    const emitOnce = (phrase: string) => {
      const cleaned = phrase.trim();
      if (!cleaned) return;
      const now = Date.now();
      if (cleaned === lastEmittedPhrase && now - lastEmittedAt < 2500) return;
      lastEmittedPhrase = cleaned;
      lastEmittedAt = now;
      if (this.wakeInterimDebounceTimer !== null) {
        window.clearTimeout(this.wakeInterimDebounceTimer);
        this.wakeInterimDebounceTimer = null;
      }
      callbacks.onPhrase(cleaned);
    };

    const launch = () => {
      if (!this.wakeActive) return;
      const rec = new Ctor();
      this.wakeRecognition = rec;
      // en-IN recognizes BOTH English ("Start Mazdoori Saathi") AND Hinglish ("Mazdoori Saathi shuru kar") cleanly!
      rec.lang = 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 2;

      rec.onresult = (event) => {
        if (!this.wakeActive) return;
        const startIdx = event.resultIndex ?? 0;
        let interimCombined = '';

        for (let i = startIdx; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item[0].transcript.trim();
          if (item.isFinal && text) {
            callbacks.onInterim?.('');
            emitOnce(text);
          } else if (text) {
            interimCombined += (interimCombined ? ' ' : '') + text;
          }
        }

        if (interimCombined) {
          callbacks.onInterim?.(interimCombined);
          if (this.wakeInterimDebounceTimer !== null) {
            window.clearTimeout(this.wakeInterimDebounceTimer);
          }
          // If speaker pauses ~700ms on an interim phrase, evaluate immediately without waiting for Chrome's slow finalization!
          const snapshot = interimCombined;
          this.wakeInterimDebounceTimer = window.setTimeout(() => {
            if (this.wakeActive) {
              emitOnce(snapshot);
            }
          }, 700);
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          this.wakeActive = false;
          callbacks.onError?.('Microphone permission blocked for hands-free mode.');
        }
      };

      rec.onend = () => {
        this.wakeRecognition = null;
        if (this.wakeActive) {
          this.wakeRestartTimer = window.setTimeout(() => launch(), 280);
        }
      };

      try {
        rec.start();
      } catch {
        if (this.wakeActive) {
          this.wakeRestartTimer = window.setTimeout(() => launch(), 650);
        }
      }
    };

    launch();
    return true;
  }

  stopWakeListener(): void {
    this.wakeActive = false;
    if (this.wakeRestartTimer !== null) {
      window.clearTimeout(this.wakeRestartTimer);
      this.wakeRestartTimer = null;
    }
    if (this.wakeInterimDebounceTimer !== null) {
      window.clearTimeout(this.wakeInterimDebounceTimer);
      this.wakeInterimDebounceTimer = null;
    }
    if (this.wakeRecognition) {
      try {
        this.wakeRecognition.abort();
      } catch {
        // ignore
      }
      this.wakeRecognition = null;
    }
  }

  private cleanupCaptureResources(): void {
    if (this.recordMaxTimer !== null) {
      window.clearTimeout(this.recordMaxTimer);
      this.recordMaxTimer = null;
    }
    if (this.captureProcessor) {
      this.captureProcessor.onaudioprocess = null;
      try {
        this.captureProcessor.disconnect();
      } catch {
        // ignore
      }
      this.captureProcessor = null;
    }
    if (this.captureSource) {
      try {
        this.captureSource.disconnect();
      } catch {
        // ignore
      }
      this.captureSource = null;
    }
    if (this.captureAudioCtx) {
      void this.captureAudioCtx.close().catch(() => {});
      this.captureAudioCtx = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    this.captureStopFn = null;
  }

  stopListening(): void {
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    if (this.captureStopFn) {
      const stop = this.captureStopFn;
      this.captureStopFn = null;
      stop(false, false);
    } else {
      this.cleanupCaptureResources();
    }
  }

  finishSarvamRecordingNow(): void {
    if (this.captureStopFn) {
      const stop = this.captureStopFn;
      this.captureStopFn = null;
      stop(true, false);
    }
  }

  async startListening(
    language: SupportedLanguage,
    callbacks: ListenCallbacks,
    opts?: { noSpeechTimeoutMs?: number; noisyLine?: boolean }
  ): Promise<void> {
    this.stopSpeaking();
    this.stopWakeListener();
    this.stopListening();

    if (
      this.getActiveMode() === 'sarvam' &&
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices
    ) {
      const started = await this.startSarvamWavCaptureWithVad(language, callbacks, opts);
      if (started) return;
    }

    this.startBrowserRecognition(language, callbacks);
  }

  /**
   * Captures microphone PCM directly via Web Audio speech-band filters (100Hz-3800Hz),
   * encodes peak-normalized 16kHz mono audio/wav (100% compatible with Sarvam Saaras v3),
   * and runs minimum-tracking adaptive VAD so user NEVER has to press Stop!
   */
  private async startSarvamWavCaptureWithVad(
    language: SupportedLanguage,
    callbacks: ListenCallbacks,
    opts?: { noSpeechTimeoutMs?: number; noisyLine?: boolean }
  ): Promise<boolean> {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      this.mediaStream = stream;

      const audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      this.captureAudioCtx = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      // Telephony voice bandpass (100Hz high-pass + 3800Hz low-pass) suppresses fan hum & high-frequency hiss
      const hpFilter = audioCtx.createBiquadFilter();
      hpFilter.type = 'highpass';
      hpFilter.frequency.value = 100;

      const lpFilter = audioCtx.createBiquadFilter();
      lpFilter.type = 'lowpass';
      lpFilter.frequency.value = 3800;

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      // Connect through zero-gain node so ScriptProcessor fires without audible loopback echo!
      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;

      source.connect(hpFilter);
      hpFilter.connect(lpFilter);
      lpFilter.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(audioCtx.destination);

      this.captureSource = source;
      this.captureProcessor = processor;

      const pcmChunks: Float32Array[] = [];
      const startedAt = Date.now();
      let stopped = false;

      // Sensitive minimum-tracking adaptive floor + patient 1.25s pause window so multi-clause queries aren't clipped
      const MIN_SPEECH_RMS = opts?.noisyLine ? 0.0085 : 0.007;
      const SILENCE_AFTER_SPEECH_MS = 1250;
      const NO_SPEECH_TIMEOUT_MS = opts?.noSpeechTimeoutMs ?? 4500;
      let noiseFloor = 0.0045;
      let speechDetected = false;
      let speechStartChunkIdx = 0;
      let speechStartTime = 0;
      let lastSpeechTime = 0;

      const finalize = (sendAudio: boolean, wasSilent = false) => {
        if (stopped) return;
        stopped = true;
        const sampleRate = audioCtx.sampleRate || 48000;
        const captured = pcmChunks.slice();
        const hadSpeech = speechDetected;
        const startChunk = speechStartChunkIdx;
        this.cleanupCaptureResources();
        callbacks.onLevel?.(0);

        if (wasSilent) {
          callbacks.onEnd?.();
          callbacks.onNoSpeech?.();
          return;
        }
        if (!sendAudio || captured.length === 0) {
          callbacks.onEnd?.();
          return;
        }

        const wavBlob = encodePcmToWav16k(captured, sampleRate, hadSpeech ? startChunk : 0);
        if (wavBlob.size < 1200) {
          callbacks.onEnd?.();
          callbacks.onNoSpeech?.();
          return;
        }

        const formatFriendlySttError = (raw?: string): string => {
          if (!raw) {
            return 'Voice recognition unavailable — please retry or tap Speak again.';
          }
          if (/insufficient_quota|no credits available|out of credits/i.test(raw)) {
            return 'Cloud voice quota reached — please retry or tap Speak again.';
          }
          return 'Could not transcribe clearly — please speak again or press keypad.';
        };

        callbacks.onInterim?.('Transcribing voice...');
        void (async () => {
          try {
            const form = new FormData();
            form.append('audio', wavBlob, 'utterance.wav');
            // Always use Sarvam 'unknown' auto-detect so switching between Hindi, English, Marathi, Bengali works seamlessly!
            form.append('language_code', 'unknown');
            form.append('fallback_language', language);
            form.append('mode', 'codemix');
            const headers: Record<string, string> = {};
            if (this.sessionSarvamKey) {
              headers['x-sarvam-key'] = this.sessionSarvamKey;
            }

            const res = await fetch('/api/voice/stt', { method: 'POST', headers, body: form });
            const data = (await res.json()) as {
              ok?: boolean;
              provider?: string;
              transcript?: string;
              languageCode?: string;
              confidence?: number;
              latencyMs?: number;
              message?: string;
            };

            if (data.ok && data.transcript && data.transcript.trim()) {
              const lc = data.languageCode;
              const mappedLang: SupportedLanguage | undefined =
                lc === 'hi-IN' ||
                lc === 'en-IN' ||
                lc === 'mr-IN' ||
                lc === 'bn-IN' ||
                lc === 'te-IN' ||
                lc === 'ta-IN'
                  ? lc
                  : undefined;
              callbacks.onFinal({
                transcript: data.transcript.trim(),
                confidence: data.confidence ?? 0.92,
                latencyMs: data.latencyMs ?? Date.now() - startedAt,
                provider: 'sarvam',
                detectedLanguage: mappedLang,
              });
            } else if (data.ok && !data.transcript?.trim()) {
              if (hadSpeech) {
                callbacks.onError?.('Could not catch that clearly — please speak a little closer to the mic.');
              }
              callbacks.onNoSpeech?.();
            } else {
              callbacks.onError?.(formatFriendlySttError(data.message));
            }
          } catch {
            callbacks.onError?.('Voice upload failed — check connection or type below.');
          } finally {
            callbacks.onInterim?.('');
            callbacks.onEnd?.();
          }
        })();
      };

      this.captureStopFn = finalize;

      processor.onaudioprocess = (ev) => {
        if (stopped) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) {
          const v = input[i];
          copy[i] = v;
          sumSq += v * v;
        }
        pcmChunks.push(copy);

        const rms = Math.sqrt(sumSq / input.length);
        const visualLevel = Math.min(1, rms * 16);
        callbacks.onLevel?.(visualLevel);

        const now = Date.now();
        // Track only quiet frames for ambient noise floor so speech never poisons threshold!
        if (!speechDetected && rms < noiseFloor * 1.6) {
          noiseFloor = noiseFloor * 0.85 + rms * 0.15;
        }
        const threshold = Math.max(MIN_SPEECH_RMS, Math.min(0.032, noiseFloor * 1.9));

        if (rms >= threshold) {
          if (!speechDetected) {
            speechDetected = true;
            speechStartChunkIdx = Math.max(0, pcmChunks.length - 1);
            speechStartTime = now;
            callbacks.onSpeechDetected?.();
            callbacks.onInterim?.('Hearing you...');
          }
          lastSpeechTime = now;
        } else if (speechDetected) {
          const spokenFor = now - speechStartTime;
          const silentFor = now - lastSpeechTime;
          if (spokenFor >= 220 && silentFor >= SILENCE_AFTER_SPEECH_MS) {
            callbacks.onInterim?.('Pause detected — understanding...');
            finalize(true, false);
          }
        } else if (now - startedAt >= NO_SPEECH_TIMEOUT_MS) {
          finalize(false, true);
        }
      };

      // Generous 15-second hard cap per continuous voice turn
      this.recordMaxTimer = window.setTimeout(() => {
        finalize(speechDetected, !speechDetected);
      }, 15000);

      return true;
    } catch {
      this.cleanupCaptureResources();
      return false;
    }
  }

  private startBrowserRecognition(language: SupportedLanguage, callbacks: ListenCallbacks): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        'Live mic Web Speech API is unavailable in this browser. Use the quick Hindi/Marathi voice chips or type-to-speak bar below.'
      );
      callbacks.onEnd?.();
      return;
    }

    const startedAt = Date.now();
    const recognition = new Ctor();
    this.recognition = recognition;
    recognition.lang = language;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    let finalEmitted = false;

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalEmitted = true;
          const transcript = res[0].transcript.trim();
          const confidence = res[0].confidence > 0 ? res[0].confidence : 0.89;
          callbacks.onFinal({
            transcript,
            confidence,
            latencyMs: Date.now() - startedAt,
            provider: 'browser-zero-key',
          });
        } else {
          interim += res[0].transcript;
        }
      }
      if (interim && !finalEmitted) {
        callbacks.onInterim?.(interim);
      }
    };

    recognition.onerror = (ev) => {
      if (ev.error === 'no-speech') {
        callbacks.onNoSpeech?.();
        return;
      }
      if (ev.error !== 'aborted') {
        callbacks.onError?.(
          ev.error === 'not-allowed'
            ? 'Microphone permission blocked — use quick voice chips or type-to-speak below.'
            : `Mic notice: ${ev.error}`
        );
      }
    };

    recognition.onend = () => {
      this.recognition = null;
      callbacks.onEnd?.();
    };

    try {
      recognition.start();
    } catch {
      callbacks.onError?.('Could not start microphone. Use quick voice chips or type-to-speak.');
      callbacks.onEnd?.();
    }
  }
}

export const voiceAdapter = new VoiceAdapterController();
