// URI validators following the ABNF of RFC 3986 (appendix A). Linear time: the text
// is split into components first (like appendix B), then each component is checked
// with a character class regular expression that has no nested quantifiers.

const SCHEME = /^[A-Za-z][A-Za-z0-9+\-.]*$/;
// userinfo = *( unreserved / pct-encoded / sub-delims / ":" )
const USERINFO = /^(?:[A-Za-z0-9\-._~!$&'()*+,;=:]|%[0-9A-Fa-f]{2})*$/;
// reg-name = *( unreserved / pct-encoded / sub-delims )
const REG_NAME = /^(?:[A-Za-z0-9\-._~!$&'()*+,;=]|%[0-9A-Fa-f]{2})*$/;
const PORT = /^[0-9]*$/;
// path characters: pchar / "/"
const PATH = /^(?:[A-Za-z0-9\-._~!$&'()*+,;=:@/]|%[0-9A-Fa-f]{2})*$/;
// query and fragment = *( pchar / "/" / "?" )
const QUERY_OR_FRAGMENT = /^(?:[A-Za-z0-9\-._~!$&'()*+,;=:@/?]|%[0-9A-Fa-f]{2})*$/;
// IPvFuture = "v" 1*HEXDIG "." 1*( unreserved / sub-delims / ":" )
const IP_FUTURE = /^[vV][0-9A-Fa-f]+\.[A-Za-z0-9\-._~!$&'()*+,;=:]+$/;
const H16 = /^[0-9A-Fa-f]{1,4}$/;
const DEC_OCTET = /^(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])$/;

function isIPv4(text: string): boolean {
  const parts = text.split('.');
  return parts.length === 4 && parts.every((p) => DEC_OCTET.test(p));
}

/** IPv6address (RFC 3986 section 3.2.2): h16 groups, one optional "::", optional trailing IPv4. */
function isIPv6(text: string): boolean {
  const halves = text.split('::');
  if (halves.length > 2) return false;
  const compressed = halves.length === 2;
  const sides = halves.map((half) => (half === '' ? [] : half.split(':')));
  let count = 0;
  for (let s = 0; s < sides.length; s++) {
    const groups = sides[s] as string[];
    for (let g = 0; g < groups.length; g++) {
      const group = groups[g] as string;
      const last = s === sides.length - 1 && g === groups.length - 1; // ls32 may only end the address
      if (H16.test(group)) count += 1;
      else if (last && isIPv4(group)) count += 2;
      else return false;
    }
  }
  return compressed ? count <= 7 : count === 8;
}

function isHost(host: string): boolean {
  if (host.startsWith('[')) {
    if (!host.endsWith(']')) return false;
    const literal = host.slice(1, -1);
    return IP_FUTURE.test(literal) || isIPv6(literal);
  }
  return REG_NAME.test(host);
}

/** authority = [ userinfo "@" ] host [ ":" port ] */
function isAuthority(authority: string): boolean {
  let rest = authority;
  const at = rest.indexOf('@');
  if (at !== -1) {
    if (!USERINFO.test(rest.slice(0, at))) return false;
    rest = rest.slice(at + 1);
  }
  let host = rest;
  if (rest.startsWith('[')) {
    const close = rest.indexOf(']');
    if (close === -1) return false;
    host = rest.slice(0, close + 1);
    const after = rest.slice(close + 1);
    if (after !== '' && !(after.startsWith(':') && PORT.test(after.slice(1)))) return false;
  } else {
    const colon = rest.lastIndexOf(':');
    if (colon !== -1) {
      if (!PORT.test(rest.slice(colon + 1))) return false;
      host = rest.slice(0, colon);
    }
  }
  return isHost(host);
}

interface Parts {
  scheme: string | undefined;
  fragment: string | undefined;
}

/** Validates `text` as URI-reference and returns its scheme and fragment, or undefined when malformed. */
function parse(text: unknown): Parts | undefined {
  if (typeof text !== 'string') return undefined;
  let rest = text;
  let fragment: string | undefined;
  let query: string | undefined;
  const hash = rest.indexOf('#');
  if (hash !== -1) {
    fragment = rest.slice(hash + 1);
    rest = rest.slice(0, hash);
  }
  const question = rest.indexOf('?');
  if (question !== -1) {
    query = rest.slice(question + 1);
    rest = rest.slice(0, question);
  }
  if (fragment !== undefined && !QUERY_OR_FRAGMENT.test(fragment)) return undefined;
  if (query !== undefined && !QUERY_OR_FRAGMENT.test(query)) return undefined;

  let scheme: string | undefined;
  const colon = rest.indexOf(':');
  const slash = rest.indexOf('/');
  if (colon > 0 && (slash === -1 || colon < slash)) {
    scheme = rest.slice(0, colon);
    if (!SCHEME.test(scheme)) return undefined;
    rest = rest.slice(colon + 1);
  }

  let path = rest;
  let hasAuthority = false;
  if (rest.startsWith('//')) {
    hasAuthority = true;
    const end = rest.indexOf('/', 2);
    const authority = end === -1 ? rest.slice(2) : rest.slice(2, end);
    path = end === -1 ? '' : rest.slice(end);
    if (!isAuthority(authority)) return undefined;
  }
  if (!PATH.test(path)) return undefined;
  // path-noscheme: the first segment of a relative path has no ":".
  if (scheme === undefined && !hasAuthority && !path.startsWith('/')) {
    const firstSlash = path.indexOf('/');
    const first = firstSlash === -1 ? path : path.slice(0, firstSlash);
    if (first.includes(':')) return undefined;
  }
  return { scheme, fragment };
}

/** RFC 3986 section 3: `URI`, an absolute reference with scheme and an optional fragment. */
export function isUri(text: string): boolean {
  const parts = parse(text);
  return parts !== undefined && parts.scheme !== undefined;
}

/** RFC 3986 section 4.3: `absolute-URI`, a URI without fragment. */
export function isAbsoluteUri(text: string): boolean {
  const parts = parse(text);
  return parts !== undefined && parts.scheme !== undefined && parts.fragment === undefined;
}

/** RFC 3986 section 4.1: `URI-reference`, a URI or a relative reference. */
export function isUriReference(text: string): boolean {
  return parse(text) !== undefined;
}
