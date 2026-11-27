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
  onMeta?: (meta: { provider: 'sarvam' | 'browser'; cached: boolean; latencyMs: number }) => void;
}

export interface ListenCallbacks {
  onInterim?: (text: string) => void;
  onSpeechDetected?: () => void;
  onNoSpeech?: () => void;
  onFinal: (result: {
    transcript: string;
    confidence: number;
    latencyMs: number;
    provider: VoiceProviderMode;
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
 * Dual-Adapter Voice Service with Web Audio VAD & GenAI Intent Routing:
 * 1. Sarvam AI Adapter (Saaras STT with auto-pause VAD + Bulbul TTS + sarvam-105b-conversations)
 * 2. Zero-Key Browser Adapter (Web Speech API + speechSynthesis + local rules fallback)
 *
 * Supports hands-free continuous turn-taking, passive wake-phrase monitoring, and instant barge-in.
 */
class VoiceAdapterController {
  private currentAudio: HTMLAudioElement | null = null;
  private fallbackTimer: number | null = null;
  private recognition: BrowserSpeechRecognition | null = null;
  private wakeRecognition: BrowserSpeechRecognition | null = null;
  private wakeActive = false;
  private wakeRestartTimer: number | null = null;

  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private vadAudioCtx: AudioContext | null = null;
  private vadPollTimer: number | null = null;
  private recordedChunks: Blob[] = [];
  private recordStopTimer: number | null = null;
  private discardCurrentRecording = false;

  private sessionSarvamKey = '';
  private preferredMode: VoiceProviderMode = 'browser-zero-key';
  private serverSarvamConfigured = false;
  private speechGenerationId = 0;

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
    if (this.preferredMode === 'sarvam' && (this.serverSarvamConfigured || this.sessionSarvamKey)) {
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
      if (data.sarvamConfigured) {
        this.preferredMode = 'sarvam';
      }
      return data;
    } catch {
      this.serverSarvamConfigured = false;
      return {
        sarvamConfigured: false,
        sttModel: 'saaras:v3',
        ttsModel: 'bulbul:v3',
        speaker: 'ritu',
        llmModel: 'local-rules',
        mode: 'browser-zero-key',
      };
    }
  }

  /**
   * Calls backend GenAI Natural-Language Intent & Launch Router (sarvam-105b-conversations).
   * Returns null smoothly if no key is configured so local rules take over seamlessly.
   */
  async understandWithGenAI(
    transcript: string,
    phase: CallPhase,
    currentLanguage: SupportedLanguage
  ): Promise<UnderstandResult | null> {
    if (this.getActiveMode() !== 'sarvam') {
      return null;
    }
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 4500);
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
        provider: 'sarvam-genai',
        model: data.model,
        latencyMs: data.latencyMs ?? 300,
      };
    } catch {
      return null;
    }
  }

  /** Requests mic permission once on the user's "Enable Hands-Free" click. */
  async requestMicPermissionOnce(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      stream.getTracks().forEach((t) => t.stop());
      return true;
    } catch {
      return false;
    }
  }

  /** Instant barge-in stop: kills Sarvam audio, browser TTS, and caption fallback timer. */
  stopSpeaking(): void {
    this.speechGenerationId += 1;
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.src = '';
      this.currentAudio = null;
    }
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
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
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5500);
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
        cached?: boolean;
        latencyMs?: number;
        audioBase64?: string;
        mimeType?: string;
      };
      if (!data.ok || !data.audioBase64) return false;
      callbacks?.onMeta?.({
        provider: 'sarvam',
        cached: Boolean(data.cached),
        latencyMs: data.latencyMs ?? 0,
      });

      return await new Promise<boolean>((resolve) => {
        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        this.currentAudio = audio;
        audio.onplay = () => callbacks?.onStart?.();
        audio.onended = () => {
          if (this.currentAudio === audio) this.currentAudio = null;
          if (genId === this.speechGenerationId) {
            callbacks?.onEnd?.();
          }
          resolve(true);
        };
        audio.onerror = () => {
          if (this.currentAudio === audio) this.currentAudio = null;
          resolve(false);
        };
        void audio.play().catch(() => {
          this.currentAudio = null;
          resolve(false);
        });
      });
    } catch {
      return false;
    }
  }

  private speakWithBrowserSynthesis(
    text: string,
    language: SupportedLanguage,
    rate: number,
    genId: number,
    callbacks?: SpeakCallbacks
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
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
        return;
      }

      const synth = window.speechSynthesis;
      const voices = synth.getVoices();
      const langPrefix = language.split('-')[0].toLowerCase();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === language.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) ||
        voices.find((v) => v.lang.toLowerCase().includes('in'));

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language;
      utterance.rate = Math.max(0.65, Math.min(1.15, rate));
      utterance.pitch = 1.02;
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        if (this.fallbackTimer !== null) {
          window.clearTimeout(this.fallbackTimer);
          this.fallbackTimer = null;
        }
        if (genId === this.speechGenerationId) {
          callbacks?.onEnd?.();
        }
        resolve();
      };

      utterance.onstart = () => {
        if (genId === this.speechGenerationId) {
          callbacks?.onStart?.();
        }
      };
      utterance.onend = done;
      utterance.onerror = done;

      const maxWaitMs = Math.max(2500, text.length * 85);
      this.fallbackTimer = window.setTimeout(done, maxWaitMs);

      callbacks?.onMeta?.({ provider: 'browser', cached: false, latencyMs: 12 });
      callbacks?.onStart?.();
      synth.speak(utterance);
    });
  }

  /**
   * Passive background wake-word listener (zero Sarvam cost while idle!).
   * Continuously listens for natural Hindi/English speech and passes phrases
   * to the GenAI intent router to decide whether to launch Mazdoori Saathi.
   */
  startWakeListener(callbacks: {
    onInterim?: (text: string) => void;
    onPhrase: (transcript: string) => void;
    onError?: (msg: string) => void;
  }): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        'Continuous wake listening requires Chrome or Edge. You can still use live mic inside a call.'
      );
      return false;
    }

    this.stopWakeListener();
    this.wakeActive = true;

    const launch = () => {
      if (!this.wakeActive) return;
      const rec = new Ctor();
      this.wakeRecognition = rec;
      rec.lang = 'hi-IN';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        if (!this.wakeActive) return;
        const startIdx = event.resultIndex ?? 0;
        let interim = '';
        for (let i = startIdx; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item[0].transcript.trim();
          if (item.isFinal && text) {
            callbacks.onInterim?.('');
            callbacks.onPhrase(text);
          } else if (text) {
            interim += text;
          }
        }
        if (interim) {
          callbacks.onInterim?.(interim);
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
          this.wakeRestartTimer = window.setTimeout(() => launch(), 350);
        }
      };

      try {
        rec.start();
      } catch {
        // retry shortly if audio device is transitioning
        if (this.wakeActive) {
          this.wakeRestartTimer = window.setTimeout(() => launch(), 700);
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
    if (this.wakeRecognition) {
      try {
        this.wakeRecognition.abort();
      } catch {
        // ignore
      }
      this.wakeRecognition = null;
    }
  }

  private cleanupVadResources(): void {
    if (this.vadPollTimer !== null) {
      window.clearInterval(this.vadPollTimer);
      this.vadPollTimer = null;
    }
    if (this.recordStopTimer !== null) {
      window.clearTimeout(this.recordStopTimer);
      this.recordStopTimer = null;
    }
    if (this.vadAudioCtx) {
      void this.vadAudioCtx.close().catch(() => {});
      this.vadAudioCtx = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
  }

  stopListening(): void {
    this.discardCurrentRecording = true;
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanupVadResources();
  }

  /**
   * Starts microphone capture using Sarvam Saaras STT (with automatic Web Audio VAD
   * silence detection!) or Web Speech API (Zero-Key).
   */
  async startListening(language: SupportedLanguage, callbacks: ListenCallbacks): Promise<void> {
    this.stopSpeaking();
    this.stopWakeListener();
    this.stopListening();
    this.discardCurrentRecording = false;

    if (
      this.getActiveMode() === 'sarvam' &&
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices
    ) {
      const started = await this.startSarvamRecordingWithVad(language, callbacks);
      if (started) return;
    }

    this.startBrowserRecognition(language, callbacks);
  }

  private async startSarvamRecordingWithVad(
    language: SupportedLanguage,
    callbacks: ListenCallbacks
  ): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.mediaStream = stream;
      this.recordedChunks = [];
      const startedAt = Date.now();

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      this.mediaRecorder = recorder;

      // Real-time Web Audio VAD (Voice Activity Detection) so user NEVER clicks Stop!
      let speechDetected = false;
      let speechStartTime = 0;
      let lastSpeechTime = 0;
      let timedOutSilent = false;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        this.vadAudioCtx = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const timeData = new Uint8Array(analyser.fftSize);
        const BASE_SPEECH_RMS = 0.024;
        const SILENCE_AFTER_SPEECH_MS = 1150;
        const NO_SPEECH_TIMEOUT_MS = 5800;
        const CALIBRATION_MS = 240;
        let ambientSamples = 0;
        let ambientSum = 0;
        let dynamicThreshold = BASE_SPEECH_RMS;

        this.vadPollTimer = window.setInterval(() => {
          if (recorder.state !== 'recording') return;
          analyser.getByteTimeDomainData(timeData);
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i++) {
            const norm = (timeData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const now = Date.now();

          // Adaptive ambient noise-floor calibration (prevents over-capturing background chatter per Baughan et al., CHI 2023)
          if (now - startedAt < CALIBRATION_MS) {
            ambientSum += rms;
            ambientSamples += 1;
            const avgNoise = ambientSum / Math.max(1, ambientSamples);
            dynamicThreshold = Math.max(BASE_SPEECH_RMS, Math.min(0.085, avgNoise * 2.15));
            return;
          }

          if (rms >= dynamicThreshold) {
            if (!speechDetected) {
              speechDetected = true;
              speechStartTime = now;
              callbacks.onSpeechDetected?.();
              callbacks.onInterim?.('Listening to you...');
            }
            lastSpeechTime = now;
          } else if (speechDetected) {
            const spokenFor = now - speechStartTime;
            const silentFor = now - lastSpeechTime;
            if (spokenFor >= 280 && silentFor >= SILENCE_AFTER_SPEECH_MS) {
              callbacks.onInterim?.('Pause detected — understanding...');
              this.finishSarvamRecordingNow();
            }
          } else if (now - startedAt >= NO_SPEECH_TIMEOUT_MS) {
            // Worker stayed quiet for ~6 seconds -> trigger natural silence prompt!
            timedOutSilent = true;
            this.discardCurrentRecording = true;
            this.finishSarvamRecordingNow();
          }
        }, 60);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) this.recordedChunks.push(ev.data);
      };

      recorder.onstop = async () => {
        const wasDiscarded = this.discardCurrentRecording;
        const wasSilentTimeout = timedOutSilent;
        this.cleanupVadResources();

        if (wasSilentTimeout) {
          callbacks.onEnd?.();
          callbacks.onNoSpeech?.();
          return;
        }
        if (wasDiscarded) {
          callbacks.onEnd?.();
          return;
        }

        const blob = new Blob(this.recordedChunks, { type: mimeType });
        if (blob.size < 600) {
          callbacks.onEnd?.();
          callbacks.onNoSpeech?.();
          return;
        }

        callbacks.onInterim?.('Transcribing with Sarvam Saaras...');
        try {
          const form = new FormData();
          form.append('audio', blob, 'utterance.webm');
          form.append('language_code', language);
          form.append('mode', 'codemix');
          const headers: Record<string, string> = {};
          if (this.sessionSarvamKey) {
            headers['x-sarvam-key'] = this.sessionSarvamKey;
          }

          const res = await fetch('/api/voice/stt', { method: 'POST', headers, body: form });
          const data = (await res.json()) as {
            ok?: boolean;
            transcript?: string;
            confidence?: number;
            latencyMs?: number;
          };

          if (data.ok && data.transcript && data.transcript.trim()) {
            callbacks.onFinal({
              transcript: data.transcript.trim(),
              confidence: data.confidence ?? 0.92,
              latencyMs: data.latencyMs ?? Date.now() - startedAt,
              provider: 'sarvam',
            });
          } else if (data.ok && !data.transcript?.trim()) {
            callbacks.onNoSpeech?.();
          } else {
            callbacks.onError?.('Sarvam STT unavailable — try typing or Browser Zero-Key mode.');
          }
        } catch {
          callbacks.onError?.('Voice upload failed — type below or retry.');
        } finally {
          callbacks.onEnd?.();
        }
      };

      recorder.start();
      // Hard max safety cap (10 seconds per continuous turn)
      this.recordStopTimer = window.setTimeout(() => {
        if (recorder.state === 'recording') {
          this.finishSarvamRecordingNow();
        }
      }, 10000);
      return true;
    } catch {
      this.cleanupVadResources();
      return false;
    }
  }

  finishSarvamRecordingNow(): void {
    if (this.vadPollTimer !== null) {
      window.clearInterval(this.vadPollTimer);
      this.vadPollTimer = null;
    }
    if (this.recordStopTimer !== null) {
      window.clearTimeout(this.recordStopTimer);
      this.recordStopTimer = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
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
