import type { GrievanceCase, MockJobCard, SupportedLanguage } from '../types/domain';

export const HELPLINE_NUMBER = '1800-11-6242';
export const UNKNOWN_CALLER_PHONE = '+91 98390 99999';

/**
 * Deterministic mock job cards covering all 5 wage statuses
 * (Rejected, Pending, Paid in Marathi, Missing, Late + Open Case #4821).
 * Dates are computed dynamically relative to today.
 * Privacy guarantee: fake names only; NEVER stores Aadhaar or bank account numbers.
 */
export const MOCK_JOB_CARDS: MockJobCard[] = [
  {
    id: 'sunita-devi',
    phoneNumber: '+91 98390 11201',
    jobCardLast4: '7412',
    workerName: 'Sunita Devi',
    workerNameLocalized: {
      'hi-IN': 'सुनीता देवी',
      'en-IN': 'Sunita Devi',
      'mr-IN': 'सुनीता देवी',
      'bn-IN': 'সুনীতা দেবী',
      'te-IN': 'సునీతా దేవి',
      'ta-IN': 'சுனிதா தேவி',
    },
    age: 34,
    village: 'Rampur',
    villageLocalized: {
      'hi-IN': 'रामपुर',
      'en-IN': 'Rampur',
      'mr-IN': 'रामपूर',
      'bn-IN': 'রামপুর',
      'te-IN': 'రాంపూర్',
      'ta-IN': 'ராம்பூர்',
    },
    district: 'Sitapur',
    state: 'Uttar Pradesh',
    preferredLanguage: 'hi-IN',
    status: 'rejected',
    amountRupees: 2844,
    daysWorked: 12,
    daysRecorded: 12,
    workCompletedOffsetDays: -14,
    statusDateOffsetDays: -4,
    dataSyncedHoursAgo: 2,
    ledgerVerified: true,
    assignedVolunteer: 'Savitri Didi',
    assignedVolunteerLocalized: {
      'hi-IN': 'सावित्री दीदी',
      'en-IN': 'Savitri Didi',
      'mr-IN': 'सावित्री ताई',
      'bn-IN': 'সাবিত্রী দিদি',
      'te-IN': 'సావిత్రి అక్క',
      'ta-IN': 'சாவித்திரி அக்கா',
    },
    issueSummary: 'Bank returned payment — account details did not match job card',
    demoTag: 'Rejected · Hindi',
    workProjectName: 'Amrit Sarovar Village Pond Excavation',
    workProjectNameLocalized: 'अमृत सरोवर तालाब खुदाई कार्य',
    workCode: 'UP-STP-2026-0412',
    dailyWageRate: 237,
    worksiteSupervisor: 'Rameshwar Prasad (Worksite Mate)',
    gramRozgarSevak: 'Anil Kumar Verma (GRS)',
    implementingAgency: 'Gram Panchayat Rampur',
    bankBranchName: 'Aryavart Gramin Bank, Rampur Branch',
    fyDaysUsed: 42,
    fyDaysEntitlement: 125,
  },
  {
    id: 'ramesh-yadav',
    phoneNumber: '+91 98390 11202',
    jobCardLast4: '3056',
    workerName: 'Ramesh Yadav',
    workerNameLocalized: {
      'hi-IN': 'रमेश यादव',
      'en-IN': 'Ramesh Yadav',
      'mr-IN': 'रमेश यादव',
      'bn-IN': 'রমেশ যাদব',
      'te-IN': 'రమేష్ యాదవ్',
      'ta-IN': 'ரமேஷ் யாதவ்',
    },
    age: 41,
    village: 'Rampur',
    villageLocalized: {
      'hi-IN': 'रामपुर',
      'en-IN': 'Rampur',
      'mr-IN': 'रामपूर',
      'bn-IN': 'রামপুর',
      'te-IN': 'రాంపూర్',
      'ta-IN': 'ராம்பூர்',
    },
    district: 'Sitapur',
    state: 'Uttar Pradesh',
    preferredLanguage: 'hi-IN',
    status: 'pending',
    amountRupees: 1896,
    daysWorked: 8,
    daysRecorded: 8,
    workCompletedOffsetDays: -6,
    statusDateOffsetDays: 9,
    dataSyncedHoursAgo: 1,
    ledgerVerified: true,
    assignedVolunteer: 'Savitri Didi',
    assignedVolunteerLocalized: {
      'hi-IN': 'सावित्री दीदी',
      'en-IN': 'Savitri Didi',
      'mr-IN': 'सावित्री ताई',
      'bn-IN': 'সাবিত্রী দিদি',
      'te-IN': 'సావిత్రి అక్క',
      'ta-IN': 'சாவித்திரி அக்கா',
    },
    issueSummary: 'Within 15-day statutory window — processing normally',
    demoTag: 'Pending · Hindi',
    workProjectName: 'Rampur–Kheri Interlocking Link Road Construction',
    workProjectNameLocalized: 'रामपुर–खेरी इंटरलॉकिंग सड़क निर्माण',
    workCode: 'UP-STP-2026-0418',
    dailyWageRate: 237,
    worksiteSupervisor: 'Suresh Pal (Worksite Mate)',
    gramRozgarSevak: 'Anil Kumar Verma (GRS)',
    implementingAgency: 'Gram Panchayat Rampur',
    bankBranchName: 'State Bank of India, Sitapur Rural CSP',
    fyDaysUsed: 36,
    fyDaysEntitlement: 125,
  },
  {
    id: 'lakshmi-bai',
    phoneNumber: '+91 98220 44109',
    jobCardLast4: '6290',
    workerName: 'Lakshmi Bai',
    workerNameLocalized: {
      'hi-IN': 'लक्ष्मी बाई',
      'en-IN': 'Lakshmi Bai',
      'mr-IN': 'लक्ष्मीबाई',
      'bn-IN': 'লক্ষ্মী বাই',
      'te-IN': 'లక్ష్మీబాయి',
      'ta-IN': 'லட்சுமி பாய்',
    },
    age: 38,
    village: 'Deoli',
    villageLocalized: {
      'hi-IN': 'देवली',
      'en-IN': 'Deoli',
      'mr-IN': 'देवळी',
      'bn-IN': 'দেওলি',
      'te-IN': 'దేవళి',
      'ta-IN': 'தேவளி',
    },
    district: 'Wardha',
    state: 'Maharashtra',
    preferredLanguage: 'mr-IN',
    status: 'paid',
    amountRupees: 3120,
    daysWorked: 10,
    daysRecorded: 10,
    workCompletedOffsetDays: -12,
    statusDateOffsetDays: -3,
    dataSyncedHoursAgo: 1,
    ledgerVerified: true,
    assignedVolunteer: 'Meera Tai',
    assignedVolunteerLocalized: {
      'hi-IN': 'मीरा दीदी',
      'en-IN': 'Meera Tai',
      'mr-IN': 'मीरा ताई',
      'bn-IN': 'মীরা দিদি',
      'te-IN': 'మీరా అక్క',
      'ta-IN': 'மீரா அக்கா',
    },
    issueSummary: 'Wage credited to worker bank account — verified ledger match',
    demoTag: 'Paid · Marathi',
    workProjectName: 'Farm Bunding & Check-Dam Desilting',
    workProjectNameLocalized: 'शेतबांध व नाला खोलीकरण काम',
    workCode: 'MH-WRD-2026-0891',
    dailyWageRate: 312,
    worksiteSupervisor: 'Prakash Deshmukh (Worksite Mate)',
    gramRozgarSevak: 'Sunil Pawar (GRS)',
    implementingAgency: 'Gram Panchayat Deoli',
    bankBranchName: 'Vidarbha Konkan Gramin Bank, Deoli',
    fyDaysUsed: 58,
    fyDaysEntitlement: 125,
  },
  {
    id: 'mohan-lal',
    phoneNumber: '+91 98390 11204',
    jobCardLast4: '9183',
    workerName: 'Mohan Lal',
    workerNameLocalized: {
      'hi-IN': 'मोहन लाल',
      'en-IN': 'Mohan Lal',
      'mr-IN': 'मोहन लाल',
      'bn-IN': 'মোহন লাল',
      'te-IN': 'మోహన్ లాల్',
      'ta-IN': 'மோகன் லால்',
    },
    age: 46,
    village: 'Rampur',
    villageLocalized: {
      'hi-IN': 'रामपुर',
      'en-IN': 'Rampur',
      'mr-IN': 'रामपूर',
      'bn-IN': 'রামপুর',
      'te-IN': 'రాంపూర్',
      'ta-IN': 'ராம்பூர்',
    },
    district: 'Sitapur',
    state: 'Uttar Pradesh',
    preferredLanguage: 'hi-IN',
    status: 'missing',
    amountRupees: 1422,
    daysWorked: 6,
    daysRecorded: 0,
    workCompletedOffsetDays: -11,
    statusDateOffsetDays: -11,
    dataSyncedHoursAgo: 3,
    ledgerVerified: true,
    assignedVolunteer: 'Savitri Didi',
    assignedVolunteerLocalized: {
      'hi-IN': 'सावित्री दीदी',
      'en-IN': 'Savitri Didi',
      'mr-IN': 'सावित्री ताई',
      'bn-IN': 'সাবিত্রী দিদি',
      'te-IN': 'సావిత్రి అక్క',
      'ta-IN': 'சாவித்திரி அக்கா',
    },
    issueSummary: 'Worker reported 6 work days, 0 days found in attendance record',
    demoTag: 'Missing · Hindi',
    workProjectName: 'Sharda Irrigation Canal Desilting',
    workProjectNameLocalized: 'शारदा सिंचाई नहर सफ़ाई कार्य',
    workCode: 'UP-STP-2026-0425',
    dailyWageRate: 237,
    worksiteSupervisor: 'Dinesh Tiwari (Worksite Mate)',
    gramRozgarSevak: 'Anil Kumar Verma (GRS)',
    implementingAgency: 'Block Irrigation Wing & GP Rampur',
    bankBranchName: 'Aryavart Gramin Bank, Rampur Branch',
    fyDaysUsed: 29,
    fyDaysEntitlement: 125,
  },
  {
    id: 'kamla-devi',
    phoneNumber: '+91 98390 11205',
    jobCardLast4: '5540',
    workerName: 'Kamla Devi',
    workerNameLocalized: {
      'hi-IN': 'कमला देवी',
      'en-IN': 'Kamla Devi',
      'mr-IN': 'कमला देवी',
      'bn-IN': 'কমলা দেবী',
      'te-IN': 'కమలా దేవి',
      'ta-IN': 'கமலா தேவி',
    },
    age: 39,
    village: 'Rampur',
    villageLocalized: {
      'hi-IN': 'रामपुर',
      'en-IN': 'Rampur',
      'mr-IN': 'रामपूर',
      'bn-IN': 'রামপুর',
      'te-IN': 'రాంపూర్',
      'ta-IN': 'ராம்பூர்',
    },
    district: 'Sitapur',
    state: 'Uttar Pradesh',
    preferredLanguage: 'hi-IN',
    status: 'late',
    amountRupees: 2370,
    daysWorked: 10,
    daysRecorded: 10,
    workCompletedOffsetDays: -24,
    statusDateOffsetDays: -24,
    dataSyncedHoursAgo: 2,
    ledgerVerified: true,
    existingOpenCaseId: '4821',
    assignedVolunteer: 'Savitri Didi',
    assignedVolunteerLocalized: {
      'hi-IN': 'सावित्री दीदी',
      'en-IN': 'Savitri Didi',
      'mr-IN': 'सावित्री ताई',
      'bn-IN': 'সাবিত্রী দিদি',
      'te-IN': 'సావిత్రి అక్క',
      'ta-IN': 'சாவித்திரி அக்கா',
    },
    issueSummary: 'Unpaid for 24 days (8 days past Day 16) — eligible for delay compensation',
    demoTag: 'Late · Case #4821',
    workProjectName: 'Village Plantation & Rainwater Soak-Pit Trenching',
    workProjectNameLocalized: 'ग्राम वृक्षारोपण एवं जल संचय गड्ढा कार्य',
    workCode: 'UP-STP-2026-0394',
    dailyWageRate: 237,
    worksiteSupervisor: 'Rekha Devi (Mahila Mate)',
    gramRozgarSevak: 'Anil Kumar Verma (GRS)',
    implementingAgency: 'Gram Panchayat Rampur',
    bankBranchName: 'India Post Payments Bank, Rampur Dakghar',
    fyDaysUsed: 64,
    fyDaysEntitlement: 125,
  },
];

