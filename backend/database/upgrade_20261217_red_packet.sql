-- 私信 / 群聊红包：红包主表、领取记录，以及消息表挂红包的关联字段（可重复执行）

CREATE TABLE IF NOT EXISTS `red_packets` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `scene` VARCHAR(8) NOT NULL DEFAULT 'dm' COMMENT 'dm 私信 / group 群聊',
  `from_id` INT UNSIGNED NOT NULL COMMENT '发红包的人',
  `to_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '私信接收人，群聊为 0',
  `amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00 COMMENT '红包金额（余额，元）',
  `greeting` VARCHAR(60) NOT NULL DEFAULT '恭喜发财，大吉大利' COMMENT '红包祝福语',
  `status` TINYINT NOT NULL DEFAULT 0 COMMENT '0 待领取 1 已领取 2 已过期退回',
  `claimed_by` INT UNSIGNED NOT NULL DEFAULT 0,
  `claimed_at` DATETIME NULL DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_from` (`from_id`),
  KEY `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='私信/群聊红包';

CREATE TABLE IF NOT EXISTS `red_packet_claims` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `packet_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_red_packet_claim_packet` (`packet_id`),
  KEY `idx_claim_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='红包领取记录（单个红包整包领取）';

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'red_packet_id');
SET @s := IF(@c = 0, 'ALTER TABLE `messages` ADD COLUMN `red_packet_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''关联红包ID，0 为普通消息'' AFTER `type`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'direct_messages' AND COLUMN_NAME = 'red_packet_id');
SET @s := IF(@c = 0, 'ALTER TABLE `direct_messages` ADD COLUMN `red_packet_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''关联红包ID，0 为普通消息'' AFTER `images`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
