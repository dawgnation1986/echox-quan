-- 源码支持发布外部链接：link_url 非空即链接发布；link_trusted 记录发布者是否确认来源可信（可重复执行）

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'sources' AND COLUMN_NAME = 'link_url');
SET @s := IF(@c = 0, 'ALTER TABLE `sources` ADD COLUMN `link_url` VARCHAR(500) NOT NULL DEFAULT '''' AFTER `file_size`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'sources' AND COLUMN_NAME = 'link_trusted');
SET @s := IF(@c = 0, 'ALTER TABLE `sources` ADD COLUMN `link_trusted` TINYINT(1) NOT NULL DEFAULT 0 AFTER `link_url`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
