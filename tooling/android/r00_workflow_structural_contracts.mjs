// R00.34B: pinned textual checks, not YAML or GitHub runtime validation.
export const REFERENCE = "f8869862d38108a5e8981ab3e460d42ebe2e70a5";
export const PINS = Object.freeze({
  ".github/workflows/android-apk.yml": "37762f746fa1615b859e342259a31c67f9b9895a",
  ".github/workflows/ci.yml": "4b5f7799d2e741886a6537a30d619004deee611a",
  ".github/workflows/forge-141-android-candidate.yml": "5c83d4ec317dc7d47ec39542595b5e2602282655",
  ".github/workflows/forge-141-minimum-android-permissions.yml": "e3d34086d1836c388516c23de0fac79154168f9b",
  ".github/workflows/forge-142-android-minimum-permissions.yml": "52f3444b599a141e4d6250eff54f343b4ba75829",
  ".github/workflows/image-size-major-lab.yml": "e1643cd8127e06a29840739a9014646e390a4de1",
  ".github/workflows/mobile-check.yml": "58b882e494a78f1124989d399dea1dbc8fa46e9f",
  ".github/workflows/ota-preview.yml": "b2aa3564dc8d6cb70b129db129c2bd091546977c",
  ".github/workflows/postcss-advisory-lab.yml": "b204fd86abb543614e366d42754eb238b3df54af",
  "tooling/android/fixtures/r00-ci-hardening/ci.candidate.yml.txt": "def2cf999bae2bc2c055de292fac08a5a4e6dc23",
  "tooling/android/fixtures/r00-ci-hardening/ci.original.yml.txt": "a8bff6b004971fa9096872219a418ea58456c621",
  "tooling/android/fixtures/r00-ci-hardening/mobile-check.candidate.yml.txt": "4088780b6d208a1b849f2a9dd6a5cc4b7312ea41",
  "tooling/android/fixtures/r00-ci-hardening/mobile-check.original.yml.txt": "63cc6894c1a838378d1ce660b28ca43476f39247",
  "docs/security/r00_31d1_external_action_pins.json": "55586323d4438350e51baad7b34a29d5b4dbb2a4"
});
export function validate(files,pins){
  const results=[];
  const check=(name,condition)=>results.push({name,passed:condition===true});
  const read=path=>files[path]?.content;
  for(const [path,pin] of Object.entries(pins))check("pinned: "+path,typeof read(path)==="string"&&files[path].sha===pin);
  const active=Object.keys(pins).filter(p=>p.startsWith(".github/workflows/"));
  for(const path of active){
    const s=read(path);
    check("deny-only: "+path,typeof s==="string"&&/^on:\n  workflow_dispatch:\n/m.test(s)&&/^permissions:\n  contents: read\n/m.test(s)&&
      (s.match(/^  [a-z][a-z0-9-]+:\n    runs-on:/gm)||[]).length===1&&
      (s.match(/^      - name:/gm)||[]).length===1&&
      (s.match(/^        run: \|$/gm)||[]).length===1&&
      /^          echo "::error::[^\n"]+"\n          exit 1\n$/.test(s.slice(s.indexOf("          echo ")))&&
      !/^\s*(?:uses|push|pull_request|schedule|workflow_call|continue-on-error):|secrets\.|contents: write/m.test(s));
  }
  const prefix="tooling/android/fixtures/r00-ci-hardening/";
  const record=JSON.parse(read("docs/security/r00_31d1_external_action_pins.json"));
  const expected={"actions/checkout":"11d5960a326750d5838078e36cf38b85af677262","actions/setup-node":"49933ea5288caeca8642d1e84afbd3f7d6820020","actions/setup-java":"b6effb05e454b25005698d916606bdc6ffcbf961","gradle/actions/setup-gradle":"ed408507eac070d1f99cc633dbcf757c94c7933a","actions/upload-artifact":"ea165f8d65b6e75b540449e92b4886f43607fa02","reactivecircus/android-emulator-runner":"a421e43855164a8197daf9d8d40fe71c6996bb0d"};
  check("action review remains HOLD",record.status==="HOLD"&&record.actions.length===6&&new Set(record.actions.map(x=>x.name)).size===6&&record.actions.every(x=>x.reviewStatus==="PENDING"&&expected[x.name]===x.sha));
  check("emulator signature remains unverified",record.actions.find(x=>x.name==="reactivecircus/android-emulator-runner")?.githubCommitSignatureVerified===false);
  const jobs=s=>[...s.split("jobs:\n")[1].matchAll(/^  ([a-z][a-z0-9-]+):$/gm)].map(m=>m[1]);
  const count=(s,r)=>(s.match(r)||[]).length;
  for(const name of ["ci","mobile-check"]){
    const s=read(prefix+name+".candidate.yml.txt"),old=read(prefix+name+".original.yml.txt"),n=name==="ci"?9:1;
    check(name+": unchanged job inventory",JSON.stringify(jobs(s))===JSON.stringify(jobs(old))&&jobs(s).length===n);
    check(name+": manual and read-only",/^on:\n  workflow_dispatch:/m.test(s)&&/^permissions:\n  contents: read\n/m.test(s)&&!/^\s*(?:push|pull_request|schedule|workflow_call):|^\s*[a-z-]+: write\s*$|secrets\./m.test(s));
    check(name+": branch restriction",count(s,/^    if: github\.ref == 'refs\/heads\/integration\/r00-consolidation-firewall-20261204'(?: && inputs\.run_emulators == true)?$/gm)===n);
    check(name+": checkout credential isolation",count(s,/persist-credentials: false/g)===n&&count(s,/uses: actions\/checkout@/g)===n);
    check(name+": tracked lockfile gates",count(s,/Require tracked mobile lockfile \(fail closed\)/g)===(name==="ci"?2:1)&&!/mobile_lock|npm install --no-audit|npx expo prebuild/.test(s));
    check(name+": emulator explicit opt-in",count(s,/inputs\.run_emulators == true/g)===(name==="ci"?3:0)&&(name!=="ci"||/default: false/.test(s)));
    const refs=[...s.matchAll(/^\s*(?:- )?uses:\s*([^\s@]+)@([^\s]+)\s*$/gm)];
    check(name+": exact immutable action references",refs.length===(name==="ci"?37:2)&&refs.length===record.replacements[name].total&&refs.every(m=>/^[a-f0-9]{40}$/.test(m[2])&&expected[m[1]]===m[2]));
  }
  const ci=read(prefix+"ci.candidate.yml.txt"),blocks=ci.split(/^      - /m);
  const group=(pattern,n,required)=>{const list=blocks.filter(b=>pattern.test(b));return list.length===n&&list.every(b=>required.every(v=>b.includes(v)))};
  check("eight Java setup blocks",group(/uses: actions\/setup-java@/,8,["distribution: temurin","java-version: '17'","verify-signature: true","settings-path: ${{ runner.temp }}/r00-maven-settings","server-password: R00_UNUSED_MAVEN_PASSWORD","overwrite-settings: false"]));
  check("eight Gradle setup blocks",group(/uses: gradle\/actions\/setup-gradle@/,8,["cache-disabled: true","dependency-graph: disabled","build-scan-publish: false","develocity-injection-enabled: false","validate-wrappers: true"]));
  check("six upload blocks",group(/uses: actions\/upload-artifact@/,6,["overwrite: false","include-hidden-files: false","if-no-files-found: error"]));
  const routes=[["negresco-npm-lock-m221","r00_npm_lock","success()"],["negresco-source-inputs-m219","r00_source_inputs","success()"],["negresco-native-dependencies-m220","r00_native_graph","success()"],["expo-native-synthetic-test-reports","r00_expo_reports","always() && !cancelled()"],["native-lock-emulator-test-reports","r00_native_lock_reports","failure() && !cancelled()"],["sqlcipher-emulator-test-reports","r00_sqlcipher_reports","always() && !cancelled()"]];
  for(const [name,id,status] of routes){
    const i=blocks.findIndex(b=>b.includes("id: "+id+"\n")),guard=blocks[i]||"",upload=blocks[i+1]||"";
    check("adjacent guarded upload: "+name,i>=0&&guard.includes("run: python3 tooling/android/r00_artifact_guard.py "+name+"\n")&&guard.includes("if: "+status+"\n")&&upload.includes("if: "+status+" && steps."+id+".outcome == 'success'\n")&&upload.includes("uses: actions/upload-artifact@"+expected["actions/upload-artifact"])&&upload.includes("name: "+name+"\n")&&upload.includes("path: ${{ runner.temp }}/r00-artifacts/"+name+"/\n"));
  }
  return {scope:"R00_WORKFLOW_TEXTUAL_CONTRACTS_ONLY",results,passed:results.every(r=>r.passed),total:results.length,failed:results.filter(r=>!r.passed).length,observations:{mutablePostgresImage:/^\s*image: postgres:16$/m.test(ci),mutableRunnerLabels:/runs-on: ubuntu-latest/.test(ci),actionReviewPending:true},releaseAuthorization:false,decision:"HOLD"};
}
