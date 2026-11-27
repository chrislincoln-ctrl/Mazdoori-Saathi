import { resolveSarvamKeyFromHeader, runConverseRequest } from '../../server/voiceCore.js';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    transcript?: string;
    phase?: string;
    languageCode?: string;
    history?: Array<{ speaker: string; text: string }>;
    workerContext?: {
      verified: boolean;
      workerName?: string;
      village?: string;
      status?: string;
      amountRupees?: number;
      daysWorked?: number;
      daysRecorded?: number;
      openCaseId?: string | null;
      volunteerName?: string;
      delayCompensationRupees?: number;
      workProjectName?: string;
      workCode?: string;
      dailyWageRate?: number;
      worksiteSupervisor?: string;
      gramRozgarSevak?: string;
      implementingAgency?: string;
      bankBranchName?: string;
      fyDaysUsed?: number;
      fyDaysEntitlement?: number;
    };
  };
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'vercel';
  const result = await runConverseRequest({
    transcript: String(body.transcript || ''),
    phase: String(body.phase || 'AWAIT_INTENT'),
    languageCode: String(body.languageCode || 'hi-IN'),
    history: Array.isArray(body.history) ? body.history : [],
    workerContext: body.workerContext,
    apiKey: resolveSarvamKeyFromHeader(request.headers.get('x-sarvam-key')),
    clientIp: ip,
  });
  return Response.json(result.body, { status: result.status });
}
