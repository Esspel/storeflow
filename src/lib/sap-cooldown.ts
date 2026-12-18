export function isSapCooldownExpired(
  nextSapCheck: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!nextSapCheck) return true;
  const nextCheckTime = Date.parse(nextSapCheck);
  return !Number.isFinite(nextCheckTime) || nextCheckTime <= now;
}
