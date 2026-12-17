-- 消息/评论/回复支持图片（JSON 数组，相对 uploads 路径或 https 地址）；论坛回复支持楼中楼
-- 可重复执行：表/列/索引已存在则跳过；forum_replies 依赖 forum.sql，安装与补装时本脚本排在最后

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'direct_messages' AND COLUMN_NAME = 'images');
SET @s := IF(@c = 0, 'ALTER TABLE `direct_messages` ADD COLUMN `images` TEXT NULL COMMENT ''图片 JSON 数组'' AFTER `content`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'images');
SET @s := IF(@c = 0, 'ALTER TABLE `messages` ADD COLUMN `images` TEXT NULL COMMENT ''图片 JSON 数组'' AFTER `content`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'service_messages' AND COLUMN_NAME = 'images');
SET @s := IF(@c = 0, 'ALTER TABLE `service_messages` ADD COLUMN `images` TEXT NULL COMMENT ''图片 JSON 数组'' AFTER `content`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'comments' AND COLUMN_NAME = 'images');
SET @s := IF(@c = 0, 'ALTER TABLE `comments` ADD COLUMN `images` TEXT NULL COMMENT ''图片 JSON 数组'' AFTER `content`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'forum_replies' AND COLUMN_NAME = 'images');
SET @s := IF(@c = 0, 'ALTER TABLE `forum_replies` ADD COLUMN `images` TEXT NULL COMMENT ''图片 JSON 数组'' AFTER `content`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'forum_replies' AND COLUMN_NAME = 'parent_id');
SET @s := IF(@c = 0, 'ALTER TABLE `forum_replies` ADD COLUMN `parent_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT ''楼中楼父回复ID，0为直接回复'' AFTER `floor`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @i := (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'forum_replies' AND INDEX_NAME = 'idx_reply_parent');
SET @s := IF(@i = 0, 'ALTER TABLE `forum_replies` ADD KEY `idx_reply_parent` (`topic_id`, `parent_id`)', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
