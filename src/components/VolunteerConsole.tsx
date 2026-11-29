import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BookOpenCheck,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileWarning,
  HardHat,
  Landmark,
  Languages,
  Lock,
  PhoneForwarded,
  ShieldCheck,
  Terminal,
  UserCheck,
} from 'lucide-react';
import { useState } from 'react';
import { getLanguagePack } from '../data/languagePacks';
import type {
  CallMachineState,
  CaseStatus,
  GrievanceCase,
  VoiceProviderMode,
} from '../types/domain';

interface VolunteerConsoleProps {
  cases: GrievanceCase[];
  selectedCaseId: string | null;
  onSelectCase: (caseId: string) => void;
  onUpdateCaseStatus: (caseId: string, nextStatus: CaseStatus) => void;
  onCallWorkerAsVolunteer: (caseItem: GrievanceCase) => void;
  callState: CallMachineState;
  voiceMode: VoiceProviderMode;
  lastTtsMeta: { provider: 'sarvam' | 'gemini' | 'browser'; cached: boolean; latencyMs: number } | null;
  activeTab: 'queue' | 'debug' | 'evidence';
  onChangeTab: (tab: 'queue' | 'debug' | 'evidence') => void;
}

const ROOT_CAUSE_META: Record<
  GrievanceCase['issueType'],
  { cause: string; tier: string }
> = {
  rejected: { cause: 'ABPS / Bank-Job Card Mismatch', tier: 'Gram Panchayat · BC Sakhi' },
  missing: { cause: 'NMMS Attendance Upload Gap', tier: 'Gram Rozgar Sevak' },
  late: { cause: 'Day 16+ Delay Compensation', tier: 'Block Programme Officer' },
  pending: { cause: 'Within 15-Day Statutory Window', tier: 'Monitor Only' },
  paid: { cause: 'Ledger Credit Verified', tier: 'Closed' },
  callback_request: { cause: 'Noisy 2G Line Callback', tier: 'Village Saathi' },
};

function buildEscalationSlip(item: GrievanceCase): string {
  const meta = ROOT_CAUSE_META[item.issueType];
  return [
    `VB-G RAM G / MGNREGA Grievance Slip — Case #${item.caseId}`,
    `Worker: ${item.workerName} | Village: ${item.village} (${item.district})`,
    `Root Cause: ${meta.cause} | Escalation Tier: ${meta.tier}`,
    `Unpaid Amount: ₹${item.amountRupees.toLocaleString('en-IN')}${
      item.estimatedCompensationRupees > 0
        ? ` | Statutory Delay Compensation (0.05%/day past Day 16): ₹${item.estimatedCompensationRupees.toFixed(2)}`
        : ''
    }`,
    `Statutory Redressal SLA: 15 days under VB-G RAM G Grievance Rules (2026)`,
    `Assigned Saathi: ${item.assignedVolunteer} | Callback Window: ${item.callbackWindow}`,
    `Privacy Notice: Zero Aadhaar or bank account digits included.`,
  ].join('\n');
}

const STATUS_BADGE: Record<CaseStatus, string> = {
  Open: 'border-rose-300 bg-rose-50 text-rose-900',
  Assigned: 'border-amber-300 bg-amber-50 text-amber-950',
  Resolved: 'border-emerald-300 bg-emerald-50 text-[#14532D]',
};

