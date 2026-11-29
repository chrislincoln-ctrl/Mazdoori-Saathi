# Mazdoori Saathi (मज़दूरी साथी) — YouTube Live Demo Script (2m 45s)

> **Competition Rule**: Public or Unlisted YouTube video, **maximum 3 minutes (3:00)**, showing a **real live voice interaction** with the product working end to end.  
> *(Keep target runtime around **2 min 35 sec – 2 min 45 sec** so YouTube never pushes you past 3:00.)*

---

## Pre-Recording Checklist (2 Minutes Before Hit Record)

1. **Open the live link**: Open **[https://mazdoorisaathi.vercel.app](https://mazdoorisaathi.vercel.app)** in Google Chrome or Microsoft Edge at `1280×800` or `1440×900` so both panels (BharatPhone 4G + Village Volunteer Console) fit cleanly side by side.
2. **Audio routing**: Make sure your **system speaker volume is ~70%** and your microphone is clear, so your screen recorder (OBS / Windows Clipchamp / Xbox Game Bar) captures BOTH your spoken voice AND Didi's spoken replies.
3. **Click `Reset`** in the top-right bar right before recording so Sunita Devi has no leftover cases from earlier runs (`Live Case Queue (2)` shows only Kamla Devi `#4821` and Shanti Devi `#4794`).
4. **Use **Sunita Devi (Rejected · Hindi)** chip** (green active pill in the top caller bar) and leave `Noisy line: Off` to start.

---

## Exact Shot-by-Shot Script (2 Min 45 Sec Total)

### Scene 1 (0:00 – 0:20) · Problem & Value Hook
- **On Screen**: Full two-panel dashboard (`Mazdoori Saathi` at rest). Cursor highlights **Sunita Devi** + toll-free number `1800-11-6242`.
- **What You Say (to mic)**:
  > "Over 13 crore rural workers depend on MGNREGA wages, yet only 32% get paid on time and 1 in 20 payments fail for technical reasons. Workers like Sunita Devi have a basic 2G feature phone and no internet — losing an entire day's wage every time they visit a bank blind. This is **Mazdoori Saathi** — a free missed-call voice helpline that diagnoses stuck wages and resolves them with a village volunteer."

---

### Scene 2 (0:20 – 1:05) · Live Voice Call 1 + Multi-Question Language Switching
- **Step 1**: Click **Give Missed Call** (`Call` / green button on phone). Let judges hear 2 ringback pulses and see `"5 सेकंड में कॉल आ रही है..."`.
- **Step 2**: When incoming callback rings, click **Answer** (`कॉल उठाएँ`). Wait for Didi's Hindi greeting to finish.
- **Step 3**: Click **Speak · बोलें** and speak into your mic:
  - **You say**: `"मेरा पैसा नहीं आया।"`
- **Step 4**: Didi confirms intent (*"आपकी समस्या है: पैसा नहीं आया, सही है ना?"*). Click **Speak** (or keep **Hands-Free: On** so you don't even click!) and say:
  - **You say**: `"हाँ।"`
- **Step 5**: Didi asks privacy identity gate (*"क्या आप गाँव रामपुर से सुनीता देवी बोल रही हैं?"* — note zero Aadhaar/account numbers revealed yet!).
  - **You say**: `"हाँ, मैं ही हूँ।"`
- **Step 6**: Didi explains plainly why bank returned ₹2,844 and offers to log a complaint.
  - **You say**: `"हाँ, शिकायत दर्ज कर दीजिए।"`
  - *Point out on screen*: 4-digit Case ID is read digit-by-digit, saved in **Live Case Queue** on the right, and **SMS #1** pops into the handset!
- **Step 7 (Same-Call 2nd Question + Language Mirroring!)**: Still inside the SAME call, speak in English:
  - **You say**: `"Okay, one more question. What documents do I need to carry to the bank tomorrow?"`
  - *Point out on screen*: Language pill automatically mirrors to **EN**, and Didi answers in English in the exact same call (passbook, job card, Aadhaar photocopy for BC Sakhi KYC — zero hang-up/redial needed!).
- **What You Say (Brief narration while SMS/Case appears)**:
  > "Notice two things: she never leaked any Aadhaar or bank digits, logged a 4-digit case with an instant SMS, and immediately switched to English to answer my second question in the exact same call."

---

### Scene 3 (1:05 – 1:38) · Closed-Loop Savitri Didi Live Follow-Up Call (Problem Solved!)
- **Action**: Click Sunita Devi's newly created case in **Active Grievance Queue**, scroll/point to **Call Worker Now as Savitri Didi (Solve Live)** in the bottom-right panel, and click it!
- **Wait 1.5s**: Handset rings with **Savitri Didi · Case #XXXX** -> click **Answer**.
- **Listen briefly**: Savitri Didi explains she spoke with the BC Sakhi at Aryavart Gramin Bank and asks to confirm releasing ₹2,844.
- **You say into mic**:
  - `"Okay yes, do my job."`
- **On Screen Payoff**:
  - Case flips immediately to **Resolved** (`Resolved + SMS` count increases).
  - Handset Status Card turns **Green (`Problem Resolved!`)**.
  - **Resolution SMS #2** chimes into the phone's **SMS inbox** (click `SMS` top-right of handset briefly to flash it!).
- **What You Say (Narration)**:
  > "We don't just report bad news — Savitri Didi calls back live, confirms the bank fix, flips the worker's case to Resolved, and sends a confirmation SMS straight to the feature phone."

---

### Scene 4 (1:38 – 2:15) · 2G Noisy Line, Hardware Keypad (3/4/5) & Debug Guardrails
- **Action**:
  1. Switch right panel to **Voice & NLU Debug**.
  2. Click **Noisy line: Off -> On** in the top bar (show rural static resilience) and trigger a speech/keypad turn — point out **5 Safety Guardrails (all Pass)** and the **Sarvam AI + Gemini failover** readout.
  3. Tap hardware keypad **`5` (`धीरे / Slow`)** and **`4` (`फिर से / Repeat`)** on the phone to show built-in accessibility without cluttering tiny feature-phone screens (`3` = No).
  4. Turn **Noisy line: Off**.
- **What You Say**:
  > "On noisy rural lines, if confidence drops below 60% it falls back smoothly to hardware DTMF keys 1 through 5 — including 4 to Repeat and 5 for Slow mode — while our backend fails over automatically from Sarvam AI to Gemini 3.5 Flash-Lite and Gemini 3.8 TTS so the helpline never goes down."

---

### Scene 5 (2:15 – 2:45) · Delay Compensation, Regional Packs & Zero-Key Docker Close
- **Action**:
  1. Switch right panel to **Live Case Queue**.
  2. Click **Kamla Devi (Late · Case #4821)** chip in the top bar -> point out **0.05%/day statutory delay compensation** after Day 16 and **Copy Block-Office Escalation Slip**.
  3. Briefly hover/click **Value & Usability Evidence** tab or the **Voice Adapter** pill in the top bar.
- **What You Say (Closing)**:
  > "Mazdoori Saathi supports Hindi, English, Marathi, Bengali, Telugu, and Tamil, tracks statutory 0.05% delay compensation automatically, and starts in one command via `docker compose up` with zero secret API keys required. Because a missed call should be enough to claim what you earned. Thank you."

---

## Need Me to Edit Your Raw Screen Recording to Under 3 Minutes?
Once you record your screen (`.mp4`, `.mkv`, or `.webm`), drop or share the file path here! Using `ffmpeg` locally, I can:
1. Trim pauses/hesitations to keep runtime strictly **2:30 – 2:55** (`<= 3:00`).
2. Normalize your mic + Didi's spoken audio (`loudnorm`) so every word is crystal clear to judges.
3. Export a clean `1920×1080` H.264 YouTube-ready `.mp4` with optional crisp title/section lower-thirds.
