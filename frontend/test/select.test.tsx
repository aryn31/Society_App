// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Select } from '../src/ui';

afterEach(cleanup);

const OPTIONS = (
  <>
    <option value="">Choose…</option>
    <option value="a">Alpha</option>
    <option value="b">Beta {1}</option>
    <option value="c" disabled>Gamma</option>
  </>
);

describe('Select', () => {
  it('opens a styled list, picks an option with the mouse, and submits it with the form', async () => {
    const user = userEvent.setup();
    let submitted = '';
    render(
      <form onSubmit={(e) => { e.preventDefault(); submitted = String(new FormData(e.currentTarget).get('pick')); }}>
        <label>Pick<Select name="pick" defaultValue="a">{OPTIONS}</Select></label>
        <button>Go</button>
      </form>,
    );
    const trigger = screen.getByRole('combobox');
    expect(trigger.textContent).toBe('Alpha');
    await user.click(trigger);
    expect(screen.getAllByRole('option')).toHaveLength(4);
    await user.click(screen.getByRole('option', { name: /Beta 1/ }));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger.textContent).toBe('Beta 1');
    await user.click(screen.getByText('Go'));
    expect(submitted).toBe('b');
  });

  it('does not pick a disabled option, and closes on Escape or an outside click', async () => {
    const user = userEvent.setup();
    render(<div><Select name="x" defaultValue="a">{OPTIONS}</Select><p>outside</p></div>);
    const trigger = screen.getByRole('combobox');
    await user.click(trigger);
    await user.click(screen.getByRole('option', { name: 'Gamma' }));
    expect(trigger.textContent).toBe('Alpha');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.click(trigger);
    await user.click(screen.getByText('outside'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('works from the keyboard', async () => {
    const user = userEvent.setup();
    render(<Select name="x" defaultValue="a">{OPTIONS}</Select>);
    screen.getByRole('combobox').focus();
    await user.keyboard('{Enter}{ArrowDown}{Enter}');
    expect(screen.getByRole('combobox').textContent).toBe('Beta 1');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}'); // skips the disabled option
    expect(screen.getByRole('combobox').textContent).toBe('Beta 1');
  });

  it('calls onChange like a select and can be controlled', async () => {
    const user = userEvent.setup();
    function Controlled() {
      const [v, setV] = useState('');
      return <><Select aria-label="Thing" value={v} onChange={(e) => setV(e.target.value)}>{OPTIONS}</Select><output>{v}</output></>;
    }
    render(<Controlled />);
    await user.click(screen.getByRole('combobox', { name: 'Thing' }));
    await user.click(screen.getByRole('option', { name: 'Alpha' }));
    expect(screen.getByRole('status').textContent).toBe('a');
  });

  it('is empty-checked by the browser when required, and goes back on form reset', async () => {
    const user = userEvent.setup();
    const { container } = render(<form><Select name="p" required defaultValue="">{OPTIONS}</Select></form>);
    const form = container.querySelector('form')!;
    expect(form.checkValidity()).toBe(false);
    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Alpha' }));
    expect(form.checkValidity()).toBe(true);
    fireEvent.reset(form);
    await screen.findByText('Choose…');
    expect(form.checkValidity()).toBe(false);
  });
});

describe('Select with options from a helper', () => {
  // Select reads its <option> children directly. A helper called as a function works; the same helper used
  // as <Helper /> hides the options, and the dropdown starts empty (a bug that once reached the gate forms).
  const kinds = () => <>{['guest', 'delivery'].map((k) => <option key={k} value={k}>{k}</option>)}</>;

  it('starts on the first option and submits it when called as a function', async () => {
    const user = userEvent.setup();
    let submitted = '';
    render(
      <form onSubmit={(e) => { e.preventDefault(); submitted = String(new FormData(e.currentTarget).get('kind')); }}>
        <Select name="kind">{kinds()}</Select>
        <button>Go</button>
      </form>,
    );
    expect(screen.getByRole('combobox').textContent).toBe('guest');
    await user.click(screen.getByText('Go'));
    expect(submitted).toBe('guest');
  });
});
