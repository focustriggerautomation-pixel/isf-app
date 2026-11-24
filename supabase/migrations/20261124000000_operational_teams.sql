-- The eight operational teams (spec §9.2) as fixed rows.
--
-- Until now only the development seed script (scripts/seed.ts) created them, and it refuses the
-- production project. So the live database had no teams, and every team operation (new task,
-- shift, team membership, coordinator) failed with "Team not found".
--
-- IDs and names match TEAMS in packages/shared/src/constants.ts; descriptions and the
-- "leads can approve tasks" setting match the seed script. Existing rows are never changed, so
-- running this on a database that already has teams keeps their members, leads and settings.
insert into public.teams (id, name, description, leads_can_approve_tasks) values
  ('management', 'Management & Coordination', 'Overall coordination, cross-team decisions and escalations.', false),
  ('registration', 'Registration & Helpdesk', 'Registration desk, QR check-in and visitor helpdesk.', false),
  ('hospitality', 'Hospitality & Accommodation', 'Guest hospitality and accommodation support.', false),
  ('transport', 'Transport & Logistics', 'Arrivals, pickups and on-site logistics.', false),
  ('food', 'Food & Facilities', 'Meals, refreshments and facilities.', true),
  ('programme', 'Programme & Event Operations', 'Session operations, stages and schedules.', false),
  ('media', 'Media, Social Media & Design', 'Photography, social media and design.', false),
  ('safety', 'Volunteer & Safety', 'Volunteer welfare, safety and first response.', false)
on conflict (id) do nothing;