/**
 * MGNREGA / VB-G RAM G Delay Compensation Formula:
 * 0.05% of unpaid wages per day after day 16.
 */
export function calculateDelayCompensation(
  unpaidAmountRupees: number,
  daysSinceWorkCompleted: number
): { eligibleDays: number; compensationRupees: number } {
  const eligibleDays = Math.max(0, daysSinceWorkCompleted - 16);
  const raw = unpaidAmountRupees * 0.0005 * eligibleDays;
  return {
    eligibleDays,
    compensationRupees: Math.round(raw * 100) / 100,
  };
}

/**
 * Formats a date relative to today in the caller's language.
 */
export function formatRelativeDate(offsetDays: number, lang: SupportedLanguage): string {
  const target = new Date();
  target.setDate(target.getDate() + offsetDays);
  try {
    return new Intl.DateTimeFormat(lang, {
      day: 'numeric',
      month: 'long',
    }).format(target);
  } catch {
    return target.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
  }
}

export function findCardByPhone(phone: string): MockJobCard | null {
  const clean = phone.replace(/\D/g, '').slice(-10);
  return (
    MOCK_JOB_CARDS.find((c) => c.phoneNumber.replace(/\D/g, '').slice(-10) === clean) ?? null
  );
}

export function findCardByLast4(last4: string): MockJobCard | null {
  const clean = last4.replace(/\D/g, '').slice(-4);
  if (clean.length !== 4) return null;
  return MOCK_JOB_CARDS.find((c) => c.jobCardLast4 === clean) ?? null;
}

