import { expect, test } from 'bun:test';
import { createCountryLookup } from './geoIp';

const fixture = new URL('../../test/fixtures/maxmind/GeoIP2-Country-Test.mmdb', import.meta.url);

test('S3 refresh keeps the last validated reader on invalid data and unavailable storage', async () => {
  let refresh!: () => Promise<void>;
  let calls = 0;
  const lookup = await createCountryLookup(
    { GEOIP_BUCKET: 'private', AWS_REGION: 'ap-northeast-2', GEOIPUPDATE_LICENSE_KEY: 'unused' },
    (bucket, region) => {
      expect([bucket, region]).toEqual(['private', 'ap-northeast-2']);
      return async () => {
        calls++;
        if (calls === 2) return new Uint8Array();
        if (calls === 3) throw new Error('offline');
        return Bun.file(fixture).bytes();
      };
    },
    fn => { refresh = fn; },
  );
  expect(lookup('81.2.69.142')).toBe('GB');
  for (let i = 0; i < 3; i++) {
    await refresh();
    expect(lookup('81.2.69.142')).toBe('GB');
  }
  expect(calls).toBe(4);
  expect(lookup('unknown')).toBeNull();
});

test('invalid S3 database fails startup before scheduling refresh', async () => {
  let scheduled = false;
  await expect(createCountryLookup(
    { GEOIP_BUCKET: 'private' },
    () => async () => new Uint8Array(),
    () => { scheduled = true; },
  )).rejects.toThrow();
  expect(scheduled).toBeFalse();
});

test('external Country file takes precedence without a remote request', async () => {
  const lookup = await createCountryLookup(
    { GEOIP_COUNTRY_DB_PATH: fixture.pathname, GEOIP_BUCKET: 'unused' },
    () => { throw new Error('unexpected S3 request'); },
  );
  expect(lookup('81.2.69.142')).toBe('GB');
});