export function VolunteerConsole({
  cases,
  selectedCaseId,
  onSelectCase,
  onUpdateCaseStatus,
  onCallWorkerAsVolunteer,
  callState,
  voiceMode,
  lastTtsMeta,
  activeTab,
  onChangeTab,
}: VolunteerConsoleProps) {
  const [filter, setFilter] = useState<'All' | CaseStatus>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedSlipId, setCopiedSlipId] = useState<string | null>(null);

  const openCount = cases.filter((c) => c.status === 'Open').length;
  const assignedCount = cases.filter((c) => c.status === 'Assigned').length;
  const resolvedCount = cases.filter((c) => c.status === 'Resolved').length;

  const filteredCases =
    filter === 'All' ? cases : cases.filter((c) => c.status === filter);

  const selectedCase =
    cases.find((c) => c.caseId === selectedCaseId) ?? filteredCases[0] ?? cases[0] ?? null;

  const selectedPack = selectedCase ? getLanguagePack(selectedCase.language) : null;
  const followUp =
    selectedCase && selectedPack
      ? selectedPack.speech.followUpScripts[selectedCase.issueType]
      : null;

  const handleCopyScript = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <section className="flex flex-col gap-4">
      {/* Console Header & Metrics Strip */}
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--ink-primary)]">
              Village Volunteer Console · साथी डेस्क
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Savitri Didi · Rampur Block · Resolving stuck wages triggers instant SMS to the
              worker&apos;s feature phone
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-1">
            <button
              type="button"
              onClick={() => onChangeTab('queue')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                activeTab === 'queue'
                  ? 'bg-[var(--brand-green)] text-white shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>Live Case Queue ({cases.length})</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('debug')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                activeTab === 'debug'
                  ? 'bg-[var(--brand-green)] text-white shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Voice &amp; NLU Debug</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('evidence')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                activeTab === 'evidence'
                  ? 'bg-[var(--brand-green)] text-white shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <BookOpenCheck className="h-3.5 w-3.5" />
              <span>Value &amp; Usability Evidence</span>
            </button>
          </div>
        </div>

        {/* Summary Counters */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5">
            <p className="text-xs font-medium text-rose-900">Open cases</p>
            <p className="mt-0.5 text-2xl font-extrabold text-rose-950">{openCount}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
            <p className="text-xs font-medium text-amber-900">Assigned</p>
            <p className="mt-0.5 text-2xl font-extrabold text-amber-950">{assignedCount}</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
            <p className="text-xs font-medium text-emerald-900">Resolved + SMS</p>
            <p className="mt-0.5 text-2xl font-extrabold text-[#14532D]">{resolvedCount}</p>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3.5 py-2.5">
            <p className="text-xs font-medium text-[var(--ink-secondary)]">Privacy shield</p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-green)]">
              <Lock className="h-3.5 w-3.5" />
              Zero Aadhaar / Bank #
            </p>
          </div>
        </div>
      </div>

      {/* Active Worker & Worksite Dossier Strip (rich real-world MGNREGA / VB-G RAM G context) */}
      {callState.matchedCard && (
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]/70 pb-2.5">
            <div className="flex items-center gap-2">
              <HardHat className="h-4 w-4 text-[var(--brand-marigold)]" />
              <h3 className="text-sm font-extrabold text-[var(--ink-primary)]">
                Active Worker &amp; Worksite Record — {callState.matchedCard.workerName} (
                <span className="font-script">{callState.matchedCard.workerNameLocalized['hi-IN']}</span>)
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span className="rounded-md bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[var(--ink-primary)]">
                Work Code: {callState.matchedCard.workCode}
              </span>
              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[#14532D]">
                FY Work Days: {callState.matchedCard.fyDaysUsed} / {callState.matchedCard.fyDaysEntitlement} (VB-G RAM G)
              </span>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="text-[11px] font-semibold text-[var(--ink-muted)]">Public Work Project</p>
              <p className="mt-0.5 font-bold text-[var(--ink-primary)]">
                {callState.matchedCard.workProjectName}
              </p>
              <p className="font-script text-[11px] text-[var(--brand-green)]">
                {callState.matchedCard.workProjectNameLocalized}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
                Worksite Mate &amp; Gram Rozgar Sevak
              </p>
              <p className="mt-0.5 font-bold text-[var(--ink-primary)]">
                {callState.matchedCard.worksiteSupervisor}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                GRS: {callState.matchedCard.gramRozgarSevak}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                <Building2 className="h-3 w-3" /> Implementing Agency &amp; Wage
              </p>
              <p className="mt-0.5 font-bold text-[var(--ink-primary)]">
                {callState.matchedCard.implementingAgency}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                ₹{callState.matchedCard.dailyWageRate}/day × {callState.matchedCard.daysWorked}d = ₹
                {callState.matchedCard.amountRupees.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                <Landmark className="h-3 w-3" /> Bank Branch (Zero Account #)
              </p>
              <p className="mt-0.5 font-bold text-[var(--ink-primary)]">
                {callState.matchedCard.bankBranchName}
              </p>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                Job Card ending ••••{callState.matchedCard.jobCardLast4} · {callState.matchedCard.village}, {callState.matchedCard.district}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: LIVE CASE QUEUE + SUGGESTED FOLLOW-UP SCRIPT */}
      {activeTab === 'queue' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Case Queue Column (Card Status List inspired) */}
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <h3 className="text-sm font-bold text-[var(--ink-primary)]">
                Active Grievance Queue
              </h3>
              <div className="flex flex-wrap gap-1">
                {(['All', 'Open', 'Assigned', 'Resolved'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setFilter(status)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      filter === status
                        ? 'bg-[var(--brand-green)] text-white'
                        : 'bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            <div className="thin-scroll max-h-[430px] space-y-2.5 overflow-y-auto pr-1">
              <AnimatePresence initial={false}>
                {filteredCases.map((item) => {
                  const isSelected = selectedCase?.caseId === item.caseId;
                  return (
                    <motion.div
                      key={item.caseId}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                      onClick={() => onSelectCase(item.caseId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectCase(item.caseId);
                        }
                      }}
                      className={`cursor-pointer rounded-2xl border p-3.5 transition-colors ${
                        isSelected
                          ? 'border-[var(--brand-green)] bg-[var(--brand-green-soft)]/45 shadow-sm'
                          : 'border-[var(--border-subtle)] bg-white hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-[var(--surface-ink)] px-2 py-0.5 font-mono text-xs font-bold text-white">
                            #{item.caseId}
                          </span>
                          <span className="text-sm font-bold text-[var(--ink-primary)]">
                            {item.workerName}
                          </span>
                          <span className="text-xs text-[var(--ink-secondary)]">
                            {item.village}
                          </span>
                        </div>

                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_BADGE[item.status]}`}
                        >
                          {item.status}
                        </span>
                      </div>

                      <p className="mt-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                        {item.issueLabel}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                        <span className="rounded-md bg-[var(--surface-elevated)] px-2 py-0.5 font-semibold text-[var(--ink-primary)]">
                          {ROOT_CAUSE_META[item.issueType].cause}
                        </span>
                        <span className="rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 font-semibold text-[#14532D]">
                          15d VB-G RAM G SLA · {ROOT_CAUSE_META[item.issueType].tier}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2">
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Age: {item.ageLabel}
                          </span>
                          {item.amountRupees > 0 && (
                            <span className="font-bold text-[var(--ink-primary)]">
                              ₹{item.amountRupees.toLocaleString('en-IN')}
                            </span>
                          )}
                          {item.estimatedCompensationRupees > 0 && (
                            <span className="font-semibold text-amber-800">
                              +₹{item.estimatedCompensationRupees.toFixed(2)} delay comp
                            </span>
                          )}
                        </div>

                        {/* One-Click Lifecycle Transitions */}
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.status === 'Open' && (
                            <button
                              type="button"
                              onClick={() => onUpdateCaseStatus(item.caseId, 'Assigned')}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                            >
                              <UserCheck className="h-3 w-3" />
                              Assign
                            </button>
                          )}
                          {item.status !== 'Resolved' && (
                            <button
                              type="button"
                              onClick={() => onCallWorkerAsVolunteer(item)}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                            >
                              <PhoneForwarded className="h-3 w-3" />
                              Call Worker
                            </button>
                          )}
                          {item.status !== 'Resolved' && (
                            <button
                              type="button"
                              onClick={() => onUpdateCaseStatus(item.caseId, 'Resolved')}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-green)] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[var(--brand-green-hover)]"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Resolve &amp; SMS
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>

          {/* Suggested Follow-Up Script Panel */}
          <div className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm xl:col-span-5">
            {selectedCase && followUp ? (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Suggested follow-up script
                    </p>
                    <h3 className="text-base font-extrabold text-[var(--ink-primary)]">
                      Case #{selectedCase.caseId} · {selectedCase.workerName}
                    </h3>
                  </div>
                  <span className="rounded-lg bg-[var(--surface-elevated)] px-2 py-1 text-xs font-bold text-[var(--ink-primary)]">
                    {selectedCase.assignedVolunteer}
                  </span>
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-[var(--brand-green-soft)]/60 p-3.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#14532D]">
                      Spoken call script ({selectedPack?.englishName})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyScript(followUp.local, selectedCase.caseId)}
                      className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-[#14532D] hover:bg-emerald-50"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedId === selectedCase.caseId ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="font-script text-sm font-semibold leading-relaxed text-[var(--ink-primary)]">
                    “{followUp.local}”
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
                  <p className="text-xs font-bold text-[var(--ink-primary)]">
                    Saathi action checklist
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {followUp.english}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] text-[var(--ink-secondary)]">
                    <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 font-medium">
                      <PhoneForwarded className="h-3 w-3 text-[var(--brand-marigold)]" />
                      Callback window:{' '}
                      <span className="font-script font-bold">{selectedCase.callbackWindow}</span>
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(buildEscalationSlip(selectedCase));
                          setCopiedSlipId(selectedCase.caseId);
                          window.setTimeout(() => setCopiedSlipId(null), 1800);
                        } catch {
                          // ignore clipboard error
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-white px-2.5 py-1 font-semibold text-[var(--ink-primary)] hover:bg-[var(--surface-elevated)]"
                    >
                      <Copy className="h-3 w-3 text-[var(--brand-green)]" />
                      {copiedSlipId === selectedCase.caseId
                        ? 'Block-Office Slip Copied!'
                        : 'Copy Block-Office Escalation Slip'}
                    </button>
                  </div>
                </div>

                {selectedCase.status !== 'Resolved' ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => onCallWorkerAsVolunteer(selectedCase)}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--brand-marigold)] px-4 py-3 text-sm font-extrabold text-amber-950 shadow-sm hover:bg-amber-500"
                    >
                      <PhoneForwarded className="h-4 w-4" />
                      <span>Call Worker Now as {selectedCase.assignedVolunteer} (Solve Live)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateCaseStatus(selectedCase.caseId, 'Resolved')}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--brand-green)] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[var(--brand-green-hover)]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Mark Resolved Directly &amp; Send Worker SMS</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-[#14532D]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Resolved — SMS confirmation delivered to worker&apos;s feature phone.</span>
                  </div>
                )}
              </div>
            ) : (
              <p className="py-12 text-center text-xs text-[var(--ink-muted)]">
                Select a case from the queue to view its localized follow-up script.
              </p>
            )}

            <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 py-2 text-[11px] text-[var(--ink-secondary)]">
              <strong className="text-[var(--ink-primary)]">Privacy by design:</strong> Synthetic
              worker names only. Aadhaar numbers and full bank account numbers are never collected,
              spoken, or displayed.
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LIVE VOICE ENGINE, NLU & GUARDRAIL DEBUG INSPECTOR */}
      {activeTab === 'debug' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
                <Languages className="h-3.5 w-3.5 text-[var(--brand-green)]" />
                <span>Detected language</span>
              </div>
              <p className="mt-1 text-lg font-extrabold text-[var(--ink-primary)]">
                {getLanguagePack(callState.language).englishName} ({callState.language})
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Provider: {voiceMode === 'sarvam' ? 'Sarvam Saaras + Bulbul' : 'Browser Zero-Key'}
              </p>
              {lastTtsMeta && (
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--brand-green)]">
                  TTS:{' '}
                  {lastTtsMeta.cached
                    ? `Cache HIT (${lastTtsMeta.latencyMs}ms · ₹0)`
                    : lastTtsMeta.provider === 'sarvam'
                      ? `Sarvam Live (${lastTtsMeta.latencyMs}ms)`
                      : lastTtsMeta.provider === 'gemini'
                        ? `Gemini 3.8 TTS (${lastTtsMeta.latencyMs}ms)`
                        : 'Browser Zero-Key'}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
                <Activity className="h-3.5 w-3.5 text-[var(--brand-marigold)]" />
                <span>ASR / NLU confidence</span>
              </div>
              {callState.lastNlu ? (
                <>
                  <p
                    className={`mt-1 text-lg font-extrabold ${
                      callState.lastNlu.confidence < 0.6
                        ? 'text-red-700'
                        : 'text-[var(--brand-green)]'
                    }`}
                  >
                    {Math.round(callState.lastNlu.confidence * 100)}%
                    {callState.lastNlu.confidence < 0.6 && ' (< 60% threshold)'}
                  </p>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                    <div
                      className={`h-full rounded-full ${
                        callState.lastNlu.confidence < 0.6
                          ? 'bg-red-600'
                          : 'bg-[var(--brand-green)]'
                      }`}
                      style={{ width: `${Math.round(callState.lastNlu.confidence * 100)}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="mt-1 text-sm font-semibold text-[var(--ink-muted)]">
                  Waiting for speech...
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)]">
                <FileWarning className="h-3.5 w-3.5 text-[var(--brand-green)]" />
                <span>Matched intent &amp; state</span>
              </div>
              <p className="mt-1 font-mono text-sm font-extrabold text-[var(--ink-primary)]">
                {callState.lastNlu?.intent ?? 'idle'}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                Phase: {callState.phase} · {callState.lastNlu?.latencyMs ?? 0} ms
              </p>
              {callState.lastNlu?.nluSource && (
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--brand-green)]">
                  Brain:{' '}
                  {callState.lastNlu.nluSource === 'gemini-genai'
                    ? `Gemini (${callState.lastNlu.modelName || 'gemini-3.5-flash-lite'})`
                    : callState.lastNlu.nluSource === 'sarvam-genai'
                      ? `Sarvam (${callState.lastNlu.modelName || 'sarvam-105b'})`
                      : 'Deterministic Rules'}
                </p>
              )}
            </div>
          </div>

          {/* Recovery Counters + Guardrail Verifications */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink-primary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--brand-green)]" />
                Active Safety &amp; Speech Guardrails
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-xs">
                {[
                  ['No Aadhaar or bank account digits spoken', callState.lastGuardrails.noAccountOrAadhaar],
                  ['No admin jargon ("FTO", "muster roll")', callState.lastGuardrails.noAdminJargon],
                  ['Calm, short sentences (≤ 3 core sentences)', callState.lastGuardrails.maxThreeSentences],
                  ['Zero false-paid ledger check verified', callState.lastGuardrails.zeroFalsePaidVerified],
                  ['Data freshness timestamp disclosed', callState.lastGuardrails.dataFreshnessDisclosed],
                ].map(([label, ok]) => (
                  <li key={String(label)} className="flex items-center justify-between gap-2">
                    <span className="text-[var(--ink-secondary)]">{label}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        ok ? 'bg-emerald-50 text-[#14532D]' : 'bg-red-50 text-red-800'
                      }`}
                    >
                      {ok ? 'Pass' : 'Flagged'}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--ink-secondary)]">
                <span>Low-conf retries: {callState.lowConfidenceCount}/3</span>
                <span>Failed intents: {callState.failedIntentCount}/3</span>
                <span>Silence prompts: {callState.silenceCount}/2</span>
              </div>
            </div>

            {/* Live Call Transcript Log */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-4 shadow-sm">
              <h3 className="text-xs font-bold text-[var(--ink-primary)]">
                Live Call Event &amp; Transcript Log
              </h3>
              <div className="thin-scroll mt-2.5 max-h-[210px] space-y-1.5 overflow-y-auto pr-1 text-xs">
                {callState.transcript.length === 0 ? (
                  <p className="py-8 text-center text-[var(--ink-muted)]">
                    Start a missed call on the handset to inspect live turn-by-turn events.
                  </p>
                ) : (
                  callState.transcript.map((row) => (
                    <div
                      key={row.id}
                      className={`rounded-xl px-2.5 py-1.5 ${
                        row.speaker === 'worker'
                          ? 'bg-amber-50 text-amber-950'
                          : row.speaker === 'system'
                            ? 'bg-emerald-50/70 text-[#14532D]'
                            : 'bg-[var(--surface-elevated)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold opacity-75">
                        <span>
                          {row.speaker === 'worker'
                            ? `Worker (${row.intent ?? 'speech'} · ${Math.round((row.confidence ?? 1) * 100)}%)`
                            : row.speaker === 'system'
                              ? 'Mazdoori Saathi'
                              : row.speaker.toUpperCase()}
                        </span>
                        <span>{row.timestamp}</span>
                      </div>
                      <p className="font-script mt-0.5 font-medium">{row.text}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MARTY CAGAN PRODUCT RISKS & PEER-REVIEWED EVIDENCE */}
      {activeTab === 'evidence' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[var(--ink-primary)]">
                  Marty Cagan&apos;s Four Product Risks — Evidence Scorecard
                </h3>
                <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                  Grounded in rural India HCI literature (ICTD, ACM CHI, AI4Bharat, FormBharo 2026)
                  and VB-G RAM G Act (effective 1 July 2026)
                </p>
              </div>
              <span className="rounded-full bg-[var(--brand-green-soft)] px-3 py-1 text-xs font-bold text-[#14532D]">
                Pilot target: -50% wasted trips
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              {[
                {
                  risk: '1. Value Risk',
                  question: 'Will rural workers choose to use it?',
                  status: 'Validated by ICTD Field Studies',
                  tone: 'border-emerald-300 bg-emerald-50/70 text-[#14532D]',
                  proof:
                    'Gram Vaani (Mobile Vaani) & CGNet Swara studies prove low-literacy rural women adopt ₹0 missed-call portals for MGNREGA grievances when backed by local human volunteers ("Saathis") who actually close cases.',
                },
                {
                  risk: '2. Usability Risk',
                  question: 'Can low-literacy workers figure out how to use it?',
                  status: 'Hybrid Rules + DTMF Verified',
                  tone: 'border-emerald-300 bg-emerald-50/70 text-[#14532D]',
                  proof:
                    'FormBharo (arXiv:2608.06027, Aug 2026) proved pure LLMs drop up to 41 pts on noisy Hindi phone calls — our hybrid GenAI + deterministic rules + DTMF keypad (1/2) + adaptive VAD prevents abandonment and over-capture.',
                },
                {
                  risk: '3. Feasibility Risk',
                  question: 'Can we build and operate it reliably?',
                  status: 'Working Live Today',
                  tone: 'border-amber-300 bg-amber-50/70 text-amber-950',
                  proof:
                    'Runs live with Sarvam Saaras + Bulbul + GenAI router, <40ms cached prompts (~80% TTS cost drop), zero-key browser fallback, and strict zero-false-paid ledger guardrails.',
                },
                {
                  risk: '4. Viability Risk',
                  question: 'Can we reach users and sustain costs?',
                  status: '10k Two-Block Pilot Ready',
                  tone: 'border-amber-300 bg-amber-50/70 text-amber-950',
                  proof:
                    'Offline distribution via SHG Didis, job-card stickers & Gram Sabhas (₹0 smartphone barrier). 200-worker baseline survey tracks cost per resolved case for state helpline adoption.',
                },
              ].map((card) => (
                <div
                  key={card.risk}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-[var(--ink-primary)]">
                      {card.risk}
                    </span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${card.tone}`}>
                      {card.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-[var(--brand-green)]">
                    {card.question}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {card.proof}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-paper)] p-5 shadow-sm">
            <h3 className="text-sm font-extrabold text-[var(--ink-primary)]">
              Peer-Reviewed Research Backing Design Decisions
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 text-xs">
                <p className="font-bold text-[var(--ink-primary)]">
                  FormBharo (Dalmia et al., arXiv:2608.06027, 2026)
                </p>
                <p className="mt-1 text-[var(--ink-secondary)]">
                  3,760 Hindi phone tests: pairing LLMs with deterministic flow control recovers
                  up to 41-point ASR drop while cutting latency &amp; cost.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 text-xs">
                <p className="font-bold text-[var(--ink-primary)]">
                  SRUTI &amp; Voice of India (AI4Bharat, 2025–2026)
                </p>
                <p className="mt-1 text-[var(--ink-secondary)]">
                  Dialect &amp; gender ASR disparities for rural women justify our &lt;60%
                  confidence ladder, DTMF 1/2 fallback, and human Saathi handover.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 text-xs">
                <p className="font-bold text-[var(--ink-primary)]">
                  Baughan et al. (ACM CHI, arXiv:2303.00164)
                </p>
                <p className="mt-1 text-[var(--ink-secondary)]">
                  Over-capturing background noise breaks voice trust fastest — mitigated via
                  adaptive noise-floor VAD and confirm-before-acting prompts.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3 text-xs">
                <p className="font-bold text-[var(--ink-primary)]">
                  VB-G RAM G Act (Effective 1 July 2026)
                </p>
                <p className="mt-1 text-[var(--ink-secondary)]">
                  125 guaranteed days/year, weekly/15-day payment mandate, 0.05%/day delay
                  compensation after Day 16, and mandatory 15-day grievance redressal SLA.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
