-- 客服会话：按订单隔离的会话 + 总对话
-- 用法：mysql ... echox < upgrade_20261213_service_sessions.sql

CREATE TABLE IF NOT EXISTS `service_sessions` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `service_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `session_key` VARCHAR(40) NOT NULL DEFAULT 'general',
  `order_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `title` VARCHAR(80) NOT NULL DEFAULT '',
  `last_message` VARCHAR(255) NOT NULL DEFAULT '',
  `last_at` DATETIME NULL DEFAULT NULL,
  `user_unread` INT NOT NULL DEFAULT 0,
  `service_unread` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_user_session` (`user_id`, `session_key`),
  KEY `idx_last` (`last_at`),
  KEY `idx_order` (`order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `service_messages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_id` INT UNSIGNED NOT NULL,
  `from_id` INT UNSIGNED NOT NULL,
  `to_id` INT UNSIGNED NOT NULL,
  `content` TEXT NOT NULL,
  `msg_type` VARCHAR(16) NOT NULL DEFAULT 'text',
  `order_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `read_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_session` (`session_id`, `id`),
  KEY `idx_unread` (`session_id`, `read_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
