-- 送礼 + 红包封面：gifts 表、消息挂 gift_id、红包封面样式（可重复执行）

CREATE TABLE IF NOT EXISTS `gifts` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `from_id` INT UNSIGNED NOT NULL COMMENT '赠送人',
  `to_id` INT UNSIGNED NOT NULL COMMENT '收礼人',
  `goods_id` INT UNSIGNED NOT NULL COMMENT '商城商品ID',
  `goods_name` VARCHAR(80) NOT NULL DEFAULT '',
  `cover` VARCHAR(255) NOT NULL DEFAULT '',
  `description` VARCHAR(255) NOT NULL DEFAULT '',
  `price` INT NOT NULL DEFAULT 0 COMMENT '原价（回生点，余额商品为 0）',
  `price_currency` VARCHAR(8) NOT NULL DEFAULT 'coin' COMMENT 'coin 回生点 / balance 余额',
  `price_balance` DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT '原价（余额）',
  `note` VARCHAR(60) NOT NULL DEFAULT '送你一份心意' COMMENT '附言',
  `status` TINYINT NOT NULL DEFAULT 0 COMMENT '0 待收下 1 已收下 2 过期退回',
  `address` VARCHAR(255) NOT NULL DEFAULT '',
  `contact` VARCHAR(60) NOT NULL DEFAULT '',
  `order_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '收下后生成的商城订单ID',
  `claimed_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_from` (`from_id`),
  KEY `idx_to` (`to_id`),
  KEY `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='私信礼物';

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'red_packets' AND COLUMN_NAME = 'cover');
SET @s := IF(@c = 0, 'ALTER TABLE `red_packets` ADD COLUMN `cover` VARCHAR(255) NOT NULL DEFAULT ''default'' COMMENT ''红包封面：default/gold/rose/ocean 或自定义封面图片路径'' AFTER `greeting`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'gift_id');
SET @s := IF(@c = 0, 'ALTER TABLE `messages` ADD COLUMN `gift_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''关联礼物ID，0 为普通消息'' AFTER `red_packet_id`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'direct_messages' AND COLUMN_NAME = 'gift_id');
SET @s := IF(@c = 0, 'ALTER TABLE `direct_messages` ADD COLUMN `gift_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''关联礼物ID，0 为普通消息'' AFTER `red_packet_id`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
