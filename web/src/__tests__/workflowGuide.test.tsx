import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { LANGUAGE_STORAGE_KEY } from '../app/i18n';

function workspace() {
  render(<App/>);
  fireEvent.click(screen.getAllByRole('button', { name: /create a brief/i })[0]!);
  return screen.getByRole('button', {name: 'How to use BriefReady'});
}

describe('workflow guidance', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('explains scope once, focuses the editor and keeps the guide available after remount', () => {
    const help = workspace();
    expect(help).toHaveAttribute('aria-expanded','false');
    expect(screen.getByText(/turns a client’s message into a project scope/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', {name: 'Start with my request'}));
    const input = screen.getByLabelText('Client message');
    expect(input).toHaveFocus();
    fireEvent.change(input, {target:{value:'Private client wording'}});
    expect(JSON.stringify(localStorage)).not.toContain('Private client wording');
    cleanup();
    const next = workspace();
    expect(screen.queryByRole('button',{name:'Start with my request'})).toBeNull();
    fireEvent.click(next);
    expect(next).toHaveAttribute('aria-expanded','true');
    const steps = document.getElementById(next.getAttribute('aria-controls')!)!;
    const actions = within(steps).getAllByRole('button');
    expect(actions).toHaveLength(6);
    fireEvent.keyDown(actions[1]!,{key:'Escape'});
    expect(next).toHaveFocus();
    expect(steps).not.toBeVisible();
  });

  it('links to each stage without changing the request and responds to the language switch', () => {
    const help = workspace();
    fireEvent.click(screen.getByRole('button',{name:'Dismiss introduction'}));
    expect(help).toHaveFocus();
    const input = screen.getByLabelText('Client message');
    fireEvent.change(input, {target:{value:'Create a logo'}});
    for (const label of ['Review','Brief','Outputs','Reply','Privacy','Request']) {
      fireEvent.click(help);
      const steps = document.getElementById(help.getAttribute('aria-controls')!)!;
      fireEvent.click(within(steps).getByText(label));
      expect(document.querySelector('.stepper [aria-current="step"]')).toHaveTextContent(label);
      expect(steps).not.toBeVisible();
    }
    expect(screen.getByLabelText('Client message')).toHaveValue('Create a logo');
    fireEvent.click(screen.getAllByRole('button',{name:/English/})[0]!);
    fireEvent.click(screen.getByRole('menuitemradio',{name:'मराठी'}));
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('mr');
    expect(screen.getByRole('button',{name:'BriefReady कसे वापरावे'})).toBeVisible();
  });
});
