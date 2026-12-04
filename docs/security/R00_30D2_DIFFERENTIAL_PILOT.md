# R00.30D.2 — Fixture-parametrized differential pilot

Base ee3fc8d52175a3c88ee66ffd16a5251a5710a2fa. Five test files, 6 read references parametrized. The selector accepts only baseline/candidate, pins both Git blobs and verifies proposal equality. Active firewall checks remain independent. Runner uses explicit test list, TAP parser M140 and comparator M142, checks protected bytes before/after and fails on invalid or failed evidence. No active YAML replacement. Two new selector/inventory tests authored.

Pilot only; no execution or CI dispatch. Other historical consumers still use fixed candidate, so full differential coverage remains pending. No approval, no QA or publication, no change to main. Production HOLD.
