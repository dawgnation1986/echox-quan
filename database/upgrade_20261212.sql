SET NAMES utf8mb4;
USE `echox`;

-- 消息通知
CREATE TABLE IF NOT EXISTS `notifications` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `actor_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `type` VARCHAR(20) NOT NULL DEFAULT 'system',
  `title` VARCHAR(80) NOT NULL DEFAULT '',
  `content` VARCHAR(255) NOT NULL DEFAULT '',
  `source_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `comment_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `is_read` TINYINT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_read` (`user_id`,`is_read`),
  KEY `idx_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 站点配置（后台可改：加速镜像、强制更新等）
CREATE TABLE IF NOT EXISTS `app_config` (
  `k` VARCHAR(64) NOT NULL,
  `v` TEXT,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- APP 版本发布
CREATE TABLE IF NOT EXISTS `app_releases` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `version_code` INT NOT NULL DEFAULT 1,
  `version_name` VARCHAR(24) NOT NULL DEFAULT '1.0.0',
  `notes` TEXT,
  `apk_url` VARCHAR(255) NOT NULL DEFAULT '',
  `file_size` INT NOT NULL DEFAULT 0,
  `force` TINYINT NOT NULL DEFAULT 0,
  `status` TINYINT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_code` (`version_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 后台管理员
CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(32) NOT NULL,
  `password` VARCHAR(255) NOT NULL,
  `nickname` VARCHAR(40) NOT NULL DEFAULT '管理员',
  `role` VARCHAR(16) NOT NULL DEFAULT 'admin',
  `status` TINYINT NOT NULL DEFAULT 1,
  `last_login` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 后台操作日志
CREATE TABLE IF NOT EXISTS `admin_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `admin_name` VARCHAR(40) NOT NULL DEFAULT '',
  `action` VARCHAR(80) NOT NULL DEFAULT '',
  `detail` VARCHAR(500) NOT NULL DEFAULT '',
  `ip` VARCHAR(64) NOT NULL DEFAULT '',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `app_config` (`k`, `v`) VALUES
  ('update_version_code', '1'),
  ('update_version_name', '1.0.0'),
  ('update_notes', '首个正式版本'),
  ('update_apk_url', ''),
  ('update_force', '0'),
  ('update_enabled', '0'),
  ('mirror_urls', '["https://ghproxy.net/","https://gh-proxy.com/","https://gh.llkk.cc/"]'),
  ('mirror_enabled', '1'),
  ('release_hook_token', '')
ON DUPLICATE KEY UPDATE `v` = VALUES(`v`);
