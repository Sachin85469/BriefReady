import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../app/App';
import { DEFAULT_TEAM_ADAPTERS } from '../app/integration/liveAdapters';
import {
  SAMPLE_CLAUSES,
  SAMPLE_SOURCE,
  UI1_SAMPLE_FINDINGS,
  createInitialSampleDecisions,
  type Project,
} from '../contracts';
import { recoveryAdapter } from '../recovery';
import { outputsAdapter } from './adapter';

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
      `No decision card matched ${pattern}. Found: ${getDecisionCards()
        .map((c) => c.textContent?.slice(0, 60))
        .join(' | ')}`
    );
  }
  return card;
}

function makeRoundTripProject(): Project {
  return {
    projectId: 'proj-roundtrip-21',
    draftRevision: 2,
    activeRequest: SAMPLE_SOURCE,
    clauses: SAMPLE_CLAUSES,
    reply: null,
    findings: UI1_SAMPLE_FINDINGS,
    openDecisions: [],
    decisions: {
      ...createInitialSampleDecisions(),
      F01: {
        findingId: 'F01',
        reviewedRevision: 1,
        acceptState: 'Accepted',
        agreementState: 'Unverified',
        conflictEvidence: [],
        dependencyIds: [],
      },
    },
    questions: [],
    lastCopy: null,
    sentCopy: null,
  };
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

describe('End-to-end App integration — outputsAdapter + recoveryAdapter wired live (offline)', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.lang = 'en';
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    if (originalScrollIntoView) {
      Element.prototype.scrollIntoView = originalScrollIntoView;
    }
    vi.restoreAllMocks();
    cleanup();
  });

  it('connects mansi_formatter and recoveryAdapter end-to-end with zero network calls, zero private leakage, and safe AT21/AT22 import', async () => {
    const user = userEvent.setup({ delay: null });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <App
        adapters={{
          ...DEFAULT_TEAM_ADAPTERS,
          outputs: outputsAdapter,
          recovery: recoveryAdapter,
        }}
      />
    );

    // 1. Open workspace and load labelled fictional sample request
    await user.click(
      screen.getAllByRole('button', { name: /open example in workspace/i })[0]!
    );

    // 2. Confirm initially zero accepted deliverables in Review, then inspect Outputs
    expect(screen.getByText(/0 accepted/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));

    // Confirm real mansi_formatter is active (supplied preview banner NOT rendered)
    expect(
      screen.queryByText(/example preview text/i)
    ).not.toBeInTheDocument();

    // 3. Checklist tab with 0 accepted items -> Copy button disabled
    await user.click(
      screen.getByRole('tab', { name: /deliverables checklist/i })
    );
    const copyDisabledBtn = screen.getByRole('button', { name: /copy text/i });
    expect(copyDisabledBtn).toBeDisabled();
    expect(
      (screen.getByRole('textbox') as HTMLTextAreaElement).value
    ).toBe('');

    // 4. Enter PRIVATE-47 in Private Notes (Reply step) -> verify zero leakage across all 3 output tabs
    await user.click(screen.getByRole('button', { name: /5\s*reply/i }));
    fireEvent.change(
      screen.getByRole('textbox', { name: /private notes/i }),
      {
        target: { value: 'PRIVATE-47 internal margin estimate' },
      }
    );

    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    for (const tabName of [
      /client brief/i,
      /deliverables checklist/i,
      /clarification questions/i,
    ]) {
      await user.click(screen.getByRole('tab', { name: tabName }));
      const previewVal = (screen.getByRole('textbox') as HTMLTextAreaElement)
        .value;
      expect(previewVal).not.toContain('PRIVATE-47');
    }

    // 5. Return to Review, accept Website build, verify Outputs Brief & Checklist
    await user.click(screen.getByRole('button', { name: /2\s*review/i }));
    const websiteCard = findDecisionCard(/website/i);
    const acceptWebsiteBtn = within(websiteCard).getByRole('button', {
      name: /^accept\b/i,
    });
    await user.click(acceptWebsiteBtn);

    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    const briefText = (screen.getByRole('textbox') as HTMLTextAreaElement).value;
    expect(briefText).toContain('Excluded from launch:');
    expect(briefText).toMatch(/Excluded from launch:\n-.*login/i);
    expect(briefText).not.toContain('PRIVATE-47');

    await user.click(
      screen.getByRole('tab', { name: /deliverables checklist/i })
    );
    const checklistText = (screen.getByRole('textbox') as HTMLTextAreaElement)
      .value;
    expect(checklistText).toContain('Accepted Deliverables Checklist');
    expect(checklistText).toMatch(/- \[x\] .*website/i);
    expect(checklistText).not.toMatch(/login/i);
    expect(checklistText).not.toContain('PRIVATE-47');
    expect(screen.getByRole('button', { name: /copy text/i })).toBeEnabled();

    // 6. Privacy step: recovery controls visible; corrupt JSON (AT22) errors safely without damaging active draft
    await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));
    expect(
      screen.getByRole('button', { name: /save project file/i })
    ).toBeInTheDocument();
    const fileInput = screen.getByLabelText(/open saved file/i) as HTMLInputElement;

    const corruptFile = createJsonFile('broken.json', '{not-valid-json');
    await user.upload(fileInput, corruptFile);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /could not open file/i
    );

    // Active draft and accepted Website build remain completely intact after failed import
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    await user.click(
      screen.getByRole('tab', { name: /deliverables checklist/i })
    );
    expect(
      (screen.getByRole('textbox') as HTMLTextAreaElement).value
    ).toMatch(/- \[x\] .*website/i);

    // 7. Valid round-trip import (AT21) restores project cleanly and keeps consent unchecked
    await user.click(screen.getByRole('button', { name: /6\s*privacy/i }));
    const savedJson = recoveryAdapter.serializePublicProject(
      makeRoundTripProject()
    );
    const validFile = createJsonFile('proj-roundtrip-21.json', savedJson);
    const replace = vi.spyOn(window,'confirm').mockReturnValueOnce(true);
    await user.upload(screen.getByLabelText(/open saved file/i), validFile);

    await screen.findByText(/project file opened\./i);
    expect(replace).toHaveBeenCalledOnce();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const consentCheckbox = screen.getByRole('checkbox');
    expect(consentCheckbox).not.toBeChecked();

    // Verify restored project reflects imported Website build in Checklist & Brief
    await user.click(screen.getByRole('button', { name: /4\s*outputs/i }));
    expect(
      (screen.getByRole('textbox') as HTMLTextAreaElement).value
    ).toContain('Excluded from launch:\n- Launch login: No login for launch');
    await user.click(
      screen.getByRole('tab', { name: /deliverables checklist/i })
    );
    expect(
      (screen.getByRole('textbox') as HTMLTextAreaElement).value
    ).toBe(
      ['Accepted Deliverables Checklist', '- [x] Website build (Client agreement: unverified)'].join(
        '\n'
      )
    );

    // 8. Offline proof (AT13): zero network calls throughout entire flow
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
