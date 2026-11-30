-- Additive metadata only. No binary bytes, secrets, seed users or auto-grants.

CREATE TABLE drive_folders (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  ownerId TEXT GENERATED ALWAYS AS (json_extract(data, '$.ownerId')) VIRTUAL,
  parentId TEXT GENERATED ALWAYS AS (json_extract(data, '$.parentId')) VIRTUAL,
  state TEXT GENERATED ALWAYS AS (json_extract(data, '$.state')) VIRTUAL,
  name TEXT GENERATED ALWAYS AS (json_extract(data, '$.name')) VIRTUAL,
  FOREIGN KEY(ownerId) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY(parentId) REFERENCES drive_folders(id) ON DELETE RESTRICT,
  CHECK(state IN ('ready','trashed','deleted'))
);

CREATE INDEX drive_folders_ownerId ON drive_folders(ownerId);

CREATE INDEX drive_folders_parentId ON drive_folders(parentId);

CREATE INDEX drive_folders_state ON drive_folders(state);

CREATE INDEX drive_folders_name ON drive_folders(name);

CREATE TABLE drive_files (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  ownerId TEXT GENERATED ALWAYS AS (json_extract(data, '$.ownerId')) VIRTUAL,
  parentId TEXT GENERATED ALWAYS AS (json_extract(data, '$.parentId')) VIRTUAL,
  state TEXT GENERATED ALWAYS AS (json_extract(data, '$.state')) VIRTUAL,
  name TEXT GENERATED ALWAYS AS (json_extract(data, '$.name')) VIRTUAL,
  bytes INTEGER GENERATED ALWAYS AS (json_extract(data, '$.bytes')) VIRTUAL,
  storageId TEXT GENERATED ALWAYS AS (json_extract(data, '$.storageId')) VIRTUAL,
  FOREIGN KEY(ownerId) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY(parentId) REFERENCES drive_folders(id) ON DELETE RESTRICT,
  CHECK(state IN ('uploading','verifying','quarantined','scanning','ready','trashed','deleted','failed')),
  CHECK(bytes >= 0)
);

CREATE INDEX drive_files_ownerId ON drive_files(ownerId);

CREATE INDEX drive_files_parentId ON drive_files(parentId);

CREATE INDEX drive_files_state ON drive_files(state);

CREATE INDEX drive_files_name ON drive_files(name);

CREATE INDEX drive_files_bytes ON drive_files(bytes);

CREATE INDEX drive_files_storageId ON drive_files(storageId);

CREATE TABLE drive_file_versions (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  ownerId TEXT GENERATED ALWAYS AS (json_extract(data, '$.ownerId')) VIRTUAL,
  bytes INTEGER GENERATED ALWAYS AS (json_extract(data, '$.bytes')) VIRTUAL,
  state TEXT GENERATED ALWAYS AS (json_extract(data, '$.state')) VIRTUAL,
  fileId TEXT GENERATED ALWAYS AS (json_extract(data, '$.fileId')) VIRTUAL,
  storageId TEXT GENERATED ALWAYS AS (json_extract(data, '$.storageId')) VIRTUAL,
  FOREIGN KEY(fileId) REFERENCES drive_files(id) ON DELETE RESTRICT
);

CREATE INDEX drive_file_versions_fileId ON drive_file_versions(fileId);

CREATE INDEX drive_file_versions_storageId ON drive_file_versions(storageId);

CREATE TABLE drive_permissions (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  nodeId TEXT GENERATED ALWAYS AS (json_extract(data, '$.nodeId')) VIRTUAL,
  subjectType TEXT GENERATED ALWAYS AS (json_extract(data, '$.subjectType')) VIRTUAL,
  subjectId TEXT GENERATED ALWAYS AS (json_extract(data, '$.subjectId')) VIRTUAL
);

CREATE INDEX drive_permissions_nodeId ON drive_permissions(nodeId);

CREATE INDEX drive_permissions_subjectType ON drive_permissions(subjectType);

CREATE INDEX drive_permissions_subjectId ON drive_permissions(subjectId);

CREATE TABLE drive_share_links (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  nodeId TEXT GENERATED ALWAYS AS (json_extract(data, '$.nodeId')) VIRTUAL,
  tokenHash TEXT GENERATED ALWAYS AS (json_extract(data, '$.tokenHash')) VIRTUAL
);

CREATE INDEX drive_share_links_nodeId ON drive_share_links(nodeId);

CREATE INDEX drive_share_links_tokenHash ON drive_share_links(tokenHash);

