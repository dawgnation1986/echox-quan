-- 易支付接入：充值订单支付字段 + 支付配置
-- 用法：mysql -h127.0.0.1 -P3307 -uechox -p echox < upgrade_20261214_pay.sql（可重复执行）

SET @db := DATABASE();

-- ① 订单渠道类型（易支付 type：alipay / wxpay / qqpay / bank）
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'recharge_orders' AND COLUMN_NAME = 'pay_type');
SET @sql := IF(@has = 0,
  'ALTER TABLE `recharge_orders` ADD COLUMN `pay_type` VARCHAR(16) NOT NULL DEFAULT '''' AFTER `pay_method`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ② 网关流水号
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'recharge_orders' AND COLUMN_NAME = 'trade_no');
SET @sql := IF(@has = 0,
  'ALTER TABLE `recharge_orders` ADD COLUMN `trade_no` VARCHAR(64) NOT NULL DEFAULT '''' AFTER `pay_type`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ③ 回调原始报文（排查用，含 IP 与时间）
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'recharge_orders' AND COLUMN_NAME = 'notify_raw');
SET @sql := IF(@has = 0,
  'ALTER TABLE `recharge_orders` ADD COLUMN `notify_raw` TEXT NULL AFTER `trade_no`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ④ 到账来源：epay=网关回调 / manual=后台确认 / auto=调试自动到账
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'recharge_orders' AND COLUMN_NAME = 'pay_source');
SET @sql := IF(@has = 0,
  'ALTER TABLE `recharge_orders` ADD COLUMN `pay_source` VARCHAR(16) NOT NULL DEFAULT '''' AFTER `notify_raw`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ⑤ 退款标记（status=3 已退款，保留原始到账记录）
SET @has := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'recharge_orders' AND COLUMN_NAME = 'refund_status');
SET @sql := IF(@has = 0,
  'ALTER TABLE `recharge_orders` ADD COLUMN `refund_status` TINYINT NOT NULL DEFAULT 0 AFTER `status`, ADD COLUMN `refund_at` DATETIME NULL DEFAULT NULL AFTER `refund_status`, ADD COLUMN `refund_reason` VARCHAR(200) NOT NULL DEFAULT '''' AFTER `refund_at`',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ⑥ 支付渠道配置（后台「支付设置」维护）
INSERT INTO `app_config` (`k`, `v`, `updated_at`) VALUES
  ('pay_enabled', '1', NOW()),
  ('pay_gateway', 'https://pay.cyru.cn', NOW()),
  ('pay_pid', '', NOW()),
  ('pay_key', '', NOW()),
  ('pay_types', 'alipay|支付宝|扫码或跳转支付宝完成支付', NOW()),
  ('pay_public_base', '', NOW()),
  ('pay_expire_minutes', '30', NOW())
ON DUPLICATE KEY UPDATE `k` = `k`;

-- ⑦ 真实通道接入后必须关掉「下单即到账」调试开关，否则等于白送
UPDATE `app_config` SET `v` = '0', `updated_at` = NOW() WHERE `k` = 'recharge_auto_paid';
