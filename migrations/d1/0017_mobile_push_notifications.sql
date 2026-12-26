-- MOB-041 & MOB-015: Mobile push device registry, sound preferences, and
-- server-side smart notification grouping / deduplication state.
-- Compatible with existing Cloudflare D1 tables; additive and reversible.

CREATE TABLE mobile_push_devices (
  id TEXT PRIMARY KEY NOT NULL,
  userId TEXT NOT NULL REFERENCES users(id),
  deviceId TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  pushToken TEXT NOT NULL,
  appVersion TEXT,
  channelVersion INTEGER NOT NULL DEFAULT 1 CHECK (channelVersion >= 1),
  notificationsEnabled INTEGER NOT NULL DEFAULT 1 CHECK (notificationsEnabled IN (0, 1)),
  soundEnabled INTEGER NOT NULL DEFAULT 1 CHECK (soundEnabled IN (0, 1)),
  soundPreference TEXT NOT NULL DEFAULT 'nilelink_stamp' CHECK (soundPreference IN ('nilelink_stamp', 'system_default', 'silent')),
  locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  revokedAt TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE UNIQUE INDEX mobile_push_devices_active_token
  ON mobile_push_devices(pushToken)
  WHERE revokedAt IS NULL;

CREATE UNIQUE INDEX mobile_push_devices_active_user_device
  ON mobile_push_devices(userId, deviceId)
  WHERE revokedAt IS NULL;

CREATE INDEX mobile_push_devices_user_active
  ON mobile_push_devices(userId, revokedAt);

CREATE TABLE mobile_notification_deliveries (
  id TEXT PRIMARY KEY NOT NULL,
  userId TEXT NOT NULL,
  deviceId TEXT NOT NULL,
  eventId TEXT NOT NULL,
  notificationId TEXT,
  batchId TEXT,
  groupId TEXT NOT NULL,
  sequenceIndex INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  deepLink TEXT,
  eventType TEXT,
  payloadJson TEXT NOT NULL CHECK (json_valid(payloadJson)),
  soundAction TEXT NOT NULL CHECK (soundAction IN ('nilelink_stamp', 'system_default', 'silent')),
  androidChannelId TEXT,
  iosSound TEXT,
  deliveryState TEXT NOT NULL CHECK (deliveryState IN ('buffered', 'dispatched', 'failed', 'skipped_disabled')),
  holdUntilMs INTEGER,
  providerMessageId TEXT,
  errorCode TEXT,
  createdAt TEXT NOT NULL,
  dispatchedAt TEXT
);

CREATE UNIQUE INDEX mobile_notification_deliveries_dedupe
  ON mobile_notification_deliveries(userId, deviceId, eventId);

CREATE INDEX mobile_notification_deliveries_pending
  ON mobile_notification_deliveries(deliveryState, holdUntilMs);

CREATE INDEX mobile_notification_deliveries_device_state
  ON mobile_notification_deliveries(userId, deviceId, deliveryState, createdAt);
