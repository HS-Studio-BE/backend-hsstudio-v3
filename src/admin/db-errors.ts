/** Whether a query failed on a unique key (drizzle wraps mysql2's error). */
export function isDuplicate(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === 'ER_DUP_ENTRY' || e?.cause?.code === 'ER_DUP_ENTRY';
}
