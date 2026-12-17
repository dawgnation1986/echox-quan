-- 论坛首页横幅（后台「首页横幅」可增删改，论坛首页按 sort_order 倒序轮播展示 status=1 的）
CREATE TABLE IF NOT EXISTS `forum_banners` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `badge` VARCHAR(50) NOT NULL DEFAULT '' COMMENT '左上角胶囊文字，可空',
  `title` VARCHAR(100) NOT NULL COMMENT '标题，支持换行',
  `subtitle` VARCHAR(200) NOT NULL DEFAULT '' COMMENT '副标题，可空',
  `image` VARCHAR(255) NOT NULL DEFAULT '' COMMENT '背景图（相对 uploads 路径，如 banners/xxx.jpg），可空走渐变',
  `link` VARCHAR(255) NOT NULL DEFAULT '' COMMENT '跳转：https://… 或 forum:compose / forum:node:2 / forum:topic:1 / forum:search',
  `sort_order` INT NOT NULL DEFAULT 0 COMMENT '排序权重，数字越大越靠前',
  `status` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '1 展示 0 隐藏',
  `created_at` DATETIME DEFAULT NULL,
  `updated_at` DATETIME DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_banner_show` (`status`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='论坛首页横幅';

-- 默认两条（表为空时才写入，避免重复执行灌多条）
INSERT INTO `forum_banners` (`badge`, `title`, `subtitle`, `image`, `link`, `sort_order`, `status`, `created_at`, `updated_at`)
SELECT '欢迎来到 Echox', '在这里，\n遇见更有趣的自己', '聊天 · 分享 · 交流 · 创作', '', '', 10, 1, NOW(), NOW()
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `forum_banners`);

INSERT INTO `forum_banners` (`badge`, `title`, `subtitle`, `image`, `link`, `sort_order`, `status`, `created_at`, `updated_at`)
SELECT 'Echox 社区', '有想法就发帖，\n总有人接你的话', '技术交流 · 创意分享 · 求助问答', '', 'forum:compose', 5, 1, NOW(), NOW()
FROM DUAL
WHERE (SELECT COUNT(*) FROM `forum_banners`) < 2;
