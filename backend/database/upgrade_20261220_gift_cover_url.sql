-- 红包封面支持相册自定义图：把 cover 从 24 字符放宽到 255（存内置 key 或 upload/image 返回的相对路径）
-- 可重复执行；若 cover 列还没装（老库还没跑 upgrade_20261220_gift.sql）则跳过，由 gift 脚本按 VARCHAR(255) 添加

SET @db := DATABASE();
SET @len := (SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'red_packets' AND COLUMN_NAME = 'cover' LIMIT 1);
SET @s := IF(@len IS NOT NULL AND @len < 200, 'ALTER TABLE `red_packets` MODIFY COLUMN `cover` VARCHAR(255) NOT NULL DEFAULT ''default'' COMMENT ''红包封面：default/gold/rose/ocean 或自定义封面图片路径''', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
