// The References type set (spec section 4.2), the tag `$rel`. Active by default
// in every codec; `createCodec({ typeSets: { references: false } })` leaves it out.
export { isAbsoluteUri, isUri, isUriReference } from './uri.ts';
export { parseLinkHeader } from './link-header.ts';
export type { Link } from './link-header.ts';
export { Rel, references } from './rel.ts';
export type { RelKind } from './rel.ts';
