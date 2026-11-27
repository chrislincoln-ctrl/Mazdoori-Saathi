import { resolveSarvamKeyFromHeader, runSttRequest } from '../../server/voiceCore.js';

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const audioEntry = form?.get('audio');
  if (!audioEntry || !(audioEntry instanceof Blob)) {
    return Response.json({ ok: false, error: 'Missing audio file payload.' }, { status: 400 });
  }

  const audioBytes = new Uint8Array(await audioEntry.arrayBuffer());
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'vercel';
  const fileName = 'name' in audioEntry && typeof audioEntry.name === 'string' ? audioEntry.name : 'utterance.webm';

  const result = await runSttRequest({
    audioBytes,
    mimeType: audioEntry.type || 'audio/webm',
    fileName,
    languageCode: String(form?.get('language_code') || 'unknown'),
    mode: String(form?.get('mode') || 'codemix'),
    apiKey: resolveSarvamKeyFromHeader(request.headers.get('x-sarvam-key')),
    clientIp: ip,
  });
  return Response.json(result.body, { status: result.status });
}
