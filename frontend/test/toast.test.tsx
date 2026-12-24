// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { avatarColors, Empty, Form, Skeleton, Stat, toast, Toasts } from '../src/ui';

afterEach(cleanup);

describe('toasts', () => {
  it('show a message when asked', () => {
    render(<Toasts />);
    act(() => toast('Event created'));
    expect(screen.getByText('Event created')).toBeTruthy();
  });

  it('confirm a form that worked, in words made from its button, but stay quiet for sign-in', async () => {
    const user = userEvent.setup();
    render(<><Toasts /><Form button="Add tower" submit={async () => {}}><input name="x" /></Form><Form button="Sign in" submit={async () => {}}><input name="y" /></Form></>);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.queryByText(/added|Done|Saved/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Add tower' }));
    expect(await screen.findByText('Tower added')).toBeTruthy();
  });

  it('are not shown for a form that failed', async () => {
    const user = userEvent.setup();
    render(<><Toasts /><Form button="Add flat" submit={async () => { throw new Error('no'); }}><input name="x" /></Form></>);
    await user.click(screen.getByRole('button', { name: 'Add flat' }));
    expect(screen.queryByText('Flat added')).toBeNull();
  });
});

describe('personality', () => {
  it('throws confetti for good news only, and hides it from screen readers', () => {
    // Toasts live in shared state, so each message here is unique and checked on its own.
    render(<Toasts />);
    act(() => { toast('Poll started'); toast('Draft stored'); toast('Tower removed', { celebrate: true }); });
    const confettiOf = (text: string) => screen.getByText(text).closest('.toast')!.querySelectorAll('.confetti i').length;
    expect(confettiOf('Poll started')).toBe(12);
    expect(confettiOf('Draft stored')).toBe(0);
    expect(confettiOf('Tower removed')).toBe(12);
    expect(screen.getByText('Poll started').closest('.toast')!.querySelector('.confetti')!.getAttribute('aria-hidden')).toBe('true');
  });
  it('shows an emoji in an empty state, hidden from screen readers', () => {
    const { container } = render(<Empty emoji="🎉" title="No events yet" />);
    const mark = container.querySelector('.empty-emoji')!;
    expect(mark.textContent).toBe('🎉');
    expect(mark.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('small pieces', () => {
  it('gives the same person the same avatar colour', () => {
    expect(avatarColors('Asha Kulkarni')).toEqual(avatarColors('Asha Kulkarni'));
  });
  it('shows a friendly empty state with its next step', () => {
    render(<Empty title="No polls right now" hint="Ask a question."><button>Start a poll</button></Empty>);
    expect(screen.getByText('No polls right now')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start a poll' })).toBeTruthy();
  });
  it('counts a stat number up to its value, and leaves money and text alone', async () => {
    render(<><Stat icon="!" label="Flats" value={7} /><Stat icon="!" label="Collected" value="₹30,905.00" /></>);
    expect(screen.getByText('₹30,905.00')).toBeTruthy(); // shown at once, never counted
    expect(await screen.findByText('7', {}, { timeout: 2000 })).toBeTruthy(); // reaches its value
  });
  it('marks a loading placeholder as busy', () => {
    render(<Skeleton rows={2} />);
    expect(screen.getByLabelText('Loading').getAttribute('aria-busy')).toBe('true');
  });
});
