CREATE TABLE IF NOT EXISTS email_accounts (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  customer_id BIGINT NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

WITH guest AS (
  INSERT INTO customers (provider, provider_user_id, email, display_name, email_verified)
  VALUES ('email', 'guest@gmail.com', 'guest@gmail.com', 'Guest', FALSE)
  ON CONFLICT (provider, provider_user_id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = COALESCE(customers.display_name, EXCLUDED.display_name),
    updated_at = NOW()
  RETURNING id
)
INSERT INTO email_accounts (email, customer_id, password_hash, email_verified, is_active)
SELECT 'guest@gmail.com', id,
       'scrypt$16384$8$1$6c4f9266f3d21e0ca4b8175e23dd38ab$1a8018721e91c1a944653a48311715c2db80a790ab4cf9c6931ce7106fb5e7f915632ac06354437760779bae59e550c98eb9a018383c0d6be6e22d4cd63bccc9',
       FALSE, TRUE
FROM guest
ON CONFLICT (email) DO UPDATE SET
  customer_id = EXCLUDED.customer_id,
  password_hash = EXCLUDED.password_hash,
  is_active = TRUE,
  updated_at = NOW();
