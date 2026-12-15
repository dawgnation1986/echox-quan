-- 账户体系升级：普通用户 / 管理员 / 超级管理员
-- users.role 决定 APP 里的身份徽标与后台入口；admin_users.user_id 把后台账号绑回 APP 账户，
-- 这样管理员能在 APP 里免密进后台，而不是再登录一次。

ALTER TABLE users ADD COLUMN role VARCHAR(16) NOT NULL DEFAULT 'user' AFTER vip_level;
ALTER TABLE users ADD KEY idx_users_role (role);

ALTER TABLE admin_users ADD COLUMN user_id INT UNSIGNED NOT NULL DEFAULT 0 AFTER id;
ALTER TABLE admin_users ADD KEY idx_admin_users_uid (user_id);

-- 第一个注册的账户就是超级管理员
UPDATE users SET role = 'super' WHERE id = (SELECT id FROM (SELECT MIN(id) AS id FROM users) t);

-- 已有的后台账号绑到最早的 APP 账户，第一次登录不用另发账号
UPDATE admin_users
SET user_id = (SELECT id FROM (SELECT MIN(id) AS id FROM users) t)
WHERE user_id = 0;
