/** How far the side menu was scrolled, and which of its headings were opened. Both are forgotten on every sign-in and sign-out. */
export const OPEN_KEY = 'nav-open';
export const menu = { scroll: 0 };

export function resetMenu() {
  menu.scroll = 0;
  try { localStorage.removeItem(OPEN_KEY); } catch { /* private mode: nothing was saved */ }
}
