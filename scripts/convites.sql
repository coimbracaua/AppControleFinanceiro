-- Instalar uma vez em banco vazio. O papel da aplicação não é dono das tabelas.
CREATE SCHEMA bolso;
CREATE TABLE bolso.people (
 id uuid PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL,
 password_hash text NOT NULL, admin boolean NOT NULL DEFAULT false,
 enabled boolean NOT NULL DEFAULT true, last_login timestamptz,
 generation integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX single_admin ON bolso.people(admin) WHERE admin;
CREATE TABLE bolso.sessions (
 id uuid PRIMARY KEY, digest text UNIQUE NOT NULL, person uuid NOT NULL REFERENCES bolso.people,
 generation integer NOT NULL, device text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 expires timestamptz NOT NULL DEFAULT now()+interval '7 days'
);
CREATE INDEX user_sessions ON bolso.sessions(person);
CREATE TABLE bolso.links (
 id uuid PRIMARY KEY, digest text UNIQUE NOT NULL, email text UNIQUE NOT NULL,
 purpose text NOT NULL CHECK (purpose IN ('owner','invite','reset')), expires timestamptz NOT NULL
);
CREATE TABLE bolso.limits (key text PRIMARY KEY, attempts int NOT NULL, until_at timestamptz NOT NULL);
CREATE TABLE bolso.files (
 person uuid REFERENCES bolso.people, path text, value jsonb NOT NULL, version uuid NOT NULL,
 PRIMARY KEY(person,path)
);
ALTER TABLE bolso.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE bolso.files FORCE ROW LEVEL SECURITY;
CREATE POLICY personal ON bolso.files USING (person=nullif(current_setting('bolso.person',true),'')::uuid);
-- bolso_runtime é um papel LOGIN dedicado, sem privilégios administrativos.
GRANT USAGE ON SCHEMA bolso TO bolso_runtime;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA bolso TO bolso_runtime;
REVOKE DELETE ON bolso.people,bolso.files FROM bolso_runtime;
REVOKE UPDATE ON bolso.people FROM bolso_runtime;
GRANT UPDATE(name,password_hash,enabled,generation,last_login) ON bolso.people TO bolso_runtime;
