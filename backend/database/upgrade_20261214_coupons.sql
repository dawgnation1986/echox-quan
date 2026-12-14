-- 优惠券（积分券 / 余额券分开）+ 通知附件
-- 用法：mysql -h127.0.0.1 -P3307 -uechox -p echox < upgrade_20261214_coupons.sql（可重复执行）

SET @db := DATABASE();

-- ① 券模板
CREATE TABLE IF NOT EXISTS `coupons` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(60) NOT NULL DEFAULT '',
  `scope` VARCHAR(12) NOT NULL DEFAULT 'all' COMMENT 'source/goods/all',
  `currency` VARCHAR(8) NOT NULL DEFAULT 'coin' COMMENT 'coin=积分券 balance=余额券',
  `kind` VARCHAR(12) NOT NULL DEFAULT 'cash' COMMENT 'cash=立减 discount=折扣',
  `value` DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT 'cash 为减免额；discount 为折扣率（90=9折）',
  `min_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT '门槛，按券的币种计',
  `total` INT NOT NULL DEFAULT 0 COMMENT '发行上限，0=不限',
  `issued` INT NOT NULL DEFAULT 0,
  `per_user` INT NOT NULL DEFAULT 1,
  `start_at` DATETIME NULL DEFAULT NULL,
  `end_at` DATETIME NULL DEFAULT NULL,
  `purchasable` TINYINT NOT NULL DEFAULT 0,
  `price` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `buy_currency` VARCHAR(8) NOT NULL DEFAULT 'coin',
  `status` TINYINT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ② 用户卡包
CREATE TABLE IF NOT EXISTS `user_coupons` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `coupon_id` INT UNSIGNED NOT NULL,
  `status` TINYINT NOT NULL DEFAULT 0 COMMENT '0 未用 1 已用 2 已过期',
  `source` VARCHAR(12) NOT NULL DEFAULT 'admin' COMMENT 'admin/buy/notify/task',
  `expire_at` DATETIME NULL DEFAULT NULL,
  `used_at` DATETIME NULL DEFAULT NULL,
  `order_type` VARCHAR(16) NOT NULL DEFAULT '',
  `order_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`, `status`, `id`),
  KEY `idx_coupon` (`coupon_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ③ 订单记录用券与减免
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'source_orders' AND COLUMN_NAME = 'coupon_id');
SET @sql := IF(@has = 0,
  'ALTER TABLE `source_orders` ADD COLUMN `coupon_id` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `price_balance`, ADD COLUMN `coupon_discount` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `coupon_id`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'coupon_id');
SET @sql := IF(@has = 0,
  'ALTER TABLE `orders` ADD COLUMN `coupon_id` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `amount_balance`, ADD COLUMN `coupon_discount` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `coupon_id`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ④ 通知附件（游戏邮件式）
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'attach_type');
SET @sql := IF(@has = 0,
  'ALTER TABLE `notifications`
     ADD COLUMN `attach_type` VARCHAR(16) NOT NULL DEFAULT '''' AFTER `content`,
     ADD COLUMN `attach_value` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `attach_type`,
     ADD COLUMN `attach_coupon` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `attach_value`,
     ADD COLUMN `attach_text` VARCHAR(200) NOT NULL DEFAULT '''' AFTER `attach_coupon`,
     ADD COLUMN `claimed` TINYINT NOT NULL DEFAULT 0 AFTER `attach_text`,
     ADD COLUMN `claim_at` DATETIME NULL DEFAULT NULL AFTER `claimed`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ⑤ 默认券（方便先看到效果，后台可删）
INSERT INTO `coupons` (`title`, `scope`, `currency`, `kind`, `value`, `min_amount`, `total`, `per_user`, `end_at`, `status`, `created_at`)
SELECT '源码 9 折券', 'source', 'coin', 'discount', 90, 0, 0, 3, DATE_ADD(NOW(), INTERVAL 30 DAY), 1, NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `coupons` LIMIT 1);

INSERT INTO `coupons` (`title`, `scope`, `currency`, `kind`, `value`, `min_amount`, `total`, `per_user`, `end_at`, `status`, `created_at`)
SELECT '余额满 20 减 5', 'all', 'balance', 'cash', 5.00, 20.00, 0, 2, DATE_ADD(NOW(), INTERVAL 30 DAY), 1, NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `coupons` WHERE `currency` = 'balance' LIMIT 1);

INSERT INTO `coupons` (`title`, `scope`, `currency`, `kind`, `value`, `min_amount`, `total`, `per_user`, `end_at`, `purchasable`, `price`, `buy_currency`, `status`, `created_at`)
SELECT '商城 8 折券（可购买）', 'goods', 'coin', 'discount', 80, 100, 200, 1, DATE_ADD(NOW(), INTERVAL 15 DAY), 1, 50.00, 'coin', 1, NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM `coupons` WHERE `purchasable` = 1 LIMIT 1);
