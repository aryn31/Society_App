// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BarChart, compactMoney } from '../src/ui';

afterEach(cleanup);

const BILLED = [
  { label: 'Oct', full: 'October 2026', a: 3_090_500, b: 987_500 },
  { label: 'Nov', full: 'November 2026', a: 3_090_500, b: 170_000 },
];

describe('BarChart', () => {
  it('writes amounts short enough for an axis, in lakhs and crores', () => {
    expect([compactMoney(50_000), compactMoney(400_000), compactMoney(1_250_000), compactMoney(15_000_000), compactMoney(2_500_000_00)])
      .toEqual(['₹500', '₹4k', '₹12.5k', '₹1.5L', '₹25L']);
  });

  it('shows a value axis, the months, a collection rate, and the figures for screen readers', () => {
    render(<BarChart labels={['Billed', 'Collected']} data={BILLED} />);
    expect(screen.getByText('₹0')).toBeTruthy();
    expect(screen.getByText('Oct')).toBeTruthy();
    expect(screen.getByText('19%')).toBeTruthy(); // (987,500 + 170,000) of 6,181,000
    const table = screen.getByRole('table', { hidden: true });
    expect(within(table).getByText('October 2026')).toBeTruthy();
    expect(within(table).getAllByText('₹30,905.00')).toHaveLength(2); // billed in both months
    expect(within(table).getByText('₹9,875.00')).toBeTruthy();
  });

  it('opens a tooltip with both amounts and the rate when a month is hovered or focused', () => {
    render(<BarChart labels={['Billed', 'Collected']} data={BILLED} />);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(screen.getByLabelText(/^October 2026/));
    const tip = screen.getByRole('tooltip');
    expect(within(tip).getByText('October 2026')).toBeTruthy();
    expect(within(tip).getByText('₹9,875.00')).toBeTruthy();
    expect(within(tip).getByText('32% of what was billed')).toBeTruthy();
    fireEvent.blur(screen.getByLabelText(/^October 2026/));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('draws a single series without a rate', () => {
    render(<BarChart labels={['Subscriptions received']} data={[{ label: 'Dec', a: 500_000 }]} />);
    fireEvent.mouseEnter(screen.getByLabelText(/^Dec/));
    expect(within(screen.getByRole('tooltip')).getByText('₹5,000.00')).toBeTruthy();
    expect(screen.queryByText(/collected/)).toBeNull();
  });

  it('says so, instead of drawing nothing, when there is nothing yet', () => {
    render(<BarChart labels={['Billed', 'Collected']} data={[{ label: 'Oct', a: 0, b: 0 }]} />);
    expect(screen.getByText('Nothing to chart yet')).toBeTruthy();
  });
});
