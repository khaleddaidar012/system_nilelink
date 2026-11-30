# NileLink File Agent — Task 43

Independent Node.js 24 LTS / TypeScript service. No runtime npm dependencies.
The application keeps metadata/authorization in its existing database; this agent
holds private bytes on the server's local filesystem. It does not use MongoDB or
R2 for binary storage. Existing Backup Agent, Mail Agent and website are unchanged.

## Version 0.2 local review

Drive integration now includes persistent chunk sessions, streamed SHA256
verification, fail-closed Microsoft Defender scanning, Ready publication,
streaming downloads/ranges, explicit maintenance and logical object deletion.
The application owns D1 metadata, current-state RBAC, quotas and reconciliation.
Existing v1 quarantine routes and all disk roots remain compatible.

Read [architecture](../docs/drive/architecture.md),
[update and rollback](../docs/drive/update-and-rollback.md), and
[API/Tunnel additions](../docs/drive/api-and-tunnel.md) before activation.
The packaged documentation is in the ZIP's `docs` directory.

The operator reports v0.1 installed and externally tested. v0.2 is a local review
release: no company service, Defender configuration, DNS, Tunnel, secrets or
production database has been changed by this implementation. Never use Install
for the existing server. Local automated scanner tests inject synthetic outcomes;
actual Defender operation under LocalService remains a staging gate.

## Build and test

```powershell
cd file-agent
npm ci --ignore-scripts
npm test
```

`npm test` compiles with strict TypeScript and runs Node's built-in test runner.
The tests create/remove their own temporary directories and use loopback ports.
The WinSW installation script can be syntax-checked without executing it:

```powershell
$tokens = $null; $errors = $null
[System.Management.Automation.Language.Parser]::ParseFile(
  (Resolve-Path deploy/Manage-Service.ps1), [ref]$tokens, [ref]$errors) | Out-Null
$errors
```

## Configuration

Copy `.env.example` to a private absolute path outside the installation/release
directories. Fill in actual server paths, not assumed drive letters. Pre-create
three dedicated, disjoint local directories for storage, quarantine and logs.
Do not use volume roots, network shares, user-writable parents, junctions, mounted
directory aliases, OneDrive folders, an IIS document root or executable folders.

Generate `FILE_AGENT_HMAC_KEY` with `crypto.randomBytes(32).toString('hex')` and
transfer it only through the approved secrets channel. It is not included in the
repository, logs or release package. Node reads configuration with `--env-file`;
set the server account environment deliberately, since pre-existing environment
variables take precedence over the env file. Clear conflicting FILE_AGENT_* values
before installation and verify again under the service identity.

Settings are listed in `.env.example`: roots, port, byte/session/free-space limits,
shutdown deadline and log retention. The host is deliberately fixed at
`127.0.0.1`; no setting permits a public bind. The default port is 8793, maximum
single-object upload 64 MiB, concurrent upload limit 4, free-space reserve 1 GiB,
shutdown deadline 30 seconds. All can be bounded through environment variables.
This is a bounded object primitive, not the multi-gigabyte resumable engine of 44.

Health returns total/used/available disk bytes as decimal strings (avoids precision
loss), real read/write/fsync probes for both data roots, active in-process upload
count, agent version and uptime. Both roots readable/writable and above reserve:
`Online`/200. Accessible but low disk: `Degraded`/503. A failed path/read/write/disk
probe: `Offline`/503. Paths and OS error messages are not exposed. On startup,
invalid roots or unsafe ancestors fail closed instead of creating arbitrary paths.
Active upload count is not a persistent/resumable session count.

## Signed service protocol, version 1

All endpoints, including health and shutdown, require these headers:

```
x-agent-time: Unix time in milliseconds (13 decimal digits)
x-agent-nonce: 16 random bytes as 32 lowercase hex characters
x-agent-sha256: SHA-256 of the exact body bytes, lowercase hex
x-agent-signature: HMAC-SHA256, lowercase hex
```

Canonical message, UTF-8, joined with LF, **no trailing newline**:

