/**
 * Reserved for the official ECSON type set packages (`@ecson/bson`,
 * `@ecson/references`, `@ecson/error`). Not part of the public API: applications must use
 * namespaced tags through `defineType` (spec section 6).
 *
 * @internal
 * @packageDocumentation
 */
export { defineOfficialTypeSet, OFFICIAL_TAGS, RESERVED_TAGS } from './official.ts';
export type { ReadHook, ReadHookResult } from './official.ts';
export { decodeBase64, encodeBase64 } from './base64.ts';
export { isPlainObject, setOwn } from './json.ts';
export { MAX_EPOCH_MS } from './rfc3339.ts';
