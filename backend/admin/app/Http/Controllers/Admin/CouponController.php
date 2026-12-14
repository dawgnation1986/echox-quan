<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** 优惠券管理：建券、发放（单个/多选/全体）、上下架 */
class CouponController extends Controller
{
    use AdminOps;

    public function index(Request $request)
    {
        $rows = DB::table('coupons')->orderByDesc('id')->limit(100)->get();
        $stats = [
            'active' => DB::table('coupons')->where('status', 1)->count(),
            'issued' => (int)DB::table('coupons')->sum('issued'),
            'used' => DB::table('user_coupons')->where('status', 1)->count(),
            'purchasable' => DB::table('coupons')->where('purchasable', 1)->count(),
        ];
        return view('admin.coupons', compact('rows', 'stats'));
    }

    public function store(Request $request)
    {
        $data = $this->payload($request);
        if (is_string($data)) {
            return back()->with('err', $data);
        }
        $id = DB::table('coupons')->insertGetId($data + ['issued' => 0, 'created_at' => now()]);
        $this->logAction($request, '新建优惠券', "#{$id} {$data['title']}");
        return back()->with('ok', '优惠券已创建，可以发放了');
    }

    public function update(Request $request, int $id)
    {
        $row = DB::table('coupons')->where('id', $id)->first();
        abort_if(!$row, 404);
        $data = $this->payload($request, $row);
        if (is_string($data)) {
            return back()->with('err', $data);
        }
        DB::table('coupons')->where('id', $id)->update($data);
        $this->logAction($request, '编辑优惠券', "#{$id}");
        return back()->with('ok', '优惠券已保存');
    }

    public function toggle(Request $request, int $id)
    {
        $row = DB::table('coupons')->where('id', $id)->first();
        abort_if(!$row, 404);
        DB::table('coupons')->where('id', $id)->update(['status' => (int)$row->status === 1 ? 0 : 1]);
        $this->logAction($request, '切换优惠券状态', "#{$id}");
        return back()->with('ok', (int)$row->status === 1 ? '已下架该券' : '已上架该券');
    }

    public function destroy(Request $request, int $id)
    {
        DB::table('coupons')->where('id', $id)->delete();
        $this->logAction($request, '删除优惠券', "#{$id}");
        return back()->with('ok', '优惠券已删除');
    }

    /** 发放：全体 / 多选用户 */
    public function grant(Request $request)
    {
        $couponId = (int)$request->input('coupon_id');
        $coupon = DB::table('coupons')->where('id', $couponId)->first();
        if (!$coupon) {
            return back()->with('err', '请选择要发放的优惠券');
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
            return back()->with('err', '没有可发放的用户');
        }

        $ok = 0;
        $failed = 0;
        foreach ($ids as $uid) {
            $issued = DB::table('coupons')->where('id', $couponId)
                ->whereRaw('(total = 0 OR issued < total)')
                ->increment('issued');
            if ($issued < 1) {
                $failed = count($ids) - $ok;
                break;
            }
            DB::table('user_coupons')->insert([
                'user_id' => $uid,
                'coupon_id' => $couponId,
                'status' => 0,
                'source' => 'admin',
                'expire_at' => $coupon->end_at ?: null,
                'created_at' => now(),
            ]);
            $this->pushNotify(
                $uid,
                'coupon',
                '收到一张优惠券',
                $coupon->title . '，打开「卡包」即可查看',
                0,
                0
            );
            $ok++;
        }

        $this->logAction($request, '发放优惠券', "#{$couponId} 成功 {$ok} 人");
        return back()->with('ok', '已发放给 ' . $ok . ' 人' . ($failed > 0 ? '，券已发完，剩余未发' : ''));
    }

    /** 表单校验，返回数组或错误文案 */
    private function payload(Request $request, $row = null)
    {
        $title = mb_substr(trim((string)$request->input('title')), 0, 60);
        if ($title === '') {
            return '请填写券名称';
        }
        $kind = (string)$request->input('kind', 'cash') === 'discount' ? 'discount' : 'cash';
        $value = round((float)$request->input('value'), 2);
        if ($value <= 0) {
            return '请填写面额或折扣率';
        }
        if ($kind === 'discount' && ($value < 10 || $value > 99)) {
            return '折扣率填 10-99（90 表示 9 折）';
        }
        $scope = in_array($request->input('scope'), ['source', 'goods', 'all'], true) ? $request->input('scope') : 'all';
        $currency = (string)$request->input('currency', 'coin') === 'balance' ? 'balance' : 'coin';

        $endAt = trim((string)$request->input('end_at', ''));
        return [
            'title' => $title,
            'scope' => $scope,
            'currency' => $currency,
            'kind' => $kind,
            'value' => $value,
            'min_amount' => round(max(0, (float)$request->input('min_amount', 0)), 2),
            'total' => max(0, (int)$request->input('total', 0)),
            'per_user' => max(1, (int)$request->input('per_user', 1)),
            'end_at' => $endAt !== '' ? $endAt . ' 23:59:59' : null,
            'purchasable' => $request->boolean('purchasable') ? 1 : 0,
            'price' => round(max(0, (float)$request->input('price', 0)), 2),
            'buy_currency' => (string)$request->input('buy_currency', 'coin') === 'balance' ? 'balance' : 'coin',
            'status' => $request->boolean('status', true) ? 1 : 0,
        ];
    }
}
