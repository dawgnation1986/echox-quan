-- 社区等级（Bilibili LV0-LV6 经验体系）：users 等级字段 + level_exp_logs 经验流水（可重复执行）

-- 说明：等级经验全部来自真实用户行为（登录 / 浏览 / 分享 / 投币 / 答题 / 绑定邮箱），
-- 迁移脚本不写入任何初始经验，也不把老账号自动视为已转正：
-- 所有账号从 LV0、0 经验、未转正开始，由用户自己完成转正答题后成为 LV1。
SET @db := DATABASE();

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
