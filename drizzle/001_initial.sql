CREATE TABLE IF NOT EXISTS ledger (
  id integer PRIMARY KEY CHECK (id = 1),
  version integer NOT NULL,
  data text NOT NULL
);
CREATE TABLE IF NOT EXISTS profiles (
  slot integer PRIMARY KEY CHECK (slot BETWEEN 0 AND 4),
  salt text NOT NULL,
  verifier text NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  digest text PRIMARY KEY,
  slot integer REFERENCES profiles(slot) ON DELETE CASCADE NOT NULL,
  expires bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS attempts (
  bucket text PRIMARY KEY,
  since bigint NOT NULL,
  tries integer NOT NULL
);
CREATE TABLE IF NOT EXISTS ceremonies (
  id text PRIMARY KEY,
  slot integer REFERENCES profiles(slot) ON DELETE CASCADE NOT NULL,
  purpose text NOT NULL,
  challenge text NOT NULL,
  expires bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS passkeys (
  id text PRIMARY KEY,
  slot integer REFERENCES profiles(slot) ON DELETE CASCADE NOT NULL,
  public_key text NOT NULL,
  counter bigint NOT NULL,
  created bigint NOT NULL
);
