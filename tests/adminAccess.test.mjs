import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canAccessAdmin, canSwitchToAdmin, canAccessEngineer } from '../src/domain/adminAccess.ts';

test('only active Admin and Dev can use the admin interface',()=>{
  for (const role of ['employee','engineer','admin','dev','unknown']) {
    assert.equal(canAccessAdmin({role,active:true}),role==='admin'||role==='dev');
    assert.equal(canAccessAdmin({role,active:false}),false);
    assert.equal(canSwitchToAdmin({role,active:true,code:'QA'}),role==='dev');
    assert.equal(canSwitchToAdmin({role,active:false,code:'QA'}),false);
  }
  assert.equal(canAccessAdmin(null),false);
  assert.equal(canSwitchToAdmin({role:'dev',active:true}),false);
});

test('server gates admit Admin and Dev but require verified active accounts',()=>{
  const firestore=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
  const storage=readFileSync(new URL('../storage.rules',import.meta.url),'utf8');
  assert.match(firestore,/function isAdmin\(\)\s*\{\s*return googleUser\(\) && account\(\)\.role in \['admin', 'dev'\] && account\(\)\.active == true;/);
  assert.match(storage,/function admin\(\)\s*\{\s*return googleUser\(\) && account\(\)\.active == true && account\(\)\.role in \['admin', 'dev'\];/);
  assert.match(firestore,/request\.auth\.token\.email_verified == true/);
  assert.match(storage,/request\.auth\.token\.email_verified == true/);
  assert.match(firestore,/request\.resource\.data\.role == 'employee'/);
  assert.match(storage,/allow get: if \(employeeOwner\(uid\) \|\| admin\(\)\) && linked\(uid,id\);/);
});

test('Engineer workspace is separate from HR, requires active account and employee code',()=>{
 for(const role of ['employee','engineer','admin','dev','unknown']){
  assert.equal(canAccessEngineer({role,active:true,code:'QA'}),role==='engineer'||role==='dev');
  assert.equal(canAccessEngineer({role,active:false,code:'QA'}),false);
  assert.equal(canAccessEngineer({role,active:true}),false);
 }
 assert.equal(canAccessEngineer(null),false);
 const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
 assert.match(rules,/allow update: if isAdmin\(\)\s*&& resource.data.role in \['employee','engineer'\]\s*&& request.resource.data.role in \['employee','engineer'\]/);
 assert.match(rules,/affectedKeys\(\).hasOnly\(\['role'\]\)/);
});