CREATE TABLE drive_upload_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  ownerId TEXT GENERATED ALWAYS AS (json_extract(data, '$.ownerId')) VIRTUAL,
  fileId TEXT GENERATED ALWAYS AS (json_extract(data, '$.fileId')) VIRTUAL,
  state TEXT GENERATED ALWAYS AS (json_extract(data, '$.state')) VIRTUAL,
  bytes INTEGER GENERATED ALWAYS AS (json_extract(data, '$.bytes')) VIRTUAL,
  FOREIGN KEY(ownerId) REFERENCES users(id) ON DELETE RESTRICT,
  FOREIGN KEY(fileId) REFERENCES drive_files(id) ON DELETE RESTRICT,
  CHECK(bytes > 0)
);

CREATE INDEX drive_upload_sessions_ownerId ON drive_upload_sessions(ownerId);

CREATE INDEX drive_upload_sessions_fileId ON drive_upload_sessions(fileId);

CREATE INDEX drive_upload_sessions_state ON drive_upload_sessions(state);

CREATE INDEX drive_upload_sessions_bytes ON drive_upload_sessions(bytes);

CREATE TABLE drive_quotas (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  subjectType TEXT GENERATED ALWAYS AS (json_extract(data, '$.subjectType')) VIRTUAL,
  subjectId TEXT GENERATED ALWAYS AS (json_extract(data, '$.subjectId')) VIRTUAL
);

CREATE INDEX drive_quotas_subjectType ON drive_quotas(subjectType);

CREATE INDEX drive_quotas_subjectId ON drive_quotas(subjectId);

CREATE TABLE drive_activity_logs (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  actorId TEXT GENERATED ALWAYS AS (json_extract(data, '$.actorId')) VIRTUAL,
  nodeId TEXT GENERATED ALWAYS AS (json_extract(data, '$.nodeId')) VIRTUAL,
  createdAt TEXT GENERATED ALWAYS AS (json_extract(data, '$.createdAt')) VIRTUAL
);

CREATE INDEX drive_activity_logs_actorId ON drive_activity_logs(actorId);

CREATE INDEX drive_activity_logs_nodeId ON drive_activity_logs(nodeId);

CREATE INDEX drive_activity_logs_createdAt ON drive_activity_logs(createdAt);

CREATE TABLE drive_favorites (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  ownerId TEXT GENERATED ALWAYS AS (json_extract(data, '$.ownerId')) VIRTUAL,
  nodeId TEXT GENERATED ALWAYS AS (json_extract(data, '$.nodeId')) VIRTUAL,
  FOREIGN KEY(ownerId) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE INDEX drive_favorites_ownerId ON drive_favorites(ownerId);

CREATE INDEX drive_favorites_nodeId ON drive_favorites(nodeId);

CREATE TABLE drive_agent_state (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0)
);

CREATE UNIQUE INDEX drive_files_sibling_name ON drive_files(coalesce(parentId, ownerId), lower(name)) WHERE state != 'deleted';

CREATE UNIQUE INDEX drive_folders_sibling_name ON drive_folders(coalesce(parentId, ownerId), lower(name)) WHERE state != 'deleted';

CREATE UNIQUE INDEX drive_permission_subject ON drive_permissions(nodeId, subjectType, subjectId);

CREATE UNIQUE INDEX drive_quota_subject ON drive_quotas(subjectType, subjectId);

CREATE UNIQUE INDEX drive_favorite_owner ON drive_favorites(ownerId, nodeId);

CREATE UNIQUE INDEX drive_share_token ON drive_share_links(tokenHash);

CREATE TABLE drive_share_tickets (
 id TEXT PRIMARY KEY NOT NULL,
 data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data,'$._id')=id),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0)
);

CREATE TABLE drive_objects (
 id TEXT PRIMARY KEY NOT NULL,
 data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data,'$._id')=id),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 state TEXT GENERATED ALWAYS AS (json_extract(data,'$.state')) VIRTUAL,
 bytes INTEGER GENERATED ALWAYS AS (json_extract(data,'$.bytes')) VIRTUAL,
 CHECK(state IN ('ready','purging','deleted'))
);
CREATE TABLE drive_maintenance_jobs (
 id TEXT PRIMARY KEY NOT NULL,
 data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data,'$._id')=id),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0)
);
CREATE TABLE drive_rate_windows (
 id TEXT PRIMARY KEY NOT NULL,
 userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 bucket INTEGER NOT NULL,
 count INTEGER NOT NULL CHECK(count>0)
);
CREATE INDEX drive_rate_expiry ON drive_rate_windows(bucket);
