-- 通知支持图文：images 存 JSON 数组（storage/uploads 下的相对路径）
ALTER TABLE notifications ADD COLUMN images TEXT NULL AFTER content;
