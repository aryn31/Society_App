-- A device that changes hands is moved to the new user by the server, which acts as the platform.
DROP POLICY device_token_own ON device_token;
CREATE POLICY device_token_own ON device_token
  USING (user_id = current_user_id() OR is_platform())
  WITH CHECK (user_id = current_user_id() OR is_platform());
