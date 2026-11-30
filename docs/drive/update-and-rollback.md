# Review package: update the existing service, never reinstall

This document is preparation, not authorization to run commands on production.
The operator reports v0.1.0 installed and tested. This branch has not connected to
that server. All Windows service, Defender, ACL and Tunnel checks below remain
operator/staging checks until executed and recorded.

## Required application configuration

Worker secrets, supplied by the operator only:

| Name | Value contract |
|---|---|
| FILE_AGENT_URL | `https://file-agent.nilelinklogistics.com` |
| FILE_AGENT_CF_CLIENT_ID | existing Access service-token client ID |
| FILE_AGENT_CF_CLIENT_SECRET | existing Access service-token secret |
| FILE_AGENT_HMAC_KEY | exactly the existing agent 32-byte key encoded as 64 hex characters |
| FILE_AGENT_CHUNK_BYTES | optional non-secret setting: 1048576, 2097152 or 4194304; default 4194304 |

Existing agent env remains `E:\NileLinkFiles\Private\file-agent.env`. No key, root,
port or service account change is required. Defender executable auto-detection uses
the standard Microsoft platform directories; `FILE_AGENT_DEFENDER_EXE` is an
optional explicit administrator-controlled path, requiring separate env review.
Do not change env or weaken ACLs to make an update pass. The PS5.1 Node version
split uses `[char]46`, as requested.

## Review order

1. Back up current deployment metadata/XML, env (restricted), source package and
   D1 export. Verify existing service and storage roots. Do not copy secrets into
   Git or this release ZIP.
2. Apply migration 0013 to a disposable D1 database first. Configure synthetic
   staging secrets and run the test matrix. Grant Drive access explicitly.
3. Inspect/rehearse the package and rollback with the same WinSW/LocalService/Node
   setup as production. Confirm Defender custom-file scans under LocalService and
   both clean/rejected/unavailable outcomes. v0.2 cannot publish with no scanner.
4. Obtain production approval, plan a short Drive maintenance window, and update
   the **existing** service. Apply production migration/Worker deployment only as
   separately approved. Never open 8793 externally.

## Single-line PowerShell 5.1 commands

Example extraction destination is new and must not contain old files. Check the
published SHA256 against the separately delivered `.sha256` file before extraction.
Every command below is a separate line; execute only the applicable step after review.

```powershell
Get-FileHash -LiteralPath 'E:\nilelink-file-agent-0.2.0.zip' -Algorithm SHA256
Expand-Archive -LiteralPath 'E:\nilelink-file-agent-0.2.0.zip' -DestinationPath 'E:\nilelink-file-agent-0.2.0-review'
Get-Service -Name 'NileLinkFileAgent'
Get-Content -LiteralPath 'E:\NileLinkFiles\Agent\deployment.json' | ConvertFrom-Json | Select-Object release,node,env
& 'E:\nilelink-file-agent-0.2.0-review\deploy\Manage-Service.ps1' -Action Update -InstallRoot 'E:\NileLinkFiles\Agent' -ReleaseDirectory 'E:\nilelink-file-agent-0.2.0-review' -EnvironmentFile 'E:\NileLinkFiles\Private\file-agent.env'
Get-Service -Name 'NileLinkFileAgent'
& node.exe '--env-file=E:\NileLinkFiles\Private\file-agent.env' 'E:\nilelink-file-agent-0.2.0-review\dist\src\probe.js'
```

Use the existing deployment's exact Node executable; if it differs from the current
PATH, pass its recorded absolute path via `-NodeExecutable`. Do not print env
contents. If `deployment.json` or its environment hash is missing, stop: inspect
the legacy managed installation and prepare a reviewed metadata migration. Do not
use Install, invent a deployment record or regenerate credentials as a workaround.

The updater stages a versioned release, stops gracefully, preserves env and ACLs,
starts the same service, and checks signed Online health. On failed health it
restores the old wrapper XML and probes the previous release. Automatic rollback
requires a valid pre-existing managed deployment record.

## Storage compatibility and rollback

v0.1 objects keep the original `aa/bb/UUID/content.blob` and receipt layout in
quarantine. v0.2 adds `sessions-v2` and Ready markers in storage, without rewriting
old objects. **Legacy v0.1 quarantine bytes are not automatically clean or Ready.**
Do not bulk promote them; they require a separately reviewed import/scan flow.

Rolling the service back to v0.1 preserves these added files but disables Drive v2
API availability. Before a downgrade, disable application Drive transfers, finish
or pause them, preserve journals and coordinate the application rollback. v0.1 does
not understand v0.2 sessions/Ready publication. Do not roll back or delete the D1
tables, purge v0.2 directories, or claim functional compatibility on v0.1.

```powershell
& 'E:\nilelink-file-agent-0.2.0-review\deploy\Manage-Service.ps1' -Action Rollback -InstallRoot 'E:\NileLinkFiles\Agent'
Get-Service -Name 'NileLinkFileAgent'
```

Resume with the matching v0.2 release to recover persistent journals. Manual and
automatic rollback commands have not been run against the company's server.

## Offline recovery examples

Keep all Drive writes disabled across the D1 export and disk snapshot. The SQL
file must be a trusted operator-produced export, and snapshot parent paths must
already exist. Backup output is sensitive and must be outside the repository on
the separately approved backup disk. Do not use the live source as a restore target.

```powershell
node.exe 'scripts\drive\backup.mjs' backup --sqlFile 'F:\DriveBackups\metadata-export.sql' --storageRoot 'E:\NileLinkFiles\Storage' --destination 'F:\DriveBackups\snapshot-2026-11-30' --quiesced true
node.exe 'scripts\drive\backup.mjs' restore --snapshot 'F:\DriveBackups\snapshot-2026-11-30' --destination 'F:\DriveRestoreLab\full-2026-11-30'
node.exe 'scripts\drive\backup.mjs' restore --snapshot 'F:\DriveBackups\snapshot-2026-11-30' --destination 'F:\DriveRestoreLab\single-2026-11-30' --objectId 'REPLACE-WITH-RECORDED-STORAGE-UUID'
```

The tool produces files and a verified receipt; it does not overwrite a live D1
database, reconfigure services, schedule jobs, encrypt the destination disk or
apply retention. Restored metadata must be imported into an isolated D1 target
before operator acceptance of a full application recovery.
