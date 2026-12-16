-- 邀请码 + 连签奖励（2026-12-16）
-- 用法：mysql ... echox < upgrade_20261216_invite_signin.sql

ALTER TABLE users
  ADD COLUMN invite_code VARCHAR(16) NOT NULL DEFAULT '' AFTER last_signin,
  ADD COLUMN invited_by INT UNSIGNED NOT NULL DEFAULT 0 AFTER invite_code,
  ADD KEY idx_users_invite_code (invite_code),
  ADD KEY idx_users_invited_by (invited_by);

-- 已有用户补一个 6 位邀请码（按 id+用户名生成，互不重复）
UPDATE users
SET invite_code = UPPER(SUBSTRING(MD5(CONCAT('echox-invite-', id, '-', username)), 1, 6))
WHERE invite_code = '';

INSERT INTO app_config (k, v, updated_at) VALUES
  ('invite_enabled', '1', NOW()),
  ('invite_reward_inviter', '20', NOW()),
  ('invite_reward_invitee', '20', NOW()),
  ('signin_base', '5', NOW()),
  ('signin_week_days', '7', NOW()),
  ('signin_week_bonus', '50', NOW())
ON DUPLICATE KEY UPDATE k = k;
