import test from 'node:test';
import assert from 'node:assert/strict';
import { sortEmployeesByCode, validateEmployeeIdentity } from '../src/domain/employeeIdentity.ts';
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

test('lists employees in natural code order without mutating source data', () => {
  const employees = [
    {id:'a',code:'EMP10'}, {id:'b',code:'EMP2'}, {id:'c',code:''},
    {id:'d',code:'EMP001'}, {id:'e',code:'EMP3'}, {id:'f',code:' '},
  ];
  assert.deepEqual(sortEmployeesByCode(employees).map(e=>e.id), ['d','b','e','a','c','f']);
  assert.deepEqual(employees.map(e=>e.id), ['a','b','c','d','e','f']);
  assert.deepEqual(sortEmployeesByCode([{id:'2',code:'10'},{id:'1',code:'002'},{id:'3',code:'001'}]).map(e=>e.code), ['001','002','10']);
});
