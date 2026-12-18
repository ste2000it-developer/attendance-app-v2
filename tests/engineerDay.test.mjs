import test from 'node:test';import assert from 'node:assert/strict';import {dayCounts,personStatus} from '../src/domain/engineerDay.ts';
test('daily totals count distinct jobs, not global job status or inactive team members',()=>{
 const base={code:'QA',name:'QA',nickname:'',leave:null,jobs:[]};
 const data={people:[{...base,id:'1'},{...base,id:'2',jobs:[{jobId:'a',title:'job'}]},{...base,id:'3',leave:'morning',jobs:[{jobId:'a',title:'job'}]}],teams:[{jobId:'a',employeeId:'2',name:'QA',code:'QA',available:true},{jobId:'a',employeeId:'3',name:'QA',code:'QA',available:true},{jobId:'b',employeeId:'4',name:'QA',code:'QA',available:false}]};
 assert.deepEqual(dayCounts(data,['a','b','c','a']),{jobs:3,staffed:1,waiting:2,free:1,busy:1,leave:1});
 assert.equal(personStatus(data.people[2]),'leave');
});
