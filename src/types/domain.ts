export type SupportedLanguage = 'hi-IN' | 'en-IN' | 'mr-IN' | 'bn-IN' | 'te-IN' | 'ta-IN';

export type WageStatus = 'paid' | 'pending' | 'rejected' | 'missing' | 'late';

export type CaseStatus = 'Open' | 'Assigned' | 'Resolved';

export type VoiceProviderMode = 'sarvam' | 'browser-zero-key';

export type IntentType =
  | 'wage_status'
  | 'complaint'
  | 'repeat'
  | 'slower'
  | 'volunteer'
  | 'goodbye'
  | 'confirm_yes'
  | 'confirm_no'
  | 'switch_language'
  | 'digits_input'
  | 'unknown';

export type CallPhase =
  | 'IDLE'
  | 'DIALING_MISSED'
  | 'CALLBACK_WAIT'
  | 'INCOMING_RING'
  | 'GREETING'
  | 'AWAIT_INTENT'
  | 'CONFIRM_INTENT'
  | 'VERIFY_IDENTITY'
  | 'ASK_JOB_CARD_DIGITS'
  | 'CONFIRM_JOB_CARD_DIGITS'
  | 'DELIVER_STATUS'
  | 'OFFER_COMPLAINT'
  | 'CASE_CREATED'
  | 'ASK_ANYTHING_ELSE'
  | 'KEYPAD_FALLBACK'
  | 'VOLUNTEER_HANDOVER'
  | 'FOLLOWUP_RESOLUTION'
  | 'ENDED';

/**
 * Privacy-first mock job card record.
 * NEVER stores Aadhaar numbers or bank account numbers.
 */
export interface MockJobCard {
  id: string;
  phoneNumber: string;
  jobCardLast4: string;
  workerName: string;
  workerNameLocalized: Record<SupportedLanguage, string>;
  age: number;
  village: string;
  villageLocalized: Record<SupportedLanguage, string>;
  district: string;
  state: string;
  preferredLanguage: SupportedLanguage;
  status: WageStatus;
  amountRupees: number;
  daysWorked: number;
  daysRecorded: number;
  /** Offset in days relative to today (negative = in the past, positive = in the future) */
  workCompletedOffsetDays: number;
  /** For paid: days ago credited; for pending: days ahead due; for late: total days elapsed */
  statusDateOffsetDays: number;
  /** Freshness of government portal mirror in hours */
  dataSyncedHoursAgo: number;
  /** Strict zero-false-paid verification flag */
  ledgerVerified: boolean;
  /** Optional pre-existing open case ID (e.g., Kamla Devi #4821) */
  existingOpenCaseId?: string;
  assignedVolunteer: string;
  assignedVolunteerLocalized: Record<SupportedLanguage, string>;
  issueSummary: string;
  demoTag: string;
  /** Rich field-level worksite & supervision metadata (still zero Aadhaar or bank account #) */
  workProjectName: string;
  workProjectNameLocalized: string;
  workCode: string;
  dailyWageRate: number;
  worksiteSupervisor: string;
  gramRozgarSevak: string;
  implementingAgency: string;
  bankBranchName: string;
  fyDaysUsed: number;
  fyDaysEntitlement: number;
}

export interface GrievanceCase {
  caseId: string;
  workerName: string;
  phoneNumber: string;
  village: string;
  district: string;
  language: SupportedLanguage;
  issueType: WageStatus | 'callback_request';
  issueLabel: string;
  amountRupees: number;
  daysLate: number;
  estimatedCompensationRupees: number;
  createdAtIso: string;
  ageLabel: string;
  status: CaseStatus;
  assignedVolunteer: string;
  callbackWindow: string;
  notes: string;
  resolutionSmsSent?: boolean;
}

export interface SmsMessage {
  id: string;
  toPhone: string;
  workerName: string;
  caseId?: string;
  timestamp: string;
  text: string;
  language: SupportedLanguage;
  kind: 'case_created' | 'case_resolved' | 'callback_scheduled';
  read: boolean;
}

export interface NluResult {
  rawTranscript: string;
  normalizedTranscript: string;
  intent: IntentType;
  confidence: number;
  detectedLanguage: SupportedLanguage;
  requestedLanguage?: SupportedLanguage;
  extractedDigits?: string;
  matchedPhrase?: string;
  noisyDegraded: boolean;
  latencyMs: number;
  nluSource?: 'gemini-genai' | 'sarvam-genai' | 'local-rules';
  modelName?: string;
}

export interface UnderstandResult {
  action: 'start_call' | 'in_call_intent' | 'ignore';
  callerId:
    | 'sunita-devi'
    | 'ramesh-yadav'
    | 'lakshmi-bai'
    | 'mohan-lal'
    | 'kamla-devi'
    | 'unknown'
    | null;
  intent: IntentType;
  requestedLanguage: SupportedLanguage | null;
  extractedDigits: string | null;
  confidence: number;
  provider: 'gemini-genai' | 'sarvam-genai' | 'local-rules';
  model?: string;
  latencyMs: number;
}

export interface StatusCardDisplay {
  status: WageStatus;
  tone: 'green' | 'amber' | 'red';
  title: string;
  amountRupees: number;
  primaryDateLabel: string;
  nextStep: string;
  dataFreshnessLabel: string;
  delayCompensationRupees?: number;
  daysOverdue?: number;
  caseId?: string;
}

export interface TranscriptEntry {
  id: string;
  speaker: 'system' | 'worker' | 'dtmf' | 'event';
  text: string;
  language: SupportedLanguage;
  timestamp: string;
  confidence?: number;
  intent?: IntentType;
}

export interface GuardrailCheck {
  noAccountOrAadhaar: boolean;
  noAdminJargon: boolean;
  maxThreeSentences: boolean;
  zeroFalsePaidVerified: boolean;
  dataFreshnessDisclosed: boolean;
}

export interface CallMachineState {
  phase: CallPhase;
  callMode?: 'helpline' | 'volunteer_followup';
  language: SupportedLanguage;
  callerPhone: string;
  matchedCard: MockJobCard | null;
  identityVerified: boolean;
  pendingIntent: IntentType | null;
  pendingConfirmText: string | null;
  pendingDigits: string | null;
  activeCaseId: string | null;
  speechRate: number;
  lastSystemSpoken: string;
  statusCard: StatusCardDisplay | null;
  lowConfidenceCount: number;
  failedIntentCount: number;
  identityFailCount: number;
  silenceCount: number;
  noisyLine: boolean;
  lastNlu: NluResult | null;
  lastGuardrails: GuardrailCheck;
  transcript: TranscriptEntry[];
}

export interface VoiceStatusResponse {
  sarvamConfigured: boolean;
  geminiConfigured?: boolean;
  sttModel: string;
  ttsModel: string;
  speaker: string;
  llmModel?: string;
  mode: VoiceProviderMode;
}
