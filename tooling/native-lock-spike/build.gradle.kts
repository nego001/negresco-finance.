plugins {
  kotlin("jvm") version "2.0.21"
}

repositories {
  google()
  mavenCentral()
}

dependencies {
  // Portable (Android-free) DataStore contract. Not linked into apps/mobile.
  implementation("androidx.datastore:datastore-preferences-core:1.2.1")
  implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.9.0")
  // JVM/CI-only PostgreSQL driver for SEC-05E transaction rehearsal.
  // Never packaged into apps/mobile or an Android APK.
  testImplementation("org.postgresql:postgresql:42.7.4")
}

tasks.register<JavaExec>("policyCheck") {
  group = "verification"
  description = "Run offline Kotlin lock policy scenarios (not Android QA)"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.NativeLockCoordinatorTestKt")
}

tasks.named("check") {
  dependsOn("policyCheck")
}

tasks.register<JavaExec>("pgBoundProofCheck") {
  group = "verification"
  description = "Disposable PostgreSQL+Ed25519 proof-only ACID lab, NOT a backend"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.SyntheticJdbcBoundProofRehearsalTestKt")
}

tasks.register<JavaExec>("pgRekeyCasCheck") {
  group = "verification"
  description = "Disposable SEC-05K PostgreSQL CAS persistence and fresh JVM idempotency lab, NOT an authority service"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.SyntheticJdbcRekeyCasPersistenceLabTestKt")
}

 // M175: compile the actual app-native deny-only source into the isolated JVM
 // test compilation, not a duplicate or a production dependency.
tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileTestKotlin") {
  source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeFinancialOperationPreflight.kt"))
}

tasks.register<JavaExec>("financialPreflightCheckM175") {
  group = "verification"
  description = "Run actual native financial preflight truth table on JVM (no app APK)"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.FinancialPreflightM175TestKt")
}

tasks.named("policyCheck") {
  dependsOn("financialPreflightCheckM175")
}

 // M176: actual native-only lifecycle and denial fences in the isolated JVM.
tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileTestKotlin") {
  source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeLockLifecycleFence.kt"))
  source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeSyntheticOperationAttemptFence.kt"))
  source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeSyntheticCallbackDenialFence.kt"))
}

tasks.register<JavaExec>("financialDenialFenceCheckM176") {
  group = "verification"
  description = "Execute native denial fences against synthetic lifecycle, replay and concurrent attempts"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.FinancialDenialFenceM176TestKt")
}
tasks.named("policyCheck") {
  dependsOn("financialDenialFenceCheckM176")
}

 // M179: actual isolated SQLCipher lab gate, no Android runtime dependency.
tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileTestKotlin") {
  source(rootProject.file("../../tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/BiometricOperationGate.kt"))
}
tasks.register<JavaExec>("biometricOperationGateCheckM179") {
  group = "verification"
  description = "Verify one-use Cipher identity gate in isolated JVM; no biometric or key proof"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.sqlcipher.lab.BiometricOperationGateM179TestKt")
}
tasks.named("policyCheck") {
  dependsOn("biometricOperationGateCheckM179")
}

 // M181: compile actual framing shared by the isolated Android lab.
tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileTestKotlin") {
  source(rootProject.file("../../tooling/sqlcipher-android-lab/src/main/kotlin/com/negresco/finance/sqlcipher/lab/BiometricEnvelopeFrameLab.kt"))
}
tasks.register<JavaExec>("biometricEnvelopeFrameCheckM181") {
  group = "verification"
  description = "Verify actual disposable biometric envelope format using JVM AES-GCM"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.sqlcipher.lab.BiometricEnvelopeFrameM181TestKt")
}
tasks.named("policyCheck") {
  dependsOn("biometricEnvelopeFrameCheckM181")
}

tasks.register<JavaExec>("financialAuthorityChallengeCheckM195") {
  group = "verification"
  description = "Disposable Ed25519 financial checkpoint challenge, no live authority"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.SyntheticFinancialAuthorityChallengeM195TestKt")
}
tasks.named("policyCheck") {
  dependsOn("financialAuthorityChallengeCheckM195")
}

tasks.register<JavaExec>("pgFinancialAuthorityCheckM196") {
  group = "verification"
  description = "Disposable PostgreSQL checkpoint to Ed25519 challenge integration"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.SyntheticJdbcFinancialAuthorityM196TestKt")
}

tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileTestKotlin") {
  source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeFinancialBridgeCapabilities.kt"))
}
tasks.register<JavaExec>("financialBridgeCapabilitiesCheckM198") {
  group = "verification"
  description = "Verify actual app-native diagnostic-only operation contract"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.FinancialBridgeCapabilitiesM198TestKt")
}
tasks.named("policyCheck") {
  dependsOn("financialBridgeCapabilitiesCheckM198")
}

tasks.named<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>("compileTestKotlin") {
  source(rootProject.file("../../apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeFinancialExecutor.kt"))
}
tasks.register<JavaExec>("nativeFinancialExecutorCheckM199") {
  group = "verification"
  description = "Verify actual app-native typed deny-only executor"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.NativeFinancialExecutorM199TestKt")
}
tasks.named("policyCheck") {
  dependsOn("nativeFinancialExecutorCheckM199")
}

tasks.register<JavaExec>("syntheticFinancialEngineCheckM200") {
  group = "verification"
  description = "Verify JVM-only in-memory financial ledger and receipt recovery"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.SyntheticFinancialEngineM200TestKt")
}
tasks.named("policyCheck") {
  dependsOn("syntheticFinancialEngineCheckM200")
}

tasks.register<JavaExec>("persistentFinancialEngineCheckM201") {
  group = "verification"
  description = "Verify test-only persistent journal across real JVM process interruptions"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.PersistentFinancialEngineM201TestKt")
}
tasks.named("policyCheck") {
  dependsOn("persistentFinancialEngineCheckM201")
}

tasks.register<JavaExec>("pgTransactionalFinancialAdapterCheckM202") {
  group = "verification"
  description = "Run isolated PostgreSQL transaction and receipt recovery checks"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.TransactionalFinancialAdapterM202TestKt")
}
tasks.named("pgFinancialAuthorityCheckM196") {
  dependsOn("pgTransactionalFinancialAdapterCheckM202")
}

tasks.register<JavaExec>("nativeFinancialAuthorizationCheckM206") {
  group = "verification"
  description = "Verify operation-bound deny-only authorization rehearsal"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.NativeFinancialAuthorizationM206TestKt")
}
tasks.named("policyCheck") {
  dependsOn("nativeFinancialAuthorizationCheckM206")
}

tasks.register<JavaExec>("secureStorageProvisioningCheckM210") {
  group = "verification"
  description = "Exhaustive non-destructive provisioning policy model"
  dependsOn(tasks.named("testClasses"))
  classpath = sourceSets["test"].runtimeClasspath
  mainClass.set("com.negresco.finance.security.SecureStorageProvisioningM210TestKt")
}
tasks.named("policyCheck") {
  dependsOn("secureStorageProvisioningCheckM210")
}
