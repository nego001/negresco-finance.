package com.negresco.finance.security

/**
 * Pure disposable policy model. Inputs are unverified observations, not
 * permission to execute filesystem or Keystore operations. No I/O or grants.
 * An external coordinator would need a durable exclusive lock and authenticated
 * generation-bound metadata before any proposed step could be performed.
 */
internal object SecureStorageProvisioningM210 {
  enum class Intent { INSPECT, EXPLICIT_ENROLL, RESUME_PENDING, OPEN_EXISTING, RECOVER_KEY }
  enum class Marker { ABSENT, PENDING, READY, INVALID }
  enum class Key { ABSENT, PRESENT, INVALIDATED, UNKNOWN }
  enum class Artifact { ABSENT, PRESENT, INVALID }
  data class Observation(
    val marker: Marker, val key: Key, val envelope: Artifact, val database: Artifact,
    val sidecarsPresent:Boolean=false
  )
  enum class Decision {
    HOLD_UNSAFE_OR_UNKNOWN, HOLD_ORPHANED_ARTIFACT, HOLD_KEY_LOSS,
    HOLD_INCONSISTENT, HOLD_EMPTY, HOLD_PENDING, HOLD_EXISTING,
    PLAN_WRITE_PENDING_MARKER, PLAN_CREATE_KEY, PLAN_CREATE_ENVELOPE,
    PLAN_CREATE_DATABASE, PLAN_VERIFY_AND_FINALIZE, PLAN_VERIFY_EXISTING
  }

  fun evaluate(intent:Intent, o:Observation):Decision {
    if(o.marker==Marker.INVALID || o.key==Key.UNKNOWN ||
      o.envelope==Artifact.INVALID || o.database==Artifact.INVALID)
      return Decision.HOLD_UNSAFE_OR_UNKNOWN
    if(o.key==Key.INVALIDATED) return Decision.HOLD_KEY_LOSS
    // A sidecar alone is not a new, clean database.
    if(o.sidecarsPresent && o.database!=Artifact.PRESENT)
      return Decision.HOLD_ORPHANED_ARTIFACT
    if(o.marker==Marker.ABSENT) {
      if(o.key!=Key.ABSENT || o.envelope!=Artifact.ABSENT ||
        o.database!=Artifact.ABSENT || o.sidecarsPresent)
        return Decision.HOLD_ORPHANED_ARTIFACT
      return if(intent==Intent.EXPLICIT_ENROLL) Decision.PLAN_WRITE_PENDING_MARKER
        else Decision.HOLD_EMPTY
    }
    if(o.key==Key.ABSENT && (o.envelope==Artifact.PRESENT ||
        o.database==Artifact.PRESENT || o.marker==Marker.READY))
      return Decision.HOLD_KEY_LOSS
    if(o.database==Artifact.PRESENT && o.envelope!=Artifact.PRESENT)
      return Decision.HOLD_INCONSISTENT
    if(o.marker==Marker.READY) {
      if(o.key!=Key.PRESENT || o.envelope!=Artifact.PRESENT ||
        o.database!=Artifact.PRESENT) return Decision.HOLD_INCONSISTENT
      return if(intent==Intent.OPEN_EXISTING) Decision.PLAN_VERIFY_EXISTING
        else Decision.HOLD_EXISTING
    }
    // Pending marker is never permission to silently resume during a read.
    if(intent!=Intent.RESUME_PENDING) return Decision.HOLD_PENDING
    return when {
      o.key==Key.ABSENT -> Decision.PLAN_CREATE_KEY
      o.envelope==Artifact.ABSENT -> Decision.PLAN_CREATE_ENVELOPE
      o.database==Artifact.ABSENT -> Decision.PLAN_CREATE_DATABASE
      else -> Decision.PLAN_VERIFY_AND_FINALIZE
    }
  }
}
