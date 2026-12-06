// Pure runtime metadata assertions; not dependency byte verification.
export function validate(files,policy,trackedPaths){
 const out=[],check=(name,passed)=>out.push({name,passed:passed===true});
 for(const [k,sha] of Object.entries(policy.sourcePins))check("source pin: "+k,files[k]?.sha===sha&&typeof files[k]?.content==="string");
 const get=k=>files[k].content,ci=get("ci"),mobile=get("mobile"),all=ci+"\n"+mobile;
 const count=(s,r)=>(s.match(r)||[]).length;
 const lock=JSON.parse(get("lock")),manifest=JSON.parse(get("manifest"));
 const rows=Object.entries(lock.packages).filter(([k])=>k!=="");
 check("lockfile v3",lock.lockfileVersion===3);
 check("exact npm entry count",rows.length===policy.expectedLockEntries);
 check("npm registry URLs",rows.every(([,v])=>typeof v.resolved==="string"&&/^https:\/\/registry\.npmjs\.org\/[^?#\s]+$/.test(v.resolved)));
 check("npm SHA-512 integrity syntax",rows.every(([,v])=>typeof v.integrity==="string"&&/^sha512-[A-Za-z0-9+/]{86}==$/.test(v.integrity)));
 const stable=x=>JSON.stringify(Object.entries(x||{}).sort(([a],[b])=>a.localeCompare(b)));
 check("root manifest dependencies match lock",stable(manifest.dependencies)===stable(lock.packages[""].dependencies)&&stable(manifest.devDependencies)===stable(lock.packages[""].devDependencies));
 check("locked npm install without lifecycle scripts",get("installer").includes("'npm',['ci','--ignore-scripts','--no-audit','--no-fund','--registry=https://registry.npmjs.org/']"));
 check("Node major inventory",count(all,/^\s*node-version: '22'$/gm)===policy.expectedNodeSetups);
 check("Java major inventory",count(ci,/^\s*java-version: '17'$/gm)===policy.expectedJavaSetups);
 check("Java signature option inventory",count(ci,/^\s*verify-signature: true$/gm)===policy.expectedJavaSetups);
 check("Gradle setup inventory",count(ci,/uses: gradle\/actions\/setup-gradle@/g)===policy.expectedGradleSetups);
 const versions=[...ci.matchAll(/^\s*gradle-version: '([^']+)'$/gm)].map(m=>m[1]);
 check("six explicit Gradle versions",versions.length===6&&versions.every(v=>Object.hasOwn(policy.gradleBinarySha256,v)));
 check("Gradle expected SHA-256 syntax",Object.keys(policy.gradleBinarySha256).length===2&&Object.values(policy.gradleBinarySha256).every(v=>/^[a-f0-9]{64}$/.test(v)));
 check("Kotlin and AGP declared versions",get("spike").includes('kotlin("jvm") version "2.0.21"')&&get("native").includes('id("com.android.library") version "8.8.2"')&&get("sqlcipher").includes('id("com.android.library") version "8.10.1"')&&get("sqlcipher").includes('kotlin("android") version "2.2.10"'));
 check("Android API inventory",get("native").includes("compileSdk = 35")&&get("sqlcipher").includes("compileSdk = 36")&&count(ci,/^\s*api-level: 35$/gm)===3);
 check("SQLCipher declaration",get("sqlcipher").includes('implementation("net.zetetic:sqlcipher-android:4.19.1")')&&get("expo").includes("debugImplementation 'net.zetetic:sqlcipher-android:4.19.1'"));
 check("four blocked jobs",count(ci,/^    if: \$\{\{ false \}\}$/gm)===4);
 check("PostgreSQL still blocked",/  authority-postgres-lab:\n    #[^\n]+\n    if: \$\{\{ false \}\}\n/.test(ci));
 check("no automatic APT fallback",!/apt-get (?:install|update)/.test(ci));
 const tracked=trackedPaths.filter(p=>/(^|\/)(gradle-wrapper\.properties|gradle-wrapper\.jar|verification-metadata\.xml|gradle\.lockfile)$/.test(p));
 return {checks:out,observations:{npmEntries:rows.length,nodeEngineReactNative:lock.packages["node_modules/react-native"]?.engines?.node,explicitGradleVersions:versions,generatedWrapperUsed:/\.\/gradlew/.test(ci),trackedGradleIntegrityFiles:tracked,androidSdkAutomaticDownloads:count(ci,/cmdline-tools\/latest\/bin\/sdkmanager/g),postgresDigestVerified:false,gradleArchivesVerified:false,releaseAuthorization:false},passed:out.every(x=>x.passed),decision:"HOLD"};
}
