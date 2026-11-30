plugins {
  id("com.android.library") version "8.10.1"
  kotlin("android") version "2.2.10"
}

android {
  namespace = "com.negresco.finance.sqlcipher.lab"
  compileSdk = 36
  defaultConfig {
    minSdk = 26
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    // Off by default: real-sensor QA requires explicit foreground user approval.
    testInstrumentationRunnerArguments["negrescoBiometricManual"] =
      (project.findProperty("negrescoBiometricManual")?.toString() ?: "false")
    // Separate explicit operator opt-in; unattended CI never enables it.
    testInstrumentationRunnerArguments["negrescoIntegratedPhysicalQa"] =
      (project.findProperty("negrescoIntegratedPhysicalQa")?.toString() ?: "false")
    // Off by default: two-stage enrollment changes are emulator-only and manual.
    testInstrumentationRunnerArguments["negrescoEnrollmentPhase"] =
      (project.findProperty("negrescoEnrollmentPhase")?.toString() ?: "none")
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  sourceSets.getByName("main").java.srcDir("../native-lock-spike/src/main/kotlin")
}

dependencies {
  // Official Zetetic replacement for deprecated android-database-sqlcipher.
  // Exact versions are pinned for isolated laboratory reproducibility.
  implementation("net.zetetic:sqlcipher-android:4.19.1")
  implementation("androidx.sqlite:sqlite:2.7.0")
  implementation("androidx.biometric:biometric:1.1.0")
  implementation("androidx.fragment:fragment-ktx:1.8.6")
  implementation("androidx.datastore:datastore-preferences:1.2.1")
  implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
  // Independent Ed25519 signer/verifier fixture, instrumentation APK only.
  androidTestImplementation("org.bouncycastle:bcprov-jdk18on:1.87")
  androidTestImplementation("junit:junit:4.13.2")
  androidTestImplementation("androidx.test:runner:1.6.2")
  androidTestImplementation("androidx.test:core:1.6.1")
  androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
