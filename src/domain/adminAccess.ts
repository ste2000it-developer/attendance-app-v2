/** Mirrors the Firebase rules: only verified, active Admin/Dev accounts may use admin features.
 * Authentication and server-side authorization are enforced separately. */
type AdminAccount = { role: string; active: boolean; code?: string };
export function canAccessAdmin(account?: AdminAccount | null): boolean {
  return account?.active === true && (account.role === 'admin' || account.role === 'dev');
}
export function canSwitchToAdmin(account?: AdminAccount | null): boolean {
  return canAccessAdmin(account) && account?.role === 'dev' && Boolean(account.code);
}
