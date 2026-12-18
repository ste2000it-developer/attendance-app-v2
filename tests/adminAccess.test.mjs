import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canAccessAdmin,canSwitchToAdmin,canAccessEngineer,effectiveRoles,canEditEmployeeRoles,employeeRoleSelection,roleEditBlockReason} from '../src/domain/adminAccess.ts';
import backend from '../functions/account-roles.js';
test('legacy roles and inactive accounts retain existing access',()=>{
 for(const role of ['employee','engineer','admin','dev','unknown']){
  const a={role,active:true,code:'QA'};
  assert.equal(canAccessAdmin(a),role==='admin'||role==='dev');
  assert.equal(canSwitchToAdmin(a),role==='dev');
  assert.equal(canAccessEngineer(a),role==='engineer'||role==='dev');
  assert.equal(backend.canEngineer(a),canAccessEngineer(a));
  assert.equal(canAccessAdmin({...a,active:false}),false);
  assert.equal(canAccessEngineer({...a,active:false}),false);
 }
 assert.equal(canAccessAdmin(null),false);assert.equal(canAccessEngineer(null),false);
});
test('employee can hold independent Engineer and Admin roles',()=>{
 const a={role:'employee',roles:['employee','engineer','admin'],active:true,code:'QA'};
 assert.equal(canAccessAdmin(a),true);assert.equal(canSwitchToAdmin(a),true);assert.equal(canAccessEngineer(a),true);assert.equal(backend.canEngineer(a),true);
 assert.equal(canAccessEngineer({...a,roles:['employee','admin']}),false);
 assert.equal(canAccessAdmin({...a,roles:['employee','engineer']}),false);
 assert.equal(canSwitchToAdmin({...a,code:''}),false);
 assert.equal(canAccessEngineer({...a,code:''}),false);
 assert.equal(canEditEmployeeRoles(a,false),false);assert.equal(canEditEmployeeRoles(a,true),true);
 assert.equal(canEditEmployeeRoles({role:'dev'},true),false);
 assert.deepEqual(effectiveRoles({role:'employee',roles:['dev','employee']}),['employee']);
 assert.deepEqual(employeeRoleSelection(['admin','employee','engineer']),['employee','engineer','admin']);
 for(const invalid of [['admin'],['employee','dev'],['employee','employee']])assert.throws(()=>employeeRoleSelection(invalid));
});
test('rules protect role writes and verify active authenticated accounts',()=>{
 const f=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8'),s=readFileSync(new URL('../storage.rules',import.meta.url),'utf8');
 assert.match(f,/isAdmin\(\)\s*\{\s*return googleUser\(\) && account\(\)\.active == true && adminRole\(account\(\)\)/);
 assert.match(s,/admin\(\)\s*\{\s*return googleUser\(\) && account\(\)\.active == true && adminRole\(account\(\)\)/);
 assert.match(f,/affectedKeys\(\).hasOnly\(\['role','roles'\]\)/);
 assert.match(f,/isDev\(\) \|\| \(!adminRole\(resource.data\) && !adminRole\(request.resource.data\)\)/);
 assert.match(f,/roles\.hasOnly\(\['employee','engineer','admin'\]\)/);
 assert.match(f,/request\.auth\.token\.email_verified == true/);assert.match(s,/request\.auth\.token\.email_verified == true/);
 assert.match(f,/request\.resource\.data\.role == 'employee'/);
 assert.match(s,/allow get: if \(employeeOwner\(uid\) \|\| admin\(\)\) && linked\(uid,id\);/);
});

test('protected accounts explain why their visible role controls are read only',()=>{
 assert.equal(roleEditBlockReason({role:'employee',code:'QA'},false),'');
 assert.equal(roleEditBlockReason({role:'employee',roles:['employee','admin'],code:'QA'},true),'');
 assert.match(roleEditBlockReason({role:'employee',roles:['employee','admin'],code:'QA'},false),/เฉพาะ Dev/);
 assert.match(roleEditBlockReason({role:'dev',code:'QA'},true),/สิทธิ์ครบทุกระบบ/);
 assert.match(roleEditBlockReason({role:'employee'},true),/รหัสพนักงาน/);
});
