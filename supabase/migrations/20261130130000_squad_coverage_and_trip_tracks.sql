ALTER TABLE public.completed_journeys
  ADD COLUMN IF NOT EXISTS track_point_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tracking_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS tracking_ended_at timestamptz;

CREATE TABLE IF NOT EXISTS public.journey_track_points (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_id uuid NOT NULL REFERENCES public.journeys(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_journey_id uuid REFERENCES public.completed_journeys(id) ON DELETE CASCADE,
  recorded_at timestamptz NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m double precision CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  altitude_m double precision,
  speed_mps double precision CHECK (speed_mps IS NULL OR speed_mps >= 0),
  heading_degrees double precision CHECK (heading_degrees IS NULL OR heading_degrees BETWEEN 0 AND 360),
  movement_mode text NOT NULL DEFAULT 'unknown'
    CHECK (movement_mode IN ('walking', 'vehicle', 'stationary', 'unknown')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT journey_track_points_sample_unique UNIQUE (journey_id, user_id, recorded_at)
);

CREATE INDEX IF NOT EXISTS journey_track_points_owner_trip_idx
  ON public.journey_track_points (completed_journey_id, recorded_at)
  WHERE completed_journey_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS journey_track_points_active_trip_idx
  ON public.journey_track_points (journey_id, user_id, recorded_at);

ALTER TABLE public.journey_track_points ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS journey_track_points_select_own ON public.journey_track_points;
CREATE POLICY journey_track_points_select_own
  ON public.journey_track_points
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS journey_track_points_insert_own_active_trip ON public.journey_track_points;
CREATE POLICY journey_track_points_insert_own_active_trip
  ON public.journey_track_points
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.journey_participants participant
      WHERE participant.journey_id = journey_track_points.journey_id
        AND participant.user_id = auth.uid()
        AND participant.is_active = true
        AND participant.status IN ('waiting', 'picked_up')
    )
  );

DROP POLICY IF EXISTS journey_track_points_update_own_link ON public.journey_track_points;
CREATE POLICY journey_track_points_update_own_link
  ON public.journey_track_points
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (
      completed_journey_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.completed_journeys completed
        WHERE completed.id = journey_track_points.completed_journey_id
          AND completed.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS journey_track_points_delete_own ON public.journey_track_points;
CREATE POLICY journey_track_points_delete_own
  ON public.journey_track_points
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.journey_track_points TO authenticated;

INSERT INTO public.squad_members (squad_id, user_id, role, status)
SELECT squad.id, squad.owner_id, 'leader', 'accepted'
FROM public.squads squad
WHERE squad.owner_id IS NOT NULL
ON CONFLICT (squad_id, user_id)
DO UPDATE SET role = 'leader', status = 'accepted';

CREATE TABLE IF NOT EXISTS public.squad_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  squad_id uuid NOT NULL REFERENCES public.squads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS squad_posts_squad_created_idx
  ON public.squad_posts (squad_id, created_at DESC);

ALTER TABLE public.squad_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS squad_posts_select_member ON public.squad_posts;
CREATE POLICY squad_posts_select_member
  ON public.squad_posts
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.squad_members member
      WHERE member.squad_id = squad_posts.squad_id
        AND member.user_id = auth.uid()
        AND coalesce(member.status, 'accepted') = 'accepted'
    )
  );

DROP POLICY IF EXISTS squad_posts_insert_member ON public.squad_posts;
CREATE POLICY squad_posts_insert_member
  ON public.squad_posts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.squad_members member
      WHERE member.squad_id = squad_posts.squad_id
        AND member.user_id = auth.uid()
        AND coalesce(member.status, 'accepted') = 'accepted'
    )
  );

DROP POLICY IF EXISTS squad_posts_delete_author_or_owner ON public.squad_posts;
CREATE POLICY squad_posts_delete_author_or_owner
  ON public.squad_posts
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.squads squad
      WHERE squad.id = squad_posts.squad_id
        AND squad.owner_id = auth.uid()
    )
  );

GRANT SELECT, INSERT, DELETE ON public.squad_posts TO authenticated;

