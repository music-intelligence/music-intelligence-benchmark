-- Sign-in with GitHub, Google or Spotify, next to passkeys. An identity is one
-- account at a provider, linked to one judge; a judge may link several. Only
-- the provider's stable account id is used to sign in. The account's name at
-- the provider (a GitHub login, a Spotify display name) is kept to show the
-- judge which account is linked, nowhere else. No email is asked for or kept.
CREATE TABLE identities (
  provider     text NOT NULL CHECK (provider IN ('github', 'google', 'spotify')),
  subject      text NOT NULL,                -- the provider's id for the account
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label        text NOT NULL DEFAULT '',     -- the account's name there, for Settings
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider)                -- one account per provider per judge
);
CREATE INDEX identities_user ON identities (user_id);
