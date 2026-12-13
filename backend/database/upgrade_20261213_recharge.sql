-- 回生点充值：套餐 + 充值订单
-- 用法：mysql ... echox < upgrade_20261213_recharge.sql

CREATE TABLE IF NOT EXISTS `recharge_packages` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(60) NOT NULL DEFAULT '',
  `coin` INT NOT NULL DEFAULT 0,
  `bonus` INT NOT NULL DEFAULT 0,
  `price` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `tag` VARCHAR(20) NOT NULL DEFAULT '',
  `hot` TINYINT NOT NULL DEFAULT 0,
  `sort` INT NOT NULL DEFAULT 0,
  `status` TINYINT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`, `sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `recharge_orders` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_no` VARCHAR(32) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `package_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `title` VARCHAR(60) NOT NULL DEFAULT '',
  `coin` INT NOT NULL DEFAULT 0,
  `bonus` INT NOT NULL DEFAULT 0,
  `amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `pay_method` VARCHAR(20) NOT NULL DEFAULT 'wechat',
  `status` TINYINT NOT NULL DEFAULT 0,
  `remark` VARCHAR(200) NOT NULL DEFAULT '',
  `admin_id` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `paid_at` DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_order_no` (`order_no`),
  KEY `idx_user` (`user_id`, `id`),
  KEY `idx_status` (`status`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 默认套餐（后台可随时增删改）
INSERT INTO `recharge_packages` (`title`, `coin`, `bonus`, `price`, `tag`, `hot`, `sort`, `status`, `created_at`)
SELECT '100 回生点', 100, 0, 6.00, '', 0, 10, 1, NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `recharge_packages` LIMIT 1);

INSERT INTO `recharge_packages` (`title`, `coin`, `bonus`, `price`, `tag`, `hot`, `sort`, `status`, `created_at`)
SELECT '300 回生点', 300, 20, 18.00, '', 0, 20, 1, NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `recharge_packages` WHERE `coin` = 300 LIMIT 1);

INSERT INTO `recharge_packages` (`title`, `coin`, `bonus`, `price`, `tag`, `hot`, `sort`, `status`, `created_at`)
SELECT '600 回生点', 600, 60, 30.00, '热销', 1, 30, 1, NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `recharge_packages` WHERE `coin` = 600 LIMIT 1);

INSERT INTO `recharge_packages` (`title`, `coin`, `bonus`, `price`, `tag`, `hot`, `sort`, `status`, `created_at`)
SELECT '1280 回生点', 1280, 180, 68.00, '超值', 0, 40, 1, NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `recharge_packages` WHERE `coin` = 1280 LIMIT 1);

-- 充值基础配置
INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'recharge_enabled', '1', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'recharge_enabled');

INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'recharge_ratio', '5', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'recharge_ratio');

INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'recharge_min', '1', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'recharge_min');

INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'recharge_max', '2000', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'recharge_max');

INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'recharge_note', '充值后回生点实时到账，可用于兑换商城商品、打赏与购买源码', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'recharge_note');
