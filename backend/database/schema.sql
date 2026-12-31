-- Echox 源码社区 · 完整安装建表脚本（52 张表 + 初始数据）
--
-- 新装：只需导入本文件（安装向导空库时也只跑这一份），一次到位，不用再补跑 upgrade_*.sql。
-- 已有数据的站点升级：不要跑本文件（带 DROP TABLE 会清数据），只按需跑 backend/database/upgrade_*.sql，
-- 或在后台「设置 → 数据检查」里一键补装缺失的表/字段。
-- 约定：以后改表结构，先改这份 schema.sql（新装全量），同时补一份新的 upgrade_YYYYMMDD_*.sql（老站升级用），
-- 并在 schema_manifest.php 登记新增的表/字段。
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `username` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pay_password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `nickname` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `avatar` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `bio` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `coin` int(11) NOT NULL DEFAULT '0',
  `balance` decimal(10,2) NOT NULL DEFAULT '0.00',
  `heat` int(11) NOT NULL DEFAULT '0',
  `vip_level` tinyint(4) NOT NULL DEFAULT '0',
  `exp` int(10) unsigned NOT NULL DEFAULT '0',
  `level` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `level_verified` tinyint(1) NOT NULL DEFAULT '0',
  `role` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'user',
  `vip_expire` datetime DEFAULT NULL,
  `sign_streak` int(11) NOT NULL DEFAULT '0',
  `last_signin` date DEFAULT NULL,
  `invite_code` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `invited_by` int(10) unsigned NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_username` (`username`),
  KEY `idx_heat` (`heat`),
  KEY `idx_users_role` (`role`),
  KEY `idx_users_invite_code` (`invite_code`),
  KEY `idx_users_invited_by` (`invited_by`),
  KEY `idx_users_level` (`level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `level_exp_logs`;
CREATE TABLE `level_exp_logs` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `action` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `amount` int(11) NOT NULL DEFAULT '0',
  `day` date NOT NULL,
  `note` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_level_user_day` (`user_id`,`day`),
  KEY `idx_level_user_action_day` (`user_id`,`action`,`day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `tokens`;
CREATE TABLE `tokens` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `token` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_token` (`token`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `captchas`;
CREATE TABLE `captchas` (
  `ckey` char(32) NOT NULL,
  `code` char(4) NOT NULL,
  `expires_at` datetime NOT NULL,
  PRIMARY KEY (`ckey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `types`;
CREATE TABLE `types` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(32) NOT NULL,
  `slug` varchar(32) NOT NULL,
  `color` varchar(16) NOT NULL DEFAULT '#3b82f6',
  `sort` int(11) NOT NULL DEFAULT '0',
  `active` tinyint(4) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `sources`;
