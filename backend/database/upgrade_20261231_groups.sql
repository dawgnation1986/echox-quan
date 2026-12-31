SET NAMES utf8mb4;
USE `echox`;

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