```
METHOD
RAW_REQUEST_TARGET
TIMESTAMP
NONCE
BODY_SHA256
```

Decode the 64-character hex key to 32 bytes before HMAC. The target includes any
query string; supported endpoints do not accept one. Allowable clock skew is
60 seconds. Nonces are remembered for 120 seconds in this single process; a
restart resets this cache. Synchronize server clocks. A full cache returns 503
without evicting live nonces. TLS, Cloudflare Access and restricted service-key
custody remain required; this is not durable business-operation idempotency.
`src/auth.ts` exports the signing helper; no current app auth code is duplicated.

| Endpoint | Behavior |
|---|---|
| `GET /v1/health` | Signed live health; empty body digest |
| `PUT /v1/quarantine/{uuid-v4}` | Signed exact byte digest and required Content-Length; returns receipt, 201 |
| `GET /v1/quarantine/{uuid-v4}` | Metadata receipt only; no file bytes, 200 |
| `POST /v1/admin/shutdown` | Local service-control helper; empty body, 202, stops accepting work |

Use a freshly generated lowercase UUID v4 as the opaque storage ID. Original file
names, extensions, MIME types and folder names are not physical paths. Invalid IDs
fail 400/404. Existing objects fail 409; neither the object nor receipt is replaced.
Body too large: 413; bad digest/length: 422; missing length: 411; no reserve: 507;
capacity/unsafe filesystem: 503; unsigned/expired/replayed request: 401. The backend
must save the returned UUID, size and digest in its authorized metadata transaction.
After an ambiguous upload response, inspect that UUID and compare the receipt;
do not silently create another object or treat quarantine as ready.

Storage layout uses two UUID prefix shards, then an object directory containing
`content.blob` and `receipt.json`. A random sibling `.upload-*` directory receives
streamed bytes, then digest/length are verified and both handles fsynced/closed.
A directory rename publishes the complete quarantined pair. Interrupted ordinary
requests clean their temporary pair. Hard termination/power loss may leave orphan
`.upload-*` directories; they are never listed as sealed objects or auto-promoted.
Do not blindly remove them: stop the service and reconcile with metadata/session
state first. Neither disk bytes nor a process crash are a database transaction.

## Windows Service installation

