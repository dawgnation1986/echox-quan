#!/usr/bin/env php
<?php
/**
 * Echox 实时消息网关（纯 PHP 8 CLI，单进程 stream_select，零扩展依赖，不需要 Node）。
 *
 * 启动：php backend/ws/server.php
 * 环境变量：ECHOX_WS_BIND（默认 127.0.0.1）/ ECHOX_WS_PORT（默认 7890）
 *
 * 同一端口同时处理：
 *   GET  /health          健康检查
 *   POST /emit            PHP 内部发布事件（请求头 X-Echox-Ws-Secret 校验，密钥文件同目录 ws-secret.txt）
 *   GET  /ws?token=xxx    WebSocket 升级（直连数据库校验 token 换 uid）
 * 事件（payload.type）：group_update{group_id} / dm_update{a,b} / public_update
 */
declare(strict_types=1);

date_default_timezone_set('Asia/Shanghai');
$bind = getenv('ECHOX_WS_BIND') ?: '127.0.0.1';
$port = (int)(getenv('ECHOX_WS_PORT') ?: 7890);
$secretFile = __DIR__ . '/ws-secret.txt';
$cfgFile = dirname(__DIR__) . '/server/config.php';
$guid = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function ws_log(string $msg): void
{
    fwrite(STDOUT, '[' . date('H:i:s') . '] ' . $msg . "\n");
}

function ws_secret_read(string $file): string
{
    if (is_file($file)) {
        $s = trim((string)file_get_contents($file));
        if (strlen($s) >= 16) {
            return $s;
        }
    }
    return '';
}

