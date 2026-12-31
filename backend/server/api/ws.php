<?php
/** WebSocket 鉴权：WS 网关拿着客户端传来的 token 来换 uid（不走 require_user，token 走 query） */
function api_ws_verify(): void
{
    $token = trim((string)($_GET['token'] ?? input('token', '')));
    if ($token === '') {
        json_fail('缺少 token', 401, 401);
    }
    $st = db()->prepare(
        'SELECT u.id FROM tokens t INNER JOIN users u ON u.id = t.user_id
         WHERE t.token = ? AND t.expires_at > NOW() AND u.status = 1 LIMIT 1'
    );
    $st->execute([$token]);
    $uid = (int)$st->fetchColumn();
    if ($uid <= 0) {
        json_fail('登录已失效', 401, 401);
    }
    json_ok(['uid' => $uid]);
}
