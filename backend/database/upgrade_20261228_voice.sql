-- 语音消息：direct_messages / messages / service_messages 增加 voice 字段（存 JSON：{path,duration}，可重复执行）

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'direct_messages' AND COLUMN_NAME = 'voice');
SET @s := IF(@c = 0, 'ALTER TABLE `direct_messages` ADD COLUMN `voice` TEXT COLLATE utf8mb4_unicode_ci NULL COMMENT ''语音 JSON：{path,duration}'' AFTER `images`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'voice');
SET @s := IF(@c = 0, 'ALTER TABLE `messages` ADD COLUMN `voice` TEXT COLLATE utf8mb4_unicode_ci NULL COMMENT ''语音 JSON：{path,duration}'' AFTER `images`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'service_messages' AND COLUMN_NAME = 'voice');
SET @s := IF(@c = 0, 'ALTER TABLE `service_messages` ADD COLUMN `voice` TEXT COLLATE utf8mb4_unicode_ci NULL COMMENT ''语音 JSON：{path,duration}'' AFTER `images`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
