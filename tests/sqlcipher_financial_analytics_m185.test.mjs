import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('M185 category analytics groups one keyed read, preserves cents and exact expense share',()=>{
 const s=readFileSync('tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/SyntheticFinancialLedger.kt','utf8');
 const a=s.split('@Synchronized fun analytics()')[1].split('@Synchronized override fun close()')[0];
 assert.match(a,/requireOpen\(\)/);
 assert.equal([...a.matchAll(/db\.rawQuery\(/g)].length,1);
 assert.match(a,/GROUP BY category/);
 assert.match(a,/food \* 10_000L/);
 assert.match(a,/10_000 - foodShare/);
 assert.match(a,/expense == 0L -> null/);
 assert.match(a,/food >= transport -> Category.FOOD/);
 assert.doesNotMatch(a,/Double|Float|execSQL|CREATE TABLE/);
});
