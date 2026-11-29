import type { SupportedLanguage, WageStatus } from '../types/domain';

export interface LanguagePack {
  code: SupportedLanguage;
  nativeName: string;
  englishName: string;
  shortLabel: string;
  scriptFamily: string;
  isFullScripted: boolean;
  callbackWindowText: string;
  digitsSpoken: Record<string, string>;
  ui: {
    missedCallReceived: string;
    callingBackIn: (sec: number) => string;
    incomingCallback: string;
    answerButton: string;
    endCallButton: string;
    repeatButton: string;
    slowButton: string;
    normalSpeedButton: string;
    listeningLabel: string;
    checkingLabel: string;
    speakingLabel: string;
    dataFreshness: (hours: number) => string;
    statusTitles: Record<WageStatus, string>;
    nextSteps: Record<WageStatus, string>;
    quickUtterances: Array<{ label: string; text: string }>;
  };
  speech: {
    greeting: string;
    languageSwitched: string;
    confirmIdentity: (name: string, village: string) => string;
    askJobCardLast4: string;
    confirmJobCardDigits: (spokenDigits: string) => string;
    jobCardNotFound: string;
    openCaseFirst: (caseIdSpoken: string, volunteerName: string) => string;
    confirmIntentPhrase: (spokenSummary: string) => string;
    statusPaid: (amount: number, date: string) => string;
    statusPaidUnverifiedGuardrail: string;
    statusPending: (workDate: string, dueDate: string) => string;
    statusRejected: string;
    statusMissing: (days: number) => string;
    statusLate: (compensation: number, extraDays: number) => string;
    offerComplaint: string;
    caseCreated: (spokenCaseId: string, volunteer: string, windowText: string) => string;
    askAnythingElse: string;
    goodbye: string;
    lowConfidenceReprompt: string;
    offerKeypadFallback: string;
    silenceReprompt: string;
    silenceGoodbye: string;
    volunteerHandover: (volunteer: string, windowText: string) => string;
    slowedConfirmation: string;
    smsCaseCreated: (caseId: string, volunteer: string, windowText: string) => string;
    smsCaseResolved: (caseId: string, workerName: string, amount: number) => string;
    smsCallbackScheduled: (volunteer: string, windowText: string) => string;
    followUpScripts: Record<WageStatus | 'callback_request', { local: string; english: string }>;
  };
}

export function spellDigitsInLanguage(digits: string, pack: LanguagePack): string {
  return digits
    .replace(/\D/g, '')
    .split('')
    .map((d) => pack.digitsSpoken[d] ?? d)
    .join(', ');
}

/**
 * Hindi (hi-IN) & Marathi (mr-IN) are fully scripted end-to-end.
 * Bengali (bn-IN), Telugu (te-IN), and Tamil (ta-IN) load from modular language-pack configs.
 */
