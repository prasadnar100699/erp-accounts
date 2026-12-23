import { DataSource } from 'typeorm';
import { fetchUserNames } from '../../../../common/utils/user-key.util';

export type ApproverRaw = string | number | null | undefined;

/** raw pending_by value -> display name. Numeric = user_key, otherwise already a name. */
export async function resolveApproverNames(
  usersDs: DataSource,
  raws: ApproverRaw[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const keys = new Set<number>();
  for (const raw of raws) {
    const s = String(raw ?? '').trim();
    if (!s) continue;
    const n = Number(s);
    if (/^\d+$/.test(s) && Number.isSafeInteger(n) && n > 0) keys.add(n);
    else out.set(s, s);
  }
  if (keys.size) {
    const names = await fetchUserNames(usersDs, [...keys]);
    for (const k of keys) out.set(String(k), names.get(k) ?? `User #${k}`);
  }
  return out;
}
