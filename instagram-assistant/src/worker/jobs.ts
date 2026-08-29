import type Database from "better-sqlite3";

export function createJobQueue(
  sqlite: Database.Database,
  options: { leaseMs: number; maxAttempts: number },
) {
  const findCandidate = sqlite.prepare(`
    SELECT candidate.id
    FROM webhook_events AS candidate
    WHERE candidate.state = 'pending'
      AND candidate.next_attempt_at <= ?
      AND candidate.attempt_count < ?
      AND NOT EXISTS (
        SELECT 1
        FROM webhook_events AS active
        WHERE active.chat_id = candidate.chat_id
          AND active.state = 'processing'
      )
    ORDER BY candidate.created_at ASC
    LIMIT 1
  `);

  const claimCandidate = sqlite.prepare(`
    UPDATE webhook_events
    SET state = 'processing',
        attempt_count = attempt_count + 1,
        lease_until = ?,
        last_error = NULL,
        updated_at = ?
    WHERE id = ? AND state = 'pending'
  `);

  const claimTransaction = sqlite.transaction(() => {
    const now = Date.now();
    const candidate = findCandidate.get(now, options.maxAttempts) as
      | { id: string }
      | undefined;
    if (!candidate) return null;

    const claimed = claimCandidate.run(now + options.leaseMs, now, candidate.id);
    return claimed.changes === 1 ? candidate.id : null;
  });

  function claimNextId() {
    return claimTransaction.immediate();
  }

  function recoverStaleJobs() {
    const now = Date.now();
    const terminal = sqlite
      .prepare(`
        UPDATE webhook_events
        SET state = 'failed',
            lease_until = NULL,
            last_error = COALESCE(last_error, 'Worker lease expired at the retry limit.'),
            updated_at = ?
        WHERE state = 'processing'
          AND lease_until <= ?
          AND attempt_count >= ?
      `)
      .run(now, now, options.maxAttempts).changes;
    const retryable = sqlite
      .prepare(`
        UPDATE webhook_events
        SET state = 'pending', lease_until = NULL, updated_at = ?
        WHERE state = 'processing'
          AND lease_until <= ?
          AND attempt_count < ?
      `)
      .run(now, now, options.maxAttempts).changes;
    return terminal + retryable;
  }

  return { claimNextId, recoverStaleJobs };
}
