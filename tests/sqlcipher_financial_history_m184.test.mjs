import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M184 history uses bounded keyset cursor and bound parameters without exposing a database handle',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const h=s.split('@Synchronized fun history(')[1].split('@Synchronized override fun close()')[0];
 assert.match(h,/requireOpen\(\)/);
 assert.match(h,/afterId in 0L\.\.1_000_000L && limit in 1\.\.100/);
 assert.match(h,/WHERE id>\? ORDER BY id ASC LIMIT \?/);
 assert.match(h,/WHERE id>\? AND category=\? ORDER BY id ASC LIMIT \?/);
 assert.match(h,/db.rawQuery\(sql,args\)/);
 assert.match(h,/rows\.size > limit/);
 assert.match(h,/page\.last\(\)\.id/);
 assert.doesNotMatch(h,/OFFSET|execSQL|CREATE TABLE/);
 assert.match(s,/WHERE id=\?/);
});
