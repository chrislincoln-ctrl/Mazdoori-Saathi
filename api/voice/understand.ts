import { resolveSarvamKeyFromHeader, runUnderstandRequest } from '../../server/voiceCore.js';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    transcript?: string;
    phase?: string;
    currentLanguage?: string;
  };
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'vercel';
  const result = await runUnderstandRequest({
    transcript: String(body.transcript || ''),
    phase: String(body.phase || 'IDLE'),
    currentLanguage: String(body.currentLanguage || 'hi-IN'),
    apiKey: resolveSarvamKeyFromHeader(request.headers.get('x-sarvam-key')),
    clientIp: ip,
  });
  return Response.json(result.body, { status: result.status });
}
