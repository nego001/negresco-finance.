package com.negresco.finance.security

import android.content.Intent
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** DEBUG only: launch a non-exported screen; no keys, money or authority. */
class NegrescoFinancePreviewModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NegrescoFinancePreview")
    AsyncFunction("openPreview") Coroutine { ->
      withContext(Dispatchers.Main.immediate) {
        val activity = appContext.currentActivity
        if (activity == null || activity.isFinishing || activity.isDestroyed ||
            !activity.hasWindowFocus() || activity !is LifecycleOwner ||
            !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) ||
            activity is SyntheticBiometricSqlcipherManualQaActivity) {
          false
        } else {
          try {
            activity.startActivity(Intent(activity, SyntheticBiometricSqlcipherManualQaActivity::class.java)
              .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP))
            true
          } catch (_: Exception) { false }
        }
      }
    }
  }
}
