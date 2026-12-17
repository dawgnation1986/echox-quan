-- 红包领取后的聊天内提示（居中胶囊：「你领取了 xx 的红包」「xx 领取了你的红包」）
-- 群聊复用 messages.type = 'red_packet_tip'；私信给 direct_messages 补一个 type 字段（可重复执行）

SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'direct_messages' AND COLUMN_NAME = 'type');
SET @s := IF(@c = 0, 'ALTER TABLE `direct_messages` ADD COLUMN `type` VARCHAR(16) NOT NULL DEFAULT ''text'' COMMENT ''消息类型：text 普通 / red_packet 红包 / red_packet_tip 领取提示'' AFTER `red_packet_id`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
