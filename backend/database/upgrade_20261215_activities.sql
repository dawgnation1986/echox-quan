-- 活动中心：图文活动 / 大转盘 / 砸金蛋 / 抽签
-- 后三种本质都是「按权重抽奖」，只是表现不同，所以共用一张奖品表和一套抽奖接口。

CREATE TABLE IF NOT EXISTS activities (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(80) NOT NULL,
  subtitle VARCHAR(160) NOT NULL DEFAULT '',
  cover VARCHAR(255) NOT NULL DEFAULT '',
  kind VARCHAR(16) NOT NULL DEFAULT 'post',
  content MEDIUMTEXT NULL,
  images TEXT NULL,
  cost_coin INT UNSIGNED NOT NULL DEFAULT 0,
  per_day TINYINT UNSIGNED NOT NULL DEFAULT 0,
  start_at DATETIME NULL,
  end_at DATETIME NULL,
  status TINYINT UNSIGNED NOT NULL DEFAULT 1,
  sort INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_activities_status (status, sort)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS activity_prizes (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  activity_id INT UNSIGNED NOT NULL,
  name VARCHAR(60) NOT NULL,
  kind VARCHAR(16) NOT NULL DEFAULT 'none',
  value DECIMAL(12,2) NOT NULL DEFAULT 0,
  coupon_id INT UNSIGNED NOT NULL DEFAULT 0,
  weight INT UNSIGNED NOT NULL DEFAULT 10,
  stock INT NOT NULL DEFAULT -1,
  issued INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_prizes_activity (activity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS activity_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  activity_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  prize_id INT UNSIGNED NOT NULL DEFAULT 0,
  prize_name VARCHAR(60) NOT NULL DEFAULT '',
  kind VARCHAR(16) NOT NULL DEFAULT '',
  value DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_logs_activity (activity_id, created_at),
  KEY idx_logs_user (user_id, activity_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
