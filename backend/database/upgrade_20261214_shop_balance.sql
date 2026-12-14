-- 商品支持余额定价 + 余额兑换比例可配
-- 用法：mysql -h127.0.0.1 -P3307 -uechox -p echox < upgrade_20261214_shop_balance.sql（可重复执行）

SET @db := DATABASE();

-- ① goods：定价币种与余额售价
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'goods' AND COLUMN_NAME = 'price_currency');
SET @sql := IF(@has = 0,
  'ALTER TABLE `goods` ADD COLUMN `price_currency` VARCHAR(8) NOT NULL DEFAULT ''coin'' AFTER `price`, ADD COLUMN `price_balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `price_currency`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ② orders：记录这笔订单用哪种币结算
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'price_currency');
SET @sql := IF(@has = 0,
  'ALTER TABLE `orders` ADD COLUMN `price_currency` VARCHAR(8) NOT NULL DEFAULT ''coin'' AFTER `amount`, ADD COLUMN `price_balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `price_currency`, ADD COLUMN `amount_balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER `price_balance`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ③ 兑换比例：留空或 0 时退回 recharge_ratio（历史上两者共用一个比例）
INSERT INTO `app_config` (`k`, `v`, `updated_at`)
SELECT 'wallet_exchange_ratio', '5', NOW() FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `app_config` WHERE `k` = 'wallet_exchange_ratio');
