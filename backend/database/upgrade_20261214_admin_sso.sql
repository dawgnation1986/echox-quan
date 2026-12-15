-- APP 内免密进后台：后端签发一次性票据，Laravel 侧兑换成后台会话
CREATE TABLE IF NOT EXISTS admin_sso (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL DEFAULT 0,
  token CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_admin_sso_token (token),
  KEY idx_admin_sso_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
