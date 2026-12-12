<?php
/**
 * Echox 源码社区 —— 服务端配置
 */
return [
    'db' => [
        'host' => '127.0.0.1',
        'port' => 3307,
        'name' => 'echox',
        'user' => 'echox',
        'pass' => 'echox_2026',
        'charset' => 'utf8mb4',
    ],
    'app' => [
        'name' => 'Echox 源码社区',
        'token_ttl' => 30 * 86400,
        'upload_max' => 60 * 1024 * 1024,
    ],
];