function ws_db(string $cfgFile): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $cfg = require $cfgFile;
    $d = $cfg['db'];
    $pdo = new PDO(
        'mysql:host=' . $d['host'] . ';port=' . $d['port'] . ';dbname=' . $d['name'] . ';charset=utf8mb4',
        $d['user'],
        $d['pass'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
    $pdo->exec('SET NAMES utf8mb4');
    return $pdo;
}

function ws_verify_token(string $cfgFile, string $token): int
{
    if ($token === '' || strlen($token) > 128) {
        return 0;
    }
    try {
        $st = ws_db($cfgFile)->prepare(
            'SELECT u.id FROM tokens t INNER JOIN users u ON u.id = t.user_id
             WHERE t.token = ? AND t.expires_at > NOW() AND u.status = 1 LIMIT 1'
        );
        $st->execute([$token]);
        return (int)$st->fetchColumn();
    } catch (Throwable $e) {
        ws_log('verify token error: ' . $e->getMessage());
        return 0;
    }
}

/** 服务端发往客户端的帧（不加掩码） */
function ws_frame(int $opcode, string $payload = ''): string
{
    $len = strlen($payload);
    $head = chr(0x80 | $opcode);
    if ($len < 126) {
        $head .= chr($len);
    } elseif ($len < 65536) {
        $head .= chr(126) . pack('n', $len);
    } else {
        $head .= chr(127) . pack('J', $len);
    }
    return $head . $payload;
}

$server = @stream_socket_server("tcp://{$bind}:{$port}", $errno, $errstr);
if (!$server) {
    fwrite(STDERR, "listen {$bind}:{$port} failed: {$errstr}\n");
    exit(1);
}
stream_set_blocking($server, false);
ws_log("listening {$bind}:{$port} (ws /ws, http /health /emit)");

/** @var array<int, array<string, mixed>> $clients */
$clients = [];
$nextHeartbeat = time() + 30;

$sendToClient = static function (int $id, string $text) use (&$clients): void {
    if (!isset($clients[$id])) {
        return;
    }
    $sock = $clients[$id]['sock'];
    @fwrite($sock, ws_frame(0x1, $text));
};

$closeClient = static function (int $id) use (&$clients): void {
    if (!isset($clients[$id])) {
        return;
    }
    $sock = $clients[$id]['sock'];
    if (is_resource($sock)) {
        @fclose($sock);
    }
    unset($clients[$id]);
};

$respondHttp = static function (int $id, int $status, array $payload) use (&$clients, $closeClient): void {
    $statusText = [200 => 'OK', 400 => 'Bad Request', 403 => 'Forbidden', 404 => 'Not Found', 500 => 'Internal Server Error'][$status] ?? 'OK';
    $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($body === false) {
        $body = '{}';
    }
    $raw = "HTTP/1.1 {$status} {$statusText}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: " . strlen($body) . "\r\nConnection: close\r\n\r\n" . $body;
    if (isset($clients[$id])) {
        @fwrite($clients[$id]['sock'], $raw);
    }
    $closeClient($id);
};

$processEmit = static function (string $headersRaw, string $bodyRaw, int $id) use ($secretFile, &$clients, $sendToClient, $respondHttp): void {
    $secret = ws_secret_read($secretFile);
    $given = '';
    if (preg_match('/^x-echox-ws-secret:\s*(.+)$/mi', $headersRaw, $m)) {
        $given = trim($m[1]);
    }
    if ($secret === '' || $given === '' || !hash_equals($secret, $given)) {
        $respondHttp($id, 403, ['ok' => false, 'error' => 'forbidden']);
        return;
    }
    $data = json_decode($bodyRaw, true);
    if (!is_array($data) || !isset($data['payload']) || !is_array($data['payload'])) {
        $respondHttp($id, 400, ['ok' => false, 'error' => 'bad body']);
        return;
    }
    $text = json_encode(array_merge($data['payload'], ['ts' => time()]), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($text === false) {
        $respondHttp($id, 400, ['ok' => false, 'error' => 'encode error']);
        return;
    }
    $delivered = 0;
    $broadcast = !empty($data['broadcast']);
    $targets = [];
    if (!$broadcast && isset($data['uids']) && is_array($data['uids'])) {
        foreach ($data['uids'] as $u) {
            $u = (int)$u;
            if ($u > 0) {
                $targets[$u] = true;
            }
        }
    }
    foreach ($clients as $cid => $cl) {
        if (($cl['mode'] ?? '') !== 'ws' || ($cl['uid'] ?? 0) <= 0) {
            continue;
        }
        if ($broadcast || isset($targets[(int)$cl['uid']])) {
            $sendToClient((int)$cid, $text);
            $delivered++;
        }
    }
    $respondHttp($id, 200, ['ok' => true, 'delivered' => $delivered]);
};

$handleWsFrame = static function (int $id, string $buf) use (&$clients, $closeClient, $sendToClient): string {
    while (strlen($buf) >= 2) {
        $b0 = ord($buf[0]);
        $b1 = ord($buf[1]);
        $opcode = $b0 & 0x0f;
        $masked = ($b1 & 0x80) !== 0;
        $len = $b1 & 0x7f;
        $off = 2;
        if ($len === 126) {
            if (strlen($buf) < 4) {
                break;
            }
            $len = unpack('n', substr($buf, 2, 2))[1];
            $off = 4;
        } elseif ($len === 127) {
            if (strlen($buf) < 10) {
                break;
            }
            $len = unpack('J', substr($buf, 2, 8))[1];
            $off = 10;
        }
        $maskLen = $masked ? 4 : 0;
        if (strlen($buf) < $off + $maskLen + $len || $len > 2 * 1024 * 1024) {
            break;
        }
        $mask = $masked ? substr($buf, $off, 4) : '';
        $off += $maskLen;
        $payload = substr($buf, $off, $len);
        $buf = substr($buf, $off + $len);
        if ($masked) {
            $out = '';
            for ($i = 0; $i < $len; $i++) {
                $out .= $payload[$i] ^ $mask[$i % 4];
            }
            $payload = $out;
        }
        if (!isset($clients[$id])) {
            return '';
        }
        $clients[$id]['touched'] = time();
        if ($opcode === 0x8) {
            @fwrite($clients[$id]['sock'], ws_frame(0x8, substr($payload, 0, 2)));
            $closeClient($id);
            return '';
        }
        if ($opcode === 0x9) {
            @fwrite($clients[$id]['sock'], ws_frame(0x0a, $payload));
            continue;
        }
        if ($opcode === 0x0a) {
            $clients[$id]['alive'] = true;
            continue;
        }
        if ($opcode === 0x1) {
            $msg = json_decode($payload, true);
            if (is_array($msg) && ($msg['type'] ?? '') === 'ping') {
                $sendToClient($id, json_encode(['type' => 'pong', 'ts' => time()]));
            }
        }
    }
    return $buf;
};

while (true) {
    $read = [$server];
    foreach ($clients as $cl) {
        if (is_resource($cl['sock'])) {
            $read[] = $cl['sock'];
        }
    }
    $write = null;
    $except = null;
    $changed = @stream_select($read, $write, $except, 0, 300000);
    if ($changed === false) {
        usleep(100000);
        continue;
    }
    foreach ($read as $sock) {
        if ($sock === $server) {
            $conn = @stream_socket_accept($server, 0);
            if ($conn) {
                stream_set_blocking($conn, false);
                $id = (int)$conn;
                $clients[$id] = [
                    'sock' => $conn,
                    'mode' => 'http',
                    'uid' => 0,
                    'buf' => '',
                    'headers' => '',
                    'need' => -1,
                    'headerDone' => false,
                    'created' => time(),
                    'touched' => time(),
                    'alive' => true,
                ];
            }
            continue;
        }
        $id = (int)$sock;
        if (!isset($clients[$id])) {
            continue;
        }
        $chunk = @fread($sock, 65536);
        if ($chunk === '' || $chunk === false) {
            if (feof($sock)) {
                $closeClient($id);
            }
            continue;
        }
        $clients[$id]['touched'] = time();
        $clients[$id]['buf'] .= $chunk;

        if ($clients[$id]['mode'] === 'ws') {
            $rest = $handleWsFrame($id, (string)$clients[$id]['buf']);
            if (isset($clients[$id])) {
                $clients[$id]['buf'] = $rest;
            }
            continue;
        }

        // HTTP 阶段
        $cl = &$clients[$id];
        if (!$cl['headerDone']) {
            $pos = strpos($cl['buf'], "\r\n\r\n");
            if ($pos === false) {
                if (strlen($cl['buf']) > 65536) {
                    $closeClient($id);
                }
                unset($cl);
                continue;
            }
            $cl['headers'] = substr($cl['buf'], 0, $pos);
            $cl['buf'] = substr($cl['buf'], $pos + 4);
            $cl['headerDone'] = true;
            $firstLine = strtok($cl['headers'], "\r\n");
            $method = strtoupper(explode(' ', (string)$firstLine)[0] ?? 'GET');
            $path = explode(' ', (string)$firstLine)[1] ?? '/';
            $cl['method'] = $method;
            $cl['path'] = $path;
            if (strpos((string)($cl['headers']), 'Upgrade: websocket') !== false || stripos((string)$cl['headers'], 'upgrade: websocket') !== false) {
                // WebSocket 升级
                $key = '';
                if (preg_match('/^sec-websocket-key:\s*(.+)$/mi', (string)$cl['headers'], $m)) {
                    $key = trim($m[1]);
                }
                $token = '';
                $qPos = strpos($path, '?');
                if ($qPos !== false) {
                    parse_str(substr($path, $qPos + 1), $q);
                    $token = (string)($q['token'] ?? '');
                }
                $uid = $key !== '' ? ws_verify_token($cfgFile, $token) : 0;
                if ($uid <= 0) {
                    @fwrite($sock, "HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    $closeClient($id);
                    unset($cl);
                    continue;
                }
                $accept = base64_encode(sha1($key . $guid, true));
                @fwrite($sock, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {$accept}\r\n\r\n");
                $cl['mode'] = 'ws';
                $cl['uid'] = $uid;
                $cl['alive'] = true;
                $sendToClient($id, json_encode(['type' => 'ready', 'uid' => $uid, 'ts' => time()]));
                $left = $cl['buf'];
                $cl['buf'] = '';
                unset($cl);
                if ($left !== '') {
                    $rest = $handleWsFrame($id, $left);
                    if (isset($clients[$id])) {
                        $clients[$id]['buf'] = $rest;
                    }
                }
                continue;
            }
            // 普通 HTTP：解析 Content-Length
            $need = 0;
            if (preg_match('/^content-length:\s*(\d+)/mi', (string)$cl['headers'], $m)) {
                $need = (int)$m[1];
            }
            $cl['need'] = $need;
        }
        // 非 websocket 的普通 HTTP 请求
        if (($cl['mode'] ?? '') === 'ws') {
            unset($cl);
            continue;
        }
        $need = (int)($cl['need'] ?? 0);
        if ($need > 256 * 1024) {
            $closeClient($id);
            unset($cl);
            continue;
        }
        if (strlen($cl['buf']) < $need) {
            unset($cl);
            continue;
        }
        $body = substr($cl['buf'], 0, $need);
        $method = (string)($cl['method'] ?? 'GET');
        $path = (string)($cl['path'] ?? '/');
        $headersRaw = (string)$cl['headers'];
        unset($cl);
        $pathOnly = explode('?', $path)[0];
        if ($method === 'POST' && $pathOnly === '/emit') {
            $processEmit($headersRaw, $body, $id);
            continue;
        }
        if ($method === 'GET' && $pathOnly === '/health') {
            $wsCount = 0;
            foreach ($clients as $c2) {
                if (($c2['mode'] ?? '') === 'ws') {
                    $wsCount++;
                }
            }
            $respondHttp($id, 200, ['ok' => true, 'clients' => $wsCount]);
            continue;
        }
        $respondHttp($id, 404, ['ok' => false, 'error' => 'not found']);
    }

    // 心跳：30 秒 ping 一次，90 秒没任何数据就断开
    if (time() >= $nextHeartbeat) {
        $nextHeartbeat = time() + 30;
        $now = time();
        foreach ($clients as $id => $cl) {
            if (($cl['mode'] ?? '') !== 'ws') {
                if ($now - (int)$cl['created'] > 20) {
                    $closeClient((int)$id);
                }
                continue;
            }
            if ($now - (int)$cl['touched'] > 95) {
                $closeClient((int)$id);
                continue;
            }
            $clients[$id]['alive'] = false;
            @fwrite($clients[$id]['sock'], ws_frame(0x9));
        }
    }
}
