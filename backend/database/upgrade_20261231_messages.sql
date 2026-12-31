SET NAMES utf8mb4;
USE `echox`;

-- 会话偏好（置顶 / 免打扰 / 隐藏（删除该聊天）/ 标为未读）：消息页长按菜单用，跨设备同步
CREATE TABLE IF NOT EXISTS `conversation_prefs` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `scene` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'dm' COMMENT 'dm / group',
  `target_id` int(10) unsigned NOT NULL DEFAULT '0',
  `pinned` tinyint(4) NOT NULL DEFAULT '0',
  `muted` tinyint(4) NOT NULL DEFAULT '0',
  `hidden` tinyint(4) NOT NULL DEFAULT '0',
  `unread_mark` tinyint(4) NOT NULL DEFAULT '0',
  `updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_conv_pref` (`user_id`,`scene`,`target_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='会话偏好：置顶/免打扰/隐藏/未读标记';
