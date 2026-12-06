-- #532 (spec #523; schema approved in writing by Nikhil on #496, 2026-12-05): a Request's PRD ("PRD or brief").
--  A Request has at most one PRD: a link (prd_url) or a file (prd_attachment_id, a request_attachments row on the
--  same Request; "PRD as a file", #533, is the first to set it). Both are nullable: a PRD is optional while writing.
--  - prd_url is https only, the Related link's rule, and no longer than it.
--  - The PRD is fixed once the Request leaves Open: no replace, no remove, no late add, even after the goal changes
--    to No measurable impact. Status is derived (ADR 0002), so the lock tests the facts journeyStatusCondition("open")
--    reads: status = 'open' and no closure. The PRD's file can't be deleted either while the Request is past Open; a
--    Request or workspace being deleted still takes it with them.
--  - request_attachments gains a unique (id, request_id) so the PRD's file is checked to be this Request's own; id is
--    already its primary key, so no row changes.
--  The PRD clause in request_measurement_ready() ships with the pickup rule (#534), not here.
--  Existing Requests get no PRD. Nothing is backfilled.
-- Apply after a verified backup; staging before production.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.request_attachments
 ADD CONSTRAINT request_attachments_id_request_unique UNIQUE (id, request_id);

ALTER TABLE public.requests
 ADD COLUMN prd_url text,
 ADD COLUMN prd_attachment_id uuid,
 ADD CONSTRAINT requests_prd_one_check CHECK (prd_url IS NULL OR prd_attachment_id IS NULL),
 ADD CONSTRAINT requests_prd_url_check CHECK (prd_url IS NULL OR (prd_url ~* '^https://.' AND char_length(prd_url) <= 2048)),
 ADD CONSTRAINT requests_prd_attachment_fk FOREIGN KEY (prd_attachment_id, id)
  REFERENCES public.request_attachments (id, request_id);

-- Named to fire before protect_request_closure, so a Closed Request's PRD is refused with this message too.
CREATE FUNCTION public.lock_request_prd() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.prd_url IS DISTINCT FROM OLD.prd_url OR NEW.prd_attachment_id IS DISTINCT FROM OLD.prd_attachment_id)
  AND NOT (OLD.status = 'open' AND OLD.outcome_closure IS NULL AND OLD.exception_closure IS NULL
   AND NEW.status = 'open' AND NEW.outcome_closure IS NULL AND NEW.exception_closure IS NULL) THEN
  RAISE EXCEPTION 'The PRD is fixed once a Request leaves Open';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lock_request_prd BEFORE UPDATE OF prd_url, prd_attachment_id ON public.requests
 FOR EACH ROW EXECUTE FUNCTION public.lock_request_prd();
REVOKE ALL ON FUNCTION public.lock_request_prd() FROM PUBLIC;

-- A cascade from deleting the Request or its workspace finds that row already gone, and goes ahead.
CREATE FUNCTION public.lock_request_prd_attachment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.requests r
   WHERE r.id = OLD.request_id AND r.prd_attachment_id = OLD.id
    AND NOT (r.status = 'open' AND r.outcome_closure IS NULL AND r.exception_closure IS NULL))
  AND EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = OLD.org_id) THEN
  RAISE EXCEPTION 'The PRD is fixed once a Request leaves Open';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER lock_request_prd_attachment BEFORE DELETE ON public.request_attachments
 FOR EACH ROW EXECUTE FUNCTION public.lock_request_prd_attachment();
REVOKE ALL ON FUNCTION public.lock_request_prd_attachment() FROM PUBLIC;

COMMIT;
