import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildVoiceStatus,
  DEFAULT_LLM_MODEL,
  DEFAULT_STT_MODEL,
  DEFAULT_TTS_MODEL,
  resolveSarvamKeyFromHeader,
  runConverseRequest,
  runSttRequest,
  runTtsRequest,
  runUnderstandRequest,
} from './voiceCore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

app.use(express.json({ limit: '2mb' }));

function clientIp(req: Request): string {
  const fwd = String(req.header('x-forwarded-for') || '').split(',')[0].trim();
  return fwd || req.ip || 'local';
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'mazdoori-saathi',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/voice/status', (req: Request, res: Response) => {
  res.json(buildVoiceStatus(req.header('x-sarvam-key')));
});

app.post('/api/voice/understand', async (req: Request, res: Response) => {
  const result = await runUnderstandRequest({
    transcript: String(req.body?.transcript || ''),
    phase: String(req.body?.phase || 'IDLE'),
    currentLanguage: String(req.body?.currentLanguage || 'hi-IN'),
    apiKey: resolveSarvamKeyFromHeader(req.header('x-sarvam-key')),
    clientIp: clientIp(req),
  });
  res.status(result.status).json(result.body);
});

app.post('/api/voice/converse', async (req: Request, res: Response) => {
  const result = await runConverseRequest({
    transcript: String(req.body?.transcript || ''),
    phase: String(req.body?.phase || 'AWAIT_INTENT'),
    languageCode: String(req.body?.languageCode || 'hi-IN'),
    history: Array.isArray(req.body?.history) ? req.body.history : [],
    workerContext: req.body?.workerContext,
    apiKey: resolveSarvamKeyFromHeader(req.header('x-sarvam-key')),
    clientIp: clientIp(req),
  });
  res.status(result.status).json(result.body);
});

app.post('/api/voice/stt', upload.single('audio'), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ ok: false, error: 'Missing audio file payload.' });
    return;
  }
  const result = await runSttRequest({
    audioBytes: new Uint8Array(req.file.buffer),
    mimeType: req.file.mimetype || 'audio/webm',
    fileName: req.file.originalname || 'utterance.webm',
    languageCode: String(req.body?.language_code || 'unknown'),
    mode: String(req.body?.mode || 'codemix'),
    apiKey: resolveSarvamKeyFromHeader(req.header('x-sarvam-key')),
    clientIp: clientIp(req),
  });
  res.status(result.status).json(result.body);
});

app.post('/api/voice/tts', async (req: Request, res: Response) => {
  const result = await runTtsRequest({
    text: String(req.body?.text || ''),
    languageCode: String(req.body?.languageCode || 'hi-IN'),
    pace: Number(req.body?.pace || 0.92),
    apiKey: resolveSarvamKeyFromHeader(req.header('x-sarvam-key')),
    clientIp: clientIp(req),
  });
  res.status(result.status).json(result.body);
});

// Serve built React SPA in production / Docker
const distDir = path.resolve(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.get('*', (req: Request, res: Response) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'API route not found' });
    return;
  }
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  const configured = Boolean(resolveSarvamKeyFromHeader());
  console.log(
    `[Mazdoori Saathi] Running on http://localhost:${PORT} | Voice mode: ${
      configured
        ? `Sarvam AI (${DEFAULT_STT_MODEL} / ${DEFAULT_TTS_MODEL} / ${DEFAULT_LLM_MODEL})`
        : 'Browser Zero-Key Mode'
    }`
  );
});
