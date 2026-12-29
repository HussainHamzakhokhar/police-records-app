// Who is signed in. Kept in memory only, so closing the app always signs out.
let user = null;
export const currentUser = () => user;
export const setCurrentUser = (u) => { user = u; };
export const isAdmin = () => user?.role === 'admin';
export class PermissionError extends Error {
  constructor(code) { super(code === 'notAdmin' ? 'Only an Admin can do this.' : 'Please sign in first.'); this.name = 'PermissionError'; this.code = code; }
}
export function requireUser() { if (!user) throw new PermissionError('notSignedIn'); return user; }
export function requireAdmin() { requireUser(); if (!isAdmin()) throw new PermissionError('notAdmin'); return user; }
