import { ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** user_key from the JWT user, or 403. Never falls back to a fake id. */
export function requireUserKey(user: any): number {
  const key = [user?.user_key, user?.id, user?.userId, user?.sub]
    .map(Number)
    .find((n) => Number.isSafeInteger(n) && n > 0);
  if (!key) throw new ForbiddenException('Authenticated user required.');
  return key;
}

/** user_key -> display name, read from the users DB. */
export async function fetchUserNames(
  usersDs: DataSource,
  ids: Array<number | string | null | undefined>,
): Promise<Map<number, string>> {
  const unique = Array.from(
    new Set(ids.filter((v) => v != null).map(Number).filter((n) => n > 0)),
  );
  const map = new Map<number, string>();
  if (!unique.length) return map;

  const rows = await usersDs.query(
    `SELECT user_key, first_name, middle_name, last_name, username
       FROM users WHERE user_key IN (${unique.map(() => '?').join(',')})`,
    unique,
  );
  for (const r of rows) {
    const full = [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' ').trim();
    map.set(Number(r.user_key), full || r.username || `User #${r.user_key}`);
  }
  return map;
}