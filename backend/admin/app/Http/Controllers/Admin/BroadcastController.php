<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** 站内通知群发：全体 / 多选用户，可带附件（回生点、余额、优惠券、文本），正文可配图 */
class BroadcastController extends Controller
{
    use AdminOps;

    public function index()
    {
        $coupons = DB::table('coupons')->where('status', 1)->orderByDesc('id')->limit(50)->get();
        $stats = [
            'users' => DB::table('users')->where('status', 1)->count(),
            'unclaimed' => DB::table('notifications')->where('claimed', 0)->where('attach_type', '<>', '')->count(),
            'sent_today' => DB::table('notifications')->whereDate('created_at', now()->toDateString())->count(),
        ];
        return view('admin.broadcast', compact('coupons', 'stats'));
    }

    /**
     * 通知配图，最多 6 张。落到和 APP 上传同一个目录（storage/uploads/notices），
     * 这样 APP 用现成的 /uploads 就能取到，不用再开一套静态目录。
     */
    private function saveImages(Request $request): array
    {
        $files = $request->file('images');
        if (!$files) {
            return [];
        }
        if (!is_array($files)) {
            $files = [$files];
        }
        $dir = base_path('../storage/uploads/notices');
        if (!is_dir($dir)) {
            mkdir($dir, 0777, true);
        }
        $saved = [];
        foreach ($files as $file) {
            if (count($saved) >= 6) {
                break;
            }
            if (!$file || !$file->isValid()) {
                continue;
            }
            $ext = strtolower((string)$file->getClientOriginalExtension());
            if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp', 'gif'], true)) {
                continue;
            }
            if ((int)$file->getSize() > 8 * 1024 * 1024) {
                continue;
            }
            $name = date('Ymd') . '-' . bin2hex(random_bytes(6)) . '.' . $ext;
            $file->move($dir, $name);
            $saved[] = 'notices/' . $name;
        }
        return $saved;
    }

    public function send(Request $request)
    {
        $title = mb_substr(trim((string)$request->input('title')), 0, 80);
        if ($title === '') {
            return back()->with('err', '请填写通知标题');
        }
        $content = mb_substr(trim((string)$request->input('content')), 0, 255);
        $images = $this->saveImages($request);
        $attachType = (string)$request->input('attach_type', 'none');
        if (!in_array($attachType, ['none', 'coin', 'balance', 'coupon', 'text'], true)) {
            $attachType = 'none';
        }
        $attachValue = round(max(0, (float)$request->input('attach_value', 0)), 2);
        $attachCoupon = (int)$request->input('attach_coupon', 0);
        $attachText = mb_substr(trim((string)$request->input('attach_text')), 0, 200);
        if ($attachType === 'coin' && $attachValue < 1) {
            return back()->with('err', '回生点附件至少 1 点');
        }
        if ($attachType === 'balance' && $attachValue <= 0) {
            return back()->with('err', '余额附件需要大于 0');
        }
        if ($attachType === 'coupon' && !DB::table('coupons')->where('id', $attachCoupon)->exists()) {
            return back()->with('err', '请选择要附带的优惠券');
        }

        $target = (string)$request->input('target', 'ids');
        $ids = [];
        if ($target === 'all') {
            $ids = DB::table('users')->where('status', 1)->orderBy('id')->pluck('id')->all();
        } else {
            foreach (preg_split('/[\s,，]+/', (string)$request->input('user_ids', '')) as $part) {
                $part = trim($part);
                if ($part !== '' && ctype_digit($part)) {
                    $ids[] = (int)$part;
                }
            }
            $ids = array_values(array_unique($ids));
        }
        if (!$ids) {
            return back()->with('err', '没有收件人');
        }
        if (count($ids) > 5000) {
            return back()->with('err', '单次最多 5000 人，请分批发');
        }

        $now = now();
        $rows = [];
        foreach ($ids as $uid) {
            $rows[] = [
                'user_id' => $uid,
                'actor_id' => 0,
                'type' => 'system',
                'title' => $title,
                'content' => $content,
                'images' => $images ? json_encode($images, JSON_UNESCAPED_SLASHES) : null,
                'source_id' => 0,
                'comment_id' => 0,
                'order_id' => 0,
                'is_read' => 0,
                'created_at' => $now,
                'attach_type' => $attachType === 'none' ? '' : $attachType,
                'attach_value' => in_array($attachType, ['coin', 'balance'], true) ? $attachValue : 0,
                'attach_coupon' => $attachType === 'coupon' ? $attachCoupon : 0,
                'attach_text' => $attachType === 'text' ? $attachText : '',
                'claimed' => in_array($attachType, ['coin', 'balance', 'coupon'], true) ? 0 : 1,
            ];
        }

        foreach (array_chunk($rows, 500) as $chunk) {
            DB::table('notifications')->insert($chunk);
        }

        $this->logAction($request, '群发站内通知', $title . ' · ' . count($rows) . ' 人 · 附件 ' . $attachType . ($images ? ' · 图 ' . count($images) : ''));
        return back()->with('ok', '已发送给 ' . count($rows) . ' 人，带附件的可在 APP 通知页领取');
    }
}
