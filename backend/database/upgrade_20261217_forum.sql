-- 论坛（Echox 社区）：节点 / 帖子 / 回复 / 点赞
CREATE TABLE IF NOT EXISTS `forum_nodes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(40) NOT NULL,
  `slug` VARCHAR(40) NOT NULL DEFAULT '',
  `description` VARCHAR(160) NOT NULL DEFAULT '',
  `color` VARCHAR(16) NOT NULL DEFAULT '#2563eb',
  `sort` INT NOT NULL DEFAULT 0,
  `active` TINYINT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_slug` (`slug`),
  KEY `idx_sort` (`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `forum_topics` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `node_id` INT UNSIGNED NOT NULL,
  `title` VARCHAR(120) NOT NULL,
  `content` MEDIUMTEXT,
  `views` INT NOT NULL DEFAULT 0,
  `likes_count` INT NOT NULL DEFAULT 0,
  `replies_count` INT NOT NULL DEFAULT 0,
  `pinned` TINYINT NOT NULL DEFAULT 0,
  `last_reply_at` DATETIME DEFAULT NULL,
  `last_reply_user_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `status` TINYINT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_node_status` (`node_id`, `status`),
  KEY `idx_user` (`user_id`),
  KEY `idx_created` (`created_at`),
  KEY `idx_last_reply` (`last_reply_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `forum_replies` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `topic_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `content` TEXT,
  `floor` INT NOT NULL DEFAULT 1,
  `likes_count` INT NOT NULL DEFAULT 0,
  `status` TINYINT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_topic_floor` (`topic_id`, `floor`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `forum_likes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `target_type` VARCHAR(8) NOT NULL,
  `target_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_target` (`user_id`, `target_type`, `target_id`),
  KEY `idx_target` (`target_type`, `target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 默认节点（可后台后续扩展；按 slug 幂等）
INSERT INTO `forum_nodes` (`name`, `slug`, `description`, `color`, `sort`) VALUES
  ('综合讨论', 'general', '聊聊开发、产品与日常', '#2563eb', 10),
  ('技术交流', 'tech', '前后端、移动端与工程实践', '#0f766e', 20),
  ('创意分享', 'create', '有意思的点子与作品', '#7c3aed', 30),
  ('求助问答', 'qna', '遇到问题就来这里问', '#b45309', 40),
  ('开源资讯', 'news', '开源项目与行业动态', '#be123c', 50),
  ('闲聊灌水', 'chat', '轻松一点，随便聊聊', '#475569', 60)
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `description` = VALUES(`description`),
  `color` = VALUES(`color`),
  `sort` = VALUES(`sort`);
