<?php

namespace App\Http\Controllers\Admin\Concerns;

use Illuminate\Support\Facades\DB;

/**
 * APP 账号 ↔ 后台账号（admin_users）。
 *
 * APP 里的超级管理员 / 管理员，以及客服账号（app_config.service_accounts）
 * 都属于后台成员：后台密码直接沿用 APP 账号的 hash，第一次进后台时补一条
 * admin_users 记录，不用再单独发一套账号密码。
 */
trait BackendAccounts
{
    /** 客服账号 id 列表：service_accounts + 默认接待 service_user_id */
    protected function serviceAccountIds(): array
    {
        $rows = DB::table('app_config')->whereIn('k', ['service_accounts', 'service_user_id'])->pluck('v', 'k');
        $ids = [];
        foreach (explode(',', (string)($rows['service_accounts'] ?? '')) as $v) {
            $v = (int)trim($v);
            if ($v > 0) {
                $ids[] = $v;
            }
        }
        $cur = (int)($rows['service_user_id'] ?? 0);
        if ($cur > 0) {
            $ids[] = $cur;
        }
        return array_values(array_unique($ids));
    }

    protected function isServiceAccount(int $userId): bool
    {
        return $userId > 0 && in_array($userId, $this->serviceAccountIds(), true);
    }

    /** APP 账号在后台对应的权限组 code；不是后台成员返回 null */
    protected function backendRoleForUser(object $user): ?string
    {
        $role = (string)($user->role ?? 'user');
        if ($role === 'super') {
            return 'admin';
        }
        if ($role === 'admin') {
            return 'ops';
        }
        if ($this->isServiceAccount((int)$user->id)) {
            return 'service';
        }
        return null;
    }

    /**
     * 给 APP 账号补/绑定一条 admin_users 记录，返回可用的后台账号行。
     * 同名的后台账号已经被别的 APP 账号占用、或后台账号被停用时返回 null，不硬绑。
     */
    protected function ensureBackendAccount(object $user): ?object
    {
        $role = $this->backendRoleForUser($user);
        if ($role === null) {
            return null;
        }

        $linked = DB::table('admin_users')->where('user_id', (int)$user->id)->first();
        if ($linked) {
            return (int)$linked->status === 1 ? $linked : null;
        }

        $sameName = DB::table('admin_users')->where('username', (string)$user->username)->first();
        if ($sameName) {
            if ((int)$sameName->user_id !== 0) {
                return null;
            }
            if ((int)$sameName->status !== 1) {
                return null;
            }
            DB::table('admin_users')->where('id', $sameName->id)->update(['user_id' => (int)$user->id]);
            $sameName->user_id = (int)$user->id;
            return $sameName;
        }

        $id = DB::table('admin_users')->insertGetId([
            'user_id' => (int)$user->id,
            'username' => (string)$user->username,
            'password' => (string)$user->password,
            'nickname' => (string)($user->nickname ?: $user->username),
            'role' => $role,
            'status' => 1,
            'created_at' => now(),
        ]);
        return DB::table('admin_users')->where('id', $id)->first();
    }

    /** 收回某个 APP 账号的后台入口：只删它自动补的客服权限组记录，不碰超管/运营账号 */
    protected function revokeBackendAccount(int $userId): void
    {
        DB::table('admin_users')
            ->where('user_id', $userId)
            ->where('role', 'service')
            ->delete();
    }
}
