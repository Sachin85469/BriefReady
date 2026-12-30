import type { LanguageCode } from './translations';

export interface WorkspaceExtraDict {
  readonly deferLabel: string;
  readonly deferredStatus: string;
  readonly addRequirement: string;
  readonly reviewUnmatched: string;
  readonly editLabel: string;
  readonly saveChanges: string;
  readonly cancelLabel: string;
  readonly relinkEvidence: string;
  readonly returnToFinding: string;
  readonly returnToSource: string;
  readonly subjectLabel: string;
  readonly valueLabel: string;
  readonly statusLabel: string;
  readonly releaseLabel: string;
  readonly releaseLaunch: string;
  readonly releaseLater: string;
  readonly releaseUnknown: string;
  readonly kindLabel: string;
  readonly kindDeliverable: string;
  readonly kindExclusion: string;
  readonly kindFact: string;
  readonly kindBudget: string;
  readonly kindDate: string;
  readonly materialChangeLabel: string;
  readonly materialChangeHint: string;
  readonly pickOccurrenceLabel: string;
  readonly selectPhrasePrompt: string;
  readonly priorValuePrefix: string;
  readonly clearEvidenceLink: string;
  readonly questionSlotTitle: string;
  readonly questionSlotNote: string;
  readonly outputsHeading: string;
  readonly outputsSubtitle: string;
  readonly tabBrief: string;
  readonly tabChecklist: string;
  readonly tabQuestions: string;
  readonly suppliedPreviewBanner: string;
  readonly copyBtn: string;
  readonly copiedSuccess: string;
  readonly copyEmptyDisabled: string;
  readonly copyDeniedError: string;
  readonly copyStaleError: string;
  readonly manualConfirmBtn: string;
  readonly manualConfirmedNotice: string;
  readonly lastCopiedLabel: string;
  readonly markedSentLabel: string;
  readonly notCopiedYet: string;
  readonly notSentYet: string;
  readonly markSentBtn: string;
  readonly markSentTitle: string;
  readonly markSentBody: string;
  readonly markSentConfirm: string;
  readonly privateNotesHeading: string;
  readonly privateNotesHint: string;
  readonly privateNotesPlaceholder: string;
  readonly replyHeading: string;
  readonly replySubtitle: string;
  readonly replyPlaceholder: string;
  readonly compareReplyBtn: string;
  readonly replyCompareHeading: string;
  readonly colSent: string;
  readonly colCurrent: string;
  readonly colReply: string;
  readonly resolveBtn: string;
  readonly resolvedStatus: string;
  readonly openStatus: string;
  readonly addManualChangeBtn: string;
  readonly manualChangeSubject: string;
  readonly manualChangeQuote: string;
  readonly manualChangeKind: string;
  readonly kindAdded: string;
  readonly kindChanged: string;
  readonly kindRemoved: string;
  readonly kindConflict: string;
  readonly kindUnresolved: string;
  readonly privacyTabHeading: string;
  readonly unsavedDisclosure: string;
  readonly maskPreviewLabel: string;
  readonly maskPreviewHint: string;
  readonly consentCheckbox: string;
  readonly apiUnavailableNote: string;
  readonly apiTimeoutNote: string;
  readonly apiRateLimitedNote: string;
  readonly apiRefusedNote: string;
  readonly apiErrorNote: string;
  readonly suggestionsHeading: string;
  readonly dismissBtn: string;
  readonly recoveryHiddenNote: string;
  readonly saveFileBtn: string;
  readonly reopenFileBtn: string;
  readonly saveWarning: string;
  readonly importErrorTitle: string;
  readonly stepReply: string;
  readonly stepOutputs: string;
  readonly stepPrivacy: string;
}

