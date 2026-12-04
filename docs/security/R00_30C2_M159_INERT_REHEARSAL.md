# R00.30C.2 — M159 inert rehearsal separation

Base: 238186ad365951ec44b3f94bed0aa384f1ceda7d. Production HOLD.

The historical M159 workflow is preserved byte-identically outside Actions (blob 1ed3cea1109efe543a5a9acedba6a624bb2bb45b). M161 assertions are redirected to the archived Android and M159 fixtures; the old cmp assertion remains historical. The executable rehearsal retains its original lab-only branch trigger, read-only permissions, and exact M148 installation/prebuild verification step. It now compares generated inert output against the archived proposal, runs scoped M159/M160/M161 and R00 containment tests, and checks for changes to workflows and historical fixtures. No cp/trap replacement of active workflow files. Three new tests cover archival identity, inert differential M160 checks and the exact retained M148 step.

The former full-suite baseline/candidate TAP differential remains archived and is NOT yet replaced with equivalent coverage; targeted M160 verification is not a substitute. A full fixture-parametrized differential must be implemented after migration of remaining historical consumers. No workflow was dispatched, no test execution or build claimed. No main modification, no app modification, no release, no QA approval. R00 remains open.
