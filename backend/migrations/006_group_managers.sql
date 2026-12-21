-- People who manage a group of societies: they see the group's overview, not society data.

CREATE TABLE group_manager (
  group_id   uuid NOT NULL REFERENCES society_group(id),
  user_id    uuid NOT NULL REFERENCES app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);
ALTER TABLE group_manager ENABLE ROW LEVEL SECURITY;
CREATE POLICY group_manager_read ON group_manager FOR SELECT
  USING (is_platform() OR user_id = current_user_id());
CREATE POLICY group_manager_insert ON group_manager FOR INSERT WITH CHECK (is_platform());
CREATE POLICY group_manager_delete ON group_manager FOR DELETE USING (is_platform());
GRANT SELECT, INSERT, DELETE ON group_manager TO societyhub_app;

CREATE POLICY society_group_read_manager ON society_group FOR SELECT USING (
  EXISTS (SELECT 1 FROM group_manager g WHERE g.group_id = society_group.id AND g.user_id = current_user_id())
);
CREATE POLICY society_read_by_group_manager ON society FOR SELECT USING (
  group_id IN (SELECT g.group_id FROM group_manager g WHERE g.user_id = current_user_id())
);