CREATE TABLE `sources` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `type_id` int(10) unsigned NOT NULL DEFAULT '0',
  `kind` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'source',
  `title` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pkg` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `version` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1.0.0',
  `intro` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `detail` mediumtext COLLATE utf8mb4_unicode_ci,
  `cover` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `screenshots` text COLLATE utf8mb4_unicode_ci,
  `file_path` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `file_name` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `file_size` int(11) NOT NULL DEFAULT '0',
  `link_url` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `link_trusted` tinyint(1) NOT NULL DEFAULT '0',
  `download_count` int(11) NOT NULL DEFAULT '0',
  `view_count` int(11) NOT NULL DEFAULT '0',
  `favorite_count` int(11) NOT NULL DEFAULT '0',
  `comment_count` int(11) NOT NULL DEFAULT '0',
  `price` int(11) NOT NULL DEFAULT '0',
  `price_currency` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin',
  `price_balance` decimal(10,2) NOT NULL DEFAULT '0.00',
  `tags` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_type` (`type_id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_hot` (`download_count`),
  KEY `idx_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `comments`;
CREATE TABLE `comments` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `source_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `parent_id` int(10) unsigned NOT NULL DEFAULT '0',
  `content` varchar(600) COLLATE utf8mb4_unicode_ci NOT NULL,
  `images` text COLLATE utf8mb4_unicode_ci COMMENT '图片 JSON 数组',
  `like_count` int(11) NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_source` (`source_id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `comment_likes`;
CREATE TABLE `comment_likes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `comment_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_comment_user` (`comment_id`,`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `favorites`;
CREATE TABLE `favorites` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `source_id` int(10) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_source` (`user_id`,`source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `downloads`;
CREATE TABLE `downloads` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL DEFAULT '0',
  `source_id` int(10) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_source` (`source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `rewards`;
CREATE TABLE `rewards` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `source_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `amount` int(11) NOT NULL,
  `message` varchar(60) NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_source` (`source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `notes`;
CREATE TABLE `notes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `title` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `content` text COLLATE utf8mb4_unicode_ci,
  `color` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#3b82f6',
  `pinned` tinyint(4) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `websites`;
CREATE TABLE `websites` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `url` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `icon` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `description` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `clicks` int(11) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `goods`;
CREATE TABLE `goods` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `cover` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `price` int(11) NOT NULL DEFAULT '0',
  `price_currency` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin',
  `price_balance` decimal(10,2) NOT NULL DEFAULT '0.00',
  `stock` int(11) NOT NULL DEFAULT '0',
  `category` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '数码',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `orders`;
CREATE TABLE `orders` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `order_no` varchar(32) NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `goods_id` int(10) unsigned NOT NULL,
  `goods_name` varchar(80) NOT NULL,
  `cover` varchar(255) NOT NULL DEFAULT '',
  `price` int(11) NOT NULL DEFAULT '0',
  `quantity` int(11) NOT NULL DEFAULT '1',
  `amount` int(11) NOT NULL DEFAULT '0',
  `price_currency` varchar(8) NOT NULL DEFAULT 'coin',
  `price_balance` decimal(10,2) NOT NULL DEFAULT '0.00',
  `amount_balance` decimal(10,2) NOT NULL DEFAULT '0.00',
  `coupon_id` int(10) unsigned NOT NULL DEFAULT '0',
  `coupon_discount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `status` tinyint(4) NOT NULL DEFAULT '0',
  `address` varchar(255) NOT NULL DEFAULT '',
  `contact` varchar(60) NOT NULL DEFAULT '',
  `express_company` varchar(30) NOT NULL DEFAULT '',
  `tracking_no` varchar(64) NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_order_no` (`order_no`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `messages`;
CREATE TABLE `messages` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `content` varchar(600) COLLATE utf8mb4_unicode_ci NOT NULL,
  `images` text COLLATE utf8mb4_unicode_ci COMMENT '图片 JSON 数组',
  `type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'text',
  `red_packet_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '关联红包ID，0 为普通消息',
  `gift_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '关联礼物ID，0 为普通消息',
  `voice` text COLLATE utf8mb4_unicode_ci COMMENT '语音 JSON：{path,duration}',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `feedbacks`;
CREATE TABLE `feedbacks` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL DEFAULT '0',
  `type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '建议',
  `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `contact` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `reply` text COLLATE utf8mb4_unicode_ci,
  `status` tinyint(4) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `announcements`;
CREATE TABLE `announcements` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` text COLLATE utf8mb4_unicode_ci,
  `level` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'notice',
  `active` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `addresses`;
CREATE TABLE `addresses` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `name` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `phone` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `province` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `city` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `district` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `detail` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_default` tinyint(4) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `coin_logs`;
CREATE TABLE `coin_logs` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'other',
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `amount` int(11) NOT NULL DEFAULT '0',
  `balance` int(11) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `activities`;
CREATE TABLE `activities` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(80) NOT NULL,
  `subtitle` varchar(160) NOT NULL DEFAULT '',
  `cover` varchar(255) NOT NULL DEFAULT '',
  `kind` varchar(16) NOT NULL DEFAULT 'post',
  `content` mediumtext,
  `images` text,
  `cost_coin` int(10) unsigned NOT NULL DEFAULT '0',
  `per_day` tinyint(3) unsigned NOT NULL DEFAULT '0',
  `start_at` datetime DEFAULT NULL,
  `end_at` datetime DEFAULT NULL,
  `status` tinyint(3) unsigned NOT NULL DEFAULT '1',
  `sort` int(11) NOT NULL DEFAULT '0',
  `audience_user_id` int(10) unsigned NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_activities_status` (`status`,`sort`),
  KEY `idx_activity_audience` (`audience_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `activity_logs`;
CREATE TABLE `activity_logs` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `activity_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `prize_id` int(10) unsigned NOT NULL DEFAULT '0',
  `prize_name` varchar(60) NOT NULL DEFAULT '',
  `kind` varchar(16) NOT NULL DEFAULT '',
  `value` decimal(12,2) NOT NULL DEFAULT '0.00',
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_logs_activity` (`activity_id`,`created_at`),
  KEY `idx_logs_user` (`user_id`,`activity_id`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `activity_prizes`;
CREATE TABLE `activity_prizes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `activity_id` int(10) unsigned NOT NULL,
  `name` varchar(60) NOT NULL,
  `kind` varchar(16) NOT NULL DEFAULT 'none',
  `value` decimal(12,2) NOT NULL DEFAULT '0.00',
  `coupon_id` int(10) unsigned NOT NULL DEFAULT '0',
  `weight` int(10) unsigned NOT NULL DEFAULT '10',
  `stock` int(11) NOT NULL DEFAULT '-1',
  `issued` int(10) unsigned NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `idx_prizes_activity` (`activity_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `admin_logs`;
CREATE TABLE `admin_logs` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `admin_id` int(10) unsigned NOT NULL DEFAULT '0',
  `admin_name` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `action` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `detail` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `ip` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `admin_roles`;
CREATE TABLE `admin_roles` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(40) NOT NULL,
  `code` varchar(32) NOT NULL,
  `permissions` text,
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_roles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `admin_sso`;
CREATE TABLE `admin_sso` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL DEFAULT '0',
  `token` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `used` tinyint(1) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_sso_token` (`token`),
  KEY `idx_admin_sso_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `admin_users`;
CREATE TABLE `admin_users` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL DEFAULT '0',
  `username` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nickname` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '管理员',
  `role` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'admin',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `last_login` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_username` (`username`),
  KEY `idx_admin_users_uid` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `app_config`;
CREATE TABLE `app_config` (
  `k` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `v` text COLLATE utf8mb4_unicode_ci,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `app_releases`;
CREATE TABLE `app_releases` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `version_code` int(11) NOT NULL DEFAULT '1',
  `version_name` varchar(24) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1.0.0',
  `notes` text COLLATE utf8mb4_unicode_ci,
  `apk_url` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `file_size` int(11) NOT NULL DEFAULT '0',
  `force` tinyint(4) NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_code` (`version_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `balance_logs`;
CREATE TABLE `balance_logs` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `balance` decimal(10,2) NOT NULL DEFAULT '0.00',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `coupons`;
CREATE TABLE `coupons` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `scope` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'all' COMMENT 'source/goods/all',
  `currency` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin' COMMENT 'coin=积分券 balance=余额券',
  `kind` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'cash' COMMENT 'cash=立减 discount=折扣',
  `value` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT 'cash 为减免额；discount 为折扣率（90=9折）',
  `min_amount` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT '门槛，按券的币种计',
  `total` int(11) NOT NULL DEFAULT '0' COMMENT '发行上限，0=不限',
  `issued` int(11) NOT NULL DEFAULT '0',
  `per_user` int(11) NOT NULL DEFAULT '1',
  `start_at` datetime DEFAULT NULL,
  `end_at` datetime DEFAULT NULL,
  `purchasable` tinyint(4) NOT NULL DEFAULT '0',
  `price` decimal(10,2) NOT NULL DEFAULT '0.00',
  `buy_currency` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `direct_messages`;
CREATE TABLE `direct_messages` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `from_id` int(10) unsigned NOT NULL,
  `to_id` int(10) unsigned NOT NULL,
  `content` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `images` text COLLATE utf8mb4_unicode_ci COMMENT '图片 JSON 数组',
  `red_packet_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '关联红包ID，0 为普通消息',
  `gift_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '关联礼物ID，0 为普通消息',
  `voice` text COLLATE utf8mb4_unicode_ci COMMENT '语音 JSON：{path,duration}',
  `type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'text' COMMENT '消息类型：text 普通 / voice 语音 / red_packet 红包 / red_packet_tip 领取提示 / gift 礼物',
  `read_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_to_read` (`to_id`,`read_at`),
  KEY `idx_from_to` (`from_id`,`to_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `express_cache`;
CREATE TABLE `express_cache` (
  `no` varchar(64) NOT NULL,
  `company` varchar(16) NOT NULL DEFAULT '',
  `ok` tinyint(1) NOT NULL DEFAULT '0',
  `payload` mediumtext,
  `fetched_at` datetime NOT NULL,
  PRIMARY KEY (`no`,`company`),
  KEY `idx_express_fetched` (`fetched_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `follows`;
CREATE TABLE `follows` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `target_id` int(10) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_target` (`user_id`,`target_id`),
  KEY `idx_target` (`target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `forum_banners`;
CREATE TABLE `forum_banners` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `badge` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '左上角胶囊文字，可空',
  `title` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '标题，支持换行',
  `subtitle` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '副标题，可空',
  `image` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '背景图（相对 uploads 路径，如 banners/xxx.jpg），可空走渐变',
  `link` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '跳转：https://… 或 forum:compose / forum:node:2 / forum:topic:1 / forum:search',
  `sort_order` int(11) NOT NULL DEFAULT '0' COMMENT '排序权重，数字越大越靠前',
  `status` tinyint(1) NOT NULL DEFAULT '1' COMMENT '1 展示 0 隐藏',
  `created_at` datetime DEFAULT NULL,
  `updated_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_banner_show` (`status`,`sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='论坛首页横幅';

DROP TABLE IF EXISTS `forum_favorites`;
CREATE TABLE `forum_favorites` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `topic_id` int(10) unsigned NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_forum_fav_user_topic` (`user_id`,`topic_id`),
  KEY `idx_forum_fav_topic` (`topic_id`),
  KEY `idx_forum_fav_user_time` (`user_id`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='论坛帖子收藏';

DROP TABLE IF EXISTS `forum_likes`;
CREATE TABLE `forum_likes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `target_type` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL,
  `target_id` int(10) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_target` (`user_id`,`target_type`,`target_id`),
  KEY `idx_target` (`target_type`,`target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `forum_nodes`;
CREATE TABLE `forum_nodes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `slug` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `description` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `color` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#2563eb',
  `sort` int(11) NOT NULL DEFAULT '0',
  `active` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_slug` (`slug`),
  KEY `idx_sort` (`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `forum_replies`;
CREATE TABLE `forum_replies` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `topic_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `content` text COLLATE utf8mb4_unicode_ci,
  `images` text COLLATE utf8mb4_unicode_ci COMMENT '图片 JSON 数组',
  `floor` int(11) NOT NULL DEFAULT '1',
  `parent_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '楼中楼父回复ID，0为直接回复',
  `likes_count` int(11) NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_topic_floor` (`topic_id`,`floor`),
  KEY `idx_user` (`user_id`),
  KEY `idx_reply_parent` (`topic_id`,`parent_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `forum_topics`;
CREATE TABLE `forum_topics` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `node_id` int(10) unsigned NOT NULL,
  `title` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` mediumtext COLLATE utf8mb4_unicode_ci,
  `images` text COLLATE utf8mb4_unicode_ci COMMENT '图集 JSON 数组（论坛图片相对 uploads 路径或 https 地址）',
  `views` int(11) NOT NULL DEFAULT '0',
  `likes_count` int(11) NOT NULL DEFAULT '0',
  `replies_count` int(11) NOT NULL DEFAULT '0',
  `pinned` tinyint(4) NOT NULL DEFAULT '0',
  `essence` tinyint(1) NOT NULL DEFAULT '0' COMMENT '精华 1 是',
  `audit_status` tinyint(1) NOT NULL DEFAULT '1' COMMENT '审核状态：0 待审核 1 已通过 2 已拒绝',
  `audit_reason` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '审核拒绝理由',
  `last_reply_at` datetime DEFAULT NULL,
  `last_reply_user_id` int(10) unsigned NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_node_status` (`node_id`,`status`),
  KEY `idx_user` (`user_id`),
  KEY `idx_created` (`created_at`),
  KEY `idx_last_reply` (`last_reply_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `login_days`;
CREATE TABLE `login_days` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `day` date NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_user_day` (`user_id`,`day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP TABLE IF EXISTS `message_likes`;
CREATE TABLE `message_likes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `message_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_message_user` (`message_id`,`user_id`),
  KEY `idx_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `notifications`;
CREATE TABLE `notifications` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `actor_id` int(10) unsigned NOT NULL DEFAULT '0',
  `type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'system',
  `title` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `content` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `attach_type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `attach_value` decimal(10,2) NOT NULL DEFAULT '0.00',
  `attach_coupon` int(10) unsigned NOT NULL DEFAULT '0',
  `attach_text` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `claimed` tinyint(4) NOT NULL DEFAULT '0',
  `claim_at` datetime DEFAULT NULL,
  `images` text COLLATE utf8mb4_unicode_ci,
  `source_id` int(10) unsigned NOT NULL DEFAULT '0',
  `comment_id` int(10) unsigned NOT NULL DEFAULT '0',
  `order_id` int(10) unsigned NOT NULL DEFAULT '0',
  `is_read` tinyint(4) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user_read` (`user_id`,`is_read`),
  KEY `idx_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `recharge_orders`;
CREATE TABLE `recharge_orders` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `order_no` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `package_id` int(10) unsigned NOT NULL DEFAULT '0',
  `title` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `coin` int(11) NOT NULL DEFAULT '0',
  `bonus` int(11) NOT NULL DEFAULT '0',
  `credit_type` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin',
  `balance_amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `pay_method` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'wechat',
  `pay_type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `trade_no` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `notify_raw` text COLLATE utf8mb4_unicode_ci,
  `pay_source` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `status` tinyint(4) NOT NULL DEFAULT '0',
  `refund_status` tinyint(4) NOT NULL DEFAULT '0',
  `refund_at` datetime DEFAULT NULL,
  `refund_reason` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `remark` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `admin_id` int(10) unsigned NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `paid_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_order_no` (`order_no`),
  KEY `idx_user` (`user_id`,`id`),
  KEY `idx_status` (`status`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `recharge_packages`;
CREATE TABLE `recharge_packages` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `title` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `coin` int(11) NOT NULL DEFAULT '0',
  `bonus` int(11) NOT NULL DEFAULT '0',
  `credit_type` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin',
  `price` decimal(10,2) NOT NULL DEFAULT '0.00',
  `tag` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `hot` tinyint(4) NOT NULL DEFAULT '0',
  `sort` int(11) NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_status` (`status`,`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `red_packet_claims`;
CREATE TABLE `red_packet_claims` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `packet_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_red_packet_claim_packet` (`packet_id`),
  KEY `idx_claim_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='红包领取记录（单个红包整包领取）';

DROP TABLE IF EXISTS `red_packets`;
CREATE TABLE `red_packets` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `scene` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'dm' COMMENT 'dm 私信 / group 群聊',
  `from_id` int(10) unsigned NOT NULL COMMENT '发红包的人',
  `to_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '私信接收人，群聊为 0',
  `amount` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT '红包金额（余额，元）',
  `greeting` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '恭喜发财，大吉大利' COMMENT '红包祝福语',
  `cover` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'default' COMMENT '红包封面：default/gold/rose/ocean 或自定义封面图片路径',
  `status` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0 待领取 1 已领取 2 已过期退回',
  `claimed_by` int(10) unsigned NOT NULL DEFAULT '0',
  `claimed_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_from` (`from_id`),
  KEY `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='私信/群聊红包';

DROP TABLE IF EXISTS `service_messages`;
CREATE TABLE `service_messages` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `session_id` int(10) unsigned NOT NULL,
  `from_id` int(10) unsigned NOT NULL,
  `to_id` int(10) unsigned NOT NULL,
  `content` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `images` text COLLATE utf8mb4_unicode_ci COMMENT '图片 JSON 数组',
  `voice` text COLLATE utf8mb4_unicode_ci COMMENT '语音 JSON：{path,duration}',
  `msg_type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'text',
  `order_id` int(10) unsigned NOT NULL DEFAULT '0',
  `read_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_session` (`session_id`,`id`),
  KEY `idx_unread` (`session_id`,`read_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `service_sessions`;
CREATE TABLE `service_sessions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `service_id` int(10) unsigned NOT NULL DEFAULT '0',
  `session_key` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'general',
  `order_id` int(10) unsigned NOT NULL DEFAULT '0',
  `title` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `last_message` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `last_at` datetime DEFAULT NULL,
  `user_unread` int(11) NOT NULL DEFAULT '0',
  `service_unread` int(11) NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_user_session` (`user_id`,`session_key`),
  KEY `idx_last` (`last_at`),
  KEY `idx_order` (`order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `source_orders`;
CREATE TABLE `source_orders` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `source_id` int(10) unsigned NOT NULL,
  `price` int(11) NOT NULL DEFAULT '0',
  `price_currency` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin',
  `price_balance` decimal(10,2) NOT NULL DEFAULT '0.00',
  `coupon_id` int(10) unsigned NOT NULL DEFAULT '0',
  `coupon_discount` decimal(10,2) NOT NULL DEFAULT '0.00',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_source` (`user_id`,`source_id`),
  KEY `idx_source` (`source_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `user_coupons`;
CREATE TABLE `user_coupons` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `coupon_id` int(10) unsigned NOT NULL,
  `status` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0 未用 1 已用 2 已过期',
  `source` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'admin' COMMENT 'admin/buy/notify/task',
  `expire_at` datetime DEFAULT NULL,
  `used_at` datetime DEFAULT NULL,
  `order_type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `order_id` int(10) unsigned NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`,`status`,`id`),
  KEY `idx_coupon` (`coupon_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------
-- 初始数据（与全新安装后一致：配置项 / 类型 / 角色 / 充值档 / 券 / 论坛节点与横幅）
-- ------------------------------------------------------------------

INSERT INTO `types` (`name`, `slug`, `color`, `sort`, `active`) VALUES
  ('App', 'app', '#3b82f6', 1, 1),
  ('源码', 'source', '#6366f1', 2, 1),
  ('混合', 'hybrid', '#0ea5e9', 3, 1),
  ('插件', 'plugin', '#8b5cf6', 4, 1),
  ('主题', 'theme', '#f59e0b', 5, 1);

INSERT INTO `admin_roles` (`name`, `code`, `permissions`, `status`, `created_at`) VALUES
  ('超级管理员', 'admin', '*', 1, NOW()),
  ('运营', 'ops', 'dashboard,users,comments,announcements,messages,feedbacks,goods,orders,recharge', 1, NOW()),
  ('客服', 'service', 'service,orders', 1, NOW());

INSERT INTO `recharge_packages` (`title`, `coin`, `bonus`, `credit_type`, `price`, `tag`, `hot`, `sort`, `status`, `created_at`) VALUES
  ('100 回生点', 100, 0, 'coin', '6.00', '', 0, 10, 1, NOW()),
  ('300 回生点', 300, 20, 'coin', '18.00', '', 0, 20, 1, NOW()),
  ('600 回生点', 600, 60, 'coin', '30.00', '热销', 1, 30, 1, NOW()),
  ('1280 回生点', 1280, 180, 'coin', '68.00', '超值', 0, 40, 1, NOW()),
  ('余额充值 ￥10', 0, 0, 'balance', '10.00', '', 0, 5, 1, NOW());

INSERT INTO `coupons` (`title`, `scope`, `currency`, `kind`, `value`, `min_amount`, `total`, `per_user`, `end_at`, `purchasable`, `price`, `buy_currency`, `status`, `created_at`) VALUES
  ('源码 9 折券', 'source', 'coin', 'discount', '90.00', '0.00', 0, 3, DATE_ADD(NOW(), INTERVAL 30 DAY), 0, '0.00', 'coin', 1, NOW()),
  ('余额满 20 减 5', 'all', 'balance', 'cash', '5.00', '20.00', 0, 2, DATE_ADD(NOW(), INTERVAL 30 DAY), 0, '0.00', 'coin', 1, NOW()),
  ('商城 8 折券（可购买）', 'goods', 'coin', 'discount', '80.00', '100.00', 200, 1, DATE_ADD(NOW(), INTERVAL 15 DAY), 1, '50.00', 'coin', 1, NOW());

INSERT INTO `forum_nodes` (`name`, `slug`, `description`, `color`, `sort`, `created_at`) VALUES
  ('综合讨论', 'general', '聊聊开发、产品与日常', '#2563eb', 10, NOW()),
  ('技术交流', 'tech', '前后端、移动端与工程实践', '#0f766e', 20, NOW()),
  ('创意分享', 'create', '有意思的点子与作品', '#7c3aed', 30, NOW()),
  ('求助问答', 'qna', '遇到问题就来这里问', '#b45309', 40, NOW()),
  ('开源资讯', 'news', '开源项目与行业动态', '#be123c', 50, NOW()),
  ('闲聊灌水', 'chat', '轻松一点，随便聊聊', '#475569', 60, NOW());

INSERT INTO `forum_banners` (`badge`, `title`, `subtitle`, `image`, `link`, `sort_order`, `status`, `created_at`, `updated_at`) VALUES
  ('欢迎来到 Echox', '在这里，\n遇见更有趣的自己', '聊天 · 分享 · 交流 · 创作', '', '', 10, 1, NOW(), NOW()),
  ('Echox 社区', '有想法就发帖，\n总有人接你的话', '技术交流 · 创意分享 · 求助问答', '', 'forum:compose', 5, 1, NOW(), NOW());

INSERT INTO `app_config` (`k`, `v`, `updated_at`) VALUES
  ('agreement_version', '1', NOW()),
  ('chat_notice', '', NOW()),
  ('express_appcode', '', NOW()),
  ('express_enabled', '1', NOW()),
  ('invite_enabled', '1', NOW()),
  ('invite_reward_invitee', '20', NOW()),
  ('invite_reward_inviter', '20', NOW()),
  ('mirror_enabled', '1', NOW()),
  ('mirror_urls', '["https://ghproxy.net/","https://gh-proxy.com/","https://gh.llkk.cc/"]', NOW()),
  ('pay_enabled', '1', NOW()),
  ('pay_expire_minutes', '30', NOW()),
  ('pay_gateway', 'https://pay.cyru.cn', NOW()),
  ('pay_key', '', NOW()),
  ('pay_pid', '', NOW()),
  ('pay_public_base', '', NOW()),
  ('pay_types', 'alipay|支付宝|扫码或跳转支付宝完成支付', NOW()),
  ('recharge_enabled', '1', NOW()),
  ('recharge_max', '2000', NOW()),
  ('recharge_min', '1', NOW()),
  ('recharge_note', '充值后回生点实时到账，可用于兑换商城商品、打赏与购买源码', NOW()),
  ('recharge_ratio', '5', NOW()),
  ('release_hook_token', '', NOW()),
  ('service_desc', '下单、发货、物流与售后问题都可以联系我们', NOW()),
  ('service_hours', '每天 9:00 - 22:00', NOW()),
  ('service_link', '', NOW()),
  ('service_notice', '请选择需要咨询的订单，客服会按订单号为你处理', NOW()),
  ('service_qq', '', NOW()),
  ('service_title', 'Echox 官方客服', NOW()),
  ('service_user_id', '1', NOW()),
  ('service_wechat', '', NOW()),
  ('signin_base', '5', NOW()),
  ('signin_week_bonus', '50', NOW()),
  ('signin_week_days', '7', NOW()),
  ('update_apk_url', '', NOW()),
  ('update_enabled', '0', NOW()),
  ('update_force', '0', NOW()),
  ('update_github_repo', 'dawgnation1986/echox-quan', NOW()),
  ('update_notes', '首个正式版本', NOW()),
  ('update_version_code', '1', NOW()),
  ('update_version_name', '1.0.0', NOW()),
  ('wallet_exchange_enabled', '1', NOW()),
  ('wallet_exchange_min', '1', NOW()),
  ('wallet_exchange_ratio', '5', NOW());
INSERT INTO `app_config` (`k`, `v`, `updated_at`) VALUES ('admin_api_key', MD5(CONCAT(RAND(), UUID(), NOW())), NOW());

DROP TABLE IF EXISTS `gifts`;
CREATE TABLE `gifts` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `from_id` int(10) unsigned NOT NULL COMMENT '赠送人',
  `to_id` int(10) unsigned NOT NULL COMMENT '收礼人',
  `goods_id` int(10) unsigned NOT NULL COMMENT '商城商品ID',
  `goods_name` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `cover` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `description` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `price` int(11) NOT NULL DEFAULT '0' COMMENT '原价（回生点，余额商品为 0）',
  `price_currency` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'coin' COMMENT 'coin 回生点 / balance 余额',
  `price_balance` decimal(10,2) NOT NULL DEFAULT '0.00' COMMENT '原价（余额）',
  `note` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '送你一份心意' COMMENT '附言',
  `status` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0 待收下 1 已收下 2 过期退回',
  `address` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `contact` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `order_id` int(10) unsigned NOT NULL DEFAULT '0' COMMENT '收下后生成的商城订单ID',
  `claimed_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_from` (`from_id`),
  KEY `idx_to` (`to_id`),
  KEY `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='私信礼物';

DROP TABLE IF EXISTS `calls`;
CREATE TABLE `calls` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `caller_id` int(10) unsigned NOT NULL,
  `callee_id` int(10) unsigned NOT NULL,
  `room` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `type` tinyint(1) NOT NULL DEFAULT '1' COMMENT '1 语音通话 2 视频通话',
  `status` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ringing' COMMENT 'ringing 响铃中 / active 通话中 / ended 已结束 / declined 已拒绝 / canceled 已取消 / missed 未接听',
  `started_at` datetime DEFAULT NULL COMMENT '接通时间',
  `ended_at` datetime DEFAULT NULL,
  `ended_by` int(10) unsigned NOT NULL DEFAULT '0',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_callee_status` (`callee_id`,`status`),
  KEY `idx_caller_status` (`caller_id`,`status`),
  KEY `idx_room` (`room`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='语音视频通话记录';


DROP TABLE IF EXISTS `plugins`;
CREATE TABLE  `plugins` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `key` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT '插件唯一标识',
  `name` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `summary` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `description` text COLLATE utf8mb4_unicode_ci,
  `category` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '工具',
  `icon` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'extension-puzzle-outline',
  `color` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '#2563eb',
  `version` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '1.0.0',
  `author` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Echox Lab',
  `html` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `sort` int(11) NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_plugin_key` (`key`),
  KEY `idx_plugin_status` (`status`,`sort`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='插件商店目录（实验性）';

SET NAMES utf8mb4;

-- 群聊（多群）：圈子 / 群成员 / 群消息 / 群文件
CREATE TABLE IF NOT EXISTS `chat_groups` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `name` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `avatar` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `description` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `notice` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `owner_id` int(10) unsigned NOT NULL DEFAULT '0',
  `join_mode` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0 自由加入 / 1 需审批 / 2 仅凭邀请码',
  `invite_code` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `max_members` int(11) NOT NULL DEFAULT '200',
  `file_quota_mb` int(11) NOT NULL DEFAULT '0' COMMENT '本群单文件上限 MB，0 跟随全局',
  `muted_all` tinyint(4) NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1' COMMENT '1 正常 / 0 已解散',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_group_invite` (`invite_code`),
  KEY `idx_group_owner` (`owner_id`),
  KEY `idx_group_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='群聊信息';

CREATE TABLE IF NOT EXISTS `chat_group_members` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `group_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `role` tinyint(4) NOT NULL DEFAULT '0' COMMENT '0 成员 / 1 管理员 / 2 群主',
  `nickname` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '' COMMENT '群内昵称',
  `muted_until` datetime DEFAULT NULL,
  `last_read_id` int(10) unsigned NOT NULL DEFAULT '0',
  `status` tinyint(4) NOT NULL DEFAULT '1' COMMENT '1 在群 / 0 退群或移出 / 2 待审批',
  `joined_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_group_user` (`group_id`,`user_id`),
  KEY `idx_member_user` (`user_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='群成员';

CREATE TABLE IF NOT EXISTS `chat_group_messages` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `group_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL DEFAULT '0',
  `content` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `images` text COLLATE utf8mb4_unicode_ci,
  `voice` text COLLATE utf8mb4_unicode_ci,
  `file_id` int(10) unsigned NOT NULL DEFAULT '0',
  `type` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'text' COMMENT 'text/image/voice/file/system',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_group_msg` (`group_id`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='群消息';

CREATE TABLE IF NOT EXISTS `chat_group_files` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `group_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  `name` varchar(160) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `ext` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `size` int(10) unsigned NOT NULL DEFAULT '0',
  `path` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_group_file` (`group_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='群文件';

INSERT IGNORE INTO `app_config` (`k`, `v`) VALUES ('group_file_quota_mb', '20');
INSERT IGNORE INTO `app_config` (`k`, `v`) VALUES ('group_max_members', '200');
SET FOREIGN_KEY_CHECKS = 1;
