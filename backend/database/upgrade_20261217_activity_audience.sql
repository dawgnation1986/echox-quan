-- 活动支持指定单个用户可见（内部测试用）：0 = 所有人可见
ALTER TABLE activities
  ADD COLUMN audience_user_id INT UNSIGNED NOT NULL DEFAULT 0 AFTER sort,
  ADD KEY idx_activity_audience (audience_user_id);
