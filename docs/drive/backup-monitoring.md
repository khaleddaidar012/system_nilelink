# Verified Drive backups — follow-up, 2026-12-01

Backup Agent 0.2.3 adds an **optional read-only** integration. Existing MongoDB
backup schedules, retention, credentials, roots and restore behavior are unchanged.
It does not mistake a MongoDB backup for Drive's D1 metadata and local file bytes.

## What is implemented

The Drive snapshot tool supports `verify`: it validates trusted exported SQL,
manifest references, metadata SHA256, clean scan markers, object receipts and
every blob SHA256 by streaming real bytes. It does not restore files or modify the
snapshot. `--publishLatest true` explicitly repeats full verification and atomically
publishes `_drive-latest.json` in the snapshots' parent directory only on success.
A failed verification never publishes a new success or advances the pointer.

The existing authenticated Backup Agent route `GET /v1/drive-backups/status` reads
this record, checks the current manifest digest and returns only status, dates,
object count and bytes. It rejects unsafe paths, junctions, symlinks, hard links,
oversized records, invalid timestamps and changed manifests. No paths, hashes,
credentials or contents are returned. Unconfigured/invalid state is explicit.

Drive's storage API calls this existing signed Backup Agent client with a short
timeout. Failure does not break file browsing or imply a successful backup. The
dashboard displays **last full verification time**, not an unmeasured claim that
every blob was rehashed on each dashboard refresh. Corruption after that time
requires a new full verification to detect.

## Operator setup — prepared, not applied

1. Review Backup Agent 0.2.3 in staging and use its existing update/rollback
   procedure. Its runtime dependencies and service identity are unchanged.
2. Separately approve adding `DRIVE_BACKUP_ROOT` to that agent's private env. It is
   the already approved snapshots parent directory, on a separate encrypted disk.
   Leaving the variable unset disables this integration. No env is edited here.
3. Allow only `/v1/drive-backups/status` through the existing Backup Agent tunnel
   if the current allowlist requires it; retain Access and HMAC protections.
4. Create a consistent snapshot while Drive writes remain quiesced, then verify
   and explicitly publish the monitoring record. Do not substitute a live export
   and later disk copy for a consistency boundary.

Each PowerShell command is one line; run from the source checkout with Node 24:

```powershell
node.exe scripts/drive/backup.mjs verify --snapshot 'F:\DriveBackups\snapshot-2026-12-01'
node.exe scripts/drive/backup.mjs verify --snapshot 'F:\DriveBackups\snapshot-2026-12-01' --publishLatest true
node.exe scripts/drive/backup.mjs backup --sqlFile 'F:\DriveBackups\metadata-export.sql' --storageRoot 'E:\NileLinkFiles\Storage' --destination 'F:\DriveBackups\snapshot-2026-12-01' --quiesced true --publishLatest true
```

No Windows scheduled task is installed or existing scheduler modified. Automatic
creation needs a reviewed D1-export/quiescence coordinator, backup destination and
time window; merely adding a timer would risk inconsistent backups. Incremental
snapshots and that coordinator remain pending. This change completes verified
status ingestion, not automatic backup scheduling.

## Local verification

- Actual synthetic backup, full/single-file restore, full read-only verification,
  receipt publication, status reading, blob-corruption rejection, failure not
  publishing success, and manifest-tampering rejection tested locally.
- Drive's existing 14 tests passed after integration.
- Backup Agent's 59 tests passed, including existing scheduler/retention/restore
  tests and new unsigned-401/signed-unconfigured monitoring tests.
- Backup Agent TypeScript build passed. No service, env, tunnel or production
  database was modified. Browser/mobile acceptance and server validation remain.
