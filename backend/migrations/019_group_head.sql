-- The manager of a group is the head of the group: they hold the admin's role in every society of it.
-- Inside a society's own scope the application needs to know who the group's managers are (to tell the
-- admin log from the other one), and the head reads the audit log of all the group's societies.
--
-- The two helpers look rows up without row-level security. Policies on society and group_manager that
-- read each other directly would recurse forever.

CREATE FUNCTION society_group_of(sid uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT group_id FROM society WHERE id = sid $$;

CREATE FUNCTION societies_headed_by(uid uuid) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT s.id FROM society s JOIN group_manager g ON g.group_id = s.group_id WHERE g.user_id = uid $$;

CREATE POLICY group_manager_read_in_society ON group_manager FOR SELECT
  USING (group_id = society_group_of(current_society_id()));

CREATE POLICY audit_read_by_group_manager ON audit_log FOR SELECT
  USING (society_id IN (SELECT societies_headed_by(current_user_id())));
