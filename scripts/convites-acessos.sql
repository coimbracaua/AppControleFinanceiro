-- Apenas banco de preview. Executar como proprietário, depois de convites.sql.
BEGIN;
DO $guard$
BEGIN
 IF current_database() <> 'bolso_convites' THEN
  RAISE EXCEPTION 'Selecione o banco bolso_convites';
 END IF;
END $guard$;

ALTER TABLE bolso.people ADD COLUMN IF NOT EXISTS recovery_hash text;
ALTER TABLE bolso.people ADD COLUMN IF NOT EXISTS recovery_until timestamptz;
GRANT UPDATE(recovery_hash,recovery_until) ON bolso.people TO bolso_runtime;

CREATE OR REPLACE FUNCTION bolso.clear_recovery() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $fn$
BEGIN
 IF NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NOT NEW.enabled THEN
  NEW.recovery_hash := NULL;
  NEW.recovery_until := NULL;
 END IF;
 RETURN NEW;
END $fn$;
CREATE OR REPLACE TRIGGER clear_recovery BEFORE UPDATE ON bolso.people
 FOR EACH ROW EXECUTE FUNCTION bolso.clear_recovery();

-- O papel da aplicação continua sem DELETE em people e files.
CREATE OR REPLACE FUNCTION bolso.erase_member(
 session_digest text, expected_hash text, target_id uuid, confirmation text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $fn$
BEGIN
 PERFORM 1 FROM bolso.people p JOIN bolso.sessions s ON s.person=p.id
 WHERE s.digest=session_digest AND s.expires>now() AND s.generation=p.generation
 AND p.admin AND p.enabled AND p.password_hash=expected_hash AND p.id<>target_id
 FOR UPDATE OF p,s;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM bolso.people WHERE id=target_id AND email=confirmation AND NOT admin AND NOT enabled FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM set_config('bolso.person',target_id::text,true);
 DELETE FROM bolso.files WHERE person=target_id;
 DELETE FROM bolso.sessions WHERE person=target_id;
 DELETE FROM bolso.links WHERE email=confirmation;
 DELETE FROM bolso.limits WHERE key='mail:'||encode(sha256(convert_to(confirmation,'UTF8')),'hex');
 DELETE FROM bolso.people WHERE id=target_id AND NOT admin AND NOT enabled;
 IF NOT FOUND OR EXISTS (SELECT FROM bolso.people WHERE id=target_id OR email=confirmation)
    OR EXISTS (SELECT FROM bolso.sessions WHERE person=target_id)
    OR EXISTS (SELECT FROM bolso.files WHERE person=target_id)
    OR EXISTS (SELECT FROM bolso.links WHERE email=confirmation)
    OR EXISTS (SELECT FROM bolso.limits WHERE key='mail:'||encode(sha256(convert_to(confirmation,'UTF8')),'hex')) THEN
  RAISE EXCEPTION 'Exclusão incompleta' USING ERRCODE='P0001';
 END IF;
 PERFORM set_config('bolso.person','',true);
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION bolso.erase_member(text,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bolso.erase_member(text,text,uuid,text) TO bolso_runtime;
COMMIT;
