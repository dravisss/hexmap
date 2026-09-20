export const SCHEMA_VERSION = 3;

export const schemaSql = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL,
  checksum TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS principals (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  can_create_rooms INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  principal_id TEXT NOT NULL REFERENCES principals(id),
  csrf_token TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  absolute_expires_at TEXT NOT NULL,
  inactive_expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS creator_grants (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  epoch TEXT NOT NULL,
  title TEXT NOT NULL,
  owner_principal_id TEXT NOT NULL REFERENCES principals(id),
  state TEXT NOT NULL DEFAULT 'active',
  revision INTEGER NOT NULL DEFAULT 0,
  project_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  principal_id TEXT NOT NULL REFERENCES principals(id),
  actor_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  color TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('reader','editor','owner')),
  invite_id TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE(room_id, principal_id),
  UNIQUE(room_id, actor_id)
);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('reader','editor')),
  expires_at TEXT NOT NULL,
  max_redemptions INTEGER NOT NULL,
  redemptions INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES principals(id),
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS recovery_keys (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  generation INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE(room_id, generation)
);

CREATE TABLE IF NOT EXISTS room_requests (
  principal_id TEXT NOT NULL REFERENCES principals(id),
  request_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(principal_id, request_key)
);

CREATE TABLE IF NOT EXISTS public_room_creation_events (
  principal_id TEXT NOT NULL REFERENCES principals(id),
  request_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(principal_id, request_key)
);

CREATE TABLE IF NOT EXISTS operations (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  op_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  command_json TEXT NOT NULL,
  effects_json TEXT NOT NULL,
  inverse_json TEXT,
  read_set_json TEXT NOT NULL,
  write_set_json TEXT NOT NULL,
  committed_at TEXT NOT NULL,
  PRIMARY KEY(room_id, revision),
  UNIQUE(room_id, op_id)
);

CREATE TABLE IF NOT EXISTS operation_receipts (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  op_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  intent_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(room_id, op_id)
);

CREATE TABLE IF NOT EXISTS resource_stamps (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  resource TEXT NOT NULL,
  stamp INTEGER NOT NULL,
  exists_flag INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(room_id, resource)
);

CREATE TABLE IF NOT EXISTS snapshots (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  epoch TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  state_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(room_id, revision)
);

CREATE TABLE IF NOT EXISTS room_exports (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  principal_id TEXT NOT NULL REFERENCES principals(id),
  revision INTEGER NOT NULL,
  filename TEXT NOT NULL,
  bytes BLOB NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS memberships_principal_idx ON memberships(principal_id, revoked_at);
CREATE INDEX IF NOT EXISTS operations_room_idx ON operations(room_id, revision);
CREATE INDEX IF NOT EXISTS sessions_principal_idx ON sessions(principal_id, revoked_at);
CREATE INDEX IF NOT EXISTS room_exports_expiry_idx ON room_exports(expires_at);
CREATE INDEX IF NOT EXISTS public_room_creation_fingerprint_idx ON public_room_creation_events(fingerprint, created_at);
`;
