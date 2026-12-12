-- 地址簿 + 回生点流水 + 清理演示数据
-- 用法：mysql ... echox < upgrade_20261213_coin_address.sql

CREATE TABLE IF NOT EXISTS `addresses` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `name` VARCHAR(30) NOT NULL,
  `phone` VARCHAR(20) NOT NULL,
  `province` VARCHAR(30) NOT NULL DEFAULT '',
  `city` VARCHAR(30) NOT NULL DEFAULT '',
  `district` VARCHAR(30) NOT NULL DEFAULT '',
  `detail` VARCHAR(200) NOT NULL,
  `is_default` TINYINT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `coin_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `type` VARCHAR(20) NOT NULL DEFAULT 'other',
  `title` VARCHAR(120) NOT NULL DEFAULT '',
  `amount` INT NOT NULL DEFAULT 0,
  `balance` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 清除演示内容：只保留账号（回生点余额）与源码帖子，其余假数据全部清空
TRUNCATE TABLE `comments`;
TRUNCATE TABLE `comment_likes`;
TRUNCATE TABLE `favorites`;
TRUNCATE TABLE `downloads`;
TRUNCATE TABLE `rewards`;
TRUNCATE TABLE `notes`;
TRUNCATE TABLE `websites`;
TRUNCATE TABLE `orders`;
TRUNCATE TABLE `messages`;
TRUNCATE TABLE `feedbacks`;

UPDATE `sources`
SET `download_count` = 0,
    `view_count` = 0,
    `favorite_count` = 0,
    `comment_count` = 0;

UPDATE `users` SET `heat` = 0;
