export type LanguageCode = 'en' | 'hi' | 'mr';

export const LANGUAGE_OPTIONS: readonly {
  readonly code: LanguageCode;
  readonly label: string;
}[] = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'mr', label: 'मराठी' },
];

export const LANGUAGE_STORAGE_KEY = 'briefready.language';

export interface TranslationDict {
  readonly htmlTitleLanding: string;
  readonly htmlTitleWorkspace: string;
  readonly skipToMain: string;
  readonly nav: {
    readonly primaryAria: string;
    readonly mobileAria: string;
    readonly footerAria: string;
    readonly howItWorks: string;
    readonly examples: string;
    readonly getStarted: string;
    readonly overview: string;
    readonly workspace: string;
    readonly language: string;
    readonly openMenu: string;
    readonly closeMenu: string;
    readonly englishSourceNote: string;
  };
  readonly hero: {
    readonly eyebrowNote: string;
    readonly titleLine1: string;
    readonly titleLine2: string;
    readonly subtitle: string;
    readonly primaryCta: string;
    readonly secondaryCta: string;
    readonly tryExampleLabel: string;
    readonly note1: string;
    readonly note2: string;
  };
  readonly demo: {
    readonly ariaLabel: string;
    readonly title: string;
    readonly exampleTag: string;
    readonly pause: string;
    readonly play: string;
    readonly resume: string;
    readonly replay: string;
    readonly replayAria: string;
    readonly stagesAria: string;
    readonly stage1: string;
    readonly stage2: string;
    readonly stage3: string;
    readonly stage4: string;
    readonly stage5: string;
    readonly messageLabel: string;
    readonly legendConfirmed: string;
    readonly legendUnclear: string;
    readonly legendExcluded: string;
    readonly decisionWebsiteTitle: string;
    readonly decisionWebsiteNote: string;
    readonly decisionDateTitle: string;
    readonly decisionDateNote: string;
    readonly decisionBudgetTitle: string;
    readonly decisionBudgetNote: string;
    readonly decisionLoginTitle: string;
    readonly decisionLoginNote: string;
    readonly questionsHeading: string;
    readonly question1: string;
    readonly question2: string;
    readonly question3: string;
    readonly briefHeading: string;
    readonly briefReady: string;
    readonly briefConfirmedLabel: string;
    readonly briefConfirmedText: string;
    readonly briefExcludedLabel: string;
    readonly briefExcludedText: string;
    readonly briefOpenLabel: string;
    readonly briefOpenText: string;
    readonly briefAgreementLabel: string;
    readonly briefAgreementText: string;
    readonly openInEditor: string;
  };
  readonly landing: {
    readonly howHeading: string;
    readonly howLead: string;
    readonly step1Title: string;
    readonly step1Text: string;
    readonly step2Title: string;
    readonly step2Text: string;
    readonly step3Title: string;
    readonly step3Text: string;
    readonly step4Title: string;
    readonly step4Text: string;
    readonly step5Title: string;
    readonly step5Text: string;
    readonly previewLabel: string;
    readonly clarityHeading: string;
    readonly clarityLead: string;
    readonly acceptPreviewTitle: string;
    readonly acceptPreviewPending: string;
    readonly acceptPreviewAccepted: string;
    readonly acceptTask: string;
    readonly acceptedLabel: string;
    readonly excludedPreviewTitle: string;
    readonly excludedPreviewNote: string;
    readonly missingHeading: string;
    readonly missingLead: string;
    readonly missingBudgetNote: string;
    readonly unclearDateNote: string;
    readonly privacyHeading: string;
    readonly privacyLead: string;
    readonly privacyPoint1Title: string;
    readonly privacyPoint1Text: string;
    readonly privacyPoint2Title: string;
    readonly privacyPoint2Text: string;
    readonly privacyPoint3Title: string;
    readonly privacyPoint3Text: string;
    readonly examplesHeading: string;
    readonly examplesLead: string;
    readonly openSelectedExample: string;
    readonly sampleAnalysisBadge: string;
    readonly editableOnlyBadge: string;
    readonly faqHeading: string;
    readonly ctaHeading: string;
    readonly ctaLead: string;
    readonly footerNote: string;
    readonly faq: readonly { readonly q: string; readonly a: string }[];
  };
  readonly examples: Record<
    string,
    { readonly title: string; readonly description: string }
  >;
  readonly workspace: {
    readonly stepsAria: string;
    readonly stepRequest: string;
    readonly stepReview: string;
    readonly stepBrief: string;
    readonly exampleTag: string;
    readonly clearDraft: string;
    readonly requestHeading: string;
    readonly requestSubtitle: string;
    readonly editorLabel: string;
    readonly pasteBtn: string;
    readonly clearBtn: string;
    readonly editorHint: string;
    readonly editorPlaceholder: string;
    readonly privacyLine: string;
    readonly charsLabel: string;
    readonly reviewBtn: string;
    readonly examplesPanelTitle: string;
    readonly examplesPanelSubtitle: string;
    readonly examplesExpandLabel: string;
    readonly clipboardEmpty: string;
    readonly clipboardBlocked: string;
    readonly clipboardUnsupported: string;
    readonly reviewHeading: string;
    readonly reviewSubtitle: string;
    readonly exampleBannerTitle: string;
    readonly exampleBannerText: string;
    readonly editedSinceReview: string;
    readonly liveBannerTitle: string;
    readonly liveBannerText: string;
    readonly clientMessageTitle: string;
    readonly originalWordingMeta: string;
    readonly nothingAddedMeta: string;
    readonly noMessageYetTitle: string;
    readonly noMessageYetText: string;
    readonly showPointPrefix: string;
    readonly keyPointsTitle: string;
    readonly acceptedCountSuffix: string;
    readonly waitingBreakdownTitle: string;
    readonly waitingBreakdownText: string;
    readonly noPointsTitle: string;
    readonly noPointsText: string;
    readonly noQuoteTextPrefix: string;
    readonly noQuoteTextSuffix: string;
    readonly clientSaid: string;
    readonly yourDecision: string;
    readonly clientAgreement: string;
    readonly confirmedExclusion: string;
    readonly notATask: string;
    readonly unverified: string;
    readonly acceptPrefix: string;
    readonly acceptedPrefix: string;
    readonly declinePrefix: string;
    readonly declinedPrefix: string;
    readonly resetBtn: string;
    readonly exclusionNote: string;
    readonly missingNote: string;
    readonly backToRequest: string;
    readonly viewBriefSummary: string;
    readonly briefHeading: string;
    readonly briefSubtitle: string;
    readonly briefExampleNotice: string;
    readonly briefEmptyTitle: string;
    readonly briefEmptyText: string;
    readonly acceptedDeliverables: string;
    readonly noAcceptedYet: string;
    readonly excludedFromLaunch: string;
    readonly noExclusions: string;
    readonly stillMissing: string;
    readonly noMissing: string;
    readonly notStatedInMessage: string;
    readonly agreementCardText: string;
    readonly originalMessageTitle: string;
    readonly editDecisions: string;
    readonly startNewBrief: string;
    readonly subjects: Record<string, string>;
    readonly fieldNames: Record<string, string>;
  };
  readonly status: {
    readonly confirmed: string;
    readonly unclear: string;
    readonly missing: string;
    readonly excluded: string;
    readonly accepted: string;
    readonly declined: string;
    readonly pending: string;
  };
  readonly dialog: {
    readonly replaceTitle: string;
    readonly replaceBody: string;
    readonly replaceConfirm: string;
    readonly clearTitle: string;
    readonly clearBody: string;
    readonly clearConfirm: string;
    readonly keepDraft: string;
  };
  readonly validation: {
    readonly blank: string;
    readonly tooLongPrefix: string;
    readonly tooLongMiddle: string;
    readonly tooLongSuffix: string;
  };
  readonly announcements: {
    readonly loadedSample: string;
    readonly loadedTemplate: string;
    readonly showingSample: string;
    readonly savedLive: string;
    readonly resetDone: string;
    readonly cancelled: string;
    readonly accepted: string;
    readonly declined: string;
    readonly returnedPending: string;
    readonly alreadyOpen: string;
    readonly cannotAccept: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  en: {
    htmlTitleLanding: 'BriefReady — Understand the request. Define the scope.',
    htmlTitleWorkspace: 'Workspace | BriefReady',
    skipToMain: 'Skip to main content',
    nav: {
      primaryAria: 'Primary',
      mobileAria: 'Mobile navigation',
      footerAria: 'Footer',
      howItWorks: 'How it works',
      examples: 'Examples',
      getStarted: 'Get started',
      overview: 'Overview',
      workspace: 'Workspace',
      language: 'Language',
      openMenu: 'Open menu',
      closeMenu: 'Close menu',
      englishSourceNote: 'Interface language changes buttons and guidance. Client messages stay exactly as written.',
    },
    hero: {
      eyebrowNote: 'Clarity before commitment.',
      titleLine1: 'Know what to build',
      titleLine2: 'before you quote.',
      subtitle:
        "For freelancers and small teams. Before you quote, paste a client’s message to see what’s clear, what’s missing and what to ask. Review the draft, then copy your brief.",
      primaryCta: 'Create a brief',
      secondaryCta: 'Watch it work',
      tryExampleLabel: 'Try an example:',
      note1: 'No sign-up needed',
      note2: 'Processed locally in your browser',
    },
    demo: {
      ariaLabel: 'Interactive product walkthrough using a fictional example',
      title: 'Example walkthrough',
      exampleTag: 'Fictional example',
      pause: 'Pause',
      play: 'Play',
      resume: 'Resume',
      replay: 'Replay',
      replayAria: 'Replay walkthrough',
      stagesAria: 'Walkthrough stages',
      stage1: 'Message',
      stage2: 'Highlights',
      stage3: 'Decisions',
      stage4: 'Questions',
      stage5: 'Brief',
      messageLabel: 'Client message (original wording)',
      legendConfirmed: 'Confirmed work',
      legendUnclear: 'Unclear timing',
      legendExcluded: 'Excluded from launch',
      decisionWebsiteTitle: 'Website build',
      decisionWebsiteNote: 'Requested — waiting for your decision',
      decisionDateTitle: 'Launch date',
      decisionDateNote: '“quickly” sets urgency, not a date',
      decisionBudgetTitle: 'Project budget',
      decisionBudgetNote: 'Not mentioned — nothing guessed',
      decisionLoginTitle: 'Launch login',
      decisionLoginNote: 'Explicitly left out of launch',
      questionsHeading: 'Questions to ask before quoting',
      question1: 'Who will use the website, and what should they be able to do?',
      question2: 'Which pages and features need to go live, and by what date?',
      question3: 'Which photos will you send, and which should we source?',
      briefHeading: 'Project brief preview',
      briefReady: 'Ready to review',
      briefConfirmedLabel: 'Confirmed request',
      briefConfirmedText: 'Modern website build (pending your acceptance).',
      briefExcludedLabel: 'Excluded from launch',
      briefExcludedText: 'No login for launch.',
      briefOpenLabel: 'Open details',
      briefOpenText: 'Launch date unclear. Budget not provided.',
      briefAgreementLabel: 'Client agreement',
      briefAgreementText: 'Unverified until the client confirms explicitly.',
      openInEditor: 'Open example in workspace',
    },
    landing: {
      howHeading: 'How BriefReady works',
      howLead: 'Follow one clear path from raw client message to a brief you can stand behind.',
      step1Title: "Paste your client's request",
      step1Text: 'Keep the original wording, punctuation and pauses intact.',
      step2Title: 'Review the requirements',
      step2Text: 'Link each requirement back to the exact phrase that supports it.',
      step3Title: 'Find missing details',
      step3Text: 'Spot vague timing, unstated budgets and unclear image duties early.',
      step4Title: "Choose what you'll deliver",
      step4Text: 'Accept only the work you commit to build. Keep exclusions out.',
      step5Title: 'Prepare your brief',
      step5Text: 'Review one concise summary before naming your price or timeline.',
      previewLabel: 'Fictional example',
      clarityHeading: 'Keep facts, decisions and agreement separate',
      clarityLead:
        'Try the toggle below. Accepting a website build never turns an excluded feature into promised work.',
      acceptPreviewTitle: 'Website build',
      acceptPreviewPending: 'Confirmed by client · Pending your decision',
      acceptPreviewAccepted: 'Confirmed by client · Accepted by you',
      acceptTask: 'Accept',
      acceptedLabel: 'Accepted',
      excludedPreviewTitle: 'Launch login',
      excludedPreviewNote: 'Explicitly excluded — never enters deliverables',
      missingHeading: 'No guessed budgets or deadlines',
      missingLead:
        'When a message leaves something unsaid, BriefReady marks it missing or unclear so you ask before quoting.',
      missingBudgetNote: 'No supporting quote in the message',
      unclearDateNote: '“quickly” is not a delivery date',
      privacyHeading: 'Your first draft stays on this device',
      privacyLead: 'No account required. Only text you preview and approve for AI leaves your device for analysis.',
      privacyPoint1Title: 'Original text preserved',
      privacyPoint1Text: 'Source messages and evidence quotes are never translated or rewritten.',
      privacyPoint2Title: 'Clear example labels',
      privacyPoint2Text: 'Examples and pasted requests use the same local checks. AI needs your permission.',
      privacyPoint3Title: 'Protected drafts',
      privacyPoint3Text: 'Switching examples or clearing always asks first when you have text open.',
      examplesHeading: 'Try an example',
      examplesLead:
        'Open a fictional request and edit it in the workspace. Changing the interface language keeps your working text intact.',
      openSelectedExample: 'Open in workspace',
      sampleAnalysisBadge: 'Includes sample review',
      editableOnlyBadge: 'Editable request',
      faqHeading: 'Frequently asked questions',
      ctaHeading: 'Ready to review a request?',
      ctaLead: 'Start with a blank brief or open one of the fictional examples.',
      footerNote: 'BriefReady · Local-first scope review by TechBloom',
      faq: [
        {
          q: 'Do I need an account to use BriefReady?',
          a: 'No. Open the workspace directly, paste a client message and start reviewing without signing up.',
        },
        {
          q: 'Does BriefReady guess budgets or deadlines?',
          a: 'Never. If a budget or launch date is vague or missing, it stays clearly flagged for you to clarify with the client.',
        },
        {
          q: 'What happens when I switch languages?',
          a: 'Buttons, guidance, headings and status labels switch right away while your open draft stays untouched. Client messages stay exactly as written.',
        },
        {
          q: 'Are sample findings ever shown for my own message?',
          a: 'No. The initial draft comes from your message. You can also review a masked request with AI and choose which findings and questions to use.',
        },
        {
          q: 'Does switching examples overwrite what I typed?',
          a: 'No. Whenever your draft has text or changes, BriefReady asks for confirmation before replacing or clearing it.',
        },
      ],
    },
    examples: {
      walkthrough: {
        title: 'General website inquiry',
        description: 'Website build, vague launch timing, image questions and no launch login.',
      },
      bakery: {
        title: 'Bakery website',
        description: 'Daily menu, preorder notes and weekend delivery limits.',
      },
      clothing: {
        title: 'Online clothing store',
        description: 'Size guides, seasonal drops and optional international shipping.',
      },
      portfolio: {
        title: 'Portfolio website',
        description: 'Selected case studies, contact form and draft copy timing.',
      },
      restaurant: {
        title: 'Restaurant website',
        description: 'Menu PDF replacement, table inquiries and location details.',
      },
      photography: {
        title: 'Photography website',
        description: 'Client galleries, image licensing and print-shop uncertainty.',
      },
      travel: {
        title: 'Travel booking website',
        description: 'Tour listings, inquiry flow and third-party payment questions.',
      },
      appointment: {
        title: 'Appointment website',
        description: 'Clinic booking slots, cancellation policy and reminder needs.',
      },
      conflicting: {
        title: 'Conflicting website requirements',
        description: 'Mixed messages about launch accounts, budget and deadline.',
      },
    },
    workspace: {
      stepsAria: 'Brief workflow',
      stepRequest: 'Request',
      stepReview: 'Review',
      stepBrief: 'Brief',
      exampleTag: 'Example project',
      clearDraft: 'Clear draft',
      requestHeading: "Paste your client's request",
      requestSubtitle:
        'Use the exact message you received, or try a fictional example.',
      editorLabel: 'Client message',
      pasteBtn: 'Paste',
      clearBtn: 'Clear',
      editorHint: 'Original wording is preserved exactly and long messages are never cut off.',
      editorPlaceholder:
        'Paste a project request here — for example: We need a modern site quickly. Maybe add payments later. No login for launch.',
      privacyLine: 'This tab keeps your draft. Only approved text is sent for optional AI review.',
      charsLabel: 'characters',
      reviewBtn: 'Review request',
      examplesPanelTitle: 'Try an example',
      examplesPanelSubtitle: 'Select a fictional request to load into the editor.',
      examplesExpandLabel: 'Browse fictional examples',
      clipboardEmpty: 'Your clipboard is empty.',
      clipboardBlocked: 'Clipboard access was blocked. Paste directly into the box above.',
      clipboardUnsupported: 'Paste directly into the box above with your keyboard or long-press menu.',
      reviewHeading: 'Review the requirements',
      reviewSubtitle: 'Check each point against the original words and choose what you will deliver.',
      exampleBannerTitle: 'Fictional example.',
      exampleBannerText:
        'This is a fictional request. Review the extracted items just as you would for a client.',
      editedSinceReview:
        'Your draft text changed. Return to Request and choose Review request to save the new wording.',
      liveBannerTitle: 'Your message is saved in this tab.',
      liveBannerText:
        'Automated request breakdown is not connected in this preview yet, so example findings are kept hidden.',
      clientMessageTitle: 'Client message',
      originalWordingMeta: 'Original wording',
      nothingAddedMeta: 'Nothing added yet',
      noMessageYetTitle: 'No message yet',
      noMessageYetText: 'Paste a message in Request or load the example project to review.',
      showPointPrefix: 'Show',
      keyPointsTitle: 'Key points',
      acceptedCountSuffix: 'accepted',
      waitingBreakdownTitle: 'Ready for breakdown',
      waitingBreakdownText:
        'Your message is preserved as written. Example findings are never applied to real requests.',
      noPointsTitle: 'No items to review yet',
      noPointsText:
        'Choose the General website inquiry example to try accepting work, keeping exclusions locked and spotting missing details.',
      noQuoteTextPrefix: 'No supporting quote — the client did not state a',
      noQuoteTextSuffix: '. Nothing has been guessed.',
      clientSaid: 'Client said',
      yourDecision: 'Your decision',
      clientAgreement: 'Client agreement',
      confirmedExclusion: 'Confirmed exclusion',
      notATask: 'Not a task',
      unverified: 'Unverified',
      acceptPrefix: 'Accept',
      acceptedPrefix: 'Accepted',
      declinePrefix: 'Decline',
      declinedPrefix: 'Declined',
      resetBtn: 'Reset',
      exclusionNote: 'Stays visible in your brief and is never added to deliverables.',
      missingNote: 'Ask the client to clarify before quoting this item.',
      backToRequest: 'Back to request',
      viewBriefSummary: 'Prepare your brief',
      briefHeading: 'Prepare your brief',
      briefSubtitle: 'A clean summary of what you accepted, excluded and still need to confirm.',
      briefExampleNotice: 'Fictional example summary reflecting your choices in Review.',
      briefEmptyTitle: 'Nothing in your brief yet',
      briefEmptyText: 'Paste a client message or pick an example on the Request step.',
      acceptedDeliverables: 'Accepted deliverables',
      noAcceptedYet: 'No deliverables accepted yet. Return to Review to accept confirmed work.',
      excludedFromLaunch: 'Excluded from launch',
      noExclusions: 'No exclusions listed.',
      stillMissing: 'Missing details',
      noMissing: 'No missing details listed.',
      notStatedInMessage: 'not stated in the message',
      agreementCardText: 'Unverified. Your acceptance does not imply client approval.',
      originalMessageTitle: 'Original client message',
      editDecisions: 'Edit decisions',
      startNewBrief: 'Start a new brief',
      subjects: {
        'Website build': 'Website build',
        'Launch login': 'Launch login',
        'Project budget': 'Project budget',
      },
      fieldNames: {
        budget: 'budget',
        website: 'website',
        access: 'access',
      },
    },
    status: {
      confirmed: 'Confirmed',
      unclear: 'Unclear',
      missing: 'Missing',
      excluded: 'Excluded',
      accepted: 'Accepted',
      declined: 'Declined',
      pending: 'Pending',
    },
    dialog: {
      replaceTitle: 'Replace your current draft?',
      replaceBody: 'Loading this example replaces the message and decisions currently open in this tab.',
      replaceConfirm: 'Replace draft',
      clearTitle: 'Clear this draft?',
      clearBody: 'Clearing removes your current message and review decisions in this tab. Unsaved work cannot be recovered.',
      clearConfirm: 'Clear draft',
      keepDraft: 'Keep my draft',
    },
    validation: {
      blank: 'Paste a client request before reviewing, or pick an example to explore.',
      tooLongPrefix: 'This request is',
      tooLongMiddle: 'characters, above the',
      tooLongSuffix: 'limit. Nothing has been cut off — shorten the text slightly and try again.',
    },
    announcements: {
      loadedSample: 'Loaded the fictional example project.',
      loadedTemplate: 'Loaded example text into the editor.',
      showingSample: 'Showing the fictional example project.',
      savedLive: 'Your message is saved in this tab.',
      resetDone: 'Draft cleared. Ready for a new request.',
      cancelled: 'Cancelled. Your current draft was kept unchanged.',
      accepted: 'accepted as a deliverable.',
      declined: 'declined.',
      returnedPending: 'returned to pending review.',
      alreadyOpen: 'The example project is already open.',
      cannotAccept: 'cannot be accepted as a deliverable.',
    },
  },

  hi: {
    htmlTitleLanding: 'BriefReady — काम को समझें। दायरा तय करें।',
    htmlTitleWorkspace: 'वर्कस्पेस | BriefReady',
    skipToMain: 'मुख्य सामग्री पर जाएँ',
    nav: {
      primaryAria: 'मुख्य नेविगेशन',
      mobileAria: 'मोबाइल नेविगेशन',
      footerAria: 'फुटर लिंक',
      howItWorks: 'यह कैसे काम करता है',
      examples: 'उदाहरण',
      getStarted: 'शुरू करें',
      overview: 'परिचय',
      workspace: 'वर्कस्पेस',
      language: 'भाषा',
      openMenu: 'मेनू खोलें',
      closeMenu: 'मेनू बंद करें',
      englishSourceNote: 'यह विकल्प सिर्फ़ इंटरफ़ेस की भाषा बदलता है। क्लाइंट के संदेश और कोट्स मूल रूप में सुरक्षित रहते हैं।',
    },
    hero: {
      eyebrowNote: 'वादे से पहले पूरी स्पष्टता।',
      titleLine1: 'कोट देने से पहले जानें',
      titleLine2: 'क्या बनाना है।',
      subtitle:
        'फ्रीलांसर और छोटी टीमों के लिए। कीमत बताने से पहले क्लाइंट का संदेश चिपकाएँ। साफ़ बातें, अधूरी जानकारी और ज़रूरी सवाल देखें। मसौदा जाँचें और ब्रीफ़ कॉपी करें।',
      primaryCta: 'ब्रीफ़ बनाएँ',
      secondaryCta: 'इसे काम करते देखें',
      tryExampleLabel: 'एक उदाहरण आज़माएँ:',
      note1: 'साइन-अप ज़रूरी नहीं',
      note2: 'आपके ब्राउज़र में ही चलता है',
    },
    demo: {
      ariaLabel: 'काल्पनिक उदाहरण के साथ इंटरैक्टिव डेमो',
      title: 'उदाहरण डेमो',
      exampleTag: 'काल्पनिक उदाहरण',
      pause: 'रोकें',
      play: 'चलाएँ',
      resume: 'आगे बढ़ाएँ',
      replay: 'फिर से देखें',
      replayAria: 'डेमो फिर से चलाएँ',
      stagesAria: 'डेमो चरण',
      stage1: 'संदेश',
      stage2: 'हाइलाइट्स',
      stage3: 'निर्णय',
      stage4: 'सवाल',
      stage5: 'ब्रीफ़',
      messageLabel: 'क्लाइंट संदेश (मूल शब्द)',
      legendConfirmed: 'पक्का काम',
      legendUnclear: 'अस्पष्ट समय-सीमा',
      legendExcluded: 'लॉन्च से बाहर',
      decisionWebsiteTitle: 'वेबसाइट निर्माण',
      decisionWebsiteNote: 'अनुरोध मिला — आपकी सहमति बाकी',
      decisionDateTitle: 'लॉन्च की तारीख',
      decisionDateNote: '“quickly” जल्दबाज़ी बताता है, तारीख नहीं',
      decisionBudgetTitle: 'प्रोजेक्ट बजट',
      decisionBudgetNote: 'उल्लेख नहीं — कोई अंदाज़ा नहीं लगाया',
      decisionLoginTitle: 'लॉन्च पर लॉगिन',
      decisionLoginNote: 'साफ़ तौर पर लॉन्च से बाहर रखा गया',
      questionsHeading: 'कोट देने से पहले पूछने लायक सवाल',
      question1: 'वेबसाइट कौन इस्तेमाल करेगा और वे क्या कर सकेंगे?',
      question2: 'लॉन्च में कौन से पेज और फ़ीचर होंगे, और किस तारीख तक?',
      question3: 'आप कौन सी फ़ोटो देंगे और कौन सी हमें ढूँढनी होंगी?',
      briefHeading: 'प्रोजेक्ट ब्रीफ़ की झलक',
      briefReady: 'समीक्षा के लिए तैयार',
      briefConfirmedLabel: 'पक्का अनुरोध',
      briefConfirmedText: 'आधुनिक वेबसाइट निर्माण (आपकी मंज़ूरी बाकी)।',
      briefExcludedLabel: 'लॉन्च से बाहर',
      briefExcludedText: 'लॉन्च पर कोई लॉगिन नहीं।',
      briefOpenLabel: 'बाकी जानकारी',
      briefOpenText: 'तारीख अस्पष्ट है। बजट नहीं बताया गया।',
      briefAgreementLabel: 'क्लाइंट की सहमति',
      briefAgreementText: 'जब तक क्लाइंट साफ़ सहमति न दे, अपुष्ट।',
      openInEditor: 'वर्कस्पेस में उदाहरण खोलें',
    },
    landing: {
      howHeading: 'BriefReady कैसे काम करता है',
      howLead: 'क्लाइंट के संदेश से भरोसेमंद प्रोजेक्ट ब्रीफ़ तक पाँच आसान कदम।',
      step1Title: 'क्लाइंट का संदेश पेस्ट करें',
      step1Text: 'मूल शब्द, विराम-चिह्न और शर्तें जैसी हैं वैसी ही रहें।',
      step2Title: 'आवश्यकताओं की समीक्षा करें',
      step2Text: 'हर बिंदु को उसके मूल वाक्य से जोड़कर देखें।',
      step3Title: 'छूटी जानकारी पहचानें',
      step3Text: 'अस्पष्ट तारीख, गायब बजट और फ़ोटो की ज़िम्मेदारी पहले ही पकड़ें।',
      step4Title: 'तय करें कि आप क्या बनाएँगे',
      step4Text: 'सिर्फ़ वही काम स्वीकार करें जिसकी ज़िम्मेदारी आप लेते हैं। बाहर रखे काम अलग रखें।',
      step5Title: 'अपना ब्रीफ़ तैयार करें',
      step5Text: 'क़ीमत या समय बताने से पहले एक साफ़ सारांश देख लें।',
      previewLabel: 'काल्पनिक उदाहरण',
      clarityHeading: 'तथ्य, आपका निर्णय और सहमति अलग रखें',
      clarityLead: 'नीचे आज़माकर देखें — वेबसाइट स्वीकार करने से बाहर रखा गया लॉगिन काम में शामिल नहीं होता।',
      acceptPreviewTitle: 'वेबसाइट निर्माण',
      acceptPreviewPending: 'क्लाइंट से पक्का · आपका निर्णय बाकी',
      acceptPreviewAccepted: 'क्लाइंट से पक्का · आपने स्वीकार किया',
      acceptTask: 'स्वीकार करें',
      acceptedLabel: 'स्वीकृत',
      excludedPreviewTitle: 'लॉन्च पर लॉगिन',
      excludedPreviewNote: 'साफ़ तौर पर बाहर — डिलीवरेबल्स में कभी नहीं जुड़ता',
      missingHeading: 'बिना बताए बजट या तारीख का अंदाज़ा नहीं',
      missingLead: 'जब क्लाइंट कोई ज़रूरी बात न बताए, तो BriefReady उसे छूटा या अस्पष्ट दिखाता है ताकि आप पहले पूछ सकें।',
      missingBudgetNote: 'संदेश में बजट का कोई ज़िक्र नहीं',
      unclearDateNote: '“quickly” कोई तय तारीख नहीं है',
      privacyHeading: 'आपके ड्राफ़्ट इसी डिवाइस पर रहते हैं',
      privacyLead: 'अकाउंट की ज़रूरत नहीं। AI जाँच के लिए सिर्फ़ वही टेक्स्ट भेजा जाता है जिसे आप देखकर मंज़ूरी देते हैं।',
      privacyPoint1Title: 'मूल संदेश सुरक्षित',
      privacyPoint1Text: 'क्लाइंट के संदेश और कोट्स कभी अपने आप अनुवाद या बदले नहीं जाते।',
      privacyPoint2Title: 'उदाहरण की साफ़ पहचान',
      privacyPoint2Text: 'उदाहरण और आपके संदेश की स्थानीय जाँच एक ही तरह होती है। AI के लिए आपकी अनुमति ज़रूरी है।',
      privacyPoint3Title: 'ड्राफ़्ट की सुरक्षा',
      privacyPoint3Text: 'उदाहरण बदलते या हटाते समय पहले आपसे पुष्टि ली जाती है।',
      examplesHeading: 'एक उदाहरण आज़माएँ',
      examplesLead: 'कोई काल्पनिक अनुरोध खोलें और उसे संपादित करें। भाषा बदलने पर काम का मूल संदेश नहीं बदलता।',
      openSelectedExample: 'वर्कस्पेस में खोलें',
      sampleAnalysisBadge: 'नमूना समीक्षा सहित',
      editableOnlyBadge: 'सिर्फ़ संदेश संपादित करें',
      faqHeading: 'अक्सर पूछे जाने वाले सवाल',
      ctaHeading: 'क्या आप किसी अनुरोध की समीक्षा करना चाहते हैं?',
      ctaLead: 'नया खाली ड्राफ़्ट शुरू करें या किसी काल्पनिक उदाहरण को खोलें।',
      footerNote: 'BriefReady · TechBloom का लोकल-फ़र्स्ट स्कोप रिव्यू',
      faq: [
        {
          q: 'क्या मुझे अकाउंट बनाना पड़ेगा?',
          a: 'नहीं। आप सीधे वर्कस्पेस खोलकर काम शुरू कर सकते हैं।',
        },
        {
          q: 'क्या BriefReady अपने आप बजट या तारीख तय करता है?',
          a: 'कभी नहीं। जो जानकारी नहीं दी गई है, उसे साफ़ तौर पर छूटी या अस्पष्ट दिखाया जाता है।',
        },
        {
          q: 'भाषा बदलने पर मेरे काम का क्या होता है?',
          a: 'सिर्फ़ इंटरफ़ेस की भाषा बदलती है। आपका खुला ड्राफ़्ट और मूल संदेश सुरक्षित रहते हैं।',
        },
        {
          q: 'क्या मेरे अपने संदेश पर उदाहरण वाले परिणाम दिखेंगे?',
          a: 'नहीं। मसौदा आपके संदेश से बनता है। आप निजी जानकारी छिपाकर AI की मदद ले सकते हैं और सुझाव चुन सकते हैं।',
        },
        {
          q: 'नया उदाहरण चुनने पर क्या मेरा लिखा हुआ मिट जाएगा?',
          a: 'नहीं। पहले आपसे पुष्टि माँगी जाती है ताकि गलती से काम न हटे।',
        },
      ],
    },
    examples: {
      walkthrough: {
        title: 'सामान्य वेबसाइट अनुरोध',
        description: 'वेबसाइट, अस्पष्ट तारीख, फ़ोटो के सवाल और लॉन्च पर कोई लॉगिन नहीं।',
      },
      bakery: {
        title: 'बेकरी वेबसाइट',
        description: 'रोज़ का मेन्यू, प्री-ऑर्डर और वीकेंड डिलीवरी सीमा।',
      },
      clothing: {
        title: 'ऑनलाइन कपड़ों की दुकान',
        description: 'साइज़ गाइड, नए कलेक्शन और शिपिंग के सवाल।',
      },
      portfolio: {
        title: 'पोर्टफ़ोलियो वेबसाइट',
        description: 'प्रोजेक्ट केस स्टडी, संपर्क फ़ॉर्म और कंटेंट का समय।',
      },
      restaurant: {
        title: 'रेस्टोरेंट वेबसाइट',
        description: 'ऑनलाइन मेन्यू, टेबल पूछताछ और पता/समय।',
      },
      photography: {
        title: 'फ़ोटोग्राफ़ी वेबसाइट',
        description: 'क्लाइंट गैलरी, इमेज लाइसेंस और प्रिंट शॉप की अनिश्चितता।',
      },
      travel: {
        title: 'ट्रैवल बुकिंग वेबसाइट',
        description: 'टूर लिस्टिंग, पूछताछ फ़्लो और पेमेंट विकल्प।',
      },
      appointment: {
        title: 'अपॉइंटमेंट वेबसाइट',
        description: 'क्लिनिक स्लॉट, कैंसलेशन नियम और रिमाइंडर।',
      },
      conflicting: {
        title: 'परस्पर विरोधी ज़रूरतें',
        description: 'लॉन्च अकाउंट, बजट और तारीख को लेकर उलझे हुए बयान।',
      },
    },
    workspace: {
      stepsAria: 'ब्रीफ़ चरण',
      stepRequest: 'अनुरोध',
      stepReview: 'समीक्षा',
      stepBrief: 'ब्रीफ़',
      exampleTag: 'उदाहरण प्रोजेक्ट',
      clearDraft: 'ड्राफ़्ट हटाएँ',
      requestHeading: 'क्लाइंट का संदेश पेस्ट करें',
      requestSubtitle: 'जैसा संदेश मिला वैसा ही पेस्ट करें, या पास की सूची से एक काल्पनिक उदाहरण चुनें।',
      editorLabel: 'क्लाइंट संदेश',
      pasteBtn: 'पेस्ट करें',
      clearBtn: 'साफ़ करें',
      editorHint: 'मूल पाठ सुरक्षित रहता है और लंबे संदेश कभी अपने आप काटे नहीं जाते।',
      editorPlaceholder: 'क्लाइंट का ईमेल या चैट संदेश यहाँ पेस्ट करें...',
      privacyLine: 'मसौदा इसी टैब में रहता है। वैकल्पिक AI जाँच के लिए सिर्फ़ आपकी मंज़ूरी वाला टेक्स्ट जाता है।',
      charsLabel: 'अक्षर',
      reviewBtn: 'अनुरोध देखें',
      examplesPanelTitle: 'उदाहरण आज़माएँ',
      examplesPanelSubtitle: 'एडिटर में भरने के लिए कोई काल्पनिक उदाहरण चुनें।',
      examplesExpandLabel: 'काल्पनिक उदाहरण देखें',
      clipboardEmpty: 'क्लिपबोर्ड खाली है।',
      clipboardBlocked: 'क्लिपबोर्ड की अनुमति नहीं मिली। कृपया सीधे ऊपर के बॉक्स में पेस्ट करें।',
      clipboardUnsupported: 'कृपया सीधे ऊपर के बॉक्स में कीबोर्ड या लॉन्ग-प्रेस से पेस्ट करें।',
      reviewHeading: 'आवश्यकताओं की समीक्षा करें',
      reviewSubtitle: 'हर बिंदु को मूल संदेश से मिलाएँ और तय करें कि आप क्या बनाएँगे।',
      exampleBannerTitle: 'काल्पनिक उदाहरण।',
      exampleBannerText: 'यह एक काल्पनिक अनुरोध है। निकाले गए बिंदुओं की जाँच करें।',
      editedSinceReview: 'आपका संदेश बदला है। नया पाठ सहेजने के लिए अनुरोध चरण पर लौटकर समीक्षा चुनें।',
      liveBannerTitle: 'आपका संदेश इस टैब में सुरक्षित है।',
      liveBannerText: 'इस प्रीव्यू में स्वचालित विश्लेषण अभी जुड़ा नहीं है, इसलिए आपके संदेश पर उदाहरण परिणाम नहीं दिखाए गए हैं।',
      clientMessageTitle: 'क्लाइंट संदेश',
      originalWordingMeta: 'मूल पाठ',
      nothingAddedMeta: 'अभी कुछ नहीं जोड़ा गया',
      noMessageYetTitle: 'अभी कोई संदेश नहीं',
      noMessageYetText: 'अनुरोध चरण में संदेश पेस्ट करें या उदाहरण प्रोजेक्ट चुनें।',
      showPointPrefix: 'देखें:',
      keyPointsTitle: 'मुख्य बिंदु',
      acceptedCountSuffix: 'स्वीकृत',
      waitingBreakdownTitle: 'विश्लेषण के लिए तैयार',
      waitingBreakdownText: 'आपका मूल संदेश सुरक्षित है। वास्तविक संदेशों पर उदाहरण परिणाम कभी नहीं दिखाए जाते।',
      noPointsTitle: 'समीक्षा के लिए अभी कोई बिंदु नहीं',
      noPointsText: 'समीक्षा का अनुभव लेने के लिए सामान्य वेबसाइट अनुरोध उदाहरण चुनें।',
      noQuoteTextPrefix: 'कोई सहायक कोट नहीं — क्लाइंट ने',
      noQuoteTextSuffix: 'नहीं बताया। कोई अंदाज़ा नहीं लगाया गया।',
      clientSaid: 'क्लाइंट ने कहा',
      yourDecision: 'आपका निर्णय',
      clientAgreement: 'क्लाइंट सहमति',
      confirmedExclusion: 'पक्का बाहर रखा गया',
      notATask: 'काम नहीं है',
      unverified: 'अपुष्ट',
      acceptPrefix: 'स्वीकार करें:',
      acceptedPrefix: 'स्वीकृत:',
      declinePrefix: 'अस्वीकार करें:',
      declinedPrefix: 'अस्वीकृत:',
      resetBtn: 'रीसेट',
      exclusionNote: 'यह ब्रीफ़ में दिखेगा लेकिन डिलीवरेबल्स में कभी नहीं जुड़ेगा।',
      missingNote: 'कोट देने से पहले क्लाइंट से इसकी पुष्टि कर लें।',
      backToRequest: 'अनुरोध पर वापस जाएँ',
      viewBriefSummary: 'ब्रीफ़ तैयार करें',
      briefHeading: 'अपना ब्रीफ़ तैयार करें',
      briefSubtitle: 'आपने क्या स्वीकार किया, क्या बाहर रखा और क्या बाकी है — एक जगह देखें।',
      briefExampleNotice: 'यह काल्पनिक उदाहरण और आपके निर्णयों का सारांश है।',
      briefEmptyTitle: 'ब्रीफ़ में अभी कुछ नहीं है',
      briefEmptyText: 'अनुरोध चरण पर संदेश पेस्ट करें या कोई उदाहरण चुनें।',
      acceptedDeliverables: 'स्वीकृत डिलीवरेबल्स',
      noAcceptedYet: 'अभी कोई काम स्वीकार नहीं किया गया है। समीक्षा चरण पर लौटकर निर्णय चुनें।',
      excludedFromLaunch: 'लॉन्च से बाहर',
      noExclusions: 'कोई बाहर रखा काम नहीं है।',
      stillMissing: 'छूटी जानकारी',
      noMissing: 'कोई छूटी जानकारी नहीं है।',
      notStatedInMessage: 'संदेश में उल्लेख नहीं',
      agreementCardText: 'अपुष्ट। आपके स्वीकार करने से क्लाइंट की सहमति तय नहीं होती।',
      originalMessageTitle: 'क्लाइंट का मूल संदेश',
      editDecisions: 'निर्णय बदलें',
      startNewBrief: 'नया ब्रीफ़ शुरू करें',
      subjects: {
        'Accessibility':'सुगम्यता','Keyboard navigation':'कीबोर्ड से संचालन','Contact form':'संपर्क फ़ॉर्म','Booking form':'बुकिंग फ़ॉर्म','Event calendar':'कार्यक्रम कैलेंडर','Volunteer signup':'स्वयंसेवक पंजीकरण',
        'Website pages': 'वेबसाइट के पृष्ठ',
        'Login / user accounts': 'लॉगिन / उपयोगकर्ता खाते',
        'Photographs': 'तस्वीरें',
        'Launch date': 'लॉन्च की तारीख',
        'Budget pending': 'बजट तय नहीं',
        'Site purpose and users': 'साइट का उद्देश्य और उपयोगकर्ता',
        'Image licences': 'तस्वीरों के लाइसेंस',
        'Hosting': 'होस्टिंग',
        'Final copy': 'अंतिम सामग्री',
        'Approver / sign-off': 'अंतिम मंज़ूरी कौन देगा',
        'Client images': 'क्लाइंट की तस्वीरें',
        'Client photos': 'क्लाइंट की तस्वीरें',
        'Images sourcing and licences': 'तस्वीरों का स्रोत और लाइसेंस',
        'Payments': 'भुगतान',
        'Design style': 'डिज़ाइन शैली',
        'Launch scope': 'लॉन्च का दायरा',
        'Client materials': 'क्लाइंट की सामग्री',
        'Revisions': 'संशोधन',
        'Website build': 'वेबसाइट निर्माण',
        'Launch login': 'लॉन्च पर लॉगिन',
        'Future accounts / login': 'भविष्य के खाते / लॉगिन',
        'Project budget': 'प्रोजेक्ट बजट',
        'Delivery deadline': 'डिलीवरी की तारीख',
        'Project purpose and audience': 'प्रोजेक्ट का उद्देश्य और उपयोगकर्ता',
        'Approval or timing': 'मंज़ूरी या समय-सीमा',
      },
      fieldNames: {
        budget: 'बजट',
        website: 'वेबसाइट',
        access: 'लॉगिन',
      },
    },
    status: {
      confirmed: 'पक्का',
      unclear: 'अस्पष्ट',
      missing: 'छूटा हुआ',
      excluded: 'बाहर',
      accepted: 'स्वीकृत',
      declined: 'अस्वीकृत',
      pending: 'बाकी',
    },
    dialog: {
      replaceTitle: 'मौजूदा ड्राफ़्ट बदलें?',
      replaceBody: 'यह उदाहरण चुनने से इस टैब का मौजूदा संदेश और निर्णय बदल जाएँगे।',
      replaceConfirm: 'ड्राफ़्ट बदलें',
      clearTitle: 'यह ड्राफ़्ट हटाएँ?',
      clearBody: 'मौजूदा संदेश और निर्णय इस टैब से हट जाएँगे। बिना सहेजा काम वापस नहीं आ सकता।',
      clearConfirm: 'ड्राफ़्ट हटाएँ',
      keepDraft: 'मेरा ड्राफ़्ट रखें',
    },
    validation: {
      blank: 'समीक्षा से पहले क्लाइंट का संदेश पेस्ट करें, या कोई उदाहरण चुनें।',
      tooLongPrefix: 'यह संदेश',
      tooLongMiddle: 'अक्षरों का है, जो अधिकतम सीमा',
      tooLongSuffix: 'से अधिक है। कुछ भी काटा नहीं गया है — कृपया थोड़ा छोटा करके दोबारा कोशिश करें।',
    },
    announcements: {
      loadedSample: 'काल्पनिक उदाहरण प्रोजेक्ट लोड हो गया।',
      loadedTemplate: 'उदाहरण पाठ एडिटर में भर दिया गया।',
      showingSample: 'काल्पनिक उदाहरण प्रोजेक्ट दिखाया जा रहा है।',
      savedLive: 'आपका संदेश इस टैब में सुरक्षित है।',
      resetDone: 'ड्राफ़्ट साफ हो गया। नया संदेश तैयार है।',
      cancelled: 'रद्द किया गया। आपका मौजूदा ड्राफ़्ट सुरक्षित है।',
      accepted: 'डिलीवरेबल के रूप में स्वीकार किया गया।',
      declined: 'अस्वीकार किया गया।',
      returnedPending: 'फिर से समीक्षा के लिए रखा गया।',
      alreadyOpen: 'उदाहरण प्रोजेक्ट पहले से खुला है।',
      cannotAccept: 'को डिलीवरेबल के रूप में स्वीकार नहीं किया जा सकता।',
    },
  },

  mr: {
    htmlTitleLanding: 'BriefReady — विनंती समजून घ्या. व्याप्ती ठरवा.',
    htmlTitleWorkspace: 'वर्कस्पेस | BriefReady',
    skipToMain: 'मुख्य मजकुरावर जा',
    nav: {
      primaryAria: 'मुख्य नेव्हिगेशन',
      mobileAria: 'मोबाईल नेव्हिगेशन',
      footerAria: 'फुटर दुवे',
      howItWorks: 'हे कसे चालते',
      examples: 'उदाहरणे',
      getStarted: 'सुरू करा',
      overview: 'परिचय',
      workspace: 'वर्कस्पेस',
      language: 'भाषा',
      openMenu: 'मेनू उघडा',
      closeMenu: 'मेनू बंद करा',
      englishSourceNote: 'हा पर्याय फक्त इंटरफेसची भाषा बदलतो. क्लायंटचे मूळ संदेश आणि कोट्स जसेच्या तसे राहतात.',
    },
    hero: {
      eyebrowNote: 'शब्द देण्यापूर्वी स्पष्टता.',
      titleLine1: 'कोट देण्यापूर्वी जाणून घ्या',
      titleLine2: 'काय तयार करायचे आहे.',
      subtitle:
        'फ्रीलान्सर आणि लहान टीमसाठी. दर सांगण्यापूर्वी ग्राहकाचा संदेश पेस्ट करा. काय स्पष्ट आहे, काय राहिले आहे आणि काय विचारायचे ते पाहा. मसुदा तपासून ब्रीफची प्रत घ्या.',
      primaryCta: 'ब्रीफ तयार करा',
      secondaryCta: 'हे कसे चालते ते पहा',
      tryExampleLabel: 'एक उदाहरण पहा:',
      note1: 'साइन-अप गरजेचे नाही',
      note2: 'तुमच्या ब्राउझरमध्येच प्रक्रिया होते',
    },
    demo: {
      ariaLabel: 'काल्पनिक उदाहरणासह इंटरॅक्टिव्ह डेमो',
      title: 'उदाहरण डेमो',
      exampleTag: 'काल्पनिक उदाहरण',
      pause: 'थांबवा',
      play: 'सुरू करा',
      resume: 'पुढे सुरू करा',
      replay: 'पुन्हा पहा',
      replayAria: 'डेमो पुन्हा सुरू करा',
      stagesAria: 'डेमो टप्पे',
      stage1: 'संदेश',
      stage2: 'हायलाइट्स',
      stage3: 'निर्णय',
      stage4: 'प्रश्न',
      stage5: 'ब्रीफ',
      messageLabel: 'ग्राहकाचा संदेश (मूळ मजकूर)',
      legendConfirmed: 'निश्चित काम',
      legendUnclear: 'अस्पष्ट तारीख',
      legendExcluded: 'लॉन्चमधून वगळलेले',
      decisionWebsiteTitle: 'वेबसाइट निर्मिती',
      decisionWebsiteNote: 'विनंती आली — तुमचा निर्णय बाकी',
      decisionDateTitle: 'लॉन्च तारीख',
      decisionDateNote: '“quickly” घाई दर्शवते, ठोस तारीख नाही',
      decisionBudgetTitle: 'प्रोजेक्ट बजेट',
      decisionBudgetNote: 'उल्लेख नाही — कोणताही अंदाज नाही',
      decisionLoginTitle: 'लॉन्च लॉगिन',
      decisionLoginNote: 'स्पष्टपणे लॉन्चमधून वगळलेले',
      questionsHeading: 'कोट देण्यापूर्वी विचारण्याचे प्रश्न',
      question1: 'वेबसाइट कोण वापरणार आणि त्यांना काय करता यायला हवे?',
      question2: 'लॉन्चमध्ये कोणती पाने आणि वैशिष्ट्ये असतील आणि कधीपर्यंत?',
      question3: 'तुम्ही कोणते फोटो देणार आणि कोणते आम्हाला शोधावे लागतील?',
      briefHeading: 'प्रोजेक्ट ब्रीफची झलक',
      briefReady: 'तपासणीसाठी तयार',
      briefConfirmedLabel: 'निश्चित विनंती',
      briefConfirmedText: 'आधुनिक वेबसाइट निर्मिती (तुमची मंजुरी बाकी).',
      briefExcludedLabel: 'लॉन्चमधून वगळलेले',
      briefExcludedText: 'लॉन्चमध्ये लॉगिन नाही.',
      briefOpenLabel: 'अपूर्ण माहिती',
      briefOpenText: 'तारीख अस्पष्ट आहे. बजेट दिलेले नाही.',
      briefAgreementLabel: 'क्लायंटची संमती',
      briefAgreementText: 'क्लायंटने स्पष्ट होकार देईपर्यंत अपुष्ट.',
      openInEditor: 'वर्कस्पेसमध्ये उदाहरण उघडा',
    },
    landing: {
      howHeading: 'BriefReady कसे चालते',
      howLead: 'क्लायंटच्या संदेशापासून स्पष्ट ब्रीफपर्यंत पाच सोपे टप्पे.',
      step1Title: 'क्लायंटची विनंती पेस्ट करा',
      step1Text: 'मूळ शब्द, विरामचिन्हे आणि अटी जशाच्या तशा ठेवा.',
      step2Title: 'गरजांची तपासणी करा',
      step2Text: 'प्रत्येक मुद्दा त्याच्या मूळ वाक्याशी जोडून पहा.',
      step3Title: 'गहाळ तपशील शोधा',
      step3Text: 'अस्पष्ट तारीख, न सांगितलेले बजेट आणि फोटोची जबाबदारी आधीच ओळखा.',
      step4Title: 'तुम्ही काय देणार ते ठरवा',
      step4Text: 'फक्त तुम्ही करू इच्छित असलेलेच काम स्वीकारा. वगळलेली कामे बाहेर ठेवा.',
      step5Title: 'तुमचा ब्रीफ तयार करा',
      step5Text: 'किंमत सांगण्यापूर्वी एक स्पष्ट सारांश तपासून घ्या.',
      previewLabel: 'काल्पनिक उदाहरण',
      clarityHeading: 'वस्तुस्थिती, तुमचा निर्णय आणि संमती वेगळे ठेवा',
      clarityLead: 'खाली क्लिक करून पहा — वेबसाइट स्वीकारली तरी वगळलेले लॉगिन कामात येत नाही.',
      acceptPreviewTitle: 'वेबसाइट निर्मिती',
      acceptPreviewPending: 'क्लायंटकडून निश्चित · तुमचा निर्णय बाकी',
      acceptPreviewAccepted: 'क्लायंटकडून निश्चित · तुम्ही स्वीकारले',
      acceptTask: 'स्वीकारा',
      acceptedLabel: 'स्वीकृत',
      excludedPreviewTitle: 'लॉन्च लॉगिन',
      excludedPreviewNote: 'स्पष्टपणे वगळलेले — डिलिव्हरेबल्समध्ये कधीच येत नाही',
      missingHeading: 'बजेट किंवा तारखेचा कोणताही अंदाज नाही',
      missingLead: 'संदेशात एखादी माहिती नसेल तर BriefReady ती स्पष्टपणे दाखवते, जेणेकरून तुम्ही आधी विचारू शकाल.',
      missingBudgetNote: 'संदेशात बजेटचा उल्लेख नाही',
      unclearDateNote: '“quickly” ही ठोस तारीख नाही',
      privacyHeading: 'तुमचे ड्राफ्ट याच डिव्हाइसवर राहतात',
      privacyLead: 'खात्याची गरज नाही. AI तपासणीसाठी फक्त तुम्ही पाहिलेला आणि मंजूर केलेला मजकूर पाठवला जातो.',
      privacyPoint1Title: 'मूळ संदेश सुरक्षित',
      privacyPoint1Text: 'क्लायंटचे संदेश आणि कोट्स कधीही आपोआप भाषांतरित किंवा बदलले जात नाहीत.',
      privacyPoint2Title: 'उदाहरणाची स्पष्ट खूण',
      privacyPoint2Text: 'उदाहरणे आणि तुमचा संदेश एकाच पद्धतीने स्थानिकरीत्या तपासले जातात. AI साठी तुमची परवानगी आवश्यक आहे.',
      privacyPoint3Title: 'ड्राफ्टचे संरक्षण',
      privacyPoint3Text: 'उदाहरण बदलताना किंवा काढताना आधी तुमची परवानगी घेतली जाते.',
      examplesHeading: 'एक उदाहरण वापरून पहा',
      examplesLead: 'काल्पनिक विनंती निवडा आणि संपादित करा. भाषा बदलली तरी कामाचा मूळ संदेश बदलत नाही.',
      openSelectedExample: 'वर्कस्पेसमध्ये उघडा',
      sampleAnalysisBadge: 'नमुना तपासणीसह',
      editableOnlyBadge: 'संपादनयोग्य विनंती',
      faqHeading: 'नेहमीचे प्रश्न',
      ctaHeading: 'विनंती तपासायला तयार आहात का?',
      ctaLead: 'नवीन कोरा ड्राफ्ट उघडा किंवा काल्पनिक उदाहरण वापरून पहा.',
      footerNote: 'BriefReady · TechBloom चे लोकल-फर्स्ट स्कोप रिव्ह्यू',
      faq: [
        {
          q: 'मला खाते तयार करावे लागेल का?',
          a: 'नाही. तुम्ही थेट वर्कस्पेस उघडून काम सुरू करू शकता.',
        },
        {
          q: 'BriefReady स्वतःहून बजेट किंवा तारीख ठरवते का?',
          a: 'नाही. जी माहिती दिलेली नाही ती स्पष्टपणे अपूर्ण किंवा अस्पष्ट म्हणून दाखवली जाते.',
        },
        {
          q: 'भाषा बदलल्यावर माझ्या ड्राफ्टचे काय होते?',
          a: 'फक्त इंटरफेसची भाषा बदलते. तुमचा खुला ड्राफ्ट आणि मूळ संदेश जसेच्या तसे राहतात.',
        },
        {
          q: 'माझ्या स्वतःच्या संदेशावर उदाहरणातील निष्कर्ष दिसतील का?',
          a: 'नाही. मसुदा तुमच्या संदेशावरून बनतो. खासगी माहिती लपवून तुम्ही AI ची मदत घेऊ शकता आणि सूचना निवडू शकता.',
        },
        {
          q: 'दुसरे उदाहरण निवडल्यास माझा मजकूर पुसला जाईल का?',
          a: 'नाही. बदल करण्यापूर्वी नेहमी तुमची खात्री करून घेतली जाते.',
        },
      ],
    },
    examples: {
      walkthrough: {
        title: 'सामान्य वेबसाइट विनंती',
        description: 'वेबसाइट, अस्पष्ट तारीख, फोटोचे प्रश्न आणि लॉन्चला लॉगिन नाही.',
      },
      bakery: {
        title: 'बेकरी वेबसाइट',
        description: 'दैनिक मेनू, प्री-ऑर्डर आणि वीकेंड डिलिव्हरी मर्यादा.',
      },
      clothing: {
        title: 'ऑनलाइन कपड्यांचे दुकान',
        description: 'साईझ गाइड, नवीन कलेक्शन आणि शिपिंगचे प्रश्न.',
      },
      portfolio: {
        title: 'पोर्टफोलिओ वेबसाइट',
        description: 'निवडक प्रोजेक्ट्स, संपर्क फॉर्म आणि मजकुराची वेळ.',
      },
      restaurant: {
        title: 'रेस्टॉरंट वेबसाइट',
        description: 'ऑनलाइन मेनू, टेबल चौकशी आणि पत्त्याची माहिती.',
      },
      photography: {
        title: 'फोटोग्राफी वेबसाइट',
        description: 'क्लायंट गॅलरी, फोटो परवाने आणि प्रिंट शॉपबद्दल शंका.',
      },
      travel: {
        title: 'ट्रॅव्हल बुकिंग वेबसाइट',
        description: 'टूर यादी, चौकशी प्रक्रिया आणि पेमेंटचे प्रश्न.',
      },
      appointment: {
        title: 'अपॉइंटमेंट वेबसाइट',
        description: 'क्लिनिक स्लॉट्स, कॅन्सलेशन नियम आणि रिमाइंडर.',
      },
      conflicting: {
        title: 'परस्परविरोधी गरजा',
        description: 'लॉन्च अकाउंट, बजेट आणि तारखेबद्दल बदलती माहिती.',
      },
    },
    workspace: {
      stepsAria: 'ब्रीफ टप्पे',
      stepRequest: 'विनंती',
      stepReview: 'तपासणी',
      stepBrief: 'ब्रीफ',
      exampleTag: 'उदाहरण प्रोजेक्ट',
      clearDraft: 'ड्राफ्ट काढा',
      requestHeading: 'क्लायंटची विनंती पेस्ट करा',
      requestSubtitle: 'मिळालेला संदेश तसाच पेस्ट करा किंवा बाजूच्या यादीतून काल्पनिक उदाहरण निवडा.',
      editorLabel: 'क्लायंट संदेश',
      pasteBtn: 'पेस्ट करा',
      clearBtn: 'साफ करा',
      editorHint: 'मूळ शब्द सुरक्षित राहतात आणि मोठे संदेश कधीही कापले जात नाहीत.',
      editorPlaceholder: 'क्लायंटचा ईमेल किंवा चॅट संदेश येथे पेस्ट करा...',
      privacyLine: 'मसुदा याच टॅबमध्ये राहतो. पर्यायी AI तपासणीसाठी फक्त तुम्ही मंजूर केलेला मजकूर जातो.',
      charsLabel: 'अक्षरे',
      reviewBtn: 'विनंती तपासा',
      examplesPanelTitle: 'उदाहरण वापरून पहा',
      examplesPanelSubtitle: 'एडिटरमध्ये भरण्यासाठी एखादे काल्पनिक उदाहरण निवडा.',
      examplesExpandLabel: 'काल्पनिक उदाहरणे पहा',
      clipboardEmpty: 'क्लिपबोर्ड रिकामा आहे.',
      clipboardBlocked: 'क्लिपबोर्ड प्रवेश अडवला आहे. कृपया थेट वरील बॉक्समध्ये पेस्ट करा.',
      clipboardUnsupported: 'कृपया थेट वरील बॉक्समध्ये कीबोर्ड किंवा लाँग-प्रेसने पेस्ट करा.',
      reviewHeading: 'गरजांची तपासणी करा',
      reviewSubtitle: 'प्रत्येक मुद्दा मूळ संदेशाशी जुळवून पहा आणि काय द्यायचे ते ठरवा.',
      exampleBannerTitle: 'काल्पनिक उदाहरण.',
      exampleBannerText: 'ही एक काल्पनिक विनंती आहे. त्यातून काढलेले मुद्दे तपासा.',
      editedSinceReview: 'तुमचा मजकूर बदलला आहे. नवीन मजकूर जतन करण्यासाठी विनंती टप्प्यावर परत जा.',
      liveBannerTitle: 'तुमचा संदेश या टॅबमध्ये जतन आहे.',
      liveBannerText: 'या प्रीव्ह्यूमध्ये स्वयंचलित विश्लेषण अजून जोडलेले नाही, त्यामुळे उदाहरणातील निष्कर्ष दाखवलेले नाहीत.',
      clientMessageTitle: 'क्लायंट संदेश',
      originalWordingMeta: 'मूळ शब्द',
      nothingAddedMeta: 'अजून काही जोडलेले नाही',
      noMessageYetTitle: 'अजून कोणताही संदेश नाही',
      noMessageYetText: 'विनंती टप्प्यावर संदेश पेस्ट करा किंवा उदाहरण प्रोजेक्ट उघडा.',
      showPointPrefix: 'पहा:',
      keyPointsTitle: 'मुख्य मुद्दे',
      acceptedCountSuffix: 'स्वीकृत',
      waitingBreakdownTitle: 'विश्लेषणासाठी सज्ज',
      waitingBreakdownText: 'तुमचा मूळ संदेश सुरक्षित आहे. खऱ्या संदेशांवर उदाहरणातील निष्कर्ष दाखवले जात नाहीत.',
      noPointsTitle: 'तपासणीसाठी मुद्दे नाहीत',
      noPointsText: 'तपासणीचा अनुभव घेण्यासाठी सामान्य वेबसाइट विनंती हे उदाहरण निवडा.',
      noQuoteTextPrefix: 'सहायक कोट नाही — क्लायंटने',
      noQuoteTextSuffix: 'नमूद केलेले नाही. कोणताही अंदाज घेतलेला नाही.',
      clientSaid: 'क्लायंटने सांगितले',
      yourDecision: 'तुमचा निर्णय',
      clientAgreement: 'क्लायंटची संमती',
      confirmedExclusion: 'निश्चितपणे वगळलेले',
      notATask: 'काम नाही',
      unverified: 'अपुष्ट',
      acceptPrefix: 'स्वीकारा:',
      acceptedPrefix: 'स्वीकृत:',
      declinePrefix: 'नाकारा:',
      declinedPrefix: 'नाकारले:',
      resetBtn: 'रीसेट',
      exclusionNote: 'हे ब्रीफमध्ये दिसेल, पण डिलिव्हरेबल्समध्ये कधीच जाणार नाही.',
      missingNote: 'कोट देण्यापूर्वी क्लायंटकडून स्पष्टीकरण घ्या.',
      backToRequest: 'विनंतीकडे परत जा',
      viewBriefSummary: 'ब्रीफ तयार करा',
      briefHeading: 'तुमचा ब्रीफ तयार करा',
      briefSubtitle: 'तुम्ही स्वीकारलेली, वगळलेली आणि अजून बाकी असलेली माहिती एकत्र पहा.',
      briefExampleNotice: 'हा काल्पनिक उदाहरणाचा आणि तुमच्या निवडींचा सारांश आहे.',
      briefEmptyTitle: 'ब्रीफमध्ये अजून काही नाही',
      briefEmptyText: 'विनंती टप्प्यावर संदेश पेस्ट करा किंवा एखादे उदाहरण निवडा.',
      acceptedDeliverables: 'स्वीकृत डिलिव्हरेबल्स',
      noAcceptedYet: 'अजून कोणतेही काम स्वीकारलेले नाही. तपासणी टप्प्यावर निर्णय घ्या.',
      excludedFromLaunch: 'लॉन्चमधून वगळलेले',
      noExclusions: 'कोणतेही वगळलेले काम नाही.',
      stillMissing: 'गहाळ तपशील',
      noMissing: 'कोणतेही गहाळ तपशील नाहीत.',
      notStatedInMessage: 'संदेशात नमूद नाही',
      agreementCardText: 'अपुष्ट. तुम्ही स्वीकार केल्याने क्लायंटची संमती मानली जात नाही.',
      originalMessageTitle: 'क्लायंटचा मूळ संदेश',
      editDecisions: 'निर्णय बदला',
      startNewBrief: 'नवीन ब्रीफ सुरू करा',
      subjects: {
        'Accessibility':'सुलभता','Keyboard navigation':'कीबोर्डने वापर','Contact form':'संपर्क फॉर्म','Booking form':'आरक्षण फॉर्म','Event calendar':'कार्यक्रम दिनदर्शिका','Volunteer signup':'स्वयंसेवक नोंदणी',
        'Website pages': 'वेबसाइटची पाने',
        'Login / user accounts': 'लॉगिन / वापरकर्ता खाती',
        'Photographs': 'छायाचित्रे',
        'Launch date': 'प्रकाशनाची तारीख',
        'Budget pending': 'बजेट ठरले नाही',
        'Site purpose and users': 'साइटचा उद्देश व वापरकर्ते',
        'Image licences': 'चित्रांचे परवाने',
        'Hosting': 'होस्टिंग',
        'Final copy': 'अंतिम मजकूर',
        'Approver / sign-off': 'अंतिम मंजुरी कोण देणार',
        'Client images': 'क्लायंटची चित्रे',
        'Client photos': 'क्लायंटची छायाचित्रे',
        'Images sourcing and licences': 'चित्रांचे स्रोत व परवाने',
        'Payments': 'पेमेंट',
        'Design style': 'रचनेची शैली',
        'Launch scope': 'प्रकाशनाची व्याप्ती',
        'Client materials': 'क्लायंटचे साहित्य',
        'Revisions': 'दुरुस्त्या',
        'Website build': 'वेबसाइट निर्मिती',
        'Launch login': 'लॉन्च लॉगिन',
        'Future accounts / login': 'भविष्यातील खाती / लॉगिन',
        'Project budget': 'प्रोजेक्ट बजेट',
        'Delivery deadline': 'पूर्ण करण्याची तारीख',
        'Project purpose and audience': 'प्रोजेक्टचा उद्देश व वापरकर्ते',
        'Approval or timing': 'मंजुरी किंवा वेळ',
      },
      fieldNames: {
        budget: 'बजेट',
        website: 'वेबसाइट',
        access: 'लॉगिन',
      },
    },
    status: {
      confirmed: 'निश्चित',
      unclear: 'अस्पष्ट',
      missing: 'गहाळ',
      excluded: 'वगळलेले',
      accepted: 'स्वीकृत',
      declined: 'नाकारले',
      pending: 'बाकी',
    },
    dialog: {
      replaceTitle: 'सध्याचा ड्राफ्ट बदलायचा का?',
      replaceBody: 'हे उदाहरण निवडल्याने या टॅबमधील सध्याचा संदेश आणि निर्णय बदलले जातील.',
      replaceConfirm: 'ड्राफ्ट बदला',
      clearTitle: 'हा ड्राफ्ट काढायचा का?',
      clearBody: 'या टॅबमधील सध्याचा संदेश आणि निर्णय काढले जातील. जतन न केलेले काम परत मिळणार नाही.',
      clearConfirm: 'ड्राफ्ट काढा',
      keepDraft: 'माझा ड्राफ्ट ठेवा',
    },
    validation: {
      blank: 'तपासणीपूर्वी क्लायंटची विनंती पेस्ट करा किंवा एखादे उदाहरण निवडा.',
      tooLongPrefix: 'हा संदेश',
      tooLongMiddle: 'अक्षरांचा असून कमाल मर्यादा',
      tooLongSuffix: 'इतकी आहे. काहीही कापलेले नाही — कृपया थोडा लहान करून पुन्हा प्रयत्न करा.',
    },
    announcements: {
      loadedSample: 'काल्पनिक उदाहरण प्रोजेक्ट उघडला.',
      loadedTemplate: 'उदाहरण मजकूर एडिटरमध्ये भरला.',
      showingSample: 'काल्पनिक उदाहरण प्रोजेक्ट दाखवला जात आहे.',
      savedLive: 'तुमचा संदेश या टॅबमध्ये जतन झाला.',
      resetDone: 'ड्राफ्ट साफ झाला. नवीन विनंतीसाठी सज्ज.',
      cancelled: 'रद्द केले. तुमचा सध्याचा ड्राफ्ट सुरक्षित आहे.',
      accepted: 'डिलिव्हरेबल म्हणून स्वीकारले.',
      declined: 'नाकारले.',
      returnedPending: 'पुन्हा तपासणीसाठी ठेवले.',
      alreadyOpen: 'उदाहरण प्रोजेक्ट आधीच उघडा आहे.',
      cannotAccept: 'डिलिव्हरेबल म्हणून स्वीकारता येत नाही.',
    },
  },
};
