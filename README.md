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

- **Zero-Key Mode (Default)**: Automatically runs with the Browser Web Speech API (STT), `speechSynthesis` (TTS), synthesized Web Audio ringtones/DTMF/static, working feature-phone keypad, and Type-to-Speak fallback.
- **Optional Sarvam AI Upgrade**: Copy `.env.example` to `.env` and add your `SARVAM_API_KEY` (never commit `.env`) to activate **Sarvam AI Saaras STT** (Indian dialects + Hinglish code-mixing) and **Sarvam AI Bulbul TTS** (warm Indian "Didi" voice). You can also test a local-session key from the top-bar Voice Adapter button without restarting the container.

---

## Local Development (Without Docker)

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
- Run automated tests:
  ```bash
  npm test
  ```

---

## Core Voice Flow & Features

1. **100% Hands-Free Automated Voice + GenAI Intent Router**
   - Click **Hands-Free: On** once → speak naturally (*"Mazdoori Saathi ko shuru kar"*, *"Start Mazdoori Saathi for Lakshmi Bai"*) → auto-dials missed call, auto-answers, auto-detects speech pauses via **Web Audio VAD**, understands messy human Hindi/Hinglish/Marathi via **Sarvam `sarvam-105b-conversations`**, and automatically re-opens the mic after every reply. Press **`Space`** anytime for instant barge-in.
2. **8-Step Missed-Call Callback Simulation**
   - Dial `1800-11-6242` on the tactile feature phone → 2 authentic Indian ringback pulses → call drops → `"Missed call received. Calling you back."` (5-second countdown) → tap **Answer** → calm "Didi" greeting (< 8 seconds).
3. **Identity & Privacy Guardrails**
   - Matches caller SIM and asks `"क्या आप सुनीता देवी, गाँव रामपुर हैं?"` — **reveals nothing before explicit `"हाँ"`**.
   - Unknown callers enter or speak the **last 4 job-card digits** (supports Hindi spoken words like `"सात चार एक दो"`, Devanagari numerals, English digits, or DTMF keypad), read back digit-by-digit for confirmation; 2 failures escalate to a volunteer.
   - **Never collects, speaks, or displays Aadhaar or bank account numbers** and strips bureaucratic jargon (`FTO`, `muster roll`).
4. **All 5 Wage Statuses + Open-Case Priority + Statutory Compensation**
   - **Sunita Devi** (*Rejected*, Hindi): bank mismatch diagnosis → creates 4-digit case, reads ID digit-by-digit, sends confirmation SMS.
   - **Ramesh Yadav** (*Pending*, Hindi): within 15-day statutory window (Amber card).
   - **Lakshmi Bai** (*Paid*, Marathi): switches to Marathi via voice (`"मराठी"`), regional words, or Keypad `2`; enforces **zero-false-paid** ledger verification + data freshness timestamp (Green card).
   - **Mohan Lal** (*Missing*, Hindi): 6 days worked reported, 0 days recorded → offers grievance filing.
   - **Kamla Devi** (*Late + Open Case `#4821`*, Hindi): hears open case status with Savitri Didi **first**, plus auto-calculated statutory delay compensation (**0.05% of unpaid wages per day after Day 16**).
   - **Language Packs**: Hindi & Marathi fully scripted; Bengali (`bn-IN`), Telugu (`te-IN`), and Tamil (`ta-IN`) loaded from modular language-pack configs.
5. **Noisy-Line Resilience, TTS Prompt Cache & Voice Controls**
   - Toggle **Noisy Line: On** to simulate rural static and sub-60% ASR confidence: 1st failure reprompts, 2nd offers **DTMF Keypad (`1` status / `2` Didi)**, 3rd logs a volunteer callback.
   - Server-side **in-memory TTS audio cache** replays fixed prompts in `< 40ms` (saving ~80% TTS cost) with a per-IP rate guard protecting public live links.
   - Silence timers (`6s` reprompt, `12s` callback & close), instant **barge-in** interruption, `"धीरे बोलिए"` (0.72x slow speech), `"फिर से"` (repeat), confirm-before-acting, and 3-failed-intent volunteer handover.
6. **Village Volunteer ("Saathi") Console (VB-G RAM G 2026 SLA) & NLU Debug View**
   - Live case queue persisted in `localStorage` (`Open` → `Assigned` → `Resolved`) with **15-day statutory VB-G RAM G SLA** badges, administrative root-cause tags (`ABPS Bank Mismatch`, `NMMS Attendance Gap`, `Day 16+ Delay Claim`), and **1-click Copy Block-Office Escalation Slip**. Marking a case **Resolved** instantly delivers a localized SMS to the worker's feature phone.
   - Real-time NLU, TTS Cache HIT/Miss & Voice Inspector showing detected language, confidence meter, intent, state machine phase, latency, and active safety guardrails.
7. **1-Click 90-Second Guided Walkthrough**
   - Click **Play 90-second walkthrough** in the top bar to watch the full Sunita Devi flow, noisy-line recovery, and Volunteer Console SMS resolution run automatically.

---

## Deploying to Vercel (Optional Live Link Bonus)

This repo includes native Vite + Vercel Serverless Functions (`api/health.ts`, `api/voice/*`) configured in `vercel.json`:

1. Import this GitHub repository in Vercel (auto-detects Vite + `api/`).
2. *(Optional)* Add `SARVAM_API_KEY` in **Project Settings → Environment Variables** to enable live Sarvam Saaras + Bulbul + GenAI over HTTPS (works without keys in Zero-Key Browser Mode too).
3. Deploy — loads instantly over HTTPS with zero cold starts!

---

## Architecture

```text
React + TypeScript + Tailwind + Framer Motion (Feature Phone + Volunteer Console)
   ├── Core Engine (src/engine/)
   │     ├── nlu.ts                 (Hindi/Marathi/Hinglish/Awadhi rules + multilingual number parser)
   │     └── callStateMachine.ts    (Pure 8-step state machine, silence/noise recovery, guardrails)
   ├── Language & Mock Data (src/data/)
   │     ├── languagePacks.ts       (hi-IN, mr-IN full scripts; bn-IN, te-IN, ta-IN configs)
   │     └── mockJobCards.ts        (Deterministic relative-date records + 0.05%/day formula)
   └── Pluggable Voice Layer (src/voice/)
         ├── voiceAdapter.ts        (Zero-Key Browser Web Speech <-> Sarvam AI proxy)
         └── audioEffects.ts        (Web Audio ringback, ringtone, DTMF, SMS chime, static)

Express Production Server (server/index.ts — Port 3000)
   ├── GET  /api/health
   ├── GET  /api/voice/status       (Reports whether SARVAM_API_KEY is active)
   ├── POST /api/voice/stt          (Proxies audio -> Sarvam Saaras; graceful fallback if key unset)
   ├── POST /api/voice/tts          (Proxies text -> Sarvam Bulbul; graceful fallback if key unset)
   └── Serves compiled Vite SPA (dist/)
```

---

## Submission Artifacts

- `docker-compose.yml` & `Dockerfile` — One-command zero-key startup on port `3000`
- `.env.example` — Optional Sarvam AI environment placeholders
- `render.yaml` — Optional live-link deployment config for Render
- `docs/pitch-deck.html` & `docs/Mazdoori-Saathi-Pitch-Deck.pdf` — Text-first 8-slide pitch deck (100% selectable text)
- `docs/demo-video-script.md` — 2m 45s YouTube recording script
