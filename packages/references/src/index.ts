/**
 * @ecson/references: the References type set of ECSON 0.2.0 (spec section 4.2),
 * the tag `$rel`. See the package README.
 *
 * @packageDocumentation
 */
export { isAbsoluteUri, isUri, isUriReference } from './uri.ts';
export { parseLinkHeader } from './link-header.ts';
export type { Link } from './link-header.ts';
export { Rel, references } from './rel.ts';
export type { RelKind } from './rel.ts';
