-- 社区等级（Bilibili LV0-LV6 经验体系）：users 等级字段 + level_exp_logs 经验流水（可重复执行）

SET @db := DATABASE();

-- 记录执行前是否已有 exp 字段：只在首次加字段时把老账号迁移为已转正
SET @had := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'exp');

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'exp');
SET @s := IF(@c = 0, 'ALTER TABLE `users` ADD COLUMN `exp` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''社区等级经验值'' AFTER `vip_level`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'level');
SET @s := IF(@c = 0, 'ALTER TABLE `users` ADD COLUMN `level` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''社区等级 LV0-LV6'' AFTER `exp`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'level_verified');
SET @s := IF(@c = 0, 'ALTER TABLE `users` ADD COLUMN `level_verified` TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''是否通过转正答题'' AFTER `level`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

CREATE TABLE IF NOT EXISTS `level_exp_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `action` VARCHAR(32) NOT NULL DEFAULT '' COMMENT 'login/watch/share/coin/verify/bind_email/reward_in',
  `amount` INT NOT NULL DEFAULT 0 COMMENT '获得的经验值',
  `day` DATE NOT NULL,
  `note` VARCHAR(160) NOT NULL DEFAULT '',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_level_user_day` (`user_id`, `day`),
  KEY `idx_level_user_action_day` (`user_id`, `action`, `day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='社区等级经验流水';

-- 老账号默认视为已通过转正（正式会员 LV1）；新注册账号从 LV0 开始、答题转正
SET @s := IF(@had = 0, 'UPDATE `users` SET `level_verified` = 1, `level` = GREATEST(`level`, 1) WHERE `status` = 1', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
