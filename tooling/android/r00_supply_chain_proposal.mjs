// Deterministic textual transformation of the pinned historical candidate; no YAML execution.
export function propose(ci,mobile){
  const count=(s,r)=>(s.match(r)||[]).length;
  const need=(ok,msg)=>{if(!ok)throw Error(msg)};
  const gate="    if: github.ref == 'refs/heads/integration/r00-consolidation-firewall-20261204'";
  need(count(ci,/^    runs-on: ubuntu-latest$/gm)===6&&count(mobile,/^    runs-on: ubuntu-latest$/gm)===1,"runner inventory changed");
  need(count(ci,/^    if: .* && inputs\.run_emulators == true$/gm)===3,"emulator inventory changed");
  const db="  authority-postgres-lab:\n"+gate+"\n";
  need(ci.includes(db)&&count(ci,/^        image: postgres:16$/gm)===1,"database inventory changed");
  const apt="          command -v psql || (sudo apt-get update -qq && sudo apt-get install -y postgresql-client)";
  need(ci.includes(apt)&&count(ci,/apt-get install/g)===1,"APT inventory changed");
  let c=ci.replace(/^    runs-on: ubuntu-latest$/gm,"    runs-on: ubuntu-24.04")
    .replace(/^    if: (.* && inputs\.run_emulators == true)$/gm,"    # R00 HOLD: emulator action unsigned; previous condition: $1\n    if: ${{ false }}")
    .replace(db,"  authority-postgres-lab:\n    # R00 HOLD: registry digest and runtime review pending.\n    if: ${{ false }}\n")
    .replace(apt,"          command -v psql >/dev/null || { echo 'R00 HOLD: reviewed PostgreSQL client required'; exit 1; }");
  let m=mobile.replace(/^    runs-on: ubuntu-latest$/gm,"    runs-on: ubuntu-24.04");
  return {ci:c,mobile:m};
}
export function validate(ci,mobile,proposal){
  const exp=propose(ci,mobile);
  const refs=s=>Array.from(s.matchAll(/^\s*(?:- )?uses:\s*([^\s]+)$/gm),m=>m[1]);
  const jobs=s=>Array.from(s.matchAll(/^  ([a-z][a-z0-9-]+):$/gm),m=>m[1]);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const c=proposal.ci,m=proposal.mobile;
  return [
    ["exact scoped transform",c===exp.ci&&m===exp.mobile],
    ["no latest runner labels",!/^    runs-on: ubuntu-latest$/m.test(c+m)],
    ["four explicit false gates",(c.match(/^    if: \$\{\{ false \}\}$/gm)||[]).length===4],
    ["database false gate",/  authority-postgres-lab:\n    # [^\n]+\n    if: \$\{\{ false \}\}\n/.test(c)],
    ["no APT fallback",!/apt-get (?:install|update)/.test(c)],
    ["action refs unchanged",same(refs(ci),refs(c))&&same(refs(mobile),refs(m))],
    ["job inventory unchanged",same(jobs(ci),jobs(c))&&same(jobs(mobile),jobs(m))],
    ["manual read-only triggers", [c,m].every(s=>/^on:\n  workflow_dispatch:/m.test(s)&&/^permissions:\n  contents: read\n/m.test(s)&&!/^  (?:push|pull_request|schedule|workflow_call):/m.test(s))],
    ["upload reference count preserved",refs(c).filter(x=>x.startsWith("actions/upload-artifact@")).length===6],
    ["unresolved DB tag only in disabled job",c.includes("        image: postgres:16\n")&&c.indexOf("        image: postgres:16\n")>c.indexOf("  authority-postgres-lab:\n")]
  ].map(([name,passed])=>({name,passed}));
}
