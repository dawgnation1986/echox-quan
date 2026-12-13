-- VIP 成长体系：登录天数记录 + 协议版本配置

CREATE TABLE IF NOT EXISTS `login_days` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL,
  `day` date NOT NULL,
  `created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_user_day` (`user_id`, `day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `app_config` (`k`, `v`) VALUES ('agreement_version', '1');

-- 历史 token 的签发日期补成登录记录
INSERT IGNORE INTO `login_days` (`user_id`, `day`, `created_at`)
SELECT `user_id`, DATE(`created_at`), `created_at` FROM `tokens`;

-- 注册当天也算一次登录
INSERT IGNORE INTO `login_days` (`user_id`, `day`, `created_at`)
SELECT `id`, DATE(`created_at`), `created_at` FROM `users`;
