-- 消息/评论/回复支持图片（JSON 数组，相对 uploads 路径或 https 地址）；论坛回复支持楼中楼
ALTER TABLE `direct_messages` ADD COLUMN `images` TEXT NULL COMMENT '图片 JSON 数组' AFTER `content`;
ALTER TABLE `messages` ADD COLUMN `images` TEXT NULL COMMENT '图片 JSON 数组' AFTER `content`;
ALTER TABLE `service_messages` ADD COLUMN `images` TEXT NULL COMMENT '图片 JSON 数组' AFTER `content`;
ALTER TABLE `comments` ADD COLUMN `images` TEXT NULL COMMENT '图片 JSON 数组' AFTER `content`;
ALTER TABLE `forum_replies`
  ADD COLUMN `images` TEXT NULL COMMENT '图片 JSON 数组' AFTER `content`,
  ADD COLUMN `parent_id` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '楼中楼父回复ID，0为直接回复' AFTER `floor`,
  ADD KEY `idx_reply_parent` (`topic_id`, `parent_id`);