export function getInitialSeedCases(): GrievanceCase[] {
  const twoDaysAgo = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString();
  const oneDayAgo = new Date(Date.now() - 18 * 60 * 60 * 1000).toISOString();
  const kamlaComp = calculateDelayCompensation(2370, 24);

  return [
    {
      caseId: '4821',
      workerName: 'Kamla Devi',
      phoneNumber: '+91 98390 11205',
      village: 'Rampur',
      district: 'Sitapur, UP',
      language: 'hi-IN',
      issueType: 'late',
      issueLabel: 'Payment delayed 24 days (compensation eligible)',
      amountRupees: 2370,
      daysLate: 24,
      estimatedCompensationRupees: kamlaComp.compensationRupees,
      createdAtIso: twoDaysAgo,
      ageLabel: '1d 12h',
      status: 'Assigned',
      assignedVolunteer: 'Savitri Didi',
      callbackWindow: 'कल सुबह दस से बारह बजे',
      notes: 'Block office follow-up queued for delay compensation claim after Day 16.',
    },
    {
      caseId: '4794',
      workerName: 'Shanti Devi',
      phoneNumber: '+91 98390 11299',
      village: 'Kheri',
      district: 'Sitapur, UP',
      language: 'hi-IN',
      issueType: 'rejected',
      issueLabel: 'Bank rejected wage — name mismatch with job card',
      amountRupees: 2133,
      daysLate: 19,
      estimatedCompensationRupees: 0,
      createdAtIso: oneDayAgo,
      ageLabel: '18h',
      status: 'Open',
      assignedVolunteer: 'Savitri Didi',
      callbackWindow: 'आज शाम चार से छह बजे',
      notes: 'Needs BC Sakhi passbook check and Aadhaar-seeding confirmation.',
    },
  ];
}
