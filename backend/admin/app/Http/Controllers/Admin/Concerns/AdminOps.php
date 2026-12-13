<?php

namespace App\Http\Controllers\Admin\Concerns;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

trait AdminOps
{
    protected function logAction(Request $request, string $action, string $detail = ''): void
    {
        $admin = $request->session()->get('admin_id');
        $name = '管理员';
        if ($admin) {
            $row = DB::table('admin_users')->where('id', $admin)->first();
            $name = $row->nickname ?? ($row->username ?? '管理员');
        }
        DB::table('admin_logs')->insert([
            'admin_id' => (int)$admin,
            'admin_name' => $name,
            'action' => mb_substr($action, 0, 80),
            'detail' => mb_substr($detail, 0, 500),
            'ip' => (string)$request->ip(),
            'created_at' => now(),
        ]);
    }

    /** 站内通知（与 APP 端 notifications 表一致） */
    protected function pushNotify(int $userId, string $type, string $title, string $content = '', int $sourceId = 0, int $orderId = 0, int $actorId = 0): void
    {
        if ($userId <= 0) {
            return;
        }
        DB::table('notifications')->insert([
            'user_id' => $userId,
            'actor_id' => $actorId,
            'type' => $type,
            'title' => mb_substr($title, 0, 80),
            'content' => mb_substr($content, 0, 255),
            'source_id' => $sourceId,
            'comment_id' => 0,
            'order_id' => $orderId,
            'is_read' => 0,
            'created_at' => now(),
        ]);
    }

    /** users.avatar 存的是相对路径（如 avatars/xxx.jpg），真实文件由接口服务的 /uploads/ 提供 */
    protected function uploadUrl(string $path): string
    {
        $path = trim($path);
        if ($path === '') {
            return '';
        }
        if (preg_match('#^https?://#i', $path)) {
            return $path;
        }

        $base = trim($this->configGet('api_base', ''));
        if ($base === '') {
            $base = trim((string)config('app.api_base'));
        }
        if ($base === '') {
            $base = trim((string)env('ECHOX_API_BASE'));
        }
        if (!preg_match('#^https?://#i', $base)) {
            $base = 'http://127.0.0.1:8090';
        }

        return rtrim($base, '/') . '/uploads/' . ltrim($path, '/');
    }

    protected function configSet(string $key, string $value): void
    {
        DB::table('app_config')->updateOrInsert(
            ['k' => $key],
            ['v' => $value, 'updated_at' => now()]
        );
    }

    protected function configGet(string $key, string $default = ''): string
    {
        $row = DB::table('app_config')->where('k', $key)->first();
        return $row ? (string)$row->v : $default;
    }

    protected function pagination(int $total, int $per, int $page): array
    {
        $last = max(1, (int)ceil($total / max(1, $per)));
        return [
            'page' => min(max(1, $page), $last),
            'last' => $last,
            'total' => $total,
            'per' => $per,
            'hasPrev' => $page > 1,
            'hasNext' => $page < $last,
        ];
    }
}
