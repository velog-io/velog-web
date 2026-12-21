import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AddressNotFoundError, Reader, ValueError } from '@maxmind/geoip2-node';
import { resolve } from 'node:path';
import type { EnvLike } from './redisClient';

const objectKey = 'GeoLite2-Country.mmdb';
const day = 24 * 60 * 60 * 1000;

function countryLookup(reader: ReturnType<typeof Reader.openBuffer>) {
  const lookup = (ip: string): string | null => {
    if (ip === 'unknown') return null;
    try {
      return reader.country(ip).country?.isoCode ?? null;
    } catch (error) {
      if (error instanceof AddressNotFoundError || error instanceof ValueError) return null;
      throw error;
    }
  };
  // Check the edition before accepting traffic or replacing the active reader.
  lookup('127.0.0.1');
  return lookup;
}

export function openCountryBuffer(data: Uint8Array) {
  return countryLookup(Reader.openBuffer(Buffer.from(data)));
}

function s3Loader(bucket: string, region: string | undefined) {
  const client = new S3Client({ region });
  return async () => {
    const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey }), {
      abortSignal: AbortSignal.timeout(15_000),
    });
    if (!result.Body) throw new Error('Empty GeoIP object');
    return result.Body.transformToByteArray();
  };
}

export async function createCountryLookup(
  env: EnvLike,
  load = s3Loader,
  schedule: (refresh: () => Promise<void>) => void = refresh => setInterval(refresh, day).unref(),
) {
  const external = env.GEOIP_COUNTRY_DB_PATH?.trim();
  const bucket = env.GEOIP_BUCKET?.trim();
  if (external || !bucket) {
    return countryLookup(await Reader.open(external || resolve('.geoip', objectKey), {
      watchForUpdates: true,
      watchForUpdatesNonPersistent: true,
      watchForUpdatesErrorHook: () => console.warn('[velog-web] Invalid GeoIP update, keeping previous database'),
    }));
  }

  const download = load(bucket, env.AWS_REGION);
  let lookup = openCountryBuffer(await download());
  schedule(async () => {
    try {
      lookup = openCountryBuffer(await download());
    } catch {
      console.warn('[velog-web] GeoIP S3 refresh failed, keeping previous database');
    }
  });
  return (ip: string) => lookup(ip);
}
