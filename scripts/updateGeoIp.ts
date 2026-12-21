import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { EnvLike } from '../src/server/redisClient';
import { openCountryBuffer } from '../src/server/geoIp';

const run = promisify(execFile);
const edition = 'GeoLite2-Country';
const directory = resolve('.geoip');
const database = join(directory, edition + '.mmdb');

export async function updateCountryDatabase(env: EnvLike) {
  const account = env.GEOIPUPDATE_ACCOUNT_ID?.trim();
  const key = env.GEOIPUPDATE_LICENSE_KEY?.trim();
  if (!account || !key) {
    throw new Error('GeoIP update requires GEOIPUPDATE_ACCOUNT_ID and GEOIPUPDATE_LICENSE_KEY');
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const local = join(directory, 'bin', 'geoipupdate');
  try {
    await run(existsSync(local) ? local : 'geoipupdate', ['-f', '/dev/null', '-d', directory], {
      timeout: 60_000,
      env: {
        PATH: env.PATH,
        GEOIPUPDATE_ACCOUNT_ID: account,
        GEOIPUPDATE_LICENSE_KEY: key,
        GEOIPUPDATE_EDITION_IDS: edition,
        GEOIPUPDATE_RETRY_FOR: '0s',
      },
    });
  } catch (error) {
    // Never log command output, which may include credentials or signed download URLs.
    const { code, stderr } = error as NodeJS.ErrnoException & { stderr?: string };
    if (/\b401\b/.test(stderr ?? '')) {
      throw new Error('MaxMind authentication failed (401). New keys may take up to five minutes to activate. Check the account ID and license key.');
    }
    if (/\b429\b/.test(stderr ?? '')) {
      throw new Error('MaxMind download limit reached (429). Check the account quota before retrying.');
    }
    throw new Error(`geoipupdate failed (${code ?? 'timeout'}). Check the executable, MaxMind credentials and network.`);
  }
}

if (import.meta.main) {
  await updateCountryDatabase(process.env);
  openCountryBuffer(await Bun.file(database).bytes());
  console.log('[velog-web] GeoLite2 Country is up to date');
}
