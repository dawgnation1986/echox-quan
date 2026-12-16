-- 快递物流查询：结果按单号缓存，试用套餐 100 次/月，不缓存很快会被查光
CREATE TABLE IF NOT EXISTS express_cache (
  no VARCHAR(64) NOT NULL,
  company VARCHAR(16) NOT NULL DEFAULT '',
  ok TINYINT(1) NOT NULL DEFAULT 0,
  payload MEDIUMTEXT NULL,
  fetched_at DATETIME NOT NULL,
  PRIMARY KEY (no, company),
  KEY idx_express_fetched (fetched_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 阿里云云市场 AppCode、功能开关、后台内部调用用的密钥
INSERT INTO app_config (k, v, updated_at) VALUES ('express_enabled', '1', NOW())
  ON DUPLICATE KEY UPDATE updated_at = NOW();
INSERT INTO app_config (k, v, updated_at) VALUES ('express_appcode', '', NOW())
  ON DUPLICATE KEY UPDATE updated_at = NOW();
INSERT INTO app_config (k, v, updated_at) VALUES ('admin_api_key', MD5(CONCAT(RAND(), UUID(), NOW())), NOW())
  ON DUPLICATE KEY UPDATE updated_at = NOW();
