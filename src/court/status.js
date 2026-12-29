// Works out where an accused stands from their court entries. Pure functions, no database.
import { addDays } from '../utils/dates.js';

export const TYPES = ['physical', 'judicial', 'discharge', 'hearing'];
export const SOON_DAYS = 7;

// oldest first; two orders on one day keep the sequence in which they were entered
export const inOrder = (list) => [...list].sort((a, b) => (a.order_date < b.order_date ? -1 : a.order_date > b.order_date ? 1 : a.id - b.id));

// → { status: 'none' | 'physical' | 'judicial' | 'discharged', since, due, dueState: null | 'later' | 'soon' | 'overdue' }
export function standing(entries, today) {
  const valid = inOrder(entries.filter((e) => !e.cancelled_at));
  const custodyEntries = valid.filter((e) => e.type !== 'hearing');
  const custody = custodyEntries[custodyEntries.length - 1];
  const last = valid[valid.length - 1];
  const status = !custody ? 'none' : custody.type === 'discharge' ? 'discharged' : custody.type;
  // Only the newest entry can hold an open date: each new order replaces the one before.
  // If no production date was given, the day the remand ends is used.
  const due = last && last.type !== 'discharge' ? last.next_date || (last.type === 'hearing' ? null : last.end_date) || null : null;
  const dueState = !due ? null : due < today ? 'overdue' : due <= addDays(today, SOON_DAYS) ? 'soon' : 'later';
  return { status, since: custody ? custody.start_date || custody.order_date : null, due, dueState, last: last || null };
}

// → first problem found as a message key, or null
export function checkProceeding(p) {
  if (!TYPES.includes(p.type)) return 'courtNeedType';
  if (!p.order_date) return 'courtNeedDate';
  if (p.start_date && p.end_date && p.end_date < p.start_date) return 'courtEndBeforeStart';
  if (p.next_date && p.next_date < p.order_date) return 'courtNextBeforeOrder';
  if (p.duration_days !== '' && p.duration_days != null && !(Number.isInteger(Number(p.duration_days)) && Number(p.duration_days) > 0 && Number(p.duration_days) <= 366)) return 'courtBadDuration';
  return null;
}
