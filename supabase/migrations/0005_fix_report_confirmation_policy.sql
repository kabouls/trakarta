BEGIN;

DROP POLICY IF EXISTS report_confirmations_insert_own
ON public.report_confirmations;

CREATE POLICY report_confirmations_insert_own
ON public.report_confirmations
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1
    FROM public.community_reports r
    WHERE r.id = report_id
      AND r.expires_at > now()
  )
);

COMMIT;