Use an administrator-approved WinSW binary from the
[official releases](https://github.com/winsw/winsw/releases). Independently approve
and record its SHA256; the installer requires the matching hash. No wrapper binary
or service key is downloaded implicitly. Node.js 24 LTS must be installed at an
absolute, administrator-controlled executable path accessible to LocalService.

From elevated PowerShell on the **intended server**, supply your actual paths:

```powershell
.\deploy\Manage-Service.ps1 -Action Install `
  -InstallRoot $DedicatedNewInstallDirectory `
  -ReleaseDirectory $ExtractedReleaseDirectory `
  -EnvironmentFile $PrivateEnvironmentFile `
  -NodeExecutable $ApprovedNodeExecutable `
  -WinSWBinary $ApprovedWinSWExecutable `
  -WinSWSha256 $ApprovedWrapperSha256
```

The script rejects existing installation locations, root/UNC/reparse paths and
data directories overlapping installation. It installs `NileLinkFileAgent`
(display name `NileLink File Agent`) with Automatic startup, as built-in
**LocalService**, not LocalSystem/admin. A service SID is enabled and only that SID
gets read/execute on releases, read on the env file, modify on the three dedicated
data/log roots. Administrators and SYSTEM keep control. Uploaded-file execution is
denied for that SID through inheritable file-only execute ACLs; no uploaded path is
ever passed to a subprocess. This does not turn Node into a malware sandbox or
prevent a privileged administrator/interpreter from deliberately reading a blob.
Review all pre-existing explicit child ACLs before using a directory with old data;
inheritance changes do not prove those children are private. Prefer empty roots.

WinSW's [stop executable](https://winsw.github.io/documentation/v3/docs/xml-config-file/)
runs the signed local `probe.js --stop` helper, allowing current transfers to drain.
At the agent deadline remaining sockets are destroyed and partial uploads cleaned.
Wrapper stop timeout is 70 seconds. The process is not killed by searching for all
`node.exe` processes. Wrapper restarts are delayed 10 seconds after failure.

Node must be able to traverse the private env file's parent directories. The script
restricts the file itself, not every pre-existing parent. Grant traversal to the
service SID only where needed; keep write access with administrators. Release
files and WinSW XML/deployment state remain administrator-controlled. Code, keys,
logs and file bytes must not share a writeable directory.

After install, inspect `Get-CimInstance Win32_Service` for Name/StartName/StartMode,
verify the process socket is loopback-only, restart the service and reboot the
server once to prove unattended start. Verify using the health probe under the
service's real identity/ACLs; elevated-user success alone is insufficient.

## Cloudflare Tunnel

Use the existing approved cloudflared service on this same host. Add a dedicated
HTTPS hostname routing to `http://127.0.0.1:<FILE_AGENT_PORT>`. Leave the public
firewall closed. Do not change existing Mail/Backup routes. Limit ingress to the
documented health/quarantine paths and deny `/v1/admin/shutdown` at ingress: the
shutdown helper is for local SCM use only. Configure Cloudflare Access service-token
policy for the backend in addition to application HMAC. No cache on these paths.
Choose a hostname after operator approval; the package does not create DNS records.
Follow [Cloudflare published-application routing](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/).
Test that unsigned requests are rejected through the tunnel, raw bytes/admin stop
are unavailable and the authenticated backend receives fresh health. Never put
Access service tokens or HMAC keys in frontend bundles.

## Update, automatic rollback and explicit rollback

Prepare/build/test the new release **before** stopping the service. Keep the same
restricted environment file, wrapper, storage/quarantine and log paths. Update:

```powershell
.\deploy\Manage-Service.ps1 -Action Update -InstallRoot $InstalledDirectory `
  -ReleaseDirectory $NewReleaseDirectory -EnvironmentFile $SamePrivateEnvironmentFile `
  -NodeExecutable $SameApprovedNodeExecutable
```

It copies into a fresh timestamped release, stops through SCM, changes XML, starts
and polls signed Online health. Failure restores the previous XML, restarts and
checks old health; the operation still fails so an operator sees the incident.
Previous binaries and deployment state remain available. Health Degraded is a
failed update gate, not successful deployment. Revert a successful release:

```powershell
.\deploy\Manage-Service.ps1 -Action Rollback -InstallRoot $InstalledDirectory
```

The old version must understand the current on-disk format. This v0.1 only creates
quarantine receipts and does not migrate/delete existing data. Keys, files and logs
are never removed by updates. Do not change env roots/port/account as a side effect
of an update: plan that as a separate operator-reviewed migration. If a rollback
also fails, keep both releases/data, inspect restricted logs and report Offline;
do not retry or remove directories blindly. Uninstall stops/unregisters the named
WinSW service only; retain data and private configuration under retention policy.

## Security and operational acceptance still required

Node `lstat`/`realpath` reject linked ancestors and junctions, including sharded
paths. NTFS ACLs are the other essential boundary: untrusted local users must not
be able to swap directories between checks and opens. Pure portable Node cannot
promise handle-relative, race-free Windows reparse isolation against an attacker
who already has write access to those directories. Administrator ownership of
parents and least-privilege service ACLs are deployment requirements.

Logs allowlist event/request IDs, status, timing and timestamp. No headers, keys,
body bytes, original names, raw error stacks or user-provided paths are logged.
Agent JSONL and WinSW logs rotate independently. Read logs through administrators;
integrating monitoring/backups/retention is tasks 48–49, not implicit here.

Before marking 43 completed, record on the target Windows Server: installation
under intended identity, effective ACLs (including explicit children), Online /
low-space / unavailable-root probes, tunnel/Access/HMAC rejection, stop during an
upload, automatic boot, update failure and rollback. Task 42 remains the dependency
for application integration; Task 44 owns persistent resumable/chunked sessions.
