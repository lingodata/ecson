import { assert, harness } from '../../../test-support/harness.ts';

const { describe, test } = harness(import.meta.url);
import { decodeBase64, encodeBase64 } from '../src/base64.ts';

const ascii = (s: string): Uint8Array => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

// RFC 4648 section 10.
const VECTORS: [string, string][] = [
  ['', ''],
  ['f', 'Zg=='],
  ['fo', 'Zm8='],
  ['foo', 'Zm9v'],
  ['foob', 'Zm9vYg=='],
  ['fooba', 'Zm9vYmE='],
  ['foobar', 'Zm9vYmFy'],
];

describe('base64', () => {
  test('RFC 4648 vectors encode', () => {
    for (const [plain, enc] of VECTORS) assert.equal(encodeBase64(ascii(plain)), enc, plain);
  });

  test('RFC 4648 vectors decode', () => {
    for (const [plain, enc] of VECTORS) assert.deepEqual(decodeBase64(enc), ascii(plain), enc);
  });

  test('spec examples', () => {
    assert.equal(encodeBase64(ascii('sure.')), 'c3VyZS4=');
    assert.equal(encodeBase64(new Uint8Array([0, 0, 0x80, 0x3f])), 'AACAPw==');
  });

  test('all byte values and every length round trip', () => {
    const all = new Uint8Array(256);
    for (let i = 0; i < 256; i++) all[i] = i;
    for (let n = 0; n <= 256; n++) {
      const slice = all.subarray(0, n);
      const enc = encodeBase64(slice);
      assert.deepEqual(decodeBase64(enc), slice);
      assert.equal(enc, btoa(String.fromCharCode(...slice)));
    }
  });

  test('uses + and / and returns a fresh Uint8Array', () => {
    assert.equal(encodeBase64(new Uint8Array([0xfb, 0xff, 0xbf])), '+/+/');
    const d = decodeBase64('+/+/')!;
    assert.ok(d instanceof Uint8Array);
    assert.deepEqual(d, new Uint8Array([0xfb, 0xff, 0xbf]));
  });

  test('large input', () => {
    const big = new Uint8Array(100_003);
    for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 0xff;
    assert.deepEqual(decodeBase64(encodeBase64(big)), big);
  });

  test('rejects invalid input', () => {
    const bad = [
      'Z',
      'Zg',
      'Zg=',
      'Zm8',
      'Zm9',
      'Zm9vY',
      'Zg===',
      '====',
      '=',
      'Z===',
      'Zg=a',
      'Zg==Zg==',
      'Zm9v\n',
      ' Zm9v',
      'Zm9v ',
      'Zm 9v',
      'Zm9v\r\nYg==',
      'Zm9-',
      'Zm9_',
      'Zm9*',
      'Zm9é',
      'Zm9\u0000',
      // non-zero pad bits
      'Zh==',
      'Zm9=',
      'Zm+=',
      'AB==',
      'AAB=',
    ];
    for (const b of bad) assert.equal(decodeBase64(b), undefined, JSON.stringify(b));
  });

  test('accepts zero pad bits', () => {
    assert.deepEqual(decodeBase64('QQ=='), new Uint8Array([0x41]));
    assert.deepEqual(decodeBase64('QUI='), new Uint8Array([0x41, 0x42]));
  });
});
