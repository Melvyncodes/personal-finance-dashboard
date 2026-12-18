import assert from 'node:assert/strict';
const base='http://127.0.0.1:'+Number(process.env.PORT||4384);
async function page(path){const r=await fetch(base+path);assert.equal(r.status,200);return await r.text();}
const december=await page('/');
assert.match(december,/Fictional fixture mode/);assert.match(december,/\$2,100\.00/);assert.match(december,/\$989\.45/);assert.match(december,/Spending clusters/);assert.doesNotMatch(december,/Pending card purchase/);
const november=await page('/?month=2026-11');
assert.match(november,/\$43\.20/);assert.match(november,/Autumn groceries/);assert.doesNotMatch(november,/Flat rent/);
console.log('HTTP smoke: rendered December and November fixture totals, pending filter, and spending clusters.');
