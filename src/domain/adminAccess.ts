/** Legacy role remains the base account type. Managed employee accounts use
 * role=employee plus a canonical roles array. Dev and standalone Admin retain
 * their existing access; roles cannot grant Dev. */
export type Role='employee'|'engineer'|'admin'|'dev';
export type EmployeeRole=Exclude<Role,'dev'>;
type AccountRoles={role?:string;roles?:readonly string[]};
type AdminAccount=AccountRoles & {active:boolean;code?:string};
export const ROLE_LABEL:Record<Role,string>={employee:'Employee',engineer:'Engineer',admin:'Admin',dev:'Dev'};
const order:EmployeeRole[]=['employee','engineer','admin'];
export function effectiveRoles(account?:AccountRoles|null):Role[]{
 if(account?.role==='dev')return [...order,'dev'];
 if(account?.role==='admin')return ['admin'];
 if(account?.role==='engineer')return ['employee','engineer'];
 if(account?.role!=='employee')return [];
 const roles=account.roles;
 if(!Array.isArray(roles)||!roles.includes('employee')||roles.some(r=>!order.includes(r as EmployeeRole)))return ['employee'];
 return order.filter(r=>roles.includes(r));
}
export function hasRole(account:AccountRoles|null|undefined,role:Role){return effectiveRoles(account).includes(role);}
export function canAccessAdmin(account?:AdminAccount|null){return account?.active===true&&hasRole(account,'admin');}
export function canSwitchToAdmin(account?:AdminAccount|null){return canAccessAdmin(account)&&hasRole(account,'employee')&&Boolean(account?.code);}
export function canAccessEngineer(account?:AdminAccount|null){return account?.active===true&&Boolean(account.code)&&hasRole(account,'engineer');}
export function employeeRoleSelection(roles:readonly string[]):EmployeeRole[]{
 if(!roles.includes('employee')||roles.some(r=>!order.includes(r as EmployeeRole))||new Set(roles).size!==roles.length)throw new Error('สิทธิ์พนักงานไม่ถูกต้อง');
 return order.filter(r=>roles.includes(r));
}
export function canEditEmployeeRoles(target:AccountRoles,actorIsDev:boolean){
 return (target.role==='employee'||target.role==='engineer')&&(actorIsDev||!hasRole(target,'admin'));
}
