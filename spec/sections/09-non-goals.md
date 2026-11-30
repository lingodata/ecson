---
spec: ecson
section: "9"
title: Non-goals
reviewed: 2026-11-30
---

# 9. Non-goals

- **Binary encoding**: ECSON is text only. For binary efficiency, use formats such as [CBOR](https://www.rfc-editor.org/rfc/rfc8949) or [MessagePack](https://github.com/msgpack/msgpack/blob/master/spec.md).
- **References and cycles**: ECSON does not preserve shared or circular references; serializing a circular value fails (`CIRCULAR_FAIL`).
- **Schema validation**: ECSON validates only the serialized form of each type (`TYPEDEF_VALIDATE`). Validating the shape of documents is left to schema languages applied after deserialization.
- **Streaming**: ECSON does not define incremental serialization or parsing.
- **Functions**: ECSON never serializes functions (`FUNCTION_NOT_SERIALIZED`), because reading them back would mean evaluating code received in the data.
- **Storage format**: ECSON is a serialization for transport. Data stores keep values in their native types; ECSON does not define how they are stored.
