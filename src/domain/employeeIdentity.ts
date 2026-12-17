/** Preview validation only. Real authorization must be enforced by the backend. */
type ExistingIdentity = { id: string; code: string; googleEmail: string };
export function validateEmployeeIdentity(codeInput: string, emailInput: string, employees: readonly ExistingIdentity[], editingId: string | null = null):
  { ok: true; code: string; email: string } | { ok: false; error: string } {
  const code = codeInput.trim();
  const email = emailInput.trim().toLowerCase();
  if (!code) return { ok: false, error: 'กรุณาระบุรหัสพนักงาน' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'กรุณาระบุอีเมล Google ให้ถูกต้อง' };
  if (employees.some(e => e.id !== editingId && e.code.trim().toLowerCase() === code.toLowerCase())) return { ok: false, error: 'รหัสพนักงานนี้มีอยู่แล้ว' };
  if (employees.some(e => e.id !== editingId && e.googleEmail.trim().toLowerCase() === email)) return { ok: false, error: 'บัญชี Google นี้ถูกกำหนดให้พนักงานคนอื่นแล้ว' };
  return { ok: true, code, email };
}

/** List ordering only: natural employee-code order, with unassigned codes last. */
const employeeCodeOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export function sortEmployeesByCode<T extends { id: string; code: string }>(employees: readonly T[]): T[] {
  return [...employees].sort((a, b) => {
    const left = a.code.trim(), right = b.code.trim();
    if (!left || !right) return Number(!left) - Number(!right) || a.id.localeCompare(b.id);
    return employeeCodeOrder.compare(left, right) || left.localeCompare(right, 'en') || a.id.localeCompare(b.id);
  });
}
