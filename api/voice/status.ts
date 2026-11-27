import { buildVoiceStatus } from '../../server/voiceCore.js';

export function GET(request: Request) {
  return Response.json(buildVoiceStatus(request.headers.get('x-sarvam-key')));
}
