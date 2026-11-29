# Mazdoori Saathi (मज़दूरी साथी)

**Voice-first missed-call wage-status & grievance resolution prototype for rural MGNREGA / VB-G RAM G workers in India.**  
Built for **Scaler × Wispr Flow — *India Runs on Voice* (Round 2)** under the *Public Infrastructure and Civic Services* track.  
**Live Demo**: **[https://mazdoorisaathi.vercel.app](https://mazdoorisaathi.vercel.app)**

---

## Quickstart (One Command, Zero Secret Keys Required)

This app starts and runs **100% end to end without any `.env` file or API keys**.

```bash
docker compose up --build
```

Then open **[http://localhost:3000](http://localhost:3000)** in Chrome / Edge.

- **Zero-Key Mode (Default)**: Automatically runs with the Browser Web Speech API (STT), `speechSynthesis` (TTS), synthesized Web Audio ringtones/DTMF/static, working tactile feature-phone keypad (`1` Yes/Status, `2` Marathi/Didi, `3` No, `4` Repeat, `5` Slow), and Type-to-Speak fallback.
- **Resilient Cloud Voice + Auto Failover (Optional)**: Copy `.env.example` to `.env` and add optional `SARVAM_API_KEY` and/or `GEMINI_API_KEY` (never commit `.env`):
  - **Primary Voice**: **Sarvam AI** (`saaras:v3` STT, `bulbul:v3` TTS speaker `ritu`, `sarvam-105b-conversations`).
  - **Automatic Zero-Downtime Failover**: If `SARVAM_API_KEY` hits quota limits (`HTTP 402`) or is omitted while `GEMINI_API_KEY` is configured, `/api/voice/stt` and `/api/voice/tts` seamlessly fail over to **Gemini Multimodal Audio STT** (`gemini-3.5-flash-lite`) and **Gemini 3.8 Neural TTS** (`gemini-3.8-flash-tts`, voice `Kore`).
  - **Session Key Testing**: Judges can also paste a temporary Sarvam key in the top-bar Voice Adapter modal without restarting the container.

---

## Environment Variables (All Optional — Listed in `.env.example`)

| Variable | Default / Placeholder | Purpose |
|---|---|---|
| `PORT` | `3000` | Express server port inside Docker / local run |
| `SARVAM_API_KEY` | *(empty — optional)* | Enables Sarvam Saaras STT, Bulbul TTS & Sarvam-105B |
| `SARVAM_STT_MODEL` | `saaras:v3` | Sarvam speech-to-text model (`unknown` auto language detect) |
| `SARVAM_TTS_MODEL` | `bulbul:v3` | Sarvam text-to-speech model |
| `SARVAM_TTS_SPEAKER` | `ritu` | Warm Indian female helper voice |
| `SARVAM_LLM_MODEL` | `sarvam-105b-conversations` | Fallback conversational LLM when Gemini is unavailable |
| `GEMINI_API_KEY` | *(empty — optional)* | Enables Gemini 3.5 Flash-Lite NLU/chat + Audio STT / 3.8 TTS failover |
| `GEMINI_LLM_MODEL` | `gemini-3.5-flash-lite` | Primary conversational & NLU model (`v1/interactions`) |
| `GEMINI_TTS_MODEL` | `gemini-3.8-flash-tts` | Failover neural TTS model (`v1beta/interactions`) |

---

## Local Development & Verification (Without Docker)

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173` (proxies `/api/*` to Express on port `3000`)
- Production build & start:
  ```bash
  npm run build
  npm start
  ```
- Run TypeScript & Vitest suite (**15 tests passing**):
  ```bash
  npm run typecheck
  npm test
  ```

---

## Core Closed-Loop Voice Flow & Features

1. **100% Hands-Free Automated Voice + Web Audio VAD**
   - Click **Hands-Free: On** once -> speak naturally (*"Mazdoori Saathi shuru kar"*, *"Start Mazdoori Saathi for Lakshmi Bai"*, or *"Savitri Didi call"*) -> auto-dials missed call, auto-answers, applies 100 Hz–3.8 kHz speech-band DSP + peak normalization + 1.25s pause VAD, and auto-reopens the mic after Didi finishes. Press **`Space`** or **Speak** anytime for instant barge-in.
2. **8-Step Missed-Call Callback Simulation**
   - Dial `1800-11-6242` -> 2 Indian ringback pulses -> call drops -> `"Missed call received. Calling you back."` -> tap **Answer** -> calm "Didi" greeting (< 8 seconds).
3. **Privacy-First Identity & Plain-Speech Guardrails**
   - Matches caller SIM (`"क्या आप सुनीता देवी, गाँव रामपुर हैं?"`) and reveals zero wage data before explicit `"हाँ"`.
   - Unknown numbers ask for the **last 4 job-card digits** (Hindi spoken words like `"सात चार एक दो"`, Devanagari numerals, digits, or DTMF keypad), confirmed digit-by-digit; 2 failures escalate to a volunteer.
   - **Never collects, speaks, or displays Aadhaar or bank account numbers** and strips bureaucratic jargon (`FTO`, `muster roll`, `PFMS`).
4. **All 5 Wage Statuses + Multi-Question Single-Call AI + 6 Languages**
   - **5 Statuses**: *Paid* (**Lakshmi Bai**, Marathi, zero-false-paid check), *Pending* (**Ramesh Yadav**), *Rejected* (**Sunita Devi**), *Missing* (**Mohan Lal**), and *Late + Open Case `#4821`* (**Kamla Devi**, 0.05%/day delay compensation past Day 16).
   - **Multi-Question Single Call (10-Topic Rural Knowledge Base)**: After checking wage status, workers can ask any 2nd/3rd question in the *same* call (bank documents to carry, new work/open vacancies, lost job card, anti-bribery/free helpline rules, mate/GRS contacts, delay compensation) powered by Gemini 3.5 Flash-Lite with a deterministic local FAQ fallback.
   - **Automatic Language Mirroring (`HI / EN / MR / BN / TE / TA`)**: Responds automatically in whichever language the worker speaks — Hindi, Hinglish, English, Marathi, Bengali, Telugu, or Tamil.
5. **Closed-Loop Resolution — Live Savitri Didi Follow-Up Call**
   - After filing a case (or via **"Call Worker Now as Savitri Didi (Solve Live)"** in the Volunteer Console), Savitri Didi calls the worker back on the handset, confirms readiness (e.g., *"हाँ, ठीक कर दीजिए"* or *"Okay yes, do my job"*), resolves the case live, flips the Status Card **Green (`Problem Resolved!`)**, and delivers **Resolution SMS #2** with chime.
6. **Noisy-Line Resilience & Hardware Feature-Phone Keypad**
   - Toggle **Noisy Line: On** to test < 60% confidence recovery (1st reprompt -> 2nd offers DTMF `1` Status / `2` Didi -> 3rd volunteer callback).
   - Hardware keypad directly controls **1** (`हाँ / Status`), **2** (`मराठी / Didi`), **3** (`नहीं / No`), **4** (`फिर से / Repeat`), and **5** (`धीरे / 0.72x Slow`), with a 3s silence voice prompt announcing keys `4` and `5`.
7. **Village Volunteer ("Saathi") Console & Event-Driven 90s Guided Demo**
   - Live case queue (`Open` -> `Assigned` -> `Resolved`) with 15-day VB-G RAM G SLA badges, root-cause tags, 1-click Copy Block-Office Escalation Slip, and Cagan Evidence tab.
   - Click **Play 90-second walkthrough** for an automated 5-act closed-loop showcase that awaits full TTS completion with zero mid-sentence cutoffs.

---

## Deploying to Vercel (Optional Live Link Bonus)

1. Import `chrislincoln-ctrl/Mazdoori-Saathi` in Vercel (auto-detects Vite + `api/` via `vercel.json`).
2. *(Optional)* Add `GEMINI_API_KEY` and/or `SARVAM_API_KEY` in **Project Settings -> Environment Variables**.
3. Deploy — loads instantly over HTTPS with zero cold starts (`https://mazdoorisaathi.vercel.app`).

---

## Architecture

```text
React 19 + TypeScript + Tailwind + Framer Motion (Feature Phone + Volunteer Console)
   ├── Core Engine (src/engine/)
   │     ├── nlu.ts                 (6-language auto-mirroring, 10-topic local FAQ, keypad & digit parser)
   │     └── callStateMachine.ts    (Pure closed-loop Call 1 + Call 2 state machine & 5 safety guardrails)
   ├── Language & Mock Data (src/data/)
   │     ├── languagePacks.ts       (hi-IN, en-IN, mr-IN full scripts; bn-IN, te-IN, ta-IN configs)
   │     └── mockJobCards.ts        (Relative-date worker records + 0.05%/day compensation calculator)
   └── Pluggable Voice Layer (src/voice/)
         ├── voiceAdapter.ts        (Web Audio 100Hz-3.8kHz DSP WAV capture + VAD + client TTS cache)
         └── audioEffects.ts        (Web Audio ringback, ringtone, DTMF, SMS chime, noisy-line static)

Express / Vercel Serverless API (server/voiceCore.ts + api/voice/* — Port 3000)
   ├── GET  /api/health
   ├── GET  /api/voice/status       (Reports active Sarvam / Gemini / Zero-Key Browser mode)
   ├── POST /api/voice/stt          (Sarvam Saaras v3 -> auto Gemini Audio STT failover)
   ├── POST /api/voice/tts          (2-tier cached Sarvam Bulbul v3 -> auto Gemini 3.8 TTS failover)
   ├── POST /api/voice/understand   (Gemini 3.5 Flash-Lite -> Sarvam-105B strict JSON intent classifier)
   └── POST /api/voice/converse     (Gemini 3.5 Flash-Lite -> Sarvam-105B multi-turn rural helper brain)
```

---

## Submission Artifacts

- `docker-compose.yml` & `Dockerfile` — One-command zero-key startup on port `3000`
- `.env.example` — Complete placeholder list for all 9 optional environment variables
- `docs/pitch-deck.html` & `docs/Mazdoori-Saathi-Pitch-Deck.pdf` — 10-slide, 100%-text-readable pitch deck PDF
- `docs/demo-video-script.md` — 2m 45s live voice-and-screen YouTube demo recording script
