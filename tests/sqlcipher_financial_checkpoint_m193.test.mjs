import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M193 checkpoint hashes audited rows and receipts in the same bounded native transaction',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const start=s.indexOf('private fun auditSnapshot(requireFullCoverage:Boolean=false)');
 const end=s.indexOf('private fun insertRows',start);
 assert.ok(start>=0 && end>start,'audited transaction body');
 const a=s.slice(start,end);
 const tokens=['db.beginTransaction()','getInstance("SHA-256")','digest.update(encoded)','digest.update(id.toByteArray','digest.update(blob)','putLong(receipt.count)','digest.digest()','db.setTransactionSuccessful()','db.endTransaction()'];
 let p=-1;for(const token of tokens){const next=a.indexOf(token,p+1);assert.ok(next>p,token);p=next;}
 const c=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialCheckpointLab.kt','utf8');
 for(const token of ['MATCH_FIXTURE_ONLY','DENY_OLDER','DENY_DIVERGENT','HOLD_UNCHECKPOINTED_NEWER','HOLD_NO_INDEPENDENT_CHECKPOINT']) assert.ok(c.includes(token));
 assert.doesNotMatch(c,/VERIFIED_LIVE_CURRENT|unlock\(|execSQL|writeBytes/);
});
