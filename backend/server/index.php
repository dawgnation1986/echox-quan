<?php
/**
 * Echox 源码社区 —— API 入口
 */
declare(strict_types=1);

require __DIR__ . '/bootstrap.php';
require __DIR__ . '/api/auth.php';
require __DIR__ . '/api/sources.php';
require __DIR__ . '/api/interact.php';
require __DIR__ . '/api/profile.php';
require __DIR__ . '/api/personal.php';
require __DIR__ . '/api/shop.php';
require __DIR__ . '/api/social.php';
require __DIR__ . '/api/voice.php';
require __DIR__ . '/api/call.php';
require __DIR__ . '/api/features.php';
require __DIR__ . '/api/service_chat.php';
require __DIR__ . '/api/groups.php';
require __DIR__ . '/api/conversations.php';
require __DIR__ . '/api/ws.php';
require __DIR__ . '/api/misc.php';
require __DIR__ . '/api/pay.php';
require __DIR__ . '/api/wallet.php';
require __DIR__ . '/api/coupon.php';
require __DIR__ . '/api/recharge.php';
require __DIR__ . '/api/notify.php';
require __DIR__ . '/api/vip.php';
require __DIR__ . '/api/level.php';
require __DIR__ . '/api/admin.php';
require __DIR__ . '/api/activity.php';
require __DIR__ . '/api/express.php';
require __DIR__ . '/api/forum.php';
require __DIR__ . '/api/redpacket.php';
require __DIR__ . '/api/gift.php';
require __DIR__ . '/api/plugins.php';

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = rtrim($path, '/');
if ($path === '') {
    $path = '/';
}
if (strpos($path, '/api') === 0) {
    $path = substr($path, 4);
}
if ($path === '') {
    $path = '/';
}

