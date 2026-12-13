-- 后台权限组（角色）：admin_users.role 存权限组 code，permissions 为逗号分隔的模块 key
-- 用法：mysql ... echox < upgrade_20261213_admin_roles.sql
CREATE TABLE IF NOT EXISTS `admin_roles` (
    `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(40) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `permissions` TEXT NULL,
    `status` TINYINT(4) NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_admin_roles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `admin_roles` (`name`, `code`, `permissions`, `status`) VALUES
('超级管理员', 'admin', '*', 1),
('运营', 'ops', 'dashboard,users,comments,announcements,messages,feedbacks,goods,orders,recharge', 1),
('客服', 'service', 'dashboard,service,orders,users', 1);
