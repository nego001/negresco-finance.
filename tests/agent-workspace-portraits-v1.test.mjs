import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {getWorkspacePortrait,workspacePortraitUrl} from '../tooling/ai/workspace-portraits.mjs';
import {listAgentCatalog} from '../packages/contracts/src/agent-catalog-v1.mjs';
import {createIntelligenceWorkspace} from '../tooling/ai/workspace-server.mjs';
test('workspace portraits cover all visible fictional specialists with unique local artwork',()=>{
 const agents=listAgentCatalog().visibleAgents,images=agents.map(a=>getWorkspacePortrait(a.id));
 assert.equal(agents.length,17);assert.equal(new Set(images).size,17);
 assert.ok(images.every(s=>s.startsWith('<svg ')&&!/<script|<image|href=|foreignObject/i.test(s)));
 for(const id of ['operations','../finance','unknown','__proto__'])assert.equal(workspacePortraitUrl(id),null);
});
test('workspace portraits are served locally with catalog names and image CSP',async t=>{
 const s=createIntelligenceWorkspace({model:'fixture:1b',port:11434,timeoutMs:2000,maxTokens:512});
 s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();return new Promise(r=>s.close(r));});
 const url='http://127.0.0.1:'+s.address().port,cat=await(await fetch(url+'/api/catalog')).json();
 for(const a of cat.agents){assert.equal(a.portraitKind,'FICTIONAL_ILLUSTRATION');assert.equal(a.portraitUrl,workspacePortraitUrl(a.id));const r=await fetch(url+a.portraitUrl);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/image\/svg\+xml/);assert.equal(await r.text(),getWorkspacePortrait(a.id));}
 assert.equal((await fetch(url+'/portraits/unknown.svg')).status,404);
 const r=await fetch(url);assert.match(r.headers.get('content-security-policy'),/img-src 'self' blob:/);
});
test('workspace portrait UI declares local photo selection and names in message rows',async()=>{
 const html=await readFile(new URL('../tooling/ai/workspace.html',import.meta.url),'utf8'),js=await readFile(new URL('../tooling/ai/workspace-client.mjs',import.meta.url),'utf8');
 assert.match(html,/id="profile-photo" type="file"/);assert.match(html,/id="chat-role"/);
 assert.match(js,/URL\.createObjectURL\(file\)/);assert.match(js,/URL\.revokeObjectURL/);
 assert.match(js,/names\(v\.agentId\),'message-name'/);assert.match(js,/b\.append\(avatar\(a\.id\),label\)/);
});
