import { getInitialSeedCases } from '../data/mockJobCards';
import type { GrievanceCase, SmsMessage } from '../types/domain';

const CASES_KEY = 'mazdoori_saathi_cases_v1';
const SMS_KEY = 'mazdoori_saathi_sms_v1';

export function loadCases(): GrievanceCase[] {
  if (typeof window === 'undefined') return getInitialSeedCases();
  try {
    const raw = window.localStorage.getItem(CASES_KEY);
    if (!raw) return getInitialSeedCases();
    const parsed = JSON.parse(raw) as GrievanceCase[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : getInitialSeedCases();
  } catch {
    return getInitialSeedCases();
  }
}

export function saveCases(cases: GrievanceCase[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CASES_KEY, JSON.stringify(cases));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSmsMessages(): SmsMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SmsMessage[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSmsMessages(messages: SmsMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SMS_KEY, JSON.stringify(messages));
  } catch {
    // ignore
  }
}

export function resetDemoStorage(): { cases: GrievanceCase[]; sms: SmsMessage[] } {
  const seed = getInitialSeedCases();
  saveCases(seed);
  saveSmsMessages([]);
  return { cases: seed, sms: [] };
}
