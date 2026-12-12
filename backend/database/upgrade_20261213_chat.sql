SET NAMES utf8mb4;
USE `echox`;

-- 群聊消息点赞
CREATE TABLE IF NOT EXISTS `message_likes` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `message_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_message_user` (`message_id`,`user_id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 群聊公告（后台可在 app_config 里改 chat_notice）
INSERT IGNORE INTO `app_config` (`k`, `v`) VALUES ('chat_notice', '');
