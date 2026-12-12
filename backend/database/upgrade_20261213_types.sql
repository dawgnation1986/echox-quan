SET NAMES utf8mb4;
USE `echox`;

-- 分类启用状态：后台可以停用，APP 端不再下发停用的分类
SET @has_active := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'types' AND COLUMN_NAME = 'active'
);
SET @ddl := IF(@has_active = 0,
  'ALTER TABLE `types` ADD COLUMN `active` TINYINT NOT NULL DEFAULT 1 AFTER `sort`',
  'DO 0');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 默认分类：只在分类表为空时写入，已有分类数据一律不动（幂等）
INSERT IGNORE INTO `types` (`name`, `slug`, `color`, `sort`, `active`)
SELECT `name`, `slug`, `color`, `sort`, `active` FROM (
            SELECT 'App' AS `name`, 'app' AS `slug`, '#3b82f6' AS `color`, 1 AS `sort`, 1 AS `active`
  UNION ALL SELECT '源码', 'source', '#6366f1', 2, 1
  UNION ALL SELECT '混合', 'hybrid', '#0ea5e9', 3, 1
  UNION ALL SELECT '插件', 'plugin', '#8b5cf6', 4, 1
  UNION ALL SELECT '主题', 'theme', '#f59e0b', 5, 1
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM `types`);
