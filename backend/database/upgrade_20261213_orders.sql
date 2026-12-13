-- 订单物流信息 + 通知关联订单 + 客服配置
-- 用法：mysql ... echox < upgrade_20261213_orders.sql（可重复执行）

SET @db := DATABASE();

-- orders：快递公司与运单号（后台可填，APP 订单详情展示）
SET @has_tracking := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'tracking_no'
);
SET @sql := IF(
  @has_tracking = 0,
  'ALTER TABLE `orders` ADD COLUMN `express_company` VARCHAR(30) NOT NULL DEFAULT '''' AFTER `contact`, ADD COLUMN `tracking_no` VARCHAR(64) NOT NULL DEFAULT '''' AFTER `express_company`',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- sources：发布类型（source=源码，app=APP 安装包）
SET @has_kind := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'sources' AND COLUMN_NAME = 'kind'
);
SET @sql := IF(
  @has_kind = 0,
  'ALTER TABLE `sources` ADD COLUMN `kind` VARCHAR(12) NOT NULL DEFAULT ''source'' AFTER `type_id`',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- notifications：关联订单，点通知可以直接打开订单详情
SET @has_order_id := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'order_id'
);
SET @sql := IF(
  @has_order_id = 0,
  'ALTER TABLE `notifications` ADD COLUMN `order_id` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `comment_id`',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 客服配置默认值（后台「更新与镜像 - 客服设置」可改）
INSERT INTO `app_config` (`k`, `v`) VALUES
  ('service_title', 'Echox 官方客服'),
  ('service_desc', '下单、发货、物流与售后问题都可以联系我们'),
  ('service_hours', '每天 9:00 - 22:00'),
  ('service_qq', ''),
  ('service_wechat', ''),
  ('service_link', ''),
  ('service_notice', '请选择需要咨询的订单，客服会按订单号为你处理'),
  ('service_user_id', '1'),
  ('update_github_repo', 'dawgnation1986/echox-quan')
ON DUPLICATE KEY UPDATE `k` = `k`;
