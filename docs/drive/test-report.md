# Local verification — 2026-11-30

This is a **local review candidate**, not a production certification. Synthetic
files, synthetic credentials, temporary roots, disposable SQLite/Miniflare and
loopback HTTP were used. No company file or production service was modified.

## Executed checks

| Check | Result | Evidence / scope |
|---|---|---|
| File Agent `npm test` | 20 passed, 0 failed | strict TypeScript build plus real disk/HTTP tests |
| Drive `tests/drive/*.test.mjs` | 14 passed, 0 failed | real handler, SQLite migration chain, signed local agent, recovery tool |
| Existing D1 backup / inventory / monitor regression | 18 passed, 0 failed | 41 tables, real metadata restore including Drive files, versions and grants |
| Existing cloud backup regression | 14 passed, 0 failed | preserves old reviewed schema compatibility, encryption, concurrency and receipts |
| Root TypeScript | passed | `tsc --noEmit --incremental false` |
| Next optimized build | passed | credential-isolated existing build-audit helper, 395 static pages generated |
| Targeted ESLint | passed with 0 errors | private-image preview warning subsequently replaced with unoptimized Next Image |
| Windows PowerShell 5.1 | parser + Node 24 split passed | actual Windows PowerShell 5.1.19041.6456; no service commands executed |

66 automated tests passed across the four suites above. A build/typecheck is not
evidence of visual QA, production connectivity or Windows service behavior.

Agent cases include HMAC/timestamp/nonce/tampering, nonce saturation, unsafe IDs,
traversal/junction/symlink/hard-link rejection, immutable receipts, hash/length
failure, aborted streams, disk and concurrency limits, health probes, graceful
drain/deadline, log redaction/rotation, persistent part receipt reuse, missing and
rejected scanner outcomes, streamed **104 MiB plus tail**, safe Range downloads,
signed maintenance POST, blocked tunnel-like shutdown, and a genuine killed child
process followed by restart and successful finalization of its stored chunk.

Application cases include current-state role/status reread, cross-origin rejection,
no default staff/designer grants, upload-only isolation, inherited folder ACLs,
cycles, stale revisions, trash/restore, MIME mismatch, atomic quota rejection,
IDOR, database failure after disk success, lost create replies, replacement versions
and restore, password/limited/user-bound/revoked links, and preserving a copied
object during permanent deletion. The browser upload engine ran against the real
test API/agent with a deliberately lost acknowledgment **after a real part write**;
it reconciled two chunks without duplicating either.

Recovery tests copied real synthetic blobs, restored full/single-object snapshots
into fresh directories, checked exact bytes/SHA256, rejected corrupted blobs and
existing destinations, and restored actual D1 metadata/revisions/ACLs with FK and
quick-check validation. Cloud backups remain metadata/R2 backups; they are not
silently claimed to contain Drive's local binary storage.

## Findings resolved during implementation

- Stale status polling could restart an already finished finalization; Ready is
  now terminal when starting a background job.
- The legacy empty-body guard rejected new maintenance POST JSON; v2 now validates
  its own bounded bodies while v1 keeps its existing contract.
- Lost cleanup replies could retain reservations; signed session absence now
  allows retry/reconciliation, including unreferenced unpublished bytes.
- New schema tables were absent from explicit backup compatibility mappings;
  mappings and reviewed schema extensions now retain old receipt support.
- Old generated `.next/dev/types` referenced a removed quick-quote route. Those
  generated files were archived under `tmp`, then the current source typecheck and
  build passed. No fake route was added.
- Existing cloud-backup test fixtures accidentally treated data-migration UPDATE
  statements as schema DDL. Fixtures now separate DDL while retaining actual
  migration execution and strict schema rejection.

An initial simultaneous run of heavy disk suites produced intermittent
finalization failures. The final sequential suites pass. Sustained concurrent
load, Windows antivirus file-lock behavior and deployed memory/CPU are still
acceptance gates, not a claimed stress-test pass.

## Not executed / not implemented as automatic production behavior

- This branch has not authenticated to the company's File Agent, Cloudflare Access,
  remote D1 or production Windows service. v0.1 health/upload success is the
  operator's report, not a new test by this implementation.
- Real Defender clean/malware/unavailable scans under **LocalService**. Automated
  tests inject scanner outcomes; runtime has no scan bypass.
- Windows Service Update, automatic rollback, manual rollback, effective ACLs,
  boot recovery and target-server shutdown timings. Syntax validation is not a
  service rehearsal. Execution policy was not modified.
- Real browser IndexedDB persistence/reselection across refresh, mobile layout,
  RTL/LTR/dark/keyboard visual QA and real Internet interruptions. Node tests
  exercise upload logic, not a browser storage implementation.
- Real 10 GiB transfers, long-running multi-user load, deployed Worker peak RAM/CPU,
  Tunnel/Access/proxy timeouts and measured slow links.
- Online incremental backups, automatic Backup Agent scheduling/retention and
  verified Drive backup-receipt ingestion into the dashboard. Existing schedules
  and policies were deliberately preserved. Offline export+snapshot requires
  quiescence and an encrypted/restricted destination.
- Anonymous external sharing is disabled; implemented links require authorized
  staff login. No customer/public portal is enabled by implication.

## Reproduce

```powershell
npm --prefix file-agent test
node --import ./tests/d1/register-typescript.mjs --test --test-concurrency=1 tests/drive/*.test.mjs
node --import ./tests/d1/register-typescript.mjs --test --test-concurrency=1 tests/d1/backup.test.mjs tests/d1/d1-monitor.test.mjs tests/d1/d1-backup-inventory.test.mjs
node --import ./tests/d1/register-typescript.mjs --test --test-concurrency=1 tests/d1/cloud-backup.test.mjs
npx tsc --noEmit --incremental false
node scripts/d1/build-audit.mjs
```

Only after staging/operator review should service update, migration, Worker
deployment, secrets and Tunnel additions be approved. No production action was
taken by these checks.
