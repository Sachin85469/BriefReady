/**
 * Automated local browser verification suite for Kalpak Q5 (offline-only).
 *
 * IMPORTANT SCOPE DISCLOSURE:
 * These are **automated local browser tests** executed in jsdom via Vitest
 * against the real `<App />` and `DEFAULT_TEAM_ADAPTERS` (zero mocks of the
 * four teammate engines). They are NOT unaided human G3/G5 usability sessions,
 * NOT 3-reviewer G7–G8 evaluation trials, and contain NO private Q1 holdout
 * cases, answer keys, reviewer scores, or deployed URLs.
 *
 * Network isolation: `globalThis.fetch` is stubbed to throw on every call, and
 * every test asserts `fetchSpy` received 0 calls.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';
import { DEFAULT_TEAM_ADAPTERS } from '../app/integration/liveAdapters';
import { appReducer, createInitialState } from '../app/state/reducer';
import { analyzeRequest, compareReply } from '../analysis';
import type { Project, Source } from '../contracts';
import {
  MAX_RECOVERY_FILE_BYTES,
  recoveryAdapter,
  type SavedProjectEnvelope,
} from '../recovery';

const WALKTHROUGH_REQUEST =
  'We need a modern site quickly. Maybe add payments later. We have some photos. Can you handle images? No login for launch.';

const WALKTHROUGH_REPLY =
  'We’ll send the product shots. Please find two banner images. Customers should sign in to see their orders.';

const WALKTHROUGH_REPLY_REV2 =
  'Actually please add three banner images and keep guest checkout only.';

const COMPLETE_WEBSITE_REQUEST =
  'Build a 5-page bakery site for local customers to browse menus and order cakes. Launch on 2026-11-15. Budget is ₹40,000 with 2 rounds of revisions. Reference: https://bakery.example.com. Client will supply all product photos and cover stock licences. Hosting on Vercel is set up. Final copy is ready. Priya will approve final sign-off before go-live.';

const UNFAMILIAR_REQUEST =
  'Create a 3-page tutoring site for maths students to book trial classes. No chat widget at launch.';

const TITLE_PURPOSE = 'Purpose and users · Site purpose and users · launch';
const TITLE_LAUNCH_DATE = 'Launch · Launch scope and date · launch';
const TITLE_IMAGES = 'Images · Images sourcing and licences';
const TITLE_BUDGET = 'Budget · Project budget · launch';

const INTERNAL_LEAK_TOKENS = [
  'replyFee',
  'threatenedCommitment',
  'sourceOrder',
  'priorityGroup',
  'score',
  'priority',
  'The linked terms conflict and need clarification.',
  'An existing commitment depends on this decision.',
  'The reply introduces a choice that could change the fee.',
] as const;

function getDecisionCards(): HTMLElement[] {
  return screen
    .queryAllByRole('listitem')
    .filter((el) => el.classList.contains('decision-card'));
}

function findDecisionCard(pattern: RegExp): HTMLElement {
  const card = getDecisionCards().find((el) =>
    pattern.test(el.textContent ?? '')
  );
  if (!card) {
    throw new Error(
      `No decision card matched ${pattern}. Cards: [${getDecisionCards()
        .map((c) => c.textContent?.slice(0, 80))
        .join(' | ')}]`
    );
  }
  return card;
}

function getQuestionRegion(name: string): ReturnType<typeof within> {
  return within(screen.getByRole('region', { name }));
}

function getQuestionTitles(regionName: string): string[] {
  return getQuestionRegion(regionName)
    .queryAllByRole('heading', { level: 4 })
    .map((heading: HTMLElement) => heading.textContent ?? '');
}

function createJsonFile(name: string, content: string): File {
  const file = new File([content], name, { type: 'application/json' });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', {
      value: async () => content,
    });
  }
  return file;
}

async function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsText(blob);
  });
}

function installClipboardMock(
  mode: 'resolve' | 'reject' = 'resolve'
): {
  readonly writeText: ReturnType<typeof vi.fn>;
  readonly getLastText: () => string;
  readonly getAllTexts: () => readonly string[];
} {
  const texts: string[] = [];
  const writeText = vi.fn(async (text: string) => {
    if (mode === 'reject') {
      throw new Error('Clipboard permission denied');
    }
    texts.push(text);
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  return {
    writeText,
    getLastText: () => texts[texts.length - 1] ?? '',
    getAllTexts: () => texts,
  };
}

function installExportCapture(): {
  readonly getLastBlob: () => Blob;
  readonly getLastFilename: () => string;
  readonly restore: () => void;
} {
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'createObjectURL'
  );
  const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'revokeObjectURL'
  );
  let lastBlob: Blob | null = null;
  let lastFilename = '';

  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) {
        lastBlob = obj;
      }
      return 'blob:offline-q5-export';
    }),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });

  const clickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(function (this: HTMLAnchorElement) {
      lastFilename = this.download;
    });

  return {
    getLastBlob: () => {
      if (!lastBlob) {
        throw new Error('No exported Blob captured from URL.createObjectURL');
      }
      return lastBlob;
    },
    getLastFilename: () => lastFilename,
    restore: () => {
      clickSpy.mockRestore();
      if (originalCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
      } else {
        delete (URL as { createObjectURL?: unknown }).createObjectURL;
      }
      if (originalRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
      } else {
        delete (URL as { revokeObjectURL?: unknown }).revokeObjectURL;
      }
    },
  };
}

async function tabTo(
  user: ReturnType<typeof userEvent.setup>,
  target: HTMLElement
): Promise<void> {
  const maxTabs =
    document.querySelectorAll('button, textarea, input, select, [tabindex]')
      .length + 10;
  for (let i = 0; i < maxTabs && document.activeElement !== target; i += 1) {
    await user.tab();
  }
  expect(document.activeElement).toBe(target);
}

async function pressKeyboard(
  user: ReturnType<typeof userEvent.setup>,
  target: HTMLElement
): Promise<void> {
  await tabTo(user, target);
  await user.keyboard('{Enter}');
}

async function submitRequestInApp(
  user: ReturnType<typeof userEvent.setup>,
  requestText: string
): Promise<void> {
  await user.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
  fireEvent.change(screen.getByLabelText(/client message/i), {
    target: { value: requestText },
  });
  await user.click(screen.getByRole('button', { name: /review request/i }));
}

async function copyBriefAndMarkSent(
  user: ReturnType<typeof userEvent.setup>
): Promise<string> {
  await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
  await user.click(screen.getByRole('tab', { name: /client brief/i }));
  const briefValue = (
    screen.getByLabelText(/client brief/i) as HTMLTextAreaElement
  ).value;
  await user.click(screen.getByRole('button', { name: /copy text/i }));
  await user.click(screen.getByRole('button', { name: /mark brief as sent/i }));
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: /mark as sent/i,
    })
  );
  return briefValue;
}

function createOfflineFetchSpy() {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      Promise.reject(new Error('Network disabled in offline Q5 test'))
    );
}

describe('Kalpak Q5 — Automated local browser offline verification (NOT human G3/G5 or G7–G8 trials)', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  let fetchSpy: ReturnType<typeof createOfflineFetchSpy>;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
    Element.prototype.scrollIntoView = vi.fn();
    fetchSpy = createOfflineFetchSpy();
  });

  afterEach(() => {
    expect(fetchSpy).not.toHaveBeenCalled();
    if (originalScrollIntoView) {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    } else {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
    vi.restoreAllMocks();
    cleanup();
  });

  describe('AT10 (automated local browser): unrelated, tentative "later", and bare "OK" replies', () => {
    const cases: readonly {
      readonly label: string;
      readonly reply: string;
    }[] = [
      {
        label: 'bare "OK" acknowledgement',
        reply: 'OK',
      },
      {
        label: 'unrelated reply',
        reply:
          'Thanks, our accountant enjoys filter coffee and the office plants look great.',
      },
      {
        label: 'tentative "later" feature reply',
        reply: 'Maybe add a blog later.',
      },
    ];

    for (const testCase of cases) {
      it(`handles ${testCase.label} with zero broad acceptance, zero lost accepted work, and no bogus conflict/question explosion`, async () => {
        const user = userEvent.setup({ delay: null });
        installClipboardMock('resolve');

        render(<App adapters={DEFAULT_TEAM_ADAPTERS} />);
        await submitRequestInApp(user, WALKTHROUGH_REQUEST);

        // Accept ONLY Website build; leave any other eligible items Pending
        const websiteCard = findDecisionCard(/website build/i);
        await user.click(
          within(websiteCard).getByRole('button', {
            name: /^accept\s+website build$/i,
          })
        );
        expect(screen.getByText(/1 accepted/i)).toBeInTheDocument();

        const openQuestionsBefore =
          getQuestionTitles('Selected questions').length +
          getQuestionTitles('Other open questions').length;

        // Copy & mark sent baseline
        await copyBriefAndMarkSent(user);

        // Submit reply
        await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
        fireEvent.change(screen.getByLabelText(/client reply/i), {
          target: { value: testCase.reply },
        });
        await user.click(
          screen.getByRole('button', { name: /save reply for review/i })
        );

        // Zero bogus conflicts flagged in comparison table
        const table = screen.queryByRole('table');
        if (table) {
          expect(table.textContent ?? '').not.toMatch(/\bconflict\b/i);
        }

        // Return to Review: Website build remains Accepted, zero broad acceptance, no bogus question explosion
        await user.click(screen.getByRole('button', { name: /2\s*review/i }));
        expect(screen.getByText(/1 accepted/i)).toBeInTheDocument();
        const websiteAfter = findDecisionCard(/website build/i);
        expect(
          within(websiteAfter).getByRole('button', {
            name: /accepted\s+website build/i,
          })
        ).toHaveAttribute('aria-pressed', 'true');

        for (const card of getDecisionCards()) {
          if (card === websiteAfter) continue;
          expect(
            within(card).queryByRole('button', { name: /^accepted\b/i })
          ).toBeNull();
        }

        const openQuestionsAfter =
          getQuestionTitles('Selected questions').length +
          getQuestionTitles('Other open questions').length;
        expect(openQuestionsAfter).toBeLessThanOrEqual(openQuestionsBefore);
        expect(
          screen.queryByText(/One open conflict|open conflicts are outside/i)
        ).toBeNull();

        // Checklist still contains ONLY Website build
        await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
        await user.click(
          screen.getByRole('tab', { name: /deliverables checklist/i })
        );
        const checklist = (
          screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
        ).value;
        expect(checklist).toMatch(/- \[x\] Website build/i);
        const checkedLines = checklist
          .split('\n')
          .filter((line) => line.startsWith('- [x] '));
        expect(checkedLines).toHaveLength(1);
      });
    }
  });

  it('AT13 (automated local browser): offline walkthrough steps 1–7 with clipboard/manual fallback, reply ranking, privacy boundary, AT08 reopen, and clean reset', async () => {
    const user = userEvent.setup({ delay: null });
    const clipboard = installClipboardMock('resolve');
    const exporter = installExportCapture();

    try {
      render(<App adapters={DEFAULT_TEAM_ADAPTERS} />);

      // Step 1: exact walkthrough request -> review R1–R4
      await submitRequestInApp(user, WALKTHROUGH_REQUEST);
      expect(
        document.querySelector('.raw-message-view')?.textContent
      ).toBe(WALKTHROUGH_REQUEST);

      // Verify walkthrough findings appear (website build, payments later, images/photos, login exclusion)
      const websiteCard = findDecisionCard(/website build/i);
      const paymentsCard = findDecisionCard(/payments/i);
      const imagesCard = findDecisionCard(/image|photo/i);
      const loginCard = findDecisionCard(/login/i);
      expect(paymentsCard.textContent).toMatch(/maybe|later|unclear/i);
      expect(imagesCard.textContent).toMatch(/photo|image/i);
      expect(loginCard.textContent).toMatch(/excluded/i);
      expect(
        within(loginCard).queryByRole('button', { name: /^accept\b/i })
      ).toBeNull();

      // Step 2: Accept ONLY Website build
      await user.click(
        within(websiteCard).getByRole('button', {
          name: /^accept\s+website build$/i,
        })
      );
      expect(screen.getByText(/1 accepted/i)).toBeInTheDocument();

      // Step 3: Swap & restore a question in QuestionPanel
      const defaultTop3 = getQuestionTitles('Selected questions');
      expect(defaultTop3).toHaveLength(3);
      expect(defaultTop3).toEqual([
        TITLE_PURPOSE,
        TITLE_LAUNCH_DATE,
        TITLE_IMAGES,
      ]);

      const remainingBeforeSwap = getQuestionTitles('Other open questions');
      expect(remainingBeforeSwap.length).toBeGreaterThan(0);
      const swapInTitle = remainingBeforeSwap[0]!;
      await user.click(
        screen.getByRole('button', { name: `Swap in ${swapInTitle}` })
      );
      await user.click(
        screen.getByRole('button', {
          name: `Replace ${TITLE_IMAGES} with ${swapInTitle}`,
        })
      );
      expect(getQuestionTitles('Selected questions')).toEqual([
        TITLE_PURPOSE,
        TITLE_LAUNCH_DATE,
        swapInTitle,
      ]);
      expect(screen.getByRole('status').textContent).toContain(
        'Manual selection'
      );

      await user.click(
        screen.getByRole('button', { name: /reset selection and wording/i })
      );
      expect(getQuestionTitles('Selected questions')).toEqual(defaultTop3);
      expect(screen.getByRole('status').textContent).toContain(
        'Default selection'
      );

      // Step 4: Copy brief, checklist, and questions (verify clipboard text), plus manual-copy fallback
      await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
      expect(screen.queryByText(/example preview text/i)).toBeNull();

      await user.click(screen.getByRole('tab', { name: /client brief/i }));
      const briefPreview = (
        screen.getByLabelText(/client brief/i) as HTMLTextAreaElement
      ).value;
      await user.click(screen.getByRole('button', { name: /copy text/i }));
      expect(clipboard.getLastText()).toBe(briefPreview);
      expect(
        screen.getByText(/copied the exact preview/i)
      ).toBeInTheDocument();

      await user.click(
        screen.getByRole('tab', { name: /deliverables checklist/i })
      );
      const checklistPreview = (
        screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
      ).value;
      expect(checklistPreview).toMatch(/- \[x\] Website build/i);
      await user.click(screen.getByRole('button', { name: /copy text/i }));
      expect(clipboard.getLastText()).toBe(checklistPreview);

      await user.click(
        screen.getByRole('tab', { name: /clarification questions/i })
      );
      const questionsPreview = (
        screen.getByLabelText(/clarification questions/i) as HTMLTextAreaElement
      ).value;
      expect(questionsPreview.length).toBeGreaterThan(0);
      await user.click(screen.getByRole('button', { name: /copy text/i }));
      expect(clipboard.getLastText()).toBe(questionsPreview);

      // Verify manual-copy fallback when clipboard rejects on Brief tab
      installClipboardMock('reject');
      await user.click(screen.getByRole('tab', { name: /client brief/i }));
      await user.click(screen.getByRole('button', { name: /copy text/i }));
      expect(screen.getByRole('alert')).toHaveTextContent(
        /clipboard access was denied/i
      );
      await user.click(
        screen.getByRole('button', { name: /i copied this brief manually/i })
      );
      expect(screen.getByText(/Manual ·/i)).toBeInTheDocument();

      // Mark brief as sent
      await user.click(screen.getByRole('button', { name: /mark brief as sent/i }));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: /mark as sent/i,
        })
      );
      expect(screen.queryByText(/not marked sent yet/i)).toBeNull();

      // Step 5: Paste exact walkthrough reply & verify top 3 ranked questions
      await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
      fireEvent.change(screen.getByLabelText(/client reply/i), {
        target: { value: WALKTHROUGH_REPLY },
      });
      await user.click(
        screen.getByRole('button', { name: /save reply for review/i })
      );
      expect(screen.getByRole('table').textContent ?? '').toMatch(/conflict/i);

      await user.click(screen.getByRole('button', { name: /2\s*review/i }));
      const postReplyTop3 = getQuestionTitles('Selected questions');
      expect(postReplyTop3).toHaveLength(3);
      expect(postReplyTop3[0]).toMatch(/^Access timing/i);
      expect(postReplyTop3[1]).toMatch(/^Order scope/i);
      expect(postReplyTop3[2]).toMatch(/^Purpose and users/i);

      // Verify priority flags on top 2 (conflict + replyFee)
      const selectedRegion = getQuestionRegion('Selected questions');
      const firstSelectedArticle = selectedRegion.getAllByRole('article')[0]!;
      const secondSelectedArticle = selectedRegion.getAllByRole('article')[1]!;
      expect(firstSelectedArticle.textContent).toMatch(/conflict/i);
      expect(secondSelectedArticle.textContent).toMatch(/possible fee change/i);

      // Step 6: Enter private notes (PRIVATE-47, INTERNAL-82) and verify zero leakage
      await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
      fireEvent.change(screen.getByRole('textbox', { name: /private notes/i }), {
        target: { value: 'PRIVATE-47 margin buffer; INTERNAL-82 call Priya' },
      });

      await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
      for (const tabName of [
        /client brief/i,
        /deliverables checklist/i,
        /clarification questions/i,
      ]) {
        await user.click(screen.getByRole('tab', { name: tabName }));
        const val = (screen.getByRole('textbox') as HTMLTextAreaElement).value;
        expect(val).not.toContain('PRIVATE-47');
        expect(val).not.toContain('INTERNAL-82');
      }

      await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));
      await user.click(screen.getByRole('button', { name: /save project file/i }));
      const exportedJson = await readBlobText(exporter.getLastBlob());
      expect(exportedJson).not.toContain('PRIVATE-47');
      expect(exportedJson).not.toContain('INTERNAL-82');
      expect(exportedJson).not.toContain('"privateNotes"');

      // Step 7: Accept Banner images, then edit 2 -> 10 without new evidence -> reopens Pending / Unclear
      await user.click(screen.getByRole('button', { name: /2\s*review/i }));
      const bannerCard = findDecisionCard(/banner images/i);
      await user.click(
        within(bannerCard).getByRole('button', {
          name: /^accept\s+banner images$/i,
        })
      );

      await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
      await user.click(
        screen.getByRole('tab', { name: /deliverables checklist/i })
      );
      const checklistBeforeEdit = (
        screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
      ).value;
      expect(checklistBeforeEdit).toMatch(/Website build/i);
      expect(checklistBeforeEdit).toMatch(/Banner images/i);

      await user.click(screen.getByRole('button', { name: /2\s*review/i }));
      const bannerToEdit = findDecisionCard(/banner images/i);
      await user.click(
        within(bannerToEdit).getByRole('button', { name: /^edit$/i })
      );
      fireEvent.change(within(bannerToEdit).getByLabelText(/details/i), {
        target: { value: '10 banner images requested' },
      });
      // Do NOT manually flip Evidence status — reducer must auto-downgrade material edits without new evidence
      expect(within(bannerToEdit).getByRole('checkbox')).toBeChecked();
      await user.click(
        within(bannerToEdit).getByRole('button', { name: /save changes/i })
      );

      const bannerAfterEdit = findDecisionCard(/banner images/i);
      expect(bannerAfterEdit.textContent).toMatch(/pending/i);
      expect(bannerAfterEdit.textContent).toMatch(/unclear/i);
      expect(bannerAfterEdit.textContent).toMatch(/previous value:/i);

      const websiteAfterEdit = findDecisionCard(/website build/i);
      expect(
        within(websiteAfterEdit).getByRole('button', {
          name: /accepted\s+website build/i,
        })
      ).toHaveAttribute('aria-pressed', 'true');

      await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
      await user.click(
        screen.getByRole('tab', { name: /deliverables checklist/i })
      );
      const checklistAfterEdit = (
        screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement
      ).value;
      expect(checklistAfterEdit).toMatch(/Website build/i);
      expect(checklistAfterEdit).not.toMatch(/Banner images/i);

      // Reset & enter a fresh unfamiliar request -> zero canned walkthrough leakage
      await user.click(screen.getByRole('button', { name: /clear draft/i }));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: /clear|start fresh|discard/i,
        })
      );
      fireEvent.change(screen.getByLabelText(/client message/i), {
        target: { value: UNFAMILIAR_REQUEST },
      });
      await user.click(screen.getByRole('button', { name: /review request/i }));

      const bodyText = document.body.textContent ?? '';
      expect(bodyText).toMatch(/tutoring/i);
      expect(bodyText).not.toMatch(/We need a modern site quickly/i);
      expect(bodyText).not.toMatch(/Maybe add payments later/i);
      expect(bodyText).not.toMatch(/Banner images/i);
      expect(bodyText).not.toMatch(/Product shots/i);
      expect(bodyText).not.toContain('PRIVATE-47');
      expect(bodyText).not.toContain('INTERNAL-82');
    } finally {
      exporter.restore();
    }
  }, 20000);

  it('AT18 (automated local browser): complete website request yields 0 open questions in live QuestionPanel', async () => {
    const user = userEvent.setup({ delay: null });

    render(<App adapters={DEFAULT_TEAM_ADAPTERS} />);
    await submitRequestInApp(user, COMPLETE_WEBSITE_REQUEST);

    expect(
      screen.getByRole('heading', { name: /client questions/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('status').textContent).toContain('0 of 3 selected');
    expect(screen.getByText('No open questions.')).toBeInTheDocument();

    const quote = within(
      screen.getByRole('complementary', { name: 'Before you quote' })
    );
    expect(
      quote.getByText('No open items affecting price or timing.')
    ).toBeInTheDocument();

    const qPanel = screen
      .getByRole('heading', { name: /client questions/i })
      .closest('section')!;
    expect(within(qPanel).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(qPanel).queryAllByRole('button')).toHaveLength(0);
  });

  it('AT21 & AT22 (automated local browser): PrivacyPanel export preserves distinct lastCopy vs sentCopy, rejects tampered/corrupt/duplicate-key/oversized/privateNotes files, and cleanly restores state', async () => {
    const user = userEvent.setup({ delay: null });
    installClipboardMock('resolve');
    const exporter = installExportCapture();

    try {
      render(<App adapters={DEFAULT_TEAM_ADAPTERS} />);
      await submitRequestInApp(user, WALKTHROUGH_REQUEST);

      // Accept Website build -> copy brief (A) -> mark brief (A) as sent
      const websiteCard = findDecisionCard(/website build/i);
      await user.click(
        within(websiteCard).getByRole('button', {
          name: /^accept\s+website build$/i,
        })
      );

      // Customize question selection & wording in QuestionPanel
      const remainingTitles = getQuestionTitles('Other open questions');
      const swapTitle = remainingTitles[0]!;
      await user.click(
        screen.getByRole('button', { name: `Swap in ${swapTitle}` })
      );
      await user.click(
        screen.getByRole('button', {
          name: `Replace ${TITLE_IMAGES} with ${swapTitle}`,
        })
      );
      const customWording = 'What exact budget ceiling should guide our quote?';
      const swappedEditor = screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: `Client wording for ${swapTitle}`,
      });
      fireEvent.change(swappedEditor, { target: { value: customWording } });

      // Snapshot A: copy & mark sent
      const sentBriefText = await copyBriefAndMarkSent(user);

      // Make a draft change so brief B differs from sent brief A, then copy brief B (lastCopy !== sentCopy)
      await user.click(screen.getByRole('button', { name: /2\s*review/i }));
      const paymentsCard = findDecisionCard(/payments/i);
      await user.click(
        within(paymentsCard).getByRole('button', { name: /^edit$/i })
      );
      fireEvent.change(within(paymentsCard).getByLabelText(/details/i), {
        target: { value: 'Payments deferred to phase 2' },
      });
      await user.click(
        within(paymentsCard).getByRole('button', { name: /save changes/i })
      );

      await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
      await user.click(screen.getByRole('tab', { name: /client brief/i }));
      const lastBriefText = (
        screen.getByLabelText(/client brief/i) as HTMLTextAreaElement
      ).value;
      expect(lastBriefText).not.toBe(sentBriefText);
      await user.click(screen.getByRole('button', { name: /copy text/i }));

      // Enter private notes — must be excluded from export
      await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
      fireEvent.change(screen.getByRole('textbox', { name: /private notes/i }), {
        target: { value: 'PRIVATE-47 confidential rate note' },
      });

      // Export via PrivacyPanel
      await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));
      await user.click(screen.getByRole('button', { name: /save project file/i }));
      const validJson = await readBlobText(exporter.getLastBlob());
      expect(validJson).not.toContain('PRIVATE-47');
      expect(validJson).not.toContain('"privateNotes"');

      const parsedEnvelope = JSON.parse(validJson) as SavedProjectEnvelope;
      expect(parsedEnvelope.project.lastCopy).not.toBeNull();
      expect(parsedEnvelope.project.sentCopy).not.toBeNull();
      expect(parsedEnvelope.project.lastCopy!.exactClientText).toBe(
        lastBriefText
      );
      expect(parsedEnvelope.project.sentCopy!.exactClientText).toBe(
        sentBriefText
      );
      expect(parsedEnvelope.project.lastCopy!.exactClientText).not.toBe(
        parsedEnvelope.project.sentCopy!.exactClientText
      );

      const detailedCheck =
        recoveryAdapter.validateAndParseImportDetailed(validJson);
      expect(detailedCheck.ok).toBe(true);
      if (detailedCheck.ok) {
        expect(detailedCheck.metadata.requiresFreshPermission).toBe(true);
        expect(detailedCheck.metadata.requiresFreshReview).toBe(true);
      }

      // Prepare AT22 invalid files
      const corruptJson = '{not-valid-json';

      const duplicateKeyJson = validJson.replace(
        `"projectId": "${parsedEnvelope.project.projectId}",`,
        `"projectId": "${parsedEnvelope.project.projectId}",\n    "projectId": "proj-duplicate",`
      );
      expect(duplicateKeyJson).not.toBe(validJson);

      const tamperedObj = JSON.parse(validJson) as SavedProjectEnvelope;
      const firstEvFinding = tamperedObj.project.findings.find(
        (f) => f.evidence.length > 0
      )!;
      const tamperedFindings = tamperedObj.project.findings.map((f) =>
        f.findingId === firstEvFinding.findingId
          ? {
              ...f,
              evidence: [
                {
                  ...f.evidence[0]!,
                  quote: 'TAMPERED NON-MATCHING QUOTE',
                },
              ],
            }
          : f
      );
      const tamperedJson = JSON.stringify({
        ...tamperedObj,
        project: {
          ...tamperedObj.project,
          findings: tamperedFindings,
        },
      });

      const oversizedJson = ' '.repeat(MAX_RECOVERY_FILE_BYTES + 1);

      const privateNotesInjectedJson = JSON.stringify({
        ...JSON.parse(validJson),
        privateNotes: 'INJECTED-PRIVATE-SECRET',
      });

      const badFiles: readonly { readonly name: string; readonly content: string }[] = [
        { name: 'corrupt.json', content: corruptJson },
        { name: 'duplicate-key.json', content: duplicateKeyJson },
        { name: 'tampered.json', content: tamperedJson },
        { name: 'oversized.json', content: oversizedJson },
        { name: 'private-notes.json', content: privateNotesInjectedJson },
      ];

      for (const bad of badFiles) {
        const input = screen.getByLabelText(/open saved file/i);
        await user.upload(input, createJsonFile(bad.name, bad.content));
        const alert = await screen.findByRole('alert');
        expect(alert.textContent ?? '').toMatch(/could not open file/i);

        // Confirm active draft stayed completely intact after rejected import
        await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
        await user.click(
          screen.getByRole('tab', { name: /deliverables checklist/i })
        );
        expect(
          (screen.getByLabelText(/deliverables checklist/i) as HTMLTextAreaElement)
            .value
        ).toMatch(/- \[x\] Website build/i);
        await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));
      }

      // Reset workspace & add temporary private notes so clean import proves reset/clear behavior
      await user.click(screen.getByRole('button', { name: /clear draft/i }));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: /clear|start fresh|discard/i,
        })
      );
      await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
      fireEvent.change(screen.getByRole('textbox', { name: /private notes/i }), {
        target: { value: 'TEMP-PRIVATE-BEFORE-IMPORT' },
      });

      // Import valid exported JSON cleanly
      await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));
      const replace = vi.spyOn(window,'confirm').mockReturnValueOnce(true);
      await user.upload(
        screen.getByLabelText(/open saved file/i),
        createJsonFile('valid-export.json', validJson)
      );
      await screen.findByText(/project file opened\./i);
      expect(replace).toHaveBeenCalledWith(expect.stringMatching(/private notes/i));
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('checkbox')).not.toBeChecked();

      // Verify privateNotes cleared
      await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
      expect(
        (screen.getByRole('textbox', { name: /private notes/i }) as HTMLTextAreaElement).value
      ).toBe('');

      // Verify accepted Website build, pending findings, and custom question selection/wording restored
      await user.click(screen.getByRole('button', { name: /2\s*review/i }));
      const restoredWebsite = findDecisionCard(/website build/i);
      expect(
        within(restoredWebsite).getByRole('button', {
          name: /accepted\s+website build/i,
        })
      ).toHaveAttribute('aria-pressed', 'true');
      const restoredPayments = findDecisionCard(/payments/i);
      expect(restoredPayments.textContent).toMatch(/unclear/i);
      expect(restoredPayments.textContent).toMatch(
        /previous value:\s*payments tentatively planned for later/i
      );
      expect(restoredPayments.textContent).toMatch(/not a task/i);

      // Verify exact pending decision records round-tripped alongside accepted Website build
      const pendingDecisionIds = Object.values(
        parsedEnvelope.project.decisions
      )
        .filter((d) => d.acceptState === 'Pending')
        .map((d) => d.findingId);
      expect(pendingDecisionIds.length).toBeGreaterThan(0);
      expect(detailedCheck.ok).toBe(true);
      if (detailedCheck.ok) {
        for (const id of pendingDecisionIds) {
          expect(detailedCheck.project.decisions[id]?.acceptState).toBe(
            'Pending'
          );
        }
      }

      // Verify Website build is the sole Accepted item and no other card was auto-accepted
      for (const card of getDecisionCards()) {
        if (card === restoredWebsite) continue;
        expect(
          within(card).queryByRole('button', { name: /^accepted\b/i })
        ).toBeNull();
      }

      const restoredSelected = getQuestionTitles('Selected questions');
      expect(restoredSelected).toContain(swapTitle);
      const restoredEditor = screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: `Client wording for ${swapTitle}`,
      });
      expect(restoredEditor.value).toBe(customWording);
    } finally {
      exporter.restore();
    }
  }, 20000);

  it('AT24 (automated local browser): default ranking, keyboard swap, wording edit, unrelated edit stability, linked needsReview copy gate, focusFinding navigation, and zero internal reasons in copied questions', async () => {
    const user = userEvent.setup({ delay: null });
    const clipboard = installClipboardMock('resolve');

    render(<App adapters={DEFAULT_TEAM_ADAPTERS} />);
    await submitRequestInApp(user, WALKTHROUGH_REQUEST);

    // 1. Default ranking
    expect(getQuestionTitles('Selected questions')).toEqual([
      TITLE_PURPOSE,
      TITLE_LAUNCH_DATE,
      TITLE_IMAGES,
    ]);

    // 2. Keyboard swap: Budget replaces Images
    await pressKeyboard(
      user,
      screen.getByRole('button', { name: `Swap in ${TITLE_BUDGET}` })
    );
    await pressKeyboard(
      user,
      screen.getByRole('button', {
        name: `Replace ${TITLE_IMAGES} with ${TITLE_BUDGET}`,
      })
    );
    expect(getQuestionTitles('Selected questions')).toEqual([
      TITLE_PURPOSE,
      TITLE_LAUNCH_DATE,
      TITLE_BUDGET,
    ]);

    // 3. Edit wording on Budget
    const budgetEditor = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: `Client wording for ${TITLE_BUDGET}`,
    });
    expect(document.activeElement).toBe(budgetEditor);
    const customBudgetWording = 'What total budget range fits this website?';
    fireEvent.change(budgetEditor, { target: { value: customBudgetWording } });
    expect(budgetEditor.value).toBe(customBudgetWording);

    // 4. Unrelated edit (Website build) preserves manual swap & custom wording without needsReview
    const websiteCard = findDecisionCard(/website build/i);
    await user.click(
      within(websiteCard).getByRole('button', { name: /^edit$/i })
    );
    fireEvent.change(within(websiteCard).getByLabelText(/details/i), {
      target: { value: 'Modern business website build' },
    });
    await user.click(
      within(websiteCard).getByRole('button', { name: /save changes/i })
    );
    expect(getQuestionTitles('Selected questions')).toEqual([
      TITLE_PURPOSE,
      TITLE_LAUNCH_DATE,
      TITLE_BUDGET,
    ]);
    expect(
      screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: `Client wording for ${TITLE_BUDGET}`,
      }).value
    ).toBe(customBudgetWording);
    expect(screen.queryByText(/wording needs review/i)).toBeNull();

    // 5. focusFinding navigates to & selects the linked finding card in Review
    const budgetArticle = getQuestionRegion('Selected questions').getByRole(
      'article',
      { name: TITLE_BUDGET }
    );
    const budgetViewBtn = within(budgetArticle).getByRole('button', {
      name: /view finding .+, for budget/i,
    });
    const budgetFindingId = budgetViewBtn.getAttribute('data-finding-id');
    expect(budgetFindingId).toBeTruthy();
    expect(budgetViewBtn.getAttribute('aria-label')).not.toContain(budgetFindingId!);

    await user.click(budgetViewBtn);
    const linkedBudgetCard = findDecisionCard(/budget/i);
    expect(linkedBudgetCard.classList.contains('decision-card--selected')).toBe(
      true
    );
    expect(linkedBudgetCard.getAttribute('aria-labelledby')).toBe(
      `point-title-${budgetFindingId}`
    );

    // 6. Linked change flags needsReview & blocks unreviewed Questions tab copy until re-reviewed
    await user.click(
      within(linkedBudgetCard).getByRole('button', { name: /^edit$/i })
    );
    fireEvent.change(within(linkedBudgetCard).getByLabelText(/details/i), {
      target: { value: 'Client budget still pending confirmation' },
    });
    await user.click(
      within(linkedBudgetCard).getByRole('button', { name: /save changes/i })
    );

    expect(screen.getByText(/wording needs review/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(
      screen.getByRole('tab', { name: /clarification questions/i })
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      /review your selected clarification questions/i
    );
    expect(screen.getByRole('button', { name: /copy text/i })).toBeDisabled();
    expect(
      (screen.getByLabelText(/clarification questions/i) as HTMLTextAreaElement)
        .value
    ).toBe('');

    // Mark wording reviewed -> unblocks copy
    await user.click(screen.getByRole('button', { name: /2\s*review/i }));
    await user.click(
      screen.getByRole('button', {
        name: `Mark wording reviewed for ${TITLE_BUDGET}`,
      })
    );
    expect(screen.queryByText(/wording needs review/i)).toBeNull();

    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(
      screen.getByRole('tab', { name: /clarification questions/i })
    );
    expect(screen.queryByRole('alert')).toBeNull();
    const copiedQuestionsField = screen.getByLabelText(
      /clarification questions/i
    ) as HTMLTextAreaElement;
    expect(copiedQuestionsField.value).toContain(customBudgetWording);

    const copyBtn = screen.getByRole('button', { name: /copy text/i });
    expect(copyBtn).toBeEnabled();
    await user.click(copyBtn);
    const copiedText = clipboard.getLastText();
    expect(copiedText).toContain(customBudgetWording);

    // 7. Zero internal ranking reasons appear in copied client questions
    for (const token of INTERNAL_LEAK_TOKENS) {
      expect(copiedText).not.toContain(token);
    }
  }, 20000);

  describe('Hardening regression checks (automated local)', () => {
    it('OutputPreviewPanel refuses supplied preview fallback when outputs.available === true and formatAll returns null', async () => {
      const user = userEvent.setup({ delay: null });

      render(
        <App
          adapters={{
            ...DEFAULT_TEAM_ADAPTERS,
            outputs: {
              available: true,
              formatAll: () => null,
            },
          }}
        />
      );
      await submitRequestInApp(user, WALKTHROUGH_REQUEST);
      await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));

      for (const tabName of [
        /client brief/i,
        /deliverables checklist/i,
        /clarification questions/i,
      ]) {
        await user.click(screen.getByRole('tab', { name: tabName }));
        expect(screen.queryByText(/example preview text/i)).toBeNull();
        expect(screen.getByRole('alert')).toHaveTextContent(
          /could not prepare outputs/i
        );
        expect(screen.getByRole('button', { name: /copy text/i })).toBeDisabled();
      }
    });

    it('Multi-reply rev 1 -> rev 2 superseding round-trips through appReducer + serializePublicProject + validateAndParseImport cleanly', () => {
      const reqSource: Source = {
        sourceId: 'proj-1-req',
        kind: 'request',
        sourceRevision: 1,
        originalText: WALKTHROUGH_REQUEST,
      };
      const initialAnalysis = analyzeRequest(reqSource);

      let state = createInitialState();
      state = appReducer(state, {
        type: 'SET_DRAFT_TEXT',
        text: WALKTHROUGH_REQUEST,
      });
      state = appReducer(state, { type: 'REVIEW_INPUT' });
      state = appReducer(state, {
        type: 'APPLY_ANALYSIS_RESULT',
        clauses: initialAnalysis.clauses,
        findings: initialAnalysis.findings,
        openDecisions: initialAnalysis.openDecisions,
      });

      // Reply rev 1
      const reply1: Source = {
        sourceId: 'proj-1-reply',
        kind: 'reply',
        sourceRevision: 1,
        originalText: WALKTHROUGH_REPLY,
      };
      const diff1 = compareReply({
        sentSnapshot: state.project.sentCopy,
        currentProject: state.project,
        reply: reply1,
      });
      state = appReducer(state, { type: 'SET_REPLY_TEXT', text: WALKTHROUGH_REPLY });
      state = appReducer(state, {
        type: 'SUBMIT_REPLY',
        clauses: diff1.clauses,
        changes: diff1.changes,
        newFindings: diff1.findings,
        openDecisions: diff1.openDecisions,
        updatedFindings: diff1.updatedFindings,
        invalidatedFindingIds: diff1.invalidatedFindingIds,
      });
      expect(state.project.reply?.sourceRevision).toBe(1);

      // Reply rev 2 superseding rev 1
      const reply2: Source = {
        sourceId: 'proj-1-reply',
        kind: 'reply',
        sourceRevision: 2,
        originalText: WALKTHROUGH_REPLY_REV2,
      };
      const diff2 = compareReply({
        sentSnapshot: state.project.sentCopy,
        currentProject: state.project,
        reply: reply2,
      });
      state = appReducer(state, {
        type: 'SET_REPLY_TEXT',
        text: WALKTHROUGH_REPLY_REV2,
      });
      state = appReducer(state, {
        type: 'SUBMIT_REPLY',
        clauses: diff2.clauses,
        changes: diff2.changes,
        newFindings: diff2.findings,
        openDecisions: diff2.openDecisions,
        updatedFindings: diff2.updatedFindings,
        invalidatedFindingIds: diff2.invalidatedFindingIds,
      });
      expect(state.project.reply?.sourceRevision).toBe(2);

      const serialized = recoveryAdapter.serializePublicProject(state.project);
      const result = recoveryAdapter.validateAndParseImportDetailed(serialized);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        expect(
          result.issues.filter((i) => i.code === 'source_revision_mismatch')
        ).toEqual([]);
      }
    });

    it('ADD_FINDING with evidenceStatus "Confirmed" and evidence null downgrades to "Unclear" with [] and round-trips through recoveryAdapter', () => {
      let state = createInitialState();
      state = appReducer(state, {
        type: 'SET_DRAFT_TEXT',
        text: WALKTHROUGH_REQUEST,
      });
      state = appReducer(state, { type: 'REVIEW_INPUT' });
      state = appReducer(state, {
        type: 'ADD_FINDING',
        payload: {
          subject: 'SEO metadata',
          field: 'scope',
          kind: 'deliverable',
          value: 'Add meta tags to all pages',
          owner: 'freelancer',
          release: 'launch',
          evidenceStatus: 'Confirmed',
          evidence: null,
        },
      });

      const added = state.project.findings.find(
        (f) => f.subject === 'SEO metadata'
      );
      expect(added).toBeDefined();
      expect(added?.evidenceStatus).toBe('Unclear');
      expect(added?.evidence).toEqual([]);

      const project: Project = state.project;
      const serialized = recoveryAdapter.serializePublicProject(project);
      const parsed = recoveryAdapter.validateAndParseImportDetailed(serialized);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const roundTripped = parsed.project.findings.find(
          (f) => f.subject === 'SEO metadata'
        );
        expect(roundTripped?.evidenceStatus).toBe('Unclear');
        expect(roundTripped?.evidence).toEqual([]);
      }
    });
  });
});
