-- Pending offers are private staff records; no customer/quote is created until verified claim.
CREATE TABLE quotation_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data) AND json_extract(data,'$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0),
  tokenHash TEXT GENERATED ALWAYS AS (json_extract(data,'$.tokenHash')) VIRTUAL,
  createdBy TEXT GENERATED ALWAYS AS (json_extract(data,'$.createdBy')) VIRTUAL
);
CREATE UNIQUE INDEX quotation_invitations_token ON quotation_invitations(tokenHash);
CREATE INDEX quotation_invitations_creator ON quotation_invitations(createdBy);
