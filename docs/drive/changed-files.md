# Changed files — local review

Source branch: `codex/nilelink-drive-local`. This inventory excludes unrelated user files, temporary test data, node_modules, compiled agent output and production secrets.

- `.gitignore`
- `app/[locale]/admin/drive/page.tsx`
- `app/[locale]/admin/layout.tsx`
- `app/[locale]/admin/page.tsx`
- `app/api/admin/drive/route.ts`
- `app/api/admin/staff/[id]/route.ts`
- `app/api/admin/staff/route.ts`
- `components/admin/AdminExperienceContext.tsx`
- `components/admin/AdminSidebar.tsx`
- `components/admin/drive/DriveBrowser.tsx`
- `components/admin/drive/DrivePermissionsEditor.tsx`
- `components/admin/drive/DriveStatusCard.tsx`
- `components/admin/drive/DriveUploadProvider.tsx`
- `components/admin/drive/client.ts`
- `components/admin/drive/upload-engine.ts`
- `components/admin/staff/CreateStaffModal.tsx`
- `components/admin/staff/EditPermissionsModal.tsx`
- `docs/drive/README.md`
- `docs/drive/api-and-tunnel.md`
- `docs/drive/architecture.md`
- `docs/drive/changed-files.md`
- `docs/drive/implementation-plan.md`
- `docs/drive/task-status.md`
- `docs/drive/test-report.md`
- `docs/drive/update-and-rollback.md`
- `file-agent/README.md`
- `file-agent/deploy/Manage-Service.ps1`
- `file-agent/package-lock.json`
- `file-agent/package.json`
- `file-agent/src/file-type.ts`
- `file-agent/src/scan.ts`
- `file-agent/src/server.ts`
- `file-agent/src/sessions.ts`
- `file-agent/src/v2.ts`
- `file-agent/tests/agent.test.ts`
- `file-agent/tests/sessions.test.ts`
- `lib/backup/d1-inventory.ts`
- `lib/backup/d1-monitor.ts`
- `lib/drive/file-policy.ts`
- `lib/drive/gateway.ts`
- `lib/drive/handler.ts`
- `lib/drive/links.ts`
- `lib/drive/permissions.ts`
- `lib/drive/repository.ts`
- `lib/drive/schema.mjs`
- `lib/models/User.ts`
- `lib/workflows/runtime.ts`
- `migrations/d1/0013_drive.sql`
- `package-lock.json`
- `package.json`
- `scripts/d1/backup-schema.mjs`
- `scripts/d1/backup.mjs`
- `scripts/drive/backup.mjs`
- `scripts/drive/package-agent.ps1`
- `tests/d1/backup.test.mjs`
- `tests/d1/cloud-backup.test.mjs`
- `tests/d1/d1-monitor.test.mjs`
- `tests/drive/backup.test.mjs`
- `tests/drive/fixture.mjs`
- `tests/drive/integration.test.mjs`
- `tests/drive/metadata.test.mjs`
- `tests/drive/powershell-compatibility.ps1`
- `tsconfig.json`

Agent release ZIP and SHA256 are generated separately under `artifacts/drive/`. The separate tasks repository updates only `projects/nilelink/README.md` and tasks 42–50.

## 2026-12-01 follow-up

- Backup Agent config, HMAC-protected status route, version 0.2.3, read-only Drive receipt monitor and regression test.
- Drive read-only full verification / explicit receipt publication, storage API and dashboard timestamp.
- `scripts/drive/package-backup-agent.ps1`, review ZIP/SHA256 and `docs/drive/backup-monitoring.md`.
- Root TypeScript excludes generated release artifacts; agent code is built in its own project.
