---
spec: ecson
section: "11"
title: Changes
---

# 11. Changes

This section is informative. It lists, by rule code, what each version changed from the previous one. Rules added in a version carry `since` with that version.

## 11.1 Version 0.3.0

Changes from 0.2.0, the version published on 2026-11-30. Processing limits for untrusted input (section 5.2).

**Added**

- `BIGINT_LIMIT`: an implementation may limit the number of digits of a `$bigint` it serializes or deserializes, and fails past the limit.
- `SYMBOL_REGISTRY_LIMIT`: an implementation may limit the length of each registry key of a registered symbol it deserializes and the number of distinct registry keys in one deserialization, zero included, and fails past either limit without adding the key to the global symbol registry.

**Clarified, no change in behavior**

- Notes under `TYPE_BIGINT` and `TYPE_SYMBOL_REGISTERED` point to the new limits.
