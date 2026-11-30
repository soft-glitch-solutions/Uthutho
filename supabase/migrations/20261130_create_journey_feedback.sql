CREATE TABLE public.journey_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_id uuid NOT NULL REFERENCES public.journeys(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stop_id uuid REFERENCES public.stops(id) ON DELETE SET NULL,
  topic text NOT NULL CHECK (topic IN ('stop_safety', 'transport_cleanliness', 'fare_accuracy')),
  answer text NOT NULL CHECK (answer IN ('safe', 'okay', 'unsafe', 'clean', 'needs_cleaning', 'dirty', 'correct', 'incorrect', 'not_sure')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT journey_feedback_one_answer_per_topic UNIQUE (journey_id, user_id, topic),
  CONSTRAINT journey_feedback_answer_matches_topic CHECK (
    (topic = 'stop_safety' AND answer IN ('safe', 'okay', 'unsafe')) OR
    (topic = 'transport_cleanliness' AND answer IN ('clean', 'needs_cleaning', 'dirty')) OR
    (topic = 'fare_accuracy' AND answer IN ('correct', 'incorrect', 'not_sure'))
  )
);

CREATE INDEX journey_feedback_stop_safety_idx
  ON public.journey_feedback (stop_id, created_at DESC)
  WHERE topic = 'stop_safety';

ALTER TABLE public.journey_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY journey_feedback_read_own
  ON public.journey_feedback
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY journey_feedback_insert_as_participant
  ON public.journey_feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.journey_participants participant
      WHERE participant.journey_id = journey_feedback.journey_id
        AND participant.user_id = auth.uid()
    )
  );

GRANT SELECT, INSERT ON public.journey_feedback TO authenticated;

CREATE FUNCTION public.get_stop_safety_summary(target_stop_id uuid)
RETURNS TABLE (report_count bigint, safe_count bigint, concern_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    count(*) AS report_count,
    count(*) FILTER (WHERE answer = 'safe') AS safe_count,
    count(*) FILTER (WHERE answer = 'unsafe') AS concern_count
  FROM public.journey_feedback
  WHERE stop_id = target_stop_id
    AND topic = 'stop_safety'
    AND created_at >= now() - interval '90 days';
$$;

REVOKE ALL ON FUNCTION public.get_stop_safety_summary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_stop_safety_summary(uuid) TO authenticated;
