// Link header field value parser (RFC 8288 section 3), with the list rule of
// RFC 9110 section 5.6.1 (`#`: empty elements and OWS around commas are accepted).
import { isUriReference } from './uri.ts';

/** A parsed `link-value`: the URI reference between `<>` and its parameters in order. */
export interface Link {
  href: string;
  /** Parameter names are lowercased; `value` is undefined for a parameter without `=`; quoted-string values are unescaped. */
  params: { name: string; value: string | undefined }[];
}

const isTchar = (c: string): boolean => /^[!#$%&'*+\-.^_`|~0-9A-Za-z]$/.test(c);
const isOws = (c: string | undefined): boolean => c === ' ' || c === '\t';
// qdtext = HTAB / SP / %x21 / %x23-5B / %x5D-7E / obs-text (%x80-FF)
const isQdtext = (code: number): boolean =>
  code === 0x09 || code === 0x20 || code === 0x21 || (code >= 0x23 && code <= 0x5b) || (code >= 0x5d && code <= 0x7e) || (code >= 0x80 && code <= 0xff);
// quoted-pair = "\" ( HTAB / SP / VCHAR / obs-text )
const isQuotedPairChar = (code: number): boolean => code === 0x09 || (code >= 0x20 && code <= 0x7e) || (code >= 0x80 && code <= 0xff);

/**
 * Parses a Link header field value (`Link = #link-value`). Returns undefined when the
 * text is not valid; an empty list (no links) is valid. Leading and trailing OWS is accepted.
 */
export function parseLinkHeader(text: string): Link[] | undefined {
  if (typeof text !== 'string') return undefined;
  const n = text.length;
  let i = 0;
  const skipOws = (): void => {
    while (i < n && isOws(text[i])) i++;
  };

  const token = (): string | undefined => {
    const start = i;
    while (i < n && isTchar(text[i] as string)) i++;
    return i === start ? undefined : text.slice(start, i);
  };

  const quotedString = (): string | undefined => {
    i++; // opening DQUOTE
    let out = '';
    while (i < n) {
      const c = text[i] as string;
      const code = text.charCodeAt(i);
      if (c === '"') {
        i++;
        return out;
      }
      if (c === '\\') {
        if (i + 1 >= n || !isQuotedPairChar(text.charCodeAt(i + 1))) return undefined;
        out += text[i + 1];
        i += 2;
      } else if (isQdtext(code)) {
        out += c;
        i++;
      } else {
        return undefined;
      }
    }
    return undefined; // unterminated
  };

  const linkValue = (): Link | undefined => {
    if (text[i] !== '<') return undefined;
    const close = text.indexOf('>', i + 1);
    if (close === -1) return undefined;
    const href = text.slice(i + 1, close);
    if (!isUriReference(href)) return undefined;
    i = close + 1;
    const params: Link['params'] = [];
    for (;;) {
      const mark = i;
      skipOws();
      if (text[i] !== ';') {
        i = mark;
        break;
      }
      i++;
      skipOws();
      const name = token();
      if (name === undefined) return undefined;
      const afterName = i;
      skipOws(); // BWS
      let value: string | undefined;
      if (text[i] === '=') {
        i++;
        skipOws();
        const v = text[i] === '"' ? quotedString() : token();
        if (v === undefined) return undefined;
        value = v;
      } else {
        i = afterName;
      }
      params.push({ name: name.toLowerCase(), value });
    }
    return { href, params };
  };

  const links: Link[] = [];
  skipOws();
  while (i < n) {
    if (text[i] === ',') {
      i++; // empty element
      skipOws();
      continue;
    }
    const link = linkValue();
    if (link === undefined) return undefined;
    links.push(link);
    skipOws();
    if (i < n) {
      if (text[i] !== ',') return undefined;
      i++;
      skipOws();
    }
  }
  return links;
}
