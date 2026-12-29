<?php
/**
 * 功能开关（后台「功能开关」页写入 app_config 的 feature.* 键）
 * 只下发被显式设置过的开关；APP 对没下发的 key 默认按开启处理。
 */
function api_features(): void
{
    $features = [];
    try {
        $rows = db()->query("SELECT k, v FROM app_config WHERE k LIKE 'feature.%'")->fetchAll();
        foreach ($rows as $r) {
            $key = substr((string)$r['k'], 8);
            if ($key !== '' && preg_match('/^[a-z0-9_.]+$/', $key)) {
                $features[$key] = trim((string)$r['v']) !== '0';
            }
        }
    } catch (Throwable $e) {
        $features = [];
    }
    json_ok(['features' => (object)$features], 'ok');
}