export const LANGUAGE_PACKS: Record<SupportedLanguage, LanguagePack> = {
  'hi-IN': {
    code: 'hi-IN',
    nativeName: 'हिन्दी',
    englishName: 'Hindi',
    shortLabel: 'HI',
    scriptFamily: 'Devanagari',
    isFullScripted: true,
    callbackWindowText: 'कल सुबह दस से बारह बजे',
    digitsSpoken: {
      '0': 'शून्य',
      '1': 'एक',
      '2': 'दो',
      '3': 'तीन',
      '4': 'चार',
      '5': 'पाँच',
      '6': 'छह',
      '7': 'सात',
      '8': 'आठ',
      '9': 'नौ',
    },
    ui: {
      missedCallReceived: 'मिस्ड कॉल मिल गई। हम अभी वापस कॉल कर रहे हैं।',
      callingBackIn: (sec) => `${sec} सेकंड में कॉल आ रही है...`,
      incomingCallback: 'मज़दूरी साथी से कॉल आ रही है',
      answerButton: 'कॉल उठाएँ',
      endCallButton: 'कॉल काटें',
      repeatButton: 'फिर से सुनें',
      slowButton: 'धीरे बोलें',
      normalSpeedButton: 'सामान्य गति',
      listeningLabel: 'सुन रही हूँ...',
      checkingLabel: 'रिकॉर्ड देख रही हूँ...',
      speakingLabel: 'दीदी बोल रही हैं',
      dataFreshness: (h) => `रिकॉर्ड ${h} घंटे पहले अपडेट हुआ`,
      statusTitles: {
        paid: 'मज़दूरी जमा हो गई',
        pending: 'पैसा प्रक्रिया में है',
        rejected: 'बैंक से पैसा वापस लौटा',
        missing: 'हाज़िरी रिकॉर्ड में नहीं मिली',
        late: '15 दिन से अधिक देरी — मुआवज़ा लागू',
      },
      nextSteps: {
        paid: 'आप बैंक या बीसी सखी से पासबुक अपडेट करा सकती हैं।',
        pending: 'अभी बैंक या ब्लॉक जाने की ज़रूरत नहीं है।',
        rejected: 'सावित्री दीदी शिकायत दर्ज कर खाता मिलान कराएँगी।',
        missing: 'दीदी ग्राम रोज़गार सेवक से हाज़िरी जाँच कराएँगी।',
        late: 'सावित्री दीदी देरी का मुआवज़ा दिलाने में मदद करेंगी।',
      },
      quickUtterances: [
        { label: 'मेरा पैसा नहीं आया', text: 'मेरा पैसा नहीं आया' },
        { label: 'हाँ, सही है', text: 'हाँ' },
        { label: 'नहीं', text: 'नहीं' },
        { label: 'मराठी बोलो', text: 'मराठी' },
        { label: 'English', text: 'English' },
        { label: 'বাংলা', text: 'বাংলা' },
      ],
    },
    speech: {
      greeting:
        'नमस्कार, मैं मज़दूरी साथी से दीदी बोल रही हूँ। बताइए जी, आपकी मज़दूरी के पैसे या काम की हाज़िरी में क्या परेशानी आ रही है?',
      languageSwitched:
        'जी बिल्कुल, अब मैं हिन्दी में बात करूँगी। आराम से बताइए, आपकी मज़दूरी में क्या दिक्कत है?',
      confirmIdentity: (name, village) =>
        `जी, मैं अभी आपका रिकॉर्ड देख लेती हूँ। पहले बस इतना बताइए — क्या आप गाँव ${village} से ${name} बोल रही हैं?`,
      askJobCardLast4:
        'जी, यह नंबर रिकॉर्ड में जुड़ा नहीं मिला। कोई बात नहीं — अपने जॉब कार्ड के आख़िरी चार अंक धीरे से बोल दीजिए या बटन दबा दीजिए।',
      confirmJobCardDigits: (spokenDigits) =>
        `अच्छा जी, आपने अंक बताए: ${spokenDigits}। क्या मैंने सही सुना?`,
      jobCardNotFound:
        'माफ़ कीजिए जी, इन चार अंकों से कोई कार्ड नहीं मिला। एक बार फिर से आख़िरी चार अंक बता दीजिए।',
      openCaseFirst: (caseIdSpoken, volunteer) =>
        `जी, पहले यह बता दूँ कि आपकी शिकायत नंबर ${caseIdSpoken} पर ${volunteer} पहले से काम कर रही हैं।`,
      confirmIntentPhrase: (summary) =>
        `अच्छा जी, समझ गई — आपकी समस्या है: ${summary}, सही है ना?`,
      statusPaid: (amount, date) =>
        `अच्छी ख़बर है जी — आपके ₹${amount} ${date} को बैंक खाते में जमा हो गए हैं। क्या आपने पासबुक में जाँच कर ली है?`,
      statusPaidUnverifiedGuardrail:
        'जी, अभी भुगतान की पक्की जानकारी अपडेट नहीं हुई है। मैं आपको गलत भरोसा नहीं दूँगी; हमारी दीदी जाँच कर खुद कॉल करेंगी।',
      statusPending: (workDate, dueDate) =>
        `घबराइए मत जी — आपका काम ${workDate} को पूरा हुआ था और पैसा ${dueDate} तक खाते में आ जाएगा। अभी बैंक या ब्लॉक के चक्कर लगाने की कोई ज़रूरत नहीं है।`,
      statusRejected:
        'जी, मैंने रिकॉर्ड देखा — बैंक ने पैसा लौटा दिया, क्योंकि खाता जॉब कार्ड से नहीं मिला। चिंता मत कीजिए, आपका पैसा सुरक्षित है; क्या मैं अभी शिकायत दर्ज कर दूँ ताकि दीदी कल इसे ठीक करा दें?',
      statusMissing: (days) =>
        `अच्छा जी, आपने ${days} दिन काम बताया, पर रिकॉर्ड में हाज़िरी नहीं चढ़ी दिख रही है। क्या मैं अभी शिकायत दर्ज कर दूँ ताकि हमारी दीदी ग्राम रोज़गार सेवक से हाज़िरी की जाँच करा दें?`,
      statusLate: (comp, extraDays) =>
        `जी, आपका पैसा 15 दिन से ज़्यादा देर से अटका है। ${extraDays} दिन की देरी पर नियम से करीब ₹${comp} मुआवज़ा भी बनता है; सावित्री दीदी ब्लॉक से यह पूरा करवाएँगी।`,
      offerComplaint:
        'क्या मैं अभी आपकी शिकायत दर्ज कर दूँ ताकि गाँव की दीदी कल आपको कॉल कर मदद कर सकें?',
      caseCreated: (spokenCaseId, volunteer, windowText) =>
        `जी, आपकी शिकायत पक्की दर्ज हो गई है। शिकायत नंबर है: ${spokenCaseId}। ${volunteer} खुद ${windowText} आपको कॉल करेंगी।`,
      askAnythingElse: 'बताइए जी, इसके अलावा और कुछ पूछना है आपको?',
      goodbye: 'बहुत अच्छा जी, निश्चिंत रहिए। मज़दूरी साथी पर कॉल करने के लिए धन्यवाद, नमस्कार।',
      lowConfidenceReprompt:
        'माफ़ कीजिए जी, लाइन में आवाज़ साफ़ नहीं आई। एक बार फिर धीरे से बोल दीजिए।',
      offerKeypadFallback:
        'जी, लाइन अभी भी कट रही है। आसान रहेगा — मज़दूरी की जानकारी के लिए 1 दबाइए, या सीधे दीदी से बात के लिए 2 दबाइए।',
      silenceReprompt:
        'जी, मैं सुन रही हूँ — फिर से सुनने के लिए 4 दबाएँ, और धीरे सुनने के लिए 5 दबाएँ। बताइए क्या मदद करूँ?',
      silenceGoodbye:
        'जी, अभी आवाज़ नहीं मिल पा रही है। चिंता मत कीजिए, हमारी दीदी खुद आपको वापस कॉल करेंगी। नमस्कार।',
      volunteerHandover: (volunteer, windowText) =>
        `बिल्कुल चिंता मत कीजिए जी। मैंने आपका पूरा विवरण ${volunteer} को भेज दिया है; वे ${windowText} खुद कॉल कर मदद करेंगी।`,
      slowedConfirmation: 'जी ज़रूर, अब मैं आराम से धीरे बोलूँगी।',
      smsCaseCreated: (caseId, volunteer, windowText) =>
        `मज़दूरी साथी: शिकायत #${caseId} दर्ज हुई। ${volunteer} ${windowText} कॉल करेंगी।`,
      smsCaseResolved: (caseId, workerName, amount) =>
        `मज़दूरी साथी: ${workerName}, आपकी शिकायत #${caseId} (₹${amount}) सुलझ गई है। कृपया पासबुक जाँच लें।`,
      smsCallbackScheduled: (volunteer, windowText) =>
        `मज़दूरी साथी: ${volunteer} से कॉलबैक बुक हुआ (${windowText})।`,
      followUpScripts: {
        rejected: {
          local:
            'नमस्ते दीदी, मैं सावित्री बोल रही हूँ। आपका पैसा खाता और जॉब कार्ड न मिलने से लौटा है। कल पासबुक और जॉब कार्ड लेकर बीसी सखी के पास आइए, हम साथ ठीक कराएँगे।',
          english:
            'Greet warmly, explain the bank returned the wage due to a job-card/account mismatch, and schedule a joint BC Sakhi visit with passbook & job card.',
        },
        missing: {
          local:
            'नमस्ते भैया, मैं सावित्री दीदी बोल रही हूँ। आपके काम के दिन रिकॉर्ड में नहीं चढ़े हैं। हम आज शाम ग्राम रोज़गार सेवक के साथ हाज़िरी रजिस्टर की जाँच करेंगे।',
          english:
            'Confirm exact dates and worksite, then verify attendance records with the Gram Rozgar Sevak before filing a formal correction.',
        },
        late: {
          local:
            'नमस्ते दीदी, आपकी मज़दूरी 15 दिन से अधिक देर से है। कानून के अनुसार 16वें दिन के बाद रोज़ 0.05% मुआवज़ा बनता है। मैं आज ब्लॉक कार्यालय में आवेदन जमा कर रही हूँ।',
          english:
            'Confirm statutory delay compensation eligibility (0.05%/day past Day 16) and submit the delay claim at the Block Programme Office.',
        },
        pending: {
          local:
            'नमस्ते, आपका पैसा 15 दिन की समय-सीमा के अंदर प्रक्रिया में है। तय तारीख़ तक न आए तो दोबारा मिस्ड कॉल कीजिए।',
          english:
            'Reassure worker that payment is inside the 15-day statutory window; no bank trip needed.',
        },
        paid: {
          local:
            'नमस्ते, रिकॉर्ड के अनुसार आपकी मज़दूरी खाते में जमा हो चुकी है। यदि पासबुक में न दिखे तो मुझे बताइए।',
          english:
            'Verify passbook entry matches the credited amount; escalate immediately if discrepancy exists.',
        },
        callback_request: {
          local:
            'नमस्ते, मज़दूरी साथी से आपकी कॉल लाइन साफ़ न होने पर मुझ तक आई है। बताइए, किस काम की मज़दूरी के बारे में जानना है?',
          english:
            'Caller hit voice/noise fallback. Verify name, village, and last 4 job-card digits verbally on a clear callback.',
        },
      },
    },
  },

  'mr-IN': {
    code: 'mr-IN',
    nativeName: 'मराठी',
    englishName: 'Marathi',
    shortLabel: 'MR',
    scriptFamily: 'Devanagari',
    isFullScripted: true,
    callbackWindowText: 'उद्या सकाळी दहा ते बारा वाजता',
    digitsSpoken: {
      '0': 'शून्य',
      '1': 'एक',
      '2': 'दोन',
      '3': 'तीन',
      '4': 'चार',
      '5': 'पाच',
      '6': 'सहा',
      '7': 'सात',
      '8': 'आठ',
      '9': 'नऊ',
    },
    ui: {
      missedCallReceived: 'मिस्ड कॉल मिळाला. आम्ही आत्ताच परत कॉल करत आहोत.',
      callingBackIn: (sec) => `${sec} सेकंदांत कॉल येत आहे...`,
      incomingCallback: 'मजुरी साथीचा कॉल येत आहे',
      answerButton: 'कॉल उचला',
      endCallButton: 'कॉल बंद करा',
      repeatButton: 'पुन्हा ऐका',
      slowButton: 'हळू बोला',
      normalSpeedButton: 'सामान्य वेग',
      listeningLabel: 'ऐकत आहे...',
      checkingLabel: 'नोंद तपासत आहे...',
      speakingLabel: 'ताई बोलत आहेत',
      dataFreshness: (h) => `नोंद ${h} तासांपूर्वी अद्ययावत झाली`,
      statusTitles: {
        paid: 'मजुरी खात्यात जमा झाली',
        pending: 'पैसे प्रक्रियेत आहेत',
        rejected: 'बँकेने पैसे परत पाठवले',
        missing: 'हजेरी नोंदीत सापडली नाही',
        late: '15 दिवसांपेक्षा जास्त उशीर — भरपाई लागू',
      },
      nextSteps: {
        paid: 'तुम्ही बँकेत किंवा बीसी सखीकडे पासबुक तपासू शकता.',
        pending: 'सध्या बँकेत किंवा कार्यालयात जाण्याची गरज नाही.',
        rejected: 'मीरा ताई तक्रार नोंदवून खाते दुरुस्त करण्यास मदत करतील.',
        missing: 'ताई ग्राम रोजगार सेवकाकडे हजेरीची खात्री करतील.',
        late: 'ताई उशिराच्या भरपाईसाठी मदत करतील.',
      },
      quickUtterances: [
        { label: 'माझे पैसे आले नाहीत', text: 'माझे पैसे आले नाहीत' },
        { label: 'हो, बरोबर आहे', text: 'हो' },
        { label: 'नाही', text: 'नाही' },
        { label: 'हळू बोला', text: 'हळू बोला' },
        { label: 'पुन्हा सांगा', text: 'पुन्हा सांगा' },
        { label: 'हिन्दी में बोलो', text: 'हिन्दी' },
      ],
    },
    speech: {
      greeting:
        'नमस्कार, मी मजुरी साथीमधून ताई बोलते आहे. सांगा, तुमच्या मजुरीच्या पैशांत किंवा हजेरीत काय अडचण येत आहे?',
      languageSwitched:
        'हो नक्कीच, आता मी मराठीत बोलते. शांतपणे सांगा, तुमच्या मजुरीबद्दल काय जाणून घ्यायचे आहे?',
      confirmIdentity: (name, village) =>
        `हो, मी आत्ताच तुमची नोंद तपासते. आधी फक्त सांगा — तुम्ही गाव ${village} मधून ${name} बोलत आहात का?`,
      askJobCardLast4:
        'तुमचा नंबर नोंदीत जोडलेला सापडला नाही. काळजी करू नका — जॉब कार्डचे शेवटचे चार अंक सांगा किंवा बटण दाबा.',
      confirmJobCardDigits: (spokenDigits) =>
        `बरे, तुम्ही सांगितलेले अंक आहेत: ${spokenDigits}. मी बरोबर ऐकले का?`,
      jobCardNotFound:
        'माफ करा, या चार अंकांवर जॉब कार्ड सापडले नाही. कृपया पुन्हा शेवटचे चार अंक सांगा.',
      openCaseFirst: (caseIdSpoken, volunteer) =>
        `आधी हे सांगते की तुमच्या तक्रार क्रमांक ${caseIdSpoken} वर ${volunteer} आधीपासून काम करत आहेत.`,
      confirmIntentPhrase: (summary) =>
        `बरे, समजले — तुमची अडचण आहे: ${summary}, बरोबर आहे का?`,
      statusPaid: (amount, date) =>
        `चांगली बातमी आहे — तुमचे ₹${amount} ${date} रोजी बँक खात्यात जमा झाले आहेत. तुम्ही पासबुकवर तपासले का?`,
      statusPaidUnverifiedGuardrail:
        'सध्या देयकाची खात्रीशीर नोंद अद्ययावत नाही. मी चुकीची माहिती देणार नाही; ताई तपासून स्वतः कॉल करतील.',
      statusPending: (workDate, dueDate) =>
        `काळजी करू नका — तुमचे काम ${workDate} रोजी पूर्ण झाले आणि पैसे ${dueDate} पर्यंत खात्यात येतील. सध्या बँकेत फेऱ्या मारण्याची गरज नाही.`,
      statusRejected:
        'मी नोंद तपासली — बँकेने पैसे परत पाठवले, कारण खाते जॉब कार्डशी जुळले नाही. काळजी करू नका, पैसे सुरक्षित आहेत; मी तक्रार नोंदवू का म्हणजे ताई उद्या मदत करतील?',
      statusMissing: (days) =>
        `तुम्ही ${days} दिवस काम सांगितले, पण सरकारी हजेरीत नोंद दिसत नाही. मी आत्ताच तक्रार नोंदवू का म्हणजे ताई ग्राम रोजगार सेवकाकडे तपासतील?`,
      statusLate: (comp, extraDays) =>
        `तुमचे पैसे 15 दिवसांपेक्षा जास्त उशिराने अडकले आहेत. ${extraDays} दिवसांच्या उशिरासाठी नियमानुसार सुमारे ₹${comp} भरपाई मिळू शकते; ताई मदत करतील.`,
      offerComplaint: 'मी आत्ताच तुमची तक्रार नोंदवू का म्हणजे गावातील ताई उद्या कॉल करतील?',
      caseCreated: (spokenCaseId, volunteer, windowText) =>
        `तुमची तक्रार पक्की नोंदवली आहे. तक्रार क्रमांक आहे: ${spokenCaseId}. ${volunteer} स्वतः ${windowText} तुम्हाला कॉल करतील.`,
      askAnythingElse: 'सांगा, याशिवाय अजून काही विचारायचे आहे का?',
      goodbye: 'खूप छान, निश्चिंत राहा. मजुरी साथीला कॉल केल्याबद्दल धन्यवाद, नमस्कार.',
      lowConfidenceReprompt: 'आवाज स्पष्ट आला नाही, कृपया पुन्हा बोला.',
      offerKeypadFallback:
        'आवाज अजूनही स्पष्ट नाही. मजुरीच्या स्थितीसाठी 1 दाबा, किंवा ताईंशी बोलण्यासाठी 2 दाबा.',
      silenceReprompt:
        'मी ऐकत आहे — पुन्हा ऐकण्यासाठी 4 दाबा, आणि हळू ऐकण्यासाठी 5 दाबा. सांगा काय मदत करू?',
      silenceGoodbye: 'आवाज मिळाला नाही. आमच्या ताई तुम्हाला परत कॉल करतील. नमस्कार.',
      volunteerHandover: (volunteer, windowText) =>
        'काळजी करू नका. मी तुमचा कॉल ${volunteer} यांच्याकडे दिला आहे. त्या ${windowText} कॉल करतील.'
          .replace('${volunteer}', volunteer)
          .replace('${windowText}', windowText),
      slowedConfirmation: 'होय, आता मी हळू बोलते.',
      smsCaseCreated: (caseId, volunteer, windowText) =>
        `मजुरी साथी: तक्रार #${caseId} नोंदवली. ${volunteer} ${windowText} कॉल करतील.`,
      smsCaseResolved: (caseId, workerName, amount) =>
        `मजुरी साथी: ${workerName}, तुमची तक्रार #${caseId} (₹${amount}) सुटली आहे. कृपया पासबुक तपासा.`,
      smsCallbackScheduled: (volunteer, windowText) =>
        `मजुरी साथी: ${volunteer} यांचा कॉलबॅक ठरला आहे (${windowText}).`,
      followUpScripts: {
        rejected: {
          local:
            'नमस्कार ताई, मी मीरा ताई बोलते. खाते आणि जॉब कार्ड न जुळल्याने पैसे परत आले आहेत. उद्या पासबुक व जॉब कार्ड घेऊन या, आपण दुरुस्त करू.',
          english:
            'Explain account-job card mismatch in Marathi and arrange passbook verification at the Gram Panchayat.',
        },
        missing: {
          local:
            'नमस्कार, तुमच्या कामाचे दिवस हजेरी नोंदीत आले नाहीत. आज आपण ग्राम रोजगार सेवकाकडे नोंद तपासू.',
          english:
            'Check attendance register with Gram Rozgar Sevak for missing work days.',
        },
        late: {
          local:
            'नमस्कार, 15 दिवसांपेक्षा जास्त उशीर झाला आहे. 16व्या दिवसानंतर दररोज 0.05% भरपाई मिळते. मी तालुका कार्यालयात अर्ज देत आहे.',
          english:
            'File statutory delay compensation claim at the Taluka/Block office.',
        },
        pending: {
          local:
            'नमस्कार, तुमची मजुरी 15 दिवसांच्या मुदतीत प्रक्रियेत आहे. बँकेत जाण्याची गरज नाही.',
          english: 'Confirm payment is on track within 15-day window.',
        },
        paid: {
          local:
            'नमस्कार, तुमची मजुरी बँक खात्यात जमा झाली आहे. पासबुकवर नोंद तपासा.',
          english: 'Confirm worker received credited amount in passbook.',
        },
        callback_request: {
          local:
            'नमस्कार, मजुरी साथीवरून आवाज स्पष्ट न आल्याने तुमचा कॉल मला मिळाला आहे. कोणत्या कामाची मजुरी तपासायची?',
          english: 'Follow up with worker whose call hit noise fallback.',
        },
      },
    },
  },

  // English (en-IN)
  'en-IN': {
    code: 'en-IN',
    nativeName: 'English',
    englishName: 'English',
    shortLabel: 'EN',
    scriptFamily: 'Latin',
    isFullScripted: true,
    callbackWindowText: 'tomorrow morning between 10 AM and 12 PM',
    digitsSpoken: {
      '0': 'zero',
      '1': 'one',
      '2': 'two',
      '3': 'three',
      '4': 'four',
      '5': 'five',
      '6': 'six',
      '7': 'seven',
      '8': 'eight',
      '9': 'nine',
    },
    ui: {
      missedCallReceived: 'Missed call received. Calling you back right now.',
      callingBackIn: (sec) => `Calling back in ${sec}s...`,
      incomingCallback: 'Incoming call from Mazdoori Saathi',
      answerButton: 'Answer Call',
      endCallButton: 'End Call',
      repeatButton: 'Repeat',
      slowButton: 'Slow Down',
      normalSpeedButton: 'Normal Speed',
      listeningLabel: 'Listening...',
      checkingLabel: 'Checking your record...',
      speakingLabel: 'Didi is speaking',
      dataFreshness: (h) => `Record synced ${h}h ago`,
      statusTitles: {
        paid: 'Wages Credited',
        pending: 'Payment In Process',
        rejected: 'Returned by Bank',
        missing: 'Attendance Missing',
        late: 'Overdue > 15 Days — Compensation Applies',
      },
      nextSteps: {
        paid: 'Please check and update your bank passbook or BC Sakhi receipt.',
        pending: 'No need to travel to the bank or block office right now.',
        rejected: 'Savitri Didi will log your case and help fix the bank-job card mismatch.',
        missing: 'Didi will verify your workdays with the Gram Rozgar Sevak.',
        late: 'Didi will file your statutory 0.05%/day delay compensation claim.',
      },
      quickUtterances: [
        { label: 'Where is my payment?', text: 'Where is my payment?' },
        { label: 'Yes', text: 'Yes' },
        { label: 'No', text: 'No' },
        { label: 'Bank documents?', text: 'What documents do I need to carry to the bank?' },
        { label: 'Next work vacancy?', text: 'After this work is completed, is there any open work vacancy?' },
        { label: 'Hindi', text: 'Hindi' },
      ],
    },
    speech: {
      greeting:
        'Hello, I am Savitri Didi calling from Mazdoori Saathi. Please tell me how I can help with your wages or work today.',
      languageSwitched:
        'Sure, I will speak in English now. Please tell me what help you need with your wages or work.',
      confirmIdentity: (name, village) =>
        `Sure, let me check your record right away. First, am I speaking with ${name} from ${village} village?`,
      askJobCardLast4:
        'Your phone number is not linked in the record yet. Please tell me or press the last four digits of your job card.',
      confirmJobCardDigits: (spokenDigits) =>
        `Got it, the digits you entered are: ${spokenDigits}. Is that correct?`,
      jobCardNotFound:
        'Sorry, no job card matched those four digits. Please share the last four digits one more time.',
      openCaseFirst: (caseIdSpoken, volunteer) =>
        `First, your existing grievance number ${caseIdSpoken} is already being handled by ${volunteer}.`,
      confirmIntentPhrase: (summary) =>
        `Understood — you want to check: ${summary}, is that right?`,
      statusPaid: (amount, date) =>
        `Good news — your ₹${amount} was credited to your bank account on ${date}. Have you checked your passbook yet?`,
      statusPaidUnverifiedGuardrail:
        'Your payment ledger confirmation is still updating. I will not give a false promise; Savitri Didi will verify and call you.',
      statusPending: (workDate, dueDate) =>
        `Do not worry — your work ended on ${workDate} and wages are expected by ${dueDate}. You do not need to visit the bank right now.`,
      statusRejected:
        'I checked your record — the bank returned the wage because the account name did not match your job card. Your money is safe; shall I file a grievance so Didi fixes this?',
      statusMissing: (days) =>
        `You worked ${days} days, but your attendance is not uploaded yet. Shall I file a case so Didi verifies it with the Gram Rozgar Sevak?`,
      statusLate: (comp, extraDays) =>
        `Your wage is delayed beyond 15 days. For ${extraDays} extra days, you are owed about ₹${comp} in delay compensation; Savitri Didi will pursue this at the block office.`,
      offerComplaint:
        'Shall I register your complaint right now so our village volunteer Didi can call and help you?',
      caseCreated: (spokenCaseId, volunteer, windowText) =>
        `Your complaint is confirmed and logged. Your case number is ${spokenCaseId}. ${volunteer} will call you ${windowText}.`,
      askAnythingElse: 'Is there any other question or work problem I can help you with?',
      goodbye: 'Thank you for calling Mazdoori Saathi. Take care and goodbye.',
      lowConfidenceReprompt:
        'Sorry, the line was not clear. Could you please say that one more time?',
      offerKeypadFallback:
        'The line is still breaking up. Press 1 to hear your wage status, or press 2 to talk to Didi.',
      silenceReprompt:
        'Hello, I am listening — press 4 to repeat, or press 5 to slow down. How can I help you?',
      silenceGoodbye:
        'I could not hear a response right now. Do not worry, Savitri Didi will call you back. Goodbye.',
      volunteerHandover: (volunteer, windowText) =>
        `Do not worry at all. I have sent your details to ${volunteer}, who will call you ${windowText}.`,
      slowedConfirmation: 'Sure, I will speak more slowly now.',
      smsCaseCreated: (caseId, volunteer, windowText) =>
        `Mazdoori Saathi: Case #${caseId} logged. ${volunteer} will call ${windowText}.`,
      smsCaseResolved: (caseId, workerName, amount) =>
        `Mazdoori Saathi: ${workerName}, your Case #${caseId} (₹${amount}) is resolved. Please check your passbook.`,
      smsCallbackScheduled: (volunteer, windowText) =>
        `Mazdoori Saathi: Callback scheduled with ${volunteer} (${windowText}).`,
      followUpScripts: {
        rejected: {
          local:
            'Hello, this is Savitri Didi. Please bring your passbook, job card, and Aadhaar to the BC Sakhi tomorrow so we can fix the name mismatch together.',
          english: 'Resolve bank-job card name mismatch at BC Sakhi counter with passbook, job card & Aadhaar.',
        },
        missing: {
          local:
            'Hello, I have confirmed your work attendance with the Mate and GRS and submitted the correction today.',
          english: 'Verify missing attendance with Worksite Mate & GRS.',
        },
        late: {
          local:
            'Hello, your wage is overdue past 15 days. I have prepared your 0.05%/day compensation claim for the Block Office.',
          english: 'File statutory 0.05%/day delay compensation claim at Block Office.',
        },
        pending: {
          local: 'Your payment is progressing normally inside the 15-day window.',
          english: 'Payment inside 15-day window.',
        },
        paid: {
          local: 'According to records, your wages have been credited to your account.',
          english: 'Wages credited to account.',
        },
        callback_request: {
          local: 'Hello, calling back from Mazdoori Saathi because your voice line was noisy. How can I help?',
          english: 'Volunteer callback after noisy line.',
        },
      },
    },
  },

  // Language-pack config: Bengali (bn-IN)
  'bn-IN': {
    code: 'bn-IN',
    nativeName: 'বাংলা',
    englishName: 'Bengali',
    shortLabel: 'BN',
    scriptFamily: 'Bengali',
    isFullScripted: false,
    callbackWindowText: 'আগামীকাল সকাল দশটা থেকে বারোটা',
    digitsSpoken: {
      '0': 'শূন্য',
      '1': 'এক',
      '2': 'দুই',
      '3': 'তিন',
      '4': 'চার',
      '5': 'পাঁচ',
      '6': 'ছয়',
      '7': 'সাত',
      '8': 'আট',
      '9': 'নয়',
    },
    ui: {
      missedCallReceived: 'মিসড কল পেয়েছি। এখনই কল ব্যাক করছি।',
      callingBackIn: (sec) => `${sec} সেকেন্ডে কল আসছে...`,
      incomingCallback: 'মজুরি সাথী থেকে কল আসছে',
      answerButton: 'কল ধরুন',
      endCallButton: 'কল কাটুন',
      repeatButton: 'আবার শুনুন',
      slowButton: 'ধীরে বলুন',
      normalSpeedButton: 'স্বাভাবিক গতি',
      listeningLabel: 'শুনছি...',
      checkingLabel: 'তথ্য দেখছি...',
      speakingLabel: 'দিদি বলছেন',
      dataFreshness: (h) => `তথ্য ${h} ঘণ্টা আগে আপডেট হয়েছে`,
      statusTitles: {
        paid: 'মজুরি জমা হয়েছে',
        pending: 'টাকা প্রক্রিয়াধীন',
        rejected: 'ব্যাংক টাকা ফেরত পাঠিয়েছে',
        missing: 'হাজিরার তথ্য নেই',
        late: '১৫ দিনের বেশি দেরি — ক্ষতিপূরণ প্রযোজ্য',
      },
      nextSteps: {
        paid: 'পাসবুক আপডেট করে যাচাই করুন।',
        pending: 'এখন ব্যাংকে যাওয়ার দরকার নেই।',
        rejected: 'দিদি অভিযোগ নথিভুক্ত করে সাহায্য করবেন।',
        missing: 'দিদি গ্রাম রোজগার সেবকের সাথে হাজিরা যাচাই করবেন।',
        late: 'দিদি দেরির ক্ষতিপূরণে সাহায্য করবেন।',
      },
      quickUtterances: [
        { label: 'আমার টাকা আসেনি', text: 'আমার টাকা আসেনি' },
        { label: 'হ্যাঁ', text: 'হ্যাঁ' },
        { label: 'না', text: 'না' },
        { label: 'ধীরে বলুন', text: 'ধীরে বলুন' },
        { label: 'হিন্দি', text: 'हिन्दी' },
      ],
    },
    speech: {
      greeting: 'নমস্কার, আমি মজুরি সাথী। আপনার মজুরি সম্পর্কে জিজ্ঞাসা করুন।',
      languageSwitched: 'হ্যাঁ, এখন বাংলায় বলব। আপনার মজুরি সম্পর্কে জিজ্ঞাসা করুন।',
      confirmIdentity: (name, village) => `আপনি কি ${name}, গ্রাম ${village}?`,
      askJobCardLast4: 'আপনার নম্বর মেলেনি। জব কার্ডের শেষ চারটি সংখ্যা বলুন।',
      confirmJobCardDigits: (d) => `আপনি বললেন: ${d}। এটা কি ঠিক?`,
      jobCardNotFound: 'এই সংখ্যায় জব কার্ড পাওয়া যায়নি। আবার বলুন।',
      openCaseFirst: (id, vol) => `আপনার অভিযোগ ${id} নিয়ে ${vol} কাজ করছেন।`,
      confirmIntentPhrase: (s) => `আপনি বললেন: ${s}, ঠিক তো?`,
      statusPaid: (a, d) => `আপনার ₹${a} ${d} তারিখে ব্যাংক অ্যাকাউন্টে জমা হয়েছে।`,
      statusPaidUnverifiedGuardrail:
        'পেমেন্টের নিশ্চিত তথ্য এখনো আপডেট হয়নি। দিদি যাচাই করে কল করবেন।',
      statusPending: (w, d) =>
        `কাজ ${w} তারিখে শেষ হয়েছে। টাকা ${d} তারিখের মধ্যে আসবে। এখন কিছু করার দরকার নেই।`,
      statusRejected:
        'ব্যাংক টাকা ফেরত পাঠিয়েছে, কারণ অ্যাকাউন্ট জব কার্ডের সাথে মেলেনি। অভিযোগ লিখব?',
      statusMissing: (n) =>
        `আপনি ${n} দিন কাজ বলেছেন, কিন্তু রেকর্ডে হাজিরা নেই। অভিযোগ লিখব?`,
      statusLate: (c, days) =>
        `টাকা ১৫ দিনের বেশি দেরি হয়েছে। ${days} দিনের জন্য প্রায় ₹${c} ক্ষতিপূরণ মিলতে পারে; দিদি সাহায্য করবেন।`,
      offerComplaint: 'আমি কি আপনার অভিযোগ নথিভুক্ত করব?',
      caseCreated: (id, vol, w) =>
        `অভিযোগ নথিভুক্ত হয়েছে। নম্বর: ${id}। ${vol} ${w} কল করবেন।`,
      askAnythingElse: 'আর কিছু জানতে চান?',
      goodbye: 'মজুরি সাথীতে কল করার জন্য ধন্যবাদ। নমস্কার।',
      lowConfidenceReprompt: 'আওয়াজ পরিষ্কার নয়, অনুগ্রহ করে আবার বলুন।',
      offerKeypadFallback: 'টাকার খবরের জন্য 1 চাপুন, অথবা দিদির জন্য 2 চাপুন।',
      silenceReprompt:
        'আপনি কি শুনতে পাচ্ছেন? আবার শুনতে 4 চাপুন, ধীরে শুনতে 5 চাপুন, অথবা আপনার কথা বলুন।',
      silenceGoodbye: 'কোনো সাড়া মেলেনি। আমাদের দিদি কল ব্যাক করবেন। নমস্কার।',
      volunteerHandover: (v, w) => `${v} ${w} আপনাকে কল করবেন।`,
      slowedConfirmation: 'হ্যাঁ, এবার ধীরে বলব।',
      smsCaseCreated: (id, v, w) => `মজুরি সাথী: অভিযোগ #${id} নথিভুক্ত। ${v} ${w} কল করবেন।`,
      smsCaseResolved: (id, name, a) =>
        `মজুরি সাথী: ${name}, অভিযোগ #${id} (₹${a}) সমাধান হয়েছে।`,
      smsCallbackScheduled: (v, w) => `মজুরি সাথী: ${v} কল ব্যাক করবেন (${w})।`,
      followUpScripts: {
        rejected: { local: 'পাসবুক ও জব কার্ড মিলিয়ে ব্যাংক অ্যাকাউন্ট ঠিক করা হবে।', english: 'Verify bank account details with passbook and job card.' },
        missing: { local: 'গ্রাম রোজগার সেবকের কাছে হাজিরা যাচাই করা হবে।', english: 'Verify missing attendance days with GRS.' },
        late: { local: '১৬ দিনের পর ০.০৫% হারে ক্ষতিপূরণের আবেদন করা হবে।', english: 'File delay compensation claim at Block office.' },
        pending: { local: '১৫ দিনের মধ্যে টাকা জমা হবে।', english: 'Payment processing normally within 15 days.' },
        paid: { local: 'পাসবুক আপডেট করে নিশ্চিত হন।', english: 'Confirm credit in passbook.' },
        callback_request: { local: 'কল পরিষ্কার না হওয়ায় ফলো-আপ কল।', english: 'Follow-up after noisy line fallback.' },
      },
    },
  },

  // Language-pack config: Telugu (te-IN)
  'te-IN': {
    code: 'te-IN',
    nativeName: 'తెలుగు',
    englishName: 'Telugu',
    shortLabel: 'TE',
    scriptFamily: 'Telugu',
    isFullScripted: false,
    callbackWindowText: 'రేపు ఉదయం పది నుండి పన్నెండు గంటల మధ్య',
    digitsSpoken: {
      '0': 'సున్నా',
      '1': 'ఒకటి',
      '2': 'రెండు',
      '3': 'మూడు',
      '4': 'నాలుగు',
      '5': 'ఐదు',
      '6': 'ఆరు',
      '7': 'ఏడు',
      '8': 'ఎనిమిది',
      '9': 'తొమ్మిది',
    },
    ui: {
      missedCallReceived: 'మిస్డ్ కాల్ అందింది. ఇప్పుడే తిరిగి కాల్ చేస్తున్నాము.',
      callingBackIn: (sec) => `${sec} సెకన్లలో కాల్ వస్తుంది...`,
      incomingCallback: 'మజ్దూరీ సాథీ నుండి కాల్ వస్తోంది',
      answerButton: 'కాల్ ఎత్తండి',
      endCallButton: 'కాల్ ఆపండి',
      repeatButton: 'మళ్ళీ వినండి',
      slowButton: 'నెమ్మదిగా',
      normalSpeedButton: 'సాధారణ వేగం',
      listeningLabel: 'వింటున్నాను...',
      checkingLabel: 'రికార్డు చూస్తున్నాను...',
      speakingLabel: 'అక్క మాట్లాడుతున్నారు',
      dataFreshness: (h) => `రికార్డు ${h} గంటల క్రితం అప్‌డేట్ అయింది`,
      statusTitles: {
        paid: 'కూలీ జమ అయింది',
        pending: 'డబ్బు ప్రక్రియలో ఉంది',
        rejected: 'బ్యాంకు డబ్బు వెనక్కి పంపింది',
        missing: 'హాజరు రికార్డులో లేదు',
        late: '15 రోజులకు మించి ఆలస్యం — పరిహారం వర్తిస్తుంది',
      },
      nextSteps: {
        paid: 'బ్యాంకు పాస్‌బుక్ తనిఖీ చేసుకోండి.',
        pending: 'ఇప్పుడు బ్యాంకుకు వెళ్ళాల్సిన అవసరం లేదు.',
        rejected: 'అక్క ఫిర్యాదు నమోదు చేసి సహాయం చేస్తారు.',
        missing: 'అక్క హాజరు రికార్డు పరిశీలిస్తారు.',
        late: 'అక్క ఆలస్య పరిహారం కోసం సహాయం చేస్తారు.',
      },
      quickUtterances: [
        { label: 'నా కూలీ డబ్బు రాలేదు', text: 'నా కూలీ డబ్బు రాలేదు' },
        { label: 'అవును', text: 'అవును' },
        { label: 'కాదు', text: 'కాదు' },
        { label: 'हिन्दी', text: 'हिन्दी' },
      ],
    },
    speech: {
      greeting: 'నమస్కారం, నేను మజ్దూరీ సాథీ. మీ కూలీ గురించి అడగండి.',
      languageSwitched: 'సరే, ఇప్పుడు తెలుగులో మాట్లాడుతాను. మీ కూలీ గురించి అడగండి.',
      confirmIdentity: (name, village) => `మీరు ${name}, గ్రామం ${village} వారేనా?`,
      askJobCardLast4: 'మీ నంబర్ కనబడలేదు. జాబ్ కార్డు చివరి నాలుగు అంకెలు చెప్పండి.',
      confirmJobCardDigits: (d) => `మీరు చెప్పిన అంకెలు: ${d}. ఇది సరైనదేనా?`,
      jobCardNotFound: 'ఈ అంకెలతో జాబ్ కార్డు దొరకలేదు. మళ్ళీ చెప్పండి.',
      openCaseFirst: (id, vol) => `మీ ఫిర్యాదు ${id} పై ${vol} పని చేస్తున్నారు.`,
      confirmIntentPhrase: (s) => `మీరు చెప్పారు: ${s}, సరైనదేనా?`,
      statusPaid: (a, d) => `మీ ₹${a} ${d}న బ్యాంకు ఖాతాలో జమ అయ్యాయి.`,
      statusPaidUnverifiedGuardrail:
        'చెల్లింపు సమాచారం ఇంకా నిర్ధారణ కాలేదు. అక్క తనిఖీ చేసి కాల్ చేస్తారు.',
      statusPending: (w, d) =>
        `పని ${w}న పూర్తయింది. డబ్బు ${d} లోపు వస్తుంది. ఇప్పుడు ఏమీ చేయాల్సిన అవసరం లేదు.`,
      statusRejected:
        'ఖాతా జాబ్ కార్డుతో సరిపోలకపోవడంతో బ్యాంకు డబ్బు వెనక్కి పంపింది. ఫిర్యాదు నమోదు చేయనా?',
      statusMissing: (n) =>
        `మీరు ${n} రోజులు పని చెప్పారు, కానీ రికార్డులో హాజరు లేదు. ఫిర్యాదు నమోదు చేయనా?`,
      statusLate: (c, days) =>
        `డబ్బు 15 రోజులకు పైగా ఆలస్యమైంది. ${days} రోజులకు సుమారు ₹${c} పరిహారం రావచ్చు; అక్క సహాయం చేస్తారు.`,
      offerComplaint: 'నేను మీ ఫిర్యాదు నమోదు చేయనా?',
      caseCreated: (id, vol, w) =>
        `మీ ఫిర్యాదు నమోదైంది. నంబర్: ${id}. ${vol} ${w} కాల్ చేస్తారు.`,
      askAnythingElse: 'ఇంకా ఏమైనా అడగాలా?',
      goodbye: 'మజ్దూరీ సాథీకి కాల్ చేసినందుకు ధన్యవాదాలు. నమస్కారం.',
      lowConfidenceReprompt: 'గొంతు స్పష్టంగా వినిపించలేదు, దయచేసి మళ్ళీ చెప్పండి.',
      offerKeypadFallback: 'కూలీ వివరానికి 1 నొక్కండి, అక్కతో మాట్లాడటానికి 2 నొక్కండి.',
      silenceReprompt:
        'మీరు వింటున్నారా? మళ్ళీ వినడానికి 4 నొక్కండి, నెమ్మదిగా వినడానికి 5 నొక్కండి.',
      silenceGoodbye: 'సమాధానం రాలేదు. మా అక్క మీకు తిరిగి కాల్ చేస్తారు. నమస్కారం.',
      volunteerHandover: (v, w) => `${v} ${w} మీకు కాల్ చేస్తారు.`,
      slowedConfirmation: 'సరే, ఇప్పుడు నెమ్మదిగా మాట్లాడుతాను.',
      smsCaseCreated: (id, v, w) => `మజ్దూరీ సాథీ: ఫిర్యాదు #${id} నమోదైంది. ${v} ${w} కాల్ చేస్తారు.`,
      smsCaseResolved: (id, name, a) =>
        `మజ్దూరీ సాథీ: ${name}, ఫిర్యాదు #${id} (₹${a}) పరిష్కారమైంది.`,
      smsCallbackScheduled: (v, w) => `మజ్దూరీ సాథీ: ${v} కాల్ బ్యాక్ (${w}).`,
      followUpScripts: {
        rejected: { local: 'పాస్‌బుక్ మరియు జాబ్ కార్డు సరిపోల్చి ఖాతా సవరించాలి.', english: 'Fix bank account & job card mismatch.' },
        missing: { local: 'గ్రామ రోజ్‌గార్ సేవక్‌తో హాజరు తనిఖీ చేయాలి.', english: 'Verify attendance with GRS.' },
        late: { local: '16వ రోజు తర్వాత 0.05% పరిహారం కోసం దరఖాస్తు.', english: 'Submit statutory delay compensation claim.' },
        pending: { local: '15 రోజుల్లో డబ్బు వస్తుంది.', english: 'Within 15-day window.' },
        paid: { local: 'పాస్‌బుక్‌లో జమ తనిఖీ చేయండి.', english: 'Confirm credit in passbook.' },
        callback_request: { local: 'వాయిస్ స్పష్టంగా లేకపోవడంతో ఫాలో-అప్.', english: 'Callback after noise fallback.' },
      },
    },
  },

  // Language-pack config: Tamil (ta-IN)
  'ta-IN': {
    code: 'ta-IN',
    nativeName: 'தமிழ்',
    englishName: 'Tamil',
    shortLabel: 'TA',
    scriptFamily: 'Tamil',
    isFullScripted: false,
    callbackWindowText: 'நாளை காலை பத்து முதல் பன்னிரண்டு மணிக்குள்',
    digitsSpoken: {
      '0': 'பூஜ்ஜியம்',
      '1': 'ஒன்று',
      '2': 'இரண்டு',
      '3': 'மூன்று',
      '4': 'நான்கு',
      '5': 'ஐந்து',
      '6': 'ஆறு',
      '7': 'ஏழு',
      '8': 'எட்டு',
      '9': 'ஒன்பது',
    },
    ui: {
      missedCallReceived: 'மிஸ்டு கால் கிடைத்தது. உடனே திரும்ப அழைக்கிறோம்.',
      callingBackIn: (sec) => `${sec} வினாடிகளில் அழைப்பு வருகிறது...`,
      incomingCallback: 'மஜ்தூரி சாத்தி அழைப்பு',
      answerButton: 'பதிலளி',
      endCallButton: 'துண்டி',
      repeatButton: 'மீண்டும் கேள்',
      slowButton: 'மெதுவாக',
      normalSpeedButton: 'சாதாரண வேகம்',
      listeningLabel: 'கேட்கிறேன்...',
      checkingLabel: 'பதிவு பார்க்கிறேன்...',
      speakingLabel: 'அக்கா பேசுகிறார்',
      dataFreshness: (h) => `பதிவு ${h} மணி நேரம் முன்பு புதுப்பிக்கப்பட்டது`,
      statusTitles: {
        paid: 'கூலி வரவு வைக்கப்பட்டது',
        pending: 'பணம் செயல்பாட்டில் உள்ளது',
        rejected: 'வங்கி பணத்தைத் திருப்பி அனுப்பியது',
        missing: 'வருகை பதிவில் இல்லை',
        late: '15 நாட்களுக்கு மேல் தாமதம் — இழப்பீடு உண்டு',
      },
      nextSteps: {
        paid: 'வங்கி பாஸ்புக்கை சரிபார்க்கவும்.',
        pending: 'இப்போது வங்கிக்கு செல்ல தேவையில்லை.',
        rejected: 'அக்கா புகார் பதிவு செய்து உதவுவார்.',
        missing: 'அக்கா வருகை பதிவை சரிபார்ப்பார்.',
        late: 'தாமத இழப்பீட்டிற்கு அக்கா உதவுவார்.',
      },
      quickUtterances: [
        { label: 'என் கூலி பணம் வரவில்லை', text: 'என் கூலி பணம் வரவில்லை' },
        { label: 'ஆம்', text: 'ஆம்' },
        { label: 'இல்லை', text: 'இல்லை' },
        { label: 'हिन्दी', text: 'हिन्दी' },
      ],
    },
    speech: {
      greeting: 'வணக்கம், நான் மஜ்தூரி சாத்தி. உங்கள் கூலி பற்றி கேளுங்கள்.',
      languageSwitched: 'சரி, இப்போது தமிழில் பேசுகிறேன். உங்கள் கூலி பற்றி கேளுங்கள்.',
      confirmIdentity: (name, village) => `நீங்கள் ${name}, கிராமம் ${village} தானா?`,
      askJobCardLast4: 'உங்கள் எண் பதிவில் இல்லை. ஜாப் கார்டின் கடைசி நான்கு எண்களைச் சொல்லுங்கள்.',
      confirmJobCardDigits: (d) => `நீங்கள் சொன்னது: ${d}. இது சரியா?`,
      jobCardNotFound: 'இந்த எண்களில் ஜாப் கார்டு கிடைக்கவில்லை. மீண்டும் சொல்லுங்கள்.',
      openCaseFirst: (id, vol) => `உங்கள் புகார் ${id} மீது ${vol} பணியாற்றுகிறார்.`,
      confirmIntentPhrase: (s) => `நீங்கள் சொன்னது: ${s}, சரியா?`,
      statusPaid: (a, d) => `உங்கள் ₹${a} ${d} அன்று வங்கி கணக்கில் வரவு வைக்கப்பட்டது.`,
      statusPaidUnverifiedGuardrail:
        'பணம் பற்றிய உறுதியான பதிவு புதுப்பிக்கப்படவில்லை. அக்கா சரிபார்த்து அழைப்பார்.',
      statusPending: (w, d) =>
        `வேலை ${w} அன்று முடிந்தது. பணம் ${d} க்குள் வரும். இப்போது எதுவும் செய்ய தேவையில்லை.`,
      statusRejected:
        'கணக்கு ஜாப் கார்டுடன் பொருந்தாததால் வங்கி பணத்தைத் திருப்பியது. புகார் பதிவு செய்யவா?',
      statusMissing: (n) =>
        `நீங்கள் ${n} நாள் வேலை சொன்னீர்கள், ஆனால் பதிவில் வருகை இல்லை. புகார் பதிவு செய்யவா?`,
      statusLate: (c, days) =>
        `பணம் 15 நாட்களுக்கு மேல் தாமதம். ${days} நாட்களுக்கு சுமார் ₹${c} இழப்பீடு கிடைக்கலாம்; அக்கா உதவுவார்.`,
      offerComplaint: 'உங்கள் புகாரை பதிவு செய்யவா?',
      caseCreated: (id, vol, w) =>
        `புகார் பதிவு செய்யப்பட்டது. எண்: ${id}. ${vol} ${w} அழைப்பார்.`,
      askAnythingElse: 'வேறு ஏதாவது கேட்க வேண்டுமா?',
      goodbye: 'மஜ்தூரி சாத்தியை அழைத்ததற்கு நன்றி. வணக்கம்.',
      lowConfidenceReprompt: 'குரல் தெளிவாக இல்லை, தயவுசெய்து மீண்டும் சொல்லுங்கள்.',
      offerKeypadFallback: 'கூலி விவரத்திற்கு 1, அக்காவுடன் பேச 2 அழுத்துங்கள்.',
      silenceReprompt:
        'கேட்கிறதா? மீண்டும் கேட்க 4, மெதுவாக கேட்க 5 அழுத்துங்கள்.',
      silenceGoodbye: 'பதில் இல்லை. எங்கள் அக்கா திரும்ப அழைப்பார். வணக்கம்.',
      volunteerHandover: (v, w) => `${v} ${w} உங்களை அழைப்பார்.`,
      slowedConfirmation: 'சரி, இப்போது மெதுவாக பேசுகிறேன்.',
      smsCaseCreated: (id, v, w) => `மஜ்தூரி சாத்தி: புகார் #${id} பதிவு. ${v} ${w} அழைப்பார்.`,
      smsCaseResolved: (id, name, a) =>
        `மஜ்தூரி சாத்தி: ${name}, புகார் #${id} (₹${a}) தீர்க்கப்பட்டது.`,
      smsCallbackScheduled: (v, w) => `மஜ்தூரி சாத்தி: ${v} திரும்ப அழைப்பார் (${w}).`,
      followUpScripts: {
        rejected: { local: 'பாஸ்புக் மற்றும் ஜாப் கார்டு சரிபார்த்து கணக்கை திருத்தவும்.', english: 'Fix bank account & job card mismatch.' },
        missing: { local: 'வருகை பதிவேட்டை சரிபார்க்கவும்.', english: 'Verify attendance register.' },
        late: { local: '16ம் நாளுக்குப் பிறகு 0.05% இழப்பீடு கோரவும்.', english: 'File statutory delay compensation claim.' },
        pending: { local: '15 நாட்களுக்குள் பணம் வரும்.', english: 'Payment within 15-day window.' },
        paid: { local: 'பாஸ்புக்கில் சரிபார்க்கவும்.', english: 'Confirm credit in passbook.' },
        callback_request: { local: 'தெளிவற்ற இணைப்பிற்கு பிறகு திரும்ப அழைப்பு.', english: 'Follow-up after noise fallback.' },
      },
    },
  },
};

export function getLanguagePack(lang: SupportedLanguage): LanguagePack {
  return LANGUAGE_PACKS[lang] ?? LANGUAGE_PACKS['hi-IN'];
}
