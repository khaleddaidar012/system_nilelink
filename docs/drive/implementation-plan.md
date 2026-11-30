# NileLink Drive — local integration plan

Date: 2026-11-30. Baseline: d78fd50, existing File Agent 0.1.0.

## Evidence and scope

The operator reports the existing Windows service, Node 24.21.0, LocalService,
Access/Tunnel/HMAC, external health and quarantined upload working. These are
operator-reported production observations, not tests performed in this branch.
Preserve E:\NileLinkFiles roots, service identity, environment file and v1 API.
No production deploy, remote migration, DNS, Access or service change is authorized.
New code is prepared locally for review. Secrets will be supplied by the operator.

Audit: tasks 42–50, file-agent TypeScript/source/service tooling, D1 repositories
and guarded batches, current-state staff auth, designer mutation guard, staff
permission schemas/editors, dashboard/sidebar, Mail Agent/HMAC gateway, Backup
Agent path protection and release scripts, existing brand/admin components.
No Drive metadata/schema or application client currently exists. File Agent only
seals quarantine receipts; receipt GET is never file download.

## Stages and acceptance gates

1. Add independent D1 Drive metadata migration/repository and current-state RBAC;
   integrate existing permission editors, dashboard and sidebar. Exercise real
   local SQLite/D1 authorization and race/conflict tests. No auto-grants to staff.
2. Add centralized server-only Access + WebCrypto HMAC client. Preserve exact v1
   canonical bytes, disable redirects, bound metadata and binary chunk buffers.
   Test against the real local agent, with synthetic credentials only.
3. Agent 0.2: persistent sessions, checksummed idempotent chunks, restart/resume,
   streamed finalization, fail-closed Defender scan, safe ready promotion, streaming
   downloads/ranges, explicit maintenance. Keep existing v1 routes operational.
4. Application transfer journal + reconciliation, quota reservations, authorized
   per-file operations, inherited user/department grants, private sharing, trash,
   versions, audit and storage monitoring. Database and filesystem are not atomic.
5. Responsive AR/EN file browser and persistent upload manager in Admin layout;
   IndexedDB receipts/session recovery and file re-selection identity checks;
   bounded queue, real confirmed progress, backoff and retry. No fake data/actions.
6. Synthetic integration/failure/security tests, >100 MiB restart/resume, local
   build/visual QA, recovery rehearsal and update ZIP. Record every unexecuted
   server/Defender/Cloudflare/browser scenario as pending, never passed by inference.

## Transport constraints

Reviewed official Cloudflare Workers limits and Fundamentals connection limits on
2026-11-30. Workers memory is 128 MB per isolate; request size depends on zone plan
(100 MB Free/Pro). Proxied origin read/write defaults are 125s/30s and Tunnel has
its own origin parameters. Use 4 MiB chunks, sequential chunks per file, bounded
file queue, bounded hashing buffers; never read a whole large file into RAM.
Finalization/scanning is an agent job polled by short requests, not a long Worker
request. Downloads stream. Real deployed CPU/memory/Access limits still need a
staging measurement; no plan/binding setting is changed here.

Sources:
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/fundamentals/reference/connection-limits/
- https://learn.microsoft.com/en-us/defender-endpoint/command-line-arguments-microsoft-defender-antivirus

## Open production gates

Operator secrets, local migration rehearsal, approved new Tunnel paths, verified
Defender availability/permissions and real scan result, service update/rollback,
browser recovery tests and staging review precede any production activation.
External anonymous links stay disabled by default; authenticated staff sharing
must recheck current identity, global permission and node ACL on every request.
