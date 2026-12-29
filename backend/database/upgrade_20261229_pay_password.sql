-- 支付密码：users.pay_password 存 password_hash 结果，空串表示未设置（可重复执行）
SET @db := DATABASE();

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'users' AND COLUMN_NAME = 'pay_password');
SET @s := IF(@c = 0, 'ALTER TABLE `users` ADD COLUMN `pay_password` VARCHAR(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '''' COMMENT ''支付密码 hash，空串=未设置'' AFTER `password`', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
