-- 论坛 v2：图片帖 / 精华 / 审核状态 / 收藏
ALTER TABLE `forum_topics`
  ADD COLUMN `images` TEXT NULL COMMENT '图集 JSON 数组（论坛图片相对 uploads 路径或 https 地址）' AFTER `content`,
  ADD COLUMN `essence` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '精华 1 是' AFTER `pinned`,
  ADD COLUMN `audit_status` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '审核状态：0 待审核 1 已通过 2 已拒绝' AFTER `essence`,
  ADD COLUMN `audit_reason` VARCHAR(255) NOT NULL DEFAULT '' COMMENT '审核拒绝理由' AFTER `audit_status`;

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
