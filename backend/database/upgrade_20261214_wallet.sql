-- 余额体系：现金余额 + 双币种定价 + 到账类型
-- 用法：mysql -h127.0.0.1 -P3307 -uechox -p echox < upgrade_20261214_wallet.sql（可重复执行）

SET @db := DATABASE();

-- ① users.balance：现金余额（元），与回生点分开记账
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'balance');
SET @sql := IF(@has = 0,
  'ALTER TABLE `users` ADD COLUMN `balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `coin`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ② sources 定价币种：coin=回生点 / balance=余额
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'sources' AND COLUMN_NAME = 'price_currency');
SET @sql := IF(@has = 0,
  'ALTER TABLE `sources` ADD COLUMN `price_currency` VARCHAR(8) NOT NULL DEFAULT ''coin'' AFTER `price`, ADD COLUMN `price_balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `price_currency`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ③ recharge_packages：套餐到账类型
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'recharge_packages' AND COLUMN_NAME = 'credit_type');
SET @sql := IF(@has = 0,
  'ALTER TABLE `recharge_packages` ADD COLUMN `credit_type` VARCHAR(8) NOT NULL DEFAULT ''coin'' AFTER `bonus`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ④ recharge_orders：这笔充值到账给什么
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'recharge_orders' AND COLUMN_NAME = 'credit_type');
SET @sql := IF(@has = 0,
  'ALTER TABLE `recharge_orders` ADD COLUMN `credit_type` VARCHAR(8) NOT NULL DEFAULT ''coin'' AFTER `bonus`, ADD COLUMN `balance_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `credit_type`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ⑤ 余额流水（与回生点 coin_logs 分开，避免串账）
CREATE TABLE IF NOT EXISTS `balance_logs` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` INT UNSIGNED NOT NULL,
  `type` VARCHAR(20) NOT NULL DEFAULT '',
  `title` VARCHAR(120) NOT NULL DEFAULT '',
  `amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ⑥ 余额充值套餐示例（到账余额，1 元 = 1 元余额）
INSERT INTO `recharge_packages` (`title`, `coin`, `bonus`, `credit_type`, `price`, `tag`, `hot`, `sort`, `status`, `created_at`)
SELECT '余额充值 ￥10', 0, 0, 'balance', 10.00, '', 0, 5, 1, NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `recharge_packages` WHERE `credit_type` = 'balance' LIMIT 1);

-- ⑦ 兑换比例（余额 → 回生点），沿用 recharge_ratio 作为默认
INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'wallet_exchange_enabled', '1', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'wallet_exchange_enabled');

INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'wallet_exchange_min', '1', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'wallet_exchange_min');

-- ⑧ 源码订单记录币种与余额实付
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'source_orders' AND COLUMN_NAME = 'price_currency');
SET @sql := IF(@has = 0,
  'ALTER TABLE `source_orders` ADD COLUMN `price_currency` VARCHAR(8) NOT NULL DEFAULT ''coin'' AFTER `price`, ADD COLUMN `price_balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `price_currency`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
