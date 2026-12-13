-- 把旧版客服私信（direct_messages 里与客服账号的往来）迁移进新的客服会话
-- 旧版 APP 的「联系客服」直接走私信接口，新版本走 service_sessions，这里做一次性对齐。
-- 用法：mysql ... echox < upgrade_20261213_service_dm_migrate.sql
-- 可重复执行：已存在的总会话 / 已有消息的会话会被跳过。

SET @svc = (SELECT CAST(`v` AS UNSIGNED) FROM `app_config` WHERE `k` = 'service_user_id' LIMIT 1);
SET @svc = IFNULL(@svc, 0);

-- 1) 每个与客服私信过的用户，补一条「在线咨询」总会话
INSERT IGNORE INTO `service_sessions`
    (`user_id`, `service_id`, `session_key`, `order_id`, `title`, `last_message`, `last_at`, `user_unread`, `service_unread`, `created_at`, `updated_at`)
SELECT t.uid, @svc, 'general', 0, '在线咨询', '', t.last_at, 0, 0, t.first_at, t.last_at
FROM (
    SELECT IF(`from_id` = @svc, `to_id`, `from_id`) AS uid,
           MIN(`created_at`) AS first_at,
           MAX(`created_at`) AS last_at
    FROM `direct_messages`
    WHERE `from_id` = @svc OR `to_id` = @svc
    GROUP BY uid
) t
WHERE @svc > 0 AND t.uid > 0 AND t.uid <> @svc;

-- 2) 私信内容按时间顺序写入会话消息（只给还没有历史消息的会话补）
INSERT INTO `service_messages`
    (`session_id`, `from_id`, `to_id`, `content`, `msg_type`, `order_id`, `read_at`, `created_at`)
SELECT s.id, d.from_id, d.to_id, d.content, 'text', 0, d.created_at, d.created_at
FROM `direct_messages` d
INNER JOIN `service_sessions` s
        ON s.user_id = IF(d.from_id = @svc, d.to_id, d.from_id)
       AND s.session_key = 'general'
WHERE @svc > 0
  AND (d.from_id = @svc OR d.to_id = @svc)
  AND d.from_id <> d.to_id
  AND NOT EXISTS (SELECT 1 FROM `service_messages` m WHERE m.session_id = s.id)
ORDER BY d.id ASC;

-- 3) 会话摘要对齐到最后一条消息
UPDATE `service_sessions` s
INNER JOIN (
    SELECT m.session_id, MAX(m.id) AS mid
    FROM `service_messages` m
    INNER JOIN `service_sessions` x ON x.id = m.session_id AND x.session_key = 'general'
    GROUP BY m.session_id
) t ON t.session_id = s.id
INNER JOIN `service_messages` m ON m.id = t.mid
SET s.last_message = LEFT(REPLACE(REPLACE(m.content, '\r', ' '), '\n', ' '), 80),
    s.last_at = m.created_at,
    s.user_unread = 0,
    s.service_unread = 0;
