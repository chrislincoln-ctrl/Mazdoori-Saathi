import { resolveSarvamKeyFromHeader, runTtsRequest } from '../../server/voiceCore.js';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    text?: string;
    languageCode?: string;
    pace?: number;
  };
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'vercel';
  const result = await runTtsRequest({
    text: String(body.text || ''),
    languageCode: String(body.languageCode || 'hi-IN'),
    pace: Number(body.pace || 0.92),
    apiKey: resolveSarvamKeyFromHeader(request.headers.get('x-sarvam-key')),
    clientIp: ip,
  });
  return Response.json(result.body, { status: result.status });
}