CREATE OR REPLACE FUNCTION public.create_squad(p_name text)
RETURNS TABLE (created_squad_id uuid, remaining_points integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requester_id uuid := auth.uid();
  new_squad_id uuid;
  points_left integer;
BEGIN
  IF requester_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  PERFORM 1 FROM public.profiles profile WHERE profile.id = requester_id FOR UPDATE;
  IF length(trim(coalesce(p_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Squad name is required';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.squad_members member
    WHERE member.user_id = requester_id
      AND coalesce(member.status, 'accepted') = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Leave your current squad before creating another one';
  END IF;

  UPDATE public.profiles profile
  SET points = coalesce(profile.points, 0) - 1000
  WHERE profile.id = requester_id
    AND coalesce(profile.points, 0) >= 1000
  RETURNING profile.points INTO points_left;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'At least 1000 points are required to create a squad';
  END IF;

  INSERT INTO public.squads (name, owner_id, description)
  VALUES (trim(p_name), requester_id, 'Our travel squad')
  RETURNING id INTO new_squad_id;

  INSERT INTO public.squad_members (squad_id, user_id, role, status)
  VALUES (new_squad_id, requester_id, 'leader', 'accepted')
  ON CONFLICT (squad_id, user_id)
  DO UPDATE SET role = 'leader', status = 'accepted';

  RETURN QUERY SELECT new_squad_id, points_left;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_squad(target_squad_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requester_id uuid := auth.uid();
  current_squad_id uuid;
  target_owner_id uuid;
BEGIN
  IF requester_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  PERFORM 1 FROM public.profiles profile WHERE profile.id = requester_id FOR UPDATE;

  SELECT squad.owner_id
  INTO target_owner_id
  FROM public.squads squad
  WHERE squad.id = target_squad_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Squad not found';
  END IF;

  SELECT member.squad_id
  INTO current_squad_id
  FROM public.squad_members member
  WHERE member.user_id = requester_id
    AND coalesce(member.status, 'accepted') = 'accepted'
  LIMIT 1;

  IF current_squad_id IS NOT NULL AND current_squad_id <> target_squad_id THEN
    RAISE EXCEPTION 'Leave your current squad before joining another one';
  END IF;
  IF current_squad_id IS NULL AND (
    SELECT count(*)
    FROM public.squad_members member
    WHERE member.squad_id = target_squad_id
      AND coalesce(member.status, 'accepted') = 'accepted'
  ) >= 10 THEN
    RAISE EXCEPTION 'This squad is full';
  END IF;

  INSERT INTO public.squad_members (squad_id, user_id, role, status)
  VALUES (
    target_squad_id,
    requester_id,
    CASE WHEN target_owner_id = requester_id THEN 'leader' ELSE 'member' END,
    'accepted'
  )
  ON CONFLICT (squad_id, user_id)
  DO UPDATE SET status = 'accepted';

  RETURN target_squad_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_squad(target_squad_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requester_id uuid := auth.uid();
  squad_owner_id uuid;
  successor_id uuid;
BEGIN
  IF requester_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  PERFORM 1
  FROM public.profiles profile
  WHERE profile.id = requester_id
  FOR UPDATE;

  SELECT squad.owner_id
  INTO squad_owner_id
  FROM public.squads squad
  WHERE squad.id = target_squad_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Squad not found';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.squad_members member
    WHERE member.squad_id = target_squad_id
      AND member.user_id = requester_id
      AND coalesce(member.status, 'accepted') = 'accepted'
  ) AND squad_owner_id IS DISTINCT FROM requester_id THEN
    RAISE EXCEPTION 'You are not a member of this squad';
  END IF;

  IF squad_owner_id = requester_id THEN
    SELECT member.user_id
    INTO successor_id
    FROM public.squad_members member
    WHERE member.squad_id = target_squad_id
      AND member.user_id <> requester_id
      AND coalesce(member.status, 'accepted') = 'accepted'
    ORDER BY member.joined_at, member.user_id
    LIMIT 1
    FOR UPDATE;

    IF successor_id IS NULL THEN
      DELETE FROM public.squads WHERE id = target_squad_id;
      RETURN NULL;
    END IF;

    UPDATE public.squads
    SET owner_id = successor_id
    WHERE id = target_squad_id;

    UPDATE public.squad_members
    SET role = 'leader'
    WHERE squad_id = target_squad_id
      AND user_id = successor_id;
  END IF;

  DELETE FROM public.squad_members
  WHERE squad_id = target_squad_id
    AND user_id = requester_id;

  RETURN successor_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_squad_member(target_squad_id uuid, target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requester_id uuid := auth.uid();
  squad_owner_id uuid;
BEGIN
  IF requester_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT squad.owner_id
  INTO squad_owner_id
  FROM public.squads squad
  WHERE squad.id = target_squad_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Squad not found';
  END IF;
  IF target_user_id = squad_owner_id THEN
    RAISE EXCEPTION 'Transfer squad ownership before removing its owner';
  END IF;
  IF requester_id <> squad_owner_id AND NOT EXISTS (
    SELECT 1
    FROM public.squad_members member
    WHERE member.squad_id = target_squad_id
      AND member.user_id = requester_id
      AND member.role IN ('leader', 'owner')
      AND coalesce(member.status, 'accepted') = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Squad leader permission required';
  END IF;

  DELETE FROM public.squad_members
  WHERE squad_id = target_squad_id
    AND user_id = target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Squad member not found';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.contribute_squad_points(target_squad_id uuid, points_to_add integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requester_id uuid := auth.uid();
  points_left integer;
BEGIN
  IF requester_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF points_to_add IS NULL OR points_to_add <= 0 THEN
    RAISE EXCEPTION 'Contribution must be greater than zero';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.squad_members member
    WHERE member.squad_id = target_squad_id
      AND member.user_id = requester_id
      AND coalesce(member.status, 'accepted') = 'accepted'
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.squads squad
    WHERE squad.id = target_squad_id
      AND squad.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'You must be an accepted squad member to contribute';
  END IF;

  UPDATE public.profiles profile
  SET points = coalesce(profile.points, 0) - points_to_add
  WHERE profile.id = requester_id
    AND coalesce(profile.points, 0) >= points_to_add
  RETURNING profile.points INTO points_left;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient points';
  END IF;

  UPDATE public.squads squad
  SET points = coalesce(squad.points, 0) + points_to_add
  WHERE squad.id = target_squad_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Squad not found';
  END IF;

  RETURN points_left;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_squad_area_coverage(target_squad_id uuid)
RETURNS TABLE (
  cell_latitude double precision,
  cell_longitude double precision,
  trip_count bigint,
  member_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.squad_members member
    WHERE member.squad_id = target_squad_id
      AND member.user_id = auth.uid()
      AND coalesce(member.status, 'accepted') = 'accepted'
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.squads squad
    WHERE squad.id = target_squad_id
      AND squad.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Squad membership required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    (floor(point.latitude * 100) / 100 + 0.005)::double precision,
    (floor(point.longitude * 100) / 100 + 0.005)::double precision,
    count(DISTINCT completed.id),
    count(DISTINCT point.user_id)
  FROM public.journey_track_points point
  JOIN public.completed_journeys completed
    ON completed.id = point.completed_journey_id
   AND completed.user_id = point.user_id
  JOIN public.squad_members member
    ON member.user_id = point.user_id
   AND member.squad_id = target_squad_id
   AND coalesce(member.status, 'accepted') = 'accepted'
  WHERE point.movement_mode <> 'stationary'
  GROUP BY
    floor(point.latitude * 100) / 100,
    floor(point.longitude * 100) / 100
  ORDER BY
    floor(point.latitude * 100) / 100,
    floor(point.longitude * 100) / 100;
END;
$$;

REVOKE ALL ON FUNCTION public.create_squad(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.join_squad(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.leave_squad(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_squad_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.contribute_squad_points(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_squad_area_coverage(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_squad(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_squad(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_squad(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_squad_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.contribute_squad_points(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_squad_area_coverage(uuid) TO authenticated;

COMMENT ON FUNCTION public.get_squad_area_coverage(uuid) IS
  'Returns completed-trip coverage in approximate one-kilometre grid cells; exact track points remain private to their owner.';
