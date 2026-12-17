-- 论坛 v2：图片帖 / 精华 / 审核状态 / 收藏（可重复执行：列已存在则跳过）

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'forum_topics' AND COLUMN_NAME = 'images');
SET @s := IF(@c = 0, 'ALTER TABLE `forum_topics` ADD COLUMN `images` TEXT NULL COMMENT ''图集 JSON 数组（论坛图片相对 uploads 路径或 https 地址）'' AFTER `content`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'forum_topics' AND COLUMN_NAME = 'essence');
SET @s := IF(@c = 0, 'ALTER TABLE `forum_topics` ADD COLUMN `essence` TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''精华 1 是'' AFTER `pinned`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'forum_topics' AND COLUMN_NAME = 'audit_status');
SET @s := IF(@c = 0, 'ALTER TABLE `forum_topics` ADD COLUMN `audit_status` TINYINT(1) NOT NULL DEFAULT 1 COMMENT ''审核状态：0 待审核 1 已通过 2 已拒绝'' AFTER `essence`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'forum_topics' AND COLUMN_NAME = 'audit_reason');
SET @s := IF(@c = 0, 'ALTER TABLE `forum_topics` ADD COLUMN `audit_reason` VARCHAR(255) NOT NULL DEFAULT '''' COMMENT ''审核拒绝理由'' AFTER `audit_status`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
CREATE TABLE IF NOT EXISTS `forum_favorites` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `topic_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_forum_fav_user_topic` (`user_id`, `topic_id`),
  KEY `idx_forum_fav_topic` (`topic_id`),
  KEY `idx_forum_fav_user_time` (`user_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='论坛帖子收藏';
