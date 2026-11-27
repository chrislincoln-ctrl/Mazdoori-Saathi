# Mazdoori Saathi — YouTube Demo Video Script (2m 45s)

> **Rule**: Public or unlisted YouTube video, **3 minutes or less**, showing the product working live.  
> **Prep before recording**:
> 1. Put your `SARVAM_API_KEY` in local `.env` (gitignored) and run `npm run dev` (or `docker compose up`) so judges hear natural Indian Hindi & Marathi "Didi" voice via **Sarvam Bulbul TTS** + **Sarvam Saaras STT**.
> 2. Open `http://localhost:3000` (or `5173` in dev) in Chrome at `1280×800` or `1440×900` so both panels fit cleanly side-by-side.
> 3. Click **Reset** in the top bar before hitting record so the Volunteer Console starts clean with Kamla Devi's `#4821` and Shanti Devi's `#4794`.

---

## Shot-by-Shot Script (Target: 2 min 45 sec)

### 0:00 – 0:25 | The Problem & Hook
- **On screen**: Full Mazdoori Saathi two-panel interface (Feature Phone on left, Volunteer Console on right).
- **Voiceover**:
  > "Over 13 crore rural MGNREGA workers are legally entitled to wages within 15 days — yet only 32% are paid on time, and 1 in 20 payments are rejected for technical errors. Workers like Sunita Devi have low literacy, basic feature phones, and no mobile data, so every blind trip to the bank or block office costs a full day's wage. Meet **Mazdoori Saathi** — a free missed-call voice helpline that answers in plain speech and connects stuck wages to a local village volunteer."

### 0:25 – 1:15 | Live Core Flow — Sunita Devi (Rejected Wage, Hindi + Hinglish)
- **Action**:
  1. Ensure **Sunita Devi (Rejected · Hindi)** chip is selected.
  2. Click **Give Missed Call** → let judges hear the 2 Indian ringback pulses and see `"Missed call received. Calling you back."` (5s countdown).
  3. Incoming callback rings → click **Answer**. Let Didi greet in Hindi: *"नमस्कार, मैं मज़दूरी साथी हूँ..."*
  4. Click **Speak** (live mic) and say: **"मेरा पैसा नहीं आया"** *(or Hinglish: **"payment pending hai kya"**)*.
  5. Show **confirm-before-acting**: Didi asks *"आपने कहा: पैसा नहीं आया, सही है?"* → say **"हाँ"**.
  6. Show **privacy identity gate**: Didi asks *"क्या आप सुनीता देवी, गाँव रामपुर हैं?"* (note nothing was revealed before confirmation!) → say **"हाँ"**.
  7. Didi explains in plain speech (no FTO/muster roll jargon!): *"बैंक ने पैसा लौटा दिया, क्योंकि खाता जॉब कार्ड से नहीं मिला। मैं शिकायत दर्ज कर दूँ?"* — Red status card appears with ₹2,844 and data freshness timestamp.
  8. Say **"हाँ"** → Didi creates a 4-digit case, reads the Case ID **digit-by-digit**, names Savitri Didi + callback window, and the **SMS counter pops up**!

### 1:15 – 1:45 | Noisy Rural Line Recovery + Barge-In + Slow Speed
- **Action**:
  1. Click **Voice & NLU Debug** tab on the right panel.
  2. Toggle **Noisy Line: On** in the top bar (judges hear faint rural line static).
  3. Trigger a speech turn → show **confidence dropping below 60% (red bar)** → Didi reprompts *"आवाज़ साफ़ नहीं आई, कृपया दोबारा बोलिए।"*
  4. Second noisy turn → Didi automatically offers **DTMF Keypad fallback (`1` for status, `2` for Didi)**.
  5. Press **`1`** on the tactile feature-phone keypad to recover immediately — and briefly tap **धीरे बोलें (Slow)** or **Barge-in** to show interruption!
  6. Turn **Noisy Line: Off**.

### 1:45 – 2:10 | Instant Language Switch (Marathi) + Returning Caller (#4821)
- **Action**:
  1. Click **Lakshmi Bai (Paid · Marathi)** chip → start missed call / click **Ring now** → Answer → press **`2`** on keypad (or say **"मराठी"**) → Didi switches immediately to Marathi and confirms ₹3,120 Paid (Green card + ledger freshness guardrail).
  2. *(Quick 10s mention)* Point to **Kamla Devi (Late · #4821)** chip (calculates exact 0.05%/day delay compensation after Day 16 and reads open case status first) and **Unknown Number** chip (last 4 job-card digits in Hindi words).

### 2:10 – 2:35 | Closing the Loop — Volunteer ("Saathi") Console → Worker SMS
- **Action**:
  1. Switch right panel back to **Live Case Queue**.
  2. Click Sunita Devi's newly created case → highlight the **Suggested Follow-Up Script** in Hindi + English (and point out **Zero Aadhaar / Bank # Privacy Shield**).
  3. Click **Resolve & SMS** → immediately open the **SMS inbox** on the feature phone to show the localized resolution SMS arriving live!

### 2:35 – 2:45 | Zero-Key Docker Architecture & Wrap-Up
- **Action**: Click the Voice Adapter badge briefly to show **Browser Zero-Key Mode** + **Sarvam AI (Saaras + Bulbul)** pluggable adapter.
- **Voiceover**:
  > "Mazdoori Saathi runs in one Docker command with zero API keys using browser voice, and seamlessly upgrades to Sarvam AI Saaras and Bulbul when configured. Because a missed call should be enough to claim what you earned. Thank you."