export const WORKSPACE_EXTRA: Record<LanguageCode, WorkspaceExtraDict> = {
  en: {
    deferLabel: 'Defer',
    deferredStatus: 'Deferred',
    addRequirement: 'Add item',
    reviewUnmatched: 'No matching item. Review this text manually',
    editLabel: 'Edit',
    saveChanges: 'Save changes',
    cancelLabel: 'Cancel',
    relinkEvidence: 'Relink quote',
    returnToFinding: 'Back to item',
    returnToSource: 'View in message',
    subjectLabel: 'Title',
    valueLabel: 'Details',
    statusLabel: 'Evidence status',
    releaseLabel: 'When it applies',
    releaseLaunch: 'At launch',
    releaseLater: 'Later phase',
    releaseUnknown: 'Not specified',
    kindLabel: 'Type',
    kindDeliverable: 'Deliverable',
    kindExclusion: 'Exclusion',
    kindFact: 'Fact',
    kindBudget: 'Budget',
    kindDate: 'Date',
    materialChangeLabel: 'This changes scope, quantity, owner, or timing',
    materialChangeHint: 'Reopens this item for review while keeping unrelated decisions intact.',
    pickOccurrenceLabel: 'Choose the exact phrase from the client message',
    selectPhrasePrompt: 'Highlight a phrase below to link it to this item:',
    priorValuePrefix: 'Previous value:',
    clearEvidenceLink: 'Remove quote link',
    questionSlotTitle: 'Client questions',
    questionSlotNote: 'Question ranking is not connected yet in this preview.',
    outputsHeading: 'Output previews',
    outputsSubtitle: 'Review and copy the plain text derived from your current brief.',
    tabBrief: 'Client brief',
    tabChecklist: 'Deliverables checklist',
    tabQuestions: 'Clarification questions',
    suppliedPreviewBanner: 'Example preview text — final message formatting is not connected yet.',
    copyBtn: 'Copy text',
    copiedSuccess: 'Copied the exact preview shown below.',
    copyEmptyDisabled: 'Nothing to copy yet — add or accept items first.',
    copyDeniedError: 'Clipboard access was denied. Select the text below and copy it manually.',
    copyStaleError: 'Your draft changed while copying. Review the updated preview and copy again.',
    manualConfirmBtn: 'I copied this brief manually',
    manualConfirmedNotice: 'Recorded your manual copy of this brief.',
    lastCopiedLabel: 'Last copied brief',
    markedSentLabel: 'Marked as sent',
    notCopiedYet: 'Not copied yet',
    notSentYet: 'Not marked sent yet',
    markSentBtn: 'Mark brief as sent',
    markSentTitle: 'Mark this exact brief as sent?',
    markSentBody: 'This saves a baseline for comparing future client replies. It does not send anything or confirm client agreement.',
    markSentConfirm: 'Mark as sent',
    privateNotesHeading: 'Private notes',
    privateNotesHint: 'Stays private on your side — never included in briefs, checklists, questions, clipboard copies, or external requests.',
    privateNotesPlaceholder: 'Add estimates, reminders, or internal notes here...',
    replyHeading: 'Client reply & changes',
    replySubtitle: 'Compare one client reply against the brief you marked sent and your current draft.',
    replyPlaceholder: 'Paste the client reply here...',
    compareReplyBtn: 'Save reply for review',
    replyCompareHeading: 'What changed',
    colSent: 'Marked sent',
    colCurrent: 'Current draft',
    colReply: 'Client reply',
    resolveBtn: 'Resolve',
    resolvedStatus: 'Resolved',
    openStatus: 'Open',
    addManualChangeBtn: 'Add change manually',
    manualChangeSubject: 'Affected item',
    manualChangeQuote: 'Exact phrase from reply',
    manualChangeKind: 'Change type',
    kindAdded: 'Added',
    kindChanged: 'Changed',
    kindRemoved: 'Excluded / removed',
    kindConflict: 'Conflict',
    kindUnresolved: 'Needs review',
    privacyTabHeading: 'Privacy & protection',
    unsavedDisclosure: 'Work stays in memory unless you enable tab recovery or save a file. Private notes stay in memory only. Check the preview before sharing a passage.',
    maskPreviewLabel: 'Masked message preview',
    maskPreviewHint: 'Remove names, emails, or sensitive details before granting permission for external review.',
    consentCheckbox: 'I reviewed this masked text and allow one optional review request.',
    apiUnavailableNote: 'Optional external review is currently unavailable. Everything local continues to work normally.',
    apiTimeoutNote: 'The optional review timed out. Your draft is safe and unchanged.',
    apiRateLimitedNote: 'Too many requests right now. Please wait and continue reviewing locally.',
    apiRefusedNote: 'The optional request was declined. Your draft is safe and unchanged.',
    apiErrorNote: 'Optional review encountered an error. You can continue working locally.',
    suggestionsHeading: 'Optional suggestions',
    dismissBtn: 'Dismiss',
    recoveryHiddenNote: 'Save & reopen files are hidden until the file validator is connected. Please keep your draft open or copy text manually.',
    saveFileBtn: 'Save project file',
    reopenFileBtn: 'Open saved file',
    saveWarning: 'Saved JSON files are readable and may include client wording. Private notes, permissions, and pending requests are excluded.',
    importErrorTitle: 'Could not open file',
    stepReply: 'Reply',
    stepOutputs: 'Outputs',
    stepPrivacy: 'Privacy',
  },

  hi: {
    deferLabel: 'बाद में देखें',
    deferredStatus: 'स्थगित',
    addRequirement: 'नया बिंदु जोड़ें',
    reviewUnmatched: 'कोई संबंधित बिंदु नहीं मिला। इस हिस्से की जाँच करें',
    editLabel: 'संपादित करें',
    saveChanges: 'बदलाव सहेजें',
    cancelLabel: 'रद्द करें',
    relinkEvidence: 'कोट बदलें',
    returnToFinding: 'बिंदु पर लौटें',
    returnToSource: 'संदेश में देखें',
    subjectLabel: 'शीर्षक',
    valueLabel: 'विवरण',
    statusLabel: 'साक्ष्य स्थिति',
    releaseLabel: 'कब लागू होगा',
    releaseLaunch: 'लॉन्च के समय',
    releaseLater: 'बाद के चरण में',
    releaseUnknown: 'तय नहीं',
    kindLabel: 'प्रकार',
    kindDeliverable: 'डिलीवरेबल',
    kindExclusion: 'बाहर रखा काम',
    kindFact: 'तथ्य',
    kindBudget: 'बजट',
    kindDate: 'तारीख',
    materialChangeLabel: 'यह दायरा, संख्या, ज़िम्मेदारी या समय बदलता है',
    materialChangeHint: 'सिर्फ़ यही बिंदु फिर से समीक्षा के लिए खुलेगा; बाकी निर्णय सुरक्षित रहेंगे।',
    pickOccurrenceLabel: 'क्लाइंट के संदेश से सटीक वाक्यांश चुनें',
    selectPhrasePrompt: 'इस बिंदु से जोड़ने के लिए नीचे का कोई वाक्यांश चुनें:',
    priorValuePrefix: 'पिछला मान:',
    clearEvidenceLink: 'कोट लिंक हटाएँ',
    questionSlotTitle: 'क्लाइंट से पूछने के सवाल',
    questionSlotNote: 'इस प्रीव्यू में सवाल रैंकिंग अभी जुड़ी नहीं है।',
    outputsHeading: 'आउटपुट प्रीव्यू',
    outputsSubtitle: 'वर्तमान ब्रीफ़ से बना सादा पाठ देखें और कॉपी करें।',
    tabBrief: 'क्लाइंट ब्रीफ़',
    tabChecklist: 'स्वीकृत काम की सूची',
    tabQuestions: 'स्पष्टीकरण के सवाल',
    suppliedPreviewBanner: 'यह उदाहरण प्रीव्यू पाठ है — अंतिम फ़ॉर्मेटिंग अभी जुड़ी नहीं है।',
    copyBtn: 'कॉपी करें',
    copiedSuccess: 'नीचे दिखाया गया सटीक पाठ कॉपी हो गया।',
    copyEmptyDisabled: 'कॉपी करने के लिए अभी कुछ नहीं है।',
    copyDeniedError: 'क्लिपबोर्ड की अनुमति नहीं मिली। नीचे का पाठ चुनकर मैन्युअल कॉपी करें।',
    copyStaleError: 'कॉपी के दौरान ड्राफ़्ट बदल गया। नया प्रीव्यू देखकर दोबारा कॉपी करें।',
    manualConfirmBtn: 'मैंने यह ब्रीफ़ खुद कॉपी कर लिया',
    manualConfirmedNotice: 'मैन्युअल कॉपी दर्ज कर ली गई है।',
    lastCopiedLabel: 'आखिरी बार कॉपी किया ब्रीफ़',
    markedSentLabel: 'भेजा हुआ चिह्नित',
    notCopiedYet: 'अभी कॉपी नहीं किया',
    notSentYet: 'अभी भेजा चिह्नित नहीं',
    markSentBtn: 'भेजा हुआ चिह्नित करें',
    markSentTitle: 'इस ब्रीफ़ को भेजा हुआ चिह्नित करें?',
    markSentBody: 'इससे भविष्य के जवाबों से तुलना का आधार बनेगा। यह कुछ भेजता नहीं और न ही सहमति तय करता है।',
    markSentConfirm: 'भेजा चिह्नित करें',
    privateNotesHeading: 'निजी नोट्स',
    privateNotesHint: 'ये नोट्स सिर्फ़ आपके लिए हैं — किसी भी ब्रीफ़, सूची, सवाल या कॉपी में कभी नहीं जाते।',
    privateNotesPlaceholder: 'अपने अनुमान, रिमाइंडर या निजी बातें यहाँ लिखें...',
    replyHeading: 'क्लाइंट का जवाब और बदलाव',
    replySubtitle: 'नए जवाब की तुलना भेजे हुए ब्रीफ़ और वर्तमान ड्राफ़्ट से करें।',
    replyPlaceholder: 'क्लाइंट का जवाब यहाँ पेस्ट करें...',
    compareReplyBtn: 'समीक्षा के लिए जवाब सहेजें',
    replyCompareHeading: 'क्या बदला',
    colSent: 'भेजा गया',
    colCurrent: 'वर्तमान ड्राफ़्ट',
    colReply: 'क्लाइंट का जवाब',
    resolveBtn: 'सुलझाएँ',
    resolvedStatus: 'सुलझा हुआ',
    openStatus: 'खुला',
    addManualChangeBtn: 'बदलाव खुद जोड़ें',
    manualChangeSubject: 'प्रभावित बिंदु',
    manualChangeQuote: 'जवाब का सटीक वाक्यांश',
    manualChangeKind: 'बदलाव का प्रकार',
    kindAdded: 'नया जोड़ा गया',
    kindChanged: 'बदला गया',
    kindRemoved: 'बाहर रखा / हटाया',
    kindConflict: 'टकराव',
    kindUnresolved: 'समीक्षा बाकी',
    privacyTabHeading: 'गोपनीयता और सुरक्षा',
    unsavedDisclosure: 'फ़ाइल सहेजने या टैब रिकवरी चालू करने तक ड्राफ़्ट सिर्फ़ मेमोरी में है। निजी नोट्स सहेजे नहीं जाते। अंश साझा करने से पहले जाँचें।',
    maskPreviewLabel: 'मास्क किया गया संदेश',
    maskPreviewHint: 'बाहरी समीक्षा की अनुमति देने से पहले नाम, ईमेल या संवेदनशील जानकारी हटा लें।',
    consentCheckbox: 'मैंने यह मास्क किया पाठ देख लिया है और एक वैकल्पिक अनुरोध की अनुमति देता/देती हूँ।',
    apiUnavailableNote: 'वैकल्पिक बाहरी समीक्षा अभी उपलब्ध नहीं है। सभी स्थानीय काम सामान्य रूप से चलते रहेंगे।',
    apiTimeoutNote: 'बाहरी समीक्षा का समय समाप्त हो गया। आपका ड्राफ़्ट सुरक्षित है।',
    apiRateLimitedNote: 'अभी बहुत अनुरोध हैं। कृपया प्रतीक्षा करें और स्थानीय रूप से काम जारी रखें।',
    apiRefusedNote: 'वैकल्पिक अनुरोध अस्वीकार हो गया। आपका ड्राफ़्ट सुरक्षित है।',
    apiErrorNote: 'वैकल्पिक समीक्षा में त्रुटि आई। आप स्थानीय रूप से काम जारी रख सकते हैं।',
    suggestionsHeading: 'वैकल्पिक सुझाव',
    dismissBtn: 'हटाएँ',
    recoveryHiddenNote: 'फ़ाइल वैलिडेटर जुड़ने तक सेव और रीओपन विकल्प छिपाए गए हैं। कृपया टैब खुला रखें या पाठ कॉपी करें।',
    saveFileBtn: 'प्रोजेक्ट फ़ाइल सहेजें',
    reopenFileBtn: 'सहेजी फ़ाइल खोलें',
    saveWarning: 'सहेजी JSON फ़ाइल पठनीय होती है। निजी नोट्स, अनुमतियाँ और लंबित अनुरोध इसमें शामिल नहीं होते।',
    importErrorTitle: 'फ़ाइल नहीं खुल सकी',
    stepReply: 'जवाब',
    stepOutputs: 'आउटपुट',
    stepPrivacy: 'गोपनीयता',
  },

  mr: {
    deferLabel: 'नंतर पहा',
    deferredStatus: 'स्थगित',
    addRequirement: 'नवीन मुद्दा जोडा',
    reviewUnmatched: 'संबंधित मुद्दा सापडला नाही. हा मजकूर स्वतः तपासा',
    editLabel: 'संपादित करा',
    saveChanges: 'बदल जतन करा',
    cancelLabel: 'रद्द करा',
    relinkEvidence: 'कोट बदला',
    returnToFinding: 'मुद्द्याकडे परत',
    returnToSource: 'संदेशात पहा',
    subjectLabel: 'शीर्षक',
    valueLabel: 'तपशील',
    statusLabel: 'पुरावा स्थिती',
    releaseLabel: 'कधी लागू',
    releaseLaunch: 'लॉन्चवेळी',
    releaseLater: 'नंतरच्या टप्प्यात',
    releaseUnknown: 'अनिश्चित',
    kindLabel: 'प्रकार',
    kindDeliverable: 'डिलिव्हरेबल',
    kindExclusion: 'वगळलेले काम',
    kindFact: 'वस्तुस्थिती',
    kindBudget: 'बजेट',
    kindDate: 'तारीख',
    materialChangeLabel: 'यामुळे व्याप्ती, संख्या, जबाबदारी किंवा वेळ बदलते',
    materialChangeHint: 'फक्त हा मुद्दा पुन्हा तपासणीसाठी उघडेल; इतर निर्णय सुरक्षित राहतील.',
    pickOccurrenceLabel: 'क्लायंट संदेशातील नेमका वाक्यांश निवडा',
    selectPhrasePrompt: 'हा मुद्दा जोडण्यासाठी खालील वाक्यांश निवडा:',
    priorValuePrefix: 'पूर्वीचे मूल्य:',
    clearEvidenceLink: 'कोट लिंक काढा',
    questionSlotTitle: 'क्लायंटसाठी प्रश्न',
    questionSlotNote: 'या प्रीव्ह्यूमध्ये प्रश्न रँकिंग अजून जोडलेले नाही.',
    outputsHeading: 'आउटपुट प्रीव्ह्यू',
    outputsSubtitle: 'सध्याच्या ब्रीफमधून तयार झालेला साधा मजकूर पहा आणि कॉपी करा.',
    tabBrief: 'क्लायंट ब्रीफ',
    tabChecklist: 'स्वीकृत कामांची यादी',
    tabQuestions: 'स्पष्टीकरण प्रश्न',
    suppliedPreviewBanner: 'हा उदाहरण प्रीव्ह्यू मजकूर आहे — अंतिम फॉरमॅटिंग अजून जोडलेले नाही.',
    copyBtn: 'कॉपी करा',
    copiedSuccess: 'खाली दाखवलेला नेमका मजकूर कॉपी झाला.',
    copyEmptyDisabled: 'कॉपी करण्यासाठी सध्या काही नाही.',
    copyDeniedError: 'क्लिपबोर्ड परवानगी नाकारली आहे. खालील मजकूर स्वतः कॉपी करा.',
    copyStaleError: 'कॉपी करताना ड्राफ्ट बदलला. नवीन प्रीव्ह्यू पाहून पुन्हा कॉपी करा.',
    manualConfirmBtn: 'मी हा ब्रीफ स्वतः कॉपी केला',
    manualConfirmedNotice: 'मॅन्युअल कॉपीची नोंद झाली.',
    lastCopiedLabel: 'शेवटी कॉपी केलेला ब्रीफ',
    markedSentLabel: 'पाठवलेला म्हणून चिन्हांकित',
    notCopiedYet: 'अजून कॉपी नाही',
    notSentYet: 'अजून पाठवला नाही',
    markSentBtn: 'पाठवला म्हणून चिन्हांकित करा',
    markSentTitle: 'हा नेमका ब्रीफ पाठवला म्हणून नोंदवायचा का?',
    markSentBody: 'पुढील उत्तरांची तुलना करण्यासाठी ही नोंद राहील. यामुळे संदेश जात नाही किंवा संमती ठरत नाही.',
    markSentConfirm: 'पाठवला म्हणून नोंदवा',
    privateNotesHeading: 'खाजगी नोंदी',
    privateNotesHint: 'ह्या नोंदी फक्त तुमच्यासाठी आहेत — ब्रीफ, यादी, प्रश्न किंवा कॉपीमध्ये कधीच जात नाहीत.',
    privateNotesPlaceholder: 'तुमचे अंदाज, आठवण किंवा खाजगी नोंदी येथे लिहा...',
    replyHeading: 'क्लायंटचे उत्तर आणि बदल',
    replySubtitle: 'नवीन उत्तराची तुलना पाठवलेल्या ब्रीफ आणि सध्याच्या ड्राफ्टशी करा.',
    replyPlaceholder: 'क्लायंटचे उत्तर येथे पेस्ट करा...',
    compareReplyBtn: 'तपासणीसाठी उत्तर जतन करा',
    replyCompareHeading: 'काय बदलले',
    colSent: 'पाठवलेला',
    colCurrent: 'सध्याचा ड्राफ्ट',
    colReply: 'क्लायंटचे उत्तर',
    resolveBtn: 'सोडवा',
    resolvedStatus: 'सोडवलेले',
    openStatus: 'उघडे',
    addManualChangeBtn: 'बदल स्वतः जोडा',
    manualChangeSubject: 'प्रभावित मुद्दा',
    manualChangeQuote: 'उत्तरातील नेमका वाक्यांश',
    manualChangeKind: 'बदलाचा प्रकार',
    kindAdded: 'नवीन जोडले',
    kindChanged: 'बदललेले',
    kindRemoved: 'वगळले / काढले',
    kindConflict: 'विसंगती',
    kindUnresolved: 'तपासणी बाकी',
    privacyTabHeading: 'गोपनीयता आणि संरक्षण',
    unsavedDisclosure: 'फाइल जतन करेपर्यंत किंवा टॅब रिकव्हरी सुरू करेपर्यंत मसुदा फक्त मेमरीत राहतो. खाजगी नोंदी जतन होत नाहीत. मजकूर शेअर करण्याआधी तपासा.',
    maskPreviewLabel: 'मास्क केलेला संदेश',
    maskPreviewHint: 'बाह्य तपासणीसाठी परवानगी देण्यापूर्वी नावे, ईमेल किंवा खाजगी माहिती काढा.',
    consentCheckbox: 'मी हा मास्क केलेला मजकूर तपासला असून एका ऐच्छिक विनंतीस परवानगी देतो/देते.',
    apiUnavailableNote: 'ऐच्छिक बाह्य तपासणी सध्या उपलब्ध नाही. सर्व स्थानिक काम सुरू राहील.',
    apiTimeoutNote: 'बाह्य तपासणीस वेळ संपला. तुमचा ड्राफ्ट सुरक्षित आहे.',
    apiRateLimitedNote: 'सध्या खूप विनंत्या आहेत. थोडा वेळ थांबा आणि स्थानिक काम सुरू ठेवा.',
    apiRefusedNote: 'ऐच्छिक विनंती नाकारली गेली. तुमचा ड्राफ्ट सुरक्षित आहे.',
    apiErrorNote: 'ऐच्छिक तपासणीत त्रुटी आली. स्थानिक काम सुरू ठेवू शकता.',
    suggestionsHeading: 'ऐच्छिक सूचना',
    dismissBtn: 'काढा',
    recoveryHiddenNote: 'फाइल व्हॅलिडेटर जोडल्याशिवाय सेव्ह आणि रीओपन पर्याय लपवलेले आहेत. कृपया टॅब उघडा ठेवा किंवा मजकूर कॉपी करा.',
    saveFileBtn: 'प्रोजेक्ट फाइल जतन करा',
    reopenFileBtn: 'जतन केलेली फाइल उघडा',
    saveWarning: 'जतन केलेल्या JSON फाइल्स वाचनीय असतात. खाजगी नोंदी, परवानग्या आणि प्रलंबित विनंत्या वगळल्या जातात.',
    importErrorTitle: 'फाइल उघडता आली नाही',
    stepReply: 'उत्तर',
    stepOutputs: 'आउटपुट',
    stepPrivacy: 'गोपनीयता',
  },
};