/** @var array<int, array{0:string,1:string,2:callable}> $routes */
$routes = [
    ['GET', '/health', fn() => json_ok(['status' => 'ok', 'time' => date('c')])],
    ['GET', '/ws/verify', 'api_ws_verify'],
    ['GET', '/', fn() => json_ok(['name' => cfg('app.name'), 'version' => '1.0.0'])],

    ['POST', '/auth/captcha', 'api_captcha'],
    ['POST', '/auth/register', 'api_register'],
    ['POST', '/auth/login', 'api_login'],
    ['POST', '/auth/captcha/verify', 'api_captcha_verify'],
    ['POST', '/auth/logout', 'api_logout'],
    ['GET', '/auth/check', 'api_check'],

    ['GET', '/types', 'api_source_types'],
    ['GET', '/announcements', 'api_announcements'],
    ['GET', '/overview', 'api_overview'],

    ['GET', '/sources', 'api_source_list'],
    ['GET', '/sources/publish-config', 'api_source_publish_config'],
    ['POST', '/sources', 'api_source_create'],
    ['GET', '/sources/{id}', 'api_source_detail'],
    ['PUT', '/sources/{id}', 'api_source_update'],
    ['POST', '/sources/{id}', 'api_source_update'],
    ['DELETE', '/sources/{id}', 'api_source_delete'],
    ['GET', '/files/source', 'api_source_file'],
    ['GET', '/features', 'api_features'],
    ['POST', '/sources/{id}/download', 'api_source_download'],
    ['GET', '/sources/{id}/comments', 'api_comment_list'],
    ['POST', '/sources/{id}/comments', 'api_comment_create'],
    ['POST', '/sources/{id}/favorite', 'api_favorite_toggle'],
    ['POST', '/sources/{id}/reward', 'api_source_reward'],
    ['GET', '/sources/{id}/rewards', 'api_source_rewards'],
    ['POST', '/sources/{id}/buy', 'api_source_buy'],

    ['POST', '/comments/{id}/like', 'api_comment_like'],

    ['GET', '/me', 'api_me'],
    ['PUT', '/me', 'api_me_update'],
    ['GET', '/invite/info', 'api_invite_info'],
    ['POST', '/me/update', 'api_me_update'],
    ['POST', '/me/avatar', 'api_me_avatar'],
    ['POST', '/me/password', 'api_me_password'],
    ['POST', '/me/pay-password', 'api_pay_password_set'],
    ['POST', '/me/pay-password/init', 'api_pay_password_init'],
    ['POST', '/me/pay-password/verify', 'api_pay_password_verify'],
    ['POST', '/me/verify-password', 'api_verify_password'],
    ['POST', '/me/signin', 'api_me_signin'],
    ['GET', '/vip', 'api_vip_info'],

    ['GET', '/level', 'api_level_info'],
    ['POST', '/level/verify', 'api_level_verify'],
    ['POST', '/level/share', 'api_level_share'],
    ['POST', '/level/bind-email', 'api_level_bind_email'],
    ['GET', '/wallet', 'api_wallet'],
    ['POST', '/wallet/exchange', 'api_wallet_exchange'],

    ['GET', '/express/companies', 'api_express_companies'],
    ['GET', '/express/track', 'api_express_track'],
    ['GET', '/express/map', 'api_express_map'],

    ['GET', '/activities', 'api_activity_list'],
    ['GET', '/activities/records', 'api_activity_records'],
    ['GET', '/activities/{id}', 'api_activity_detail'],
    ['POST', '/activities/{id}/draw', 'api_activity_draw'],

    ['GET', '/admin/entry', 'api_admin_entry'],
    ['POST', '/admin/sso', 'api_admin_sso'],

    ['GET', '/coupons', 'api_coupon_list'],
    ['POST', '/coupons/buy', 'api_coupon_buy'],
    ['GET', '/me/sources', 'api_me_sources'],
    ['GET', '/me/favorites', 'api_favorite_list'],
    ['GET', '/me/orders', 'api_order_list'],
    ['GET', '/orders/{id}', 'api_order_detail'],
    ['GET', '/service', 'api_service_config'],
    ['GET', '/service/sessions', 'api_service_sessions'],
    ['POST', '/service/session', 'api_service_open_session'],
    ['GET', '/service/session/{id}/messages', 'api_service_messages'],
    ['POST', '/service/session/{id}/message', 'api_service_send'],
    ['POST', '/service/session/{id}/read', 'api_service_read'],
    ['GET', '/me/coin-logs', 'api_coin_logs'],
    ['GET', '/me/downloads', 'api_me_downloads'],
    ['GET', '/addresses', 'api_address_list'],
    ['POST', '/addresses', 'api_address_save'],
    ['PUT', '/addresses/{id}', 'api_address_save'],
    ['POST', '/addresses/{id}', 'api_address_save'],
    ['DELETE', '/addresses/{id}', 'api_address_delete'],
    ['POST', '/addresses/{id}/default', 'api_address_default'],
    ['GET', '/purchases', 'api_purchase_list'],

    ['GET', '/users/search', 'api_user_search'],
    ['GET', '/users/{id}', 'api_user_detail'],
    ['GET', '/users/{id}/profile', 'api_user_profile'],
    ['GET', '/users/{id}/follows', 'api_user_follows'],
    ['POST', '/users/{id}/follow', 'api_user_follow'],
    ['POST', '/users/{id}/unfollow', 'api_user_unfollow'],

    ['GET', '/dm/conversations', 'api_dm_conversations'],
    ['GET', '/conversations/prefs', 'api_conversation_prefs_list'],
    ['POST', '/conversations/prefs', 'api_conversation_prefs_set'],
    ['GET', '/dm/{user_id}/messages', 'api_dm_messages'],
    ['POST', '/dm/{user_id}/messages', 'api_dm_send'],

    // 群聊：多群 / 成员 / 管理员 / 禁言 / 附件 / 群二维码
    ['GET', '/groups', 'api_groups_list'],
    ['POST', '/groups', 'api_group_create'],
    ['POST', '/groups/preview', 'api_group_preview'],
    ['GET', '/groups/{id}', 'api_group_detail'],
    ['POST', '/groups/{id}/update', 'api_group_update'],
    ['POST', '/groups/{id}/avatar', 'api_group_avatar'],
    ['POST', '/groups/{id}/invite-reset', 'api_group_invite_reset'],
    ['GET', '/groups/{id}/members', 'api_group_members'],
    ['POST', '/groups/{id}/members', 'api_group_add_members'],
    ['POST', '/groups/{id}/join', 'api_group_join'],
    ['GET', '/groups/{id}/messages', 'api_group_messages'],
    ['POST', '/groups/{id}/messages', 'api_group_send'],
    ['POST', '/groups/{id}/files', 'api_group_upload_file'],
    ['POST', '/groups/{id}/members/{uid}/role', 'api_group_set_role'],
    ['POST', '/groups/{id}/members/{uid}/mute', 'api_group_mute_member'],
    ['POST', '/groups/{id}/members/{uid}/kick', 'api_group_kick'],
    ['POST', '/groups/{id}/members/{uid}/nickname', 'api_group_set_nickname'],
    ['POST', '/groups/{id}/mute-all', 'api_group_mute_all'],
    ['POST', '/groups/{id}/approve/{uid}', 'api_group_approve'],
    ['POST', '/groups/{id}/leave', 'api_group_leave'],
    ['POST', '/groups/{id}/dissolve', 'api_group_dissolve'],

    // 私信 / 群聊红包
    ['POST', '/redpackets', 'api_red_packet_create'],
    ['POST', '/redpackets/{id}/open', 'api_red_packet_open'],

    ['POST', '/gifts', 'api_gift_send'],
    ['GET', '/gifts/{id}', 'api_gift_detail'],
    ['POST', '/gifts/{id}/claim', 'api_gift_claim'],

    ['GET', '/rank/users', 'api_rank_users'],
    ['GET', '/rank/sources', 'api_rank_sources'],

    ['GET', '/users/{id}/websites', 'api_user_websites'],
    ['GET', '/websites', 'api_website_list'],
    ['POST', '/websites', 'api_website_save'],
    ['PUT', '/websites/{id}', 'api_website_save'],
    ['POST', '/websites/{id}', 'api_website_save'],
    ['DELETE', '/websites/{id}', 'api_website_delete'],
    ['POST', '/websites/{id}/click', 'api_website_click'],

    ['GET', '/plugins', 'api_plugin_list'],
    ['GET', '/plugins/detail', 'api_plugin_detail'],
    ['GET', '/plugins/bundle', 'api_plugin_bundle'],
    ['POST', '/plugins/key', 'api_plugin_key'],
    ['GET', '/goods', 'api_goods_list'],
    ['GET', '/goods/{id}', 'api_goods_detail'],
    ['POST', '/goods/{id}/buy', 'api_goods_buy'],

    ['GET', '/messages', 'api_message_list'],
    ['POST', '/messages', 'api_message_send'],
    ['POST', '/messages/{id}/like', 'api_message_like'],
    ['DELETE', '/messages/{id}', 'api_message_delete'],

    ['POST', '/feedback', 'api_feedback_create'],
    ['GET', '/feedback', 'api_feedback_list'],

    ['GET', '/recharge', 'api_recharge_config'],
    ['GET', '/recharge/orders', 'api_recharge_orders'],
    ['POST', '/recharge/orders', 'api_recharge_create'],
    ['GET', '/recharge/orders/{id}', 'api_recharge_order'],
    ['POST', '/recharge/orders/{id}/cancel', 'api_recharge_cancel'],

    // 易支付：渠道下发 / 收银台中转 / 异步回调 / 同步回跳 / 状态轮询
    ['GET', '/pay/channels', 'api_pay_channels'],
    ['GET', '/pay/submit', 'api_pay_submit'],
    ['POST', '/pay/notify', 'api_pay_notify'],
    ['GET', '/pay/notify', 'api_pay_notify'],
    ['GET', '/pay/return', 'api_pay_return'],
    ['GET', '/pay/status', 'api_pay_status'],
    ['POST', '/pay/rebuild', 'api_pay_rebuild'],

    ['GET', '/notifications', 'api_notification_list'],
    ['GET', '/notifications/unread', 'api_notification_unread'],
    ['GET', '/notifications/{id}', 'api_notification_detail'],
    ['POST', '/notifications/read', 'api_notification_read'],
    ['POST', '/notifications/claim', 'api_notification_claim'],
    ['POST', '/notifications/clear', 'api_notification_delete'],

    // 论坛（Echox 社区）
    ['GET', '/forum/banners', 'api_forum_banner_list'],
    ['GET', '/forum/nodes', 'api_forum_node_list'],
    ['GET', '/forum/topics', 'api_forum_topic_list'],
    ['POST', '/forum/topics', 'api_forum_topic_create'],
    ['GET', '/forum/my-topics', 'api_forum_my_topics'],
    ['GET', '/forum/topics/{id}', 'api_forum_topic_detail'],
    ['GET', '/forum/topics/{id}/replies', 'api_forum_reply_list'],
    ['POST', '/forum/topics/{id}/replies', 'api_forum_reply_create'],
    ['POST', '/forum/topics/{id}/like', 'api_forum_topic_like'],
    ['POST', '/forum/replies/{id}/like', 'api_forum_reply_like'],
    ['POST', '/forum/replies/{id}/delete', 'api_forum_reply_delete'],
    ['POST', '/forum/upload-image', 'api_forum_upload_image'],
    ['POST', '/upload/image', 'api_forum_upload_image'],
    ['POST', '/upload/voice', 'api_upload_voice'],
    ['POST', '/voice/transcribe', 'api_voice_transcribe'],
    ['GET', '/call/config', 'api_call_config'],
    ['POST', '/call/create', 'api_call_create'],
    ['GET', '/call/incoming', 'api_call_incoming'],
    ['GET', '/call/status', 'api_call_status'],
    ['POST', '/call/voice', 'api_call_voice'],
    ['POST', '/call/accept', 'api_call_accept'],
    ['POST', '/call/decline', 'api_call_decline'],
    ['POST', '/call/cancel', 'api_call_cancel'],
    ['POST', '/call/end', 'api_call_end'],
    ['GET', '/call/history', 'api_call_history'],
    ['GET', '/call/members', 'api_call_members'],
    ['POST', '/forum/topics/{id}/edit', 'api_forum_topic_update'],
    ['POST', '/forum/topics/{id}/delete', 'api_forum_topic_delete'],
    ['POST', '/forum/topics/{id}/favorite', 'api_forum_topic_favorite'],
    ['GET', '/forum/my-favorites', 'api_forum_my_favorites'],
    ['GET', '/forum/my-replies', 'api_forum_my_replies'],
    ['GET', '/forum/my-dynamics', 'api_forum_my_dynamics'],
    ['GET', '/forum/users/{id}', 'api_forum_user_forum'],

    ['GET', '/app/version', 'api_app_version'],
    ['POST', '/app/release-hook', 'api_app_release_hook'],
];

$allow = [];
foreach ($routes as $route) {
    $allow[$route[0]] = true;
}

$matched = false;
foreach ($routes as $route) {
    [$m, $pattern, $handler] = $route;
    if ($m !== $method) {
        continue;
    }
    $regex = '#^' . preg_replace('#\{(\w+)\}#', '(\d+)', $pattern) . '$#';
    if (preg_match($regex, $path, $matches)) {
        $matched = true;
        array_shift($matches);
        try {
            $handler(...array_map('intval', $matches));
        } catch (PDOException $ex) {
            log_line('PDO ' . $ex->getMessage() . ' @ ' . $method . ' ' . $path);
            json_fail('数据库繁忙，请稍后再试', 500, 500);
        } catch (Throwable $ex) {
            log_line('ERR ' . $ex->getMessage() . ' @ ' . $method . ' ' . $path . ':' . $ex->getLine());
            json_fail('服务器开小差了：' . $ex->getMessage(), 500, 500);
        }
        break;
    }
}

if (!$matched) {
    json_fail('接口不存在：' . $method . ' ' . $path, 404, 404);
}
