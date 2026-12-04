// R00: historical CI contract; active HOLD and hardened proposal checked separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M194 checkpoint CAS uses account-scoped PostgreSQL lock and atomic receipts without grants',()=>{
 const s=readFileSync('tooling/security-authority-protocol-lab/postgres/005_m194_financial_checkpoint_cas_lab.sql','utf8');
 const tokens=['FOR UPDATE','DENY_IDENTITY_CONFLICT','DENY_STALE_HEAD','DENY_NON_APPEND','UPDATE negresco_m194_checkpoint_lab.heads','INSERT INTO negresco_m194_checkpoint_lab.receipts'];
 let p=-1; for(const token of tokens){const n=s.indexOf(token,p+1);assert.ok(n>p,token);p=n;}
 assert.match(s,/UNIQUE\(account_id,after_generation\)/);
 assert.match(s,/SECURITY INVOKER/);
 assert.match(s,/REVOKE ALL ON FUNCTION/);
 assert.doesNotMatch(s,/SECURITY DEFINER|VERIFIED_LIVE_CURRENT/);
 const w=readFileSync('tooling/android/fixtures/r00-ci-hardening/ci.original.yml.txt','utf8');
 assert.ok(w.includes('tooling/security-authority-protocol-lab/postgres/005_m194_financial_checkpoint_cas_lab.sql')&&w.includes('tooling/security-authority-protocol-lab/tests/m194_financial_checkpoint_cas_smoke.py'));
});
