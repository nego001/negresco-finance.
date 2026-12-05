import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../tooling/android/fixtures/r00-ci-hardening/ci.candidate.yml.txt',import.meta.url),'utf8');
const blocks=s.split(/^      - /m);
const checks=(pattern,expected,required)=>{const rows=blocks.filter(b=>pattern.test(b));assert.equal(rows.length,expected);for(const b of rows)for(const value of required)assert.ok(b.includes(value),value);};
test('R00 modernized Java proposal requires signed Temurin downloads and isolated Maven settings',()=>checks(/uses: actions\/setup-java@/,8,['@b6effb05e454b25005698d916606bdc6ffcbf961',"distribution: temurin","java-version: '17'",'verify-signature: true','settings-path: ${{ runner.temp }}/r00-maven-settings','server-password: R00_UNUSED_MAVEN_PASSWORD','overwrite-settings: false']));
test('R00 Gradle proposal explicitly disables cache, graph submission and scans',()=>checks(/uses: gradle\/actions\/setup-gradle@/,8,['cache-disabled: true','dependency-graph: disabled','build-scan-publish: false','develocity-injection-enabled: false','validate-wrappers: true']));
test('R00 artifact proposal excludes hidden files and refuses overwrite',()=>checks(/uses: actions\/upload-artifact@/,6,['overwrite: false','include-hidden-files: false']));
