-- 打赏留言（幂等）
SET @has_message := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rewards' AND COLUMN_NAME = 'message'
);
SET @sql := IF(@has_message = 0,
  'ALTER TABLE rewards ADD COLUMN message VARCHAR(60) NOT NULL DEFAULT "" AFTER amount',
  'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
