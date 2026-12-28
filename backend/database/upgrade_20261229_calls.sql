-- 语音/视频通话记录（自建 LiveKit 通道） + 通话配置（可重复执行）

CREATE TABLE IF NOT EXISTS `calls` (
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

INSERT IGNORE INTO `app_config` (`k`, `v`) VALUES
  ('rtc_enabled', '0'),
  ('rtc_url', 'wss://app.miyuku.dpdns.org'),
  ('rtc_api_key', ''),
  ('rtc_api_secret', '');
