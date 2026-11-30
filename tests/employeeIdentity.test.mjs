import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEmployeeIdentity } from '../src/domain/employeeIdentity.ts';
const list = [{id:'1',code:'EMP001',googleEmail:'one@gmail.com'}, {id:'2',code:'EMP002',googleEmail:'two@gmail.com'}];
test('normalizes email and trims code', () => {
  assert.deepEqual(validateEmployeeIdentity(' EMP003 ', ' THREE@GMAIL.COM ', list), {ok:true,code:'EMP003',email:'three@gmail.com'});
});
test('rejects invalid email, duplicate code and duplicate account', () => {
  assert.equal(validateEmployeeIdentity('EMP003','bad',list).ok,false);
  assert.equal(validateEmployeeIdentity('emp001','new@gmail.com',list).ok,false);
  assert.equal(validateEmployeeIdentity('EMP003',' ONE@gmail.com ',list).ok,false);
});
test('editing allows own identity but not another employee identity', () => {
  assert.equal(validateEmployeeIdentity('EMP001','one@gmail.com',list,'1').ok,true);
  assert.equal(validateEmployeeIdentity('EMP001','two@gmail.com',list,'1').ok,false);
});
