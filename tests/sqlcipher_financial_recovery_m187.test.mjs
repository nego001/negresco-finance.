import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M187 recovery observes one bounded keyed query without retrying writes',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const a=s.split('@Synchronized fun observeAttempt(')[1].split('/** ID order')[0];
 assert.match(a,/requireOpen\(\)/);
 assert.match(a,/require\(entries.size in 1\.\.100\)/);
 assert.match(a,/require\(expected.size == owned.size\)/);
 assert.match(a,/List\(owned.size\) \{ "\?" \}/);
 assert.equal([...a.matchAll(/db\.rawQuery\(/g)].length,1);
 assert.match(a,/WHERE id IN \(\$placeholders\)",args/);
 assert.match(a,/if \(actual == wanted\) matched\+\+ else conflicting\+\+/);
 for(const state of ['ALL_ABSENT','ALL_MATCH','PARTIAL_MATCH','CONFLICT']) assert.ok(a.includes('RecoveryState.'+state));
 assert.doesNotMatch(a,/execSQL|appendBatch\(|beginTransaction|setTransactionSuccessful|delete\(/);
});
