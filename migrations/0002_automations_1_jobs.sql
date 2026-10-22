-- Background jobs, hardened: a job being worked on is "running" under a claim with a lease,
-- a failed job waits longer before each retry, and one that runs out of tries is "dead"
-- (kept for a look, never run again). jobs/run-jobs.ts explains the rules.

ALTER TABLE jobs ADD COLUMN claimed_by TEXT;
ALTER TABLE jobs ADD COLUMN lease_until TEXT;

CREATE INDEX jobs_lease ON jobs (status, lease_until);
