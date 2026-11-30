# NileLink Drive 0.2 — architecture and operating contract

Local review branch: `codex/nilelink-drive-local`, 2026-11-30.

## Boundaries

Browser → existing authenticated `/api/admin/drive` → current D1 user/RBAC and
metadata → centralized Access/HMAC gateway → existing loopback File Agent → local
Windows disks. Browsers never receive agent credentials, local paths or arbitrary
agent URLs. No new authentication system, Windows service or public port exists.
Existing finance, requests, quotes, Mail Agent and Backup Agent keep their roles.

```mermaid
flowchart LR
 Browser[Browser / IndexedDB upload journal] --> API[Existing staff session / Drive API]
 API --> DB[(D1 metadata / grants / reservations / audit)]
 API --> Gateway[Access + HMAC / pinned agent URL]
 Gateway --> Tunnel[Existing Cloudflare Tunnel]
 Tunnel --> Agent[127.0.0.1:8793 / existing service]
 Agent --> Quarantine[(Chunks / quarantine / scan)]
 Quarantine --> Ready[(Immutable scanned objects)]
```

Migration `0013_drive.sql` is additive, with explicit foreign keys, indexes,
generated searchable columns, revision guards and unique sibling names. It does
not grant access to existing staff. Super admins retain their existing authority;
read-only designer accounts cannot acquire Drive access by preset inheritance.
Explicit grants can be edited in the existing staff permission dialogs.

## Data and consistency

Folders and logical files carry ownership, parent, state and revision. Versions
reference immutable storage UUIDs. `drive_objects` guards physical lifetime so a
copy or archived version cannot reference an object while it is being purged.
Ownership plus inherited user/department ACLs are combined with current global
permissions; current account status and grants are reread for each API request.
Upload-only grants permit submission without listing other employees' contents.
Department membership uses the existing operations/accounts/designer categories.

Database commits use the existing guarded WorkflowStore batch abstraction. Disk
operations and D1 commits are explicitly separate. A durable upload UUID is
reserved before the first agent request; retries reuse it and inspect the receipt.
Replacement uploads leave the old version downloadable until verified publication.
Purge jobs persist before disk deletion; retrying the job reconciles lost replies.
Copies share immutable bytes, while each owner's logical quota charges their copy.
Versions, trash and unfinished upload reservations count towards quota.

## Transfer state machine

`uploading → verifying → quarantined → scanning → ready`.
Integrity/type failures become failed; unavailable or rejecting Defender scans
remain quarantined and cannot be previewed or downloaded. Runtime has no scanner
bypass. Test scanner injection is confined to synthetic test construction.

The browser hashes with incremental SHA256, submits sequential 1/2/4 MiB parts per
file, and reconciles the server's confirmed part receipts after lost responses.
Default chunks are 4 MiB, two files concurrently, reducing to one for a slow link.
Retries are bounded with exponential backoff and jitter. IndexedDB stores journal
metadata only. After reopening the browser, users reselect a file; name, size and
full SHA256 must match. Browser closure stops transmission; it is not a background
upload service. Completion is shown only after the server publishes Ready.

Agent chunks are sealed as atomic directories with fsynced receipts. Finalization
streams ordered chunks, rechecks hashes, invokes Microsoft Defender without a
shell, and streams the verified bytes to immutable storage. Ready markers record
the clean scan. Status polling restarts interrupted verification jobs. Storage
paths reject traversal, symlinks, Windows junctions, hard-linked files and
unexpected directory contents. Names are metadata, never disk paths.

Supported limits: 10 GiB/file, 100 active agent sessions, 7-day session lifetime,
4 active chunk writes, one finalization job, bounded 100-node tree copy/purge,
50-item batch trash, 200-entry listing windows, 20-session explicit maintenance.
Preview is limited to 20 MiB and known PDF/image/text types. Downloads stream and
support one byte range. Executable/script/HTML/SVG uploads and MIME mismatches are
denied. Safe content headers and a sandboxed preview prevent active HTML execution.

## Sharing

Internal grants support view, preview, download, upload, edit and manage rights.
Private links require an active staff login plus current global Drive permissions.
Tokens are 256-bit, stored hashed and carried in the URL fragment; the browser
removes the fragment after opening it. Optional passwords use existing password
hashing. Expiry, bounded opens, rate limiting and revocation apply. Redemption
creates a short-lived user-bound ticket. Tickets recheck the issuer's current
resource rights and account state. Anonymous/customer/public links remain disabled.

## Monitoring and maintenance

Dashboard and technical overview use real agent health. Authorized storage users
see real disk totals/free/used, physical Ready bytes, quarantine/chunk bytes,
logical file/folder counts, active operations, version and last successful contact.
Disk-use warnings appear at 80% and 90%. A missing verified backup receipt is
reported unavailable, never inferred from connectivity.

Maintenance is dry-run by default and requires explicit session UUIDs. Only
cancelled or expired sessions can be cleaned. D1 reservations are released after
signed agent absence is established. Unexpected files/junctions stop deletion.
Unreconciled orphan agent sessions are refused for manual investigation.

## Backup and recovery

`scripts/drive/backup.mjs` creates a complete offline snapshot from an operator
exported D1 SQL file and Ready storage. It includes live/trash current objects and
archived versions, validates clean markers/receipts, streams copies, verifies
SHA256, and writes the completion manifest last. A complete D1 export retains
ACLs, metadata and journals; binary temporary chunks are excluded.

Consistency requires quiescence: disable Drive mutations and purge/cleanup, wait
for transfers, stop the File Agent, capture D1, then copy storage while writes stay
disabled. Do not claim that a live SQL export plus a later disk copy is atomic.
An isolated restore verifies SQL and every object before producing a receipt;
single-object restore is supported. Restore never merges into an existing folder.

Use a separate encrypted backup disk with administrator-only ACLs, independent
credential escrow, daily/weekly retention and periodic restoration drills approved
by the operator. No retention job or Backup Agent schedule is changed here. Online
incremental backup, automatic Backup Agent scheduling, receipt ingestion into the
dashboard and tested production recovery remain separate acceptance gates.

## Runtime constraints

The implementation avoids whole-file Worker buffering and long finalization HTTP
requests. Maximum binary request buffer is 4 MiB; metadata is bounded. These limits
fit below the documented Workers 128 MB isolate memory and zone request-size
ceilings. Actual deployed plan CPU, memory, Tunnel/Access timeouts and slow-link
performance require staging measurements before production activation.

References reviewed: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[connection limits](https://developers.cloudflare.com/fundamentals/reference/connection-limits/),
[Defender CLI](https://learn.microsoft.com/en-us/defender-endpoint/command-line-arguments-microsoft-defender-antivirus).
