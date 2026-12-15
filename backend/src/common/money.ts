/** "INR 1,23,456.00", plain text that every PDF font can show. */
export const inr = (paise: number): string =>
  `INR ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(paise / 100)}`;

export const monthName = (period: string): string =>
  new Date(`${period.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
