<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class RechargeController extends Controller
{
    use AdminOps;

    public function packages(Request $request)
    {
        $rows = DB::table('recharge_packages')->orderBy('sort')->orderBy('id')->get();
        $config = [
            'recharge_enabled' => $this->configGet('recharge_enabled', '1'),
            'recharge_ratio' => $this->configGet('recharge_ratio', '5'),
            'recharge_min' => $this->configGet('recharge_min', '1'),
            'recharge_max' => $this->configGet('recharge_max', '2000'),
            'recharge_note' => $this->configGet('recharge_note', ''),
            'recharge_auto_paid' => $this->configGet('recharge_auto_paid', '0'),
            'recharge_methods' => $this->configGet(
                'recharge_methods',
                "wechat|微信支付|支付通道接入中，下单后由客服确认到账\nalipay|支付宝|支付通道接入中，下单后由客服确认到账\nmanual|客服协助|联系客服人工充值，适合大额与对公"
            ),
        ];
        $pending = DB::table('recharge_orders')->where('status', 0)->count();
        $paidToday = DB::table('recharge_orders')
            ->where('status', 1)
            ->whereDate('paid_at', now()->toDateString())
            ->count();
        return view('admin.recharge', compact('rows', 'config', 'pending', 'paidToday'));
    }

    public function configSave(Request $request)
    {
        $this->configSet('recharge_enabled', $request->boolean('recharge_enabled') ? '1' : '0');
        $this->configSet('recharge_auto_paid', $request->boolean('recharge_auto_paid') ? '1' : '0');
        $this->configSet('recharge_ratio', (string)max(1, (int)$request->input('recharge_ratio', 5)));
        $min = max(1, (int)$request->input('recharge_min', 1));
        $max = max($min, (int)$request->input('recharge_max', 2000));
        $this->configSet('recharge_min', (string)$min);
        $this->configSet('recharge_max', (string)$max);
        $this->configSet('recharge_note', mb_substr(trim((string)$request->input('recharge_note', '')), 0, 200));

        $lines = [];
        foreach (preg_split('/\r\n|\r|\n/', (string)$request->input('recharge_methods', '')) as $line) {
            $line = trim($line);
            if ($line !== '') {
                $lines[] = $line;
            }
        }
        $this->configSet('recharge_methods', implode("\n", $lines));

        $this->logAction($request, '修改充值设置');
        return back()->with('ok', '充值设置已保存，APP 充值页立即生效');
    }

    public function packageStore(Request $request)
    {
        $title = mb_substr(trim((string)$request->input('title')), 0, 60);
        $coin = max(0, (int)$request->input('coin'));
        $price = round((float)$request->input('price'), 2);
        if ($title === '' || $coin <= 0 || $price <= 0) {
            return back()->with('err', '请填写套餐名称、回生点数量与售价');
        }
        $id = DB::table('recharge_packages')->insertGetId([
            'title' => $title,
            'coin' => $coin,
            'bonus' => max(0, (int)$request->input('bonus')),
            'price' => $price,
            'tag' => mb_substr(trim((string)$request->input('tag')), 0, 20),
            'hot' => $request->boolean('hot') ? 1 : 0,
            'sort' => (int)$request->input('sort', 0),
            'status' => 1,
            'created_at' => now(),
        ]);
        $this->logAction($request, '新增充值套餐', "#{$id} {$title}");
        return back()->with('ok', '充值套餐已上架');
    }

    public function packageUpdate(Request $request, int $id)
    {
        $row = DB::table('recharge_packages')->where('id', $id)->first();
        abort_if(!$row, 404);
        $title = mb_substr(trim((string)$request->input('title')), 0, 60);
        if ($title === '') {
            return back()->with('err', '套餐名称不能为空');
        }
        DB::table('recharge_packages')->where('id', $id)->update([
            'title' => $title,
            'coin' => max(0, (int)$request->input('coin')),
            'bonus' => max(0, (int)$request->input('bonus')),
            'price' => round(max(0, (float)$request->input('price')), 2),
            'tag' => mb_substr(trim((string)$request->input('tag')), 0, 20),
            'hot' => $request->boolean('hot') ? 1 : 0,
            'sort' => (int)$request->input('sort', 0),
            'status' => (int)$request->input('status') === 1 ? 1 : 0,
        ]);
        $this->logAction($request, '编辑充值套餐', "#{$id}");
        return back()->with('ok', '充值套餐已保存');
    }

    public function packageDelete(Request $request, int $id)
    {
        DB::table('recharge_packages')->where('id', $id)->delete();
        $this->logAction($request, '删除充值套餐', "#{$id}");
        return back()->with('ok', '充值套餐已删除');
    }

    public function orders(Request $request)
    {
        $status = $request->query('status', '');
        $keyword = trim((string)$request->query('keyword', ''));
        $query = DB::table('recharge_orders')
            ->leftJoin('users', 'users.id', '=', 'recharge_orders.user_id')
            ->select('recharge_orders.*', 'users.nickname', 'users.username');
        if ($status !== '' && $status !== null) {
            $query->where('recharge_orders.status', (int)$status);
        }
        if ($keyword !== '') {
            $query->where(function ($sub) use ($keyword) {
                $sub->where('recharge_orders.order_no', 'like', '%' . $keyword . '%')
                    ->orWhere('users.username', 'like', '%' . $keyword . '%')
                    ->orWhere('users.nickname', 'like', '%' . $keyword . '%');
            });
        }
        $rows = $query->orderByDesc('recharge_orders.id')->limit(150)->get();
        $stats = [
            'pending' => DB::table('recharge_orders')->where('status', 0)->count(),
            'paid' => DB::table('recharge_orders')->where('status', 1)->count(),
            'amount' => (float)DB::table('recharge_orders')->where('status', 1)->sum('amount'),
        ];
        return view('admin.recharge_orders', compact('rows', 'status', 'keyword', 'stats'));
    }

    public function orderPaid(Request $request, int $id)
    {
        $order = DB::table('recharge_orders')->where('id', $id)->first();
        abort_if(!$order, 404);
        if ((int)$order->status !== 0) {
            return back()->with('err', '该订单当前状态不能确认到账');
        }
        $total = (int)$order->coin + (int)$order->bonus;
        $adminId = (int)$request->session()->get('admin_id');
        $remark = mb_substr(trim((string)$request->input('remark', '')), 0, 200);
        // VIP 充值加赠：每级 1%，最高 9%
        $vipLevel = (int)(DB::table('users')->where('id', $order->user_id)->value('vip_level') ?? 0);
        $vipBonus = (int)round($total * min(9, max(0, $vipLevel)) / 100);
        $credit = $total + $vipBonus;

        DB::transaction(function () use ($id, $order, $credit, $vipBonus, $adminId, $remark) {
            $updated = DB::table('recharge_orders')
                ->where('id', $id)
                ->where('status', 0)
                ->update([
                    'status' => 1,
                    'paid_at' => now(),
                    'admin_id' => $adminId,
                    'remark' => $remark,
                ]);
            if ($updated < 1) {
                return;
            }
            DB::table('users')->where('id', $order->user_id)->increment('coin', $credit);
            $balance = (int)(DB::table('users')->where('id', $order->user_id)->value('coin') ?? 0);
            DB::table('coin_logs')->insert([
                'user_id' => $order->user_id,
                'type' => 'recharge',
                'title' => mb_substr('充值到账 ' . $order->order_no . ' +' . $credit . ($vipBonus > 0 ? '（VIP 加赠 +' . $vipBonus . '）' : ''), 0, 120),
                'amount' => $credit,
                'balance' => $balance,
                'created_at' => now(),
            ]);
            DB::table('notifications')->insert([
                'user_id' => $order->user_id,
                'actor_id' => 0,
                'type' => 'coin',
                'title' => mb_substr('充值到账 +' . $credit . ' 回生点', 0, 80),
                'content' => mb_substr('订单 ' . $order->order_no . ' · ' . $order->title . ($vipBonus > 0 ? '，VIP 加赠 +' . $vipBonus : '') . '，当前余额 ' . $balance, 0, 255),
                'source_id' => 0,
                'comment_id' => 0,
                'order_id' => 0,
                'is_read' => 0,
                'created_at' => now(),
            ]);
        });

        $this->logAction($request, '充值到账', $order->order_no . ' +' . $credit);
        return back()->with('ok', '已确认到账，用户回生点 +' . $credit . ($vipBonus > 0 ? '（含 VIP 加赠 +' . $vipBonus . '）' : ''));
    }

    public function orderCancel(Request $request, int $id)
    {
        $order = DB::table('recharge_orders')->where('id', $id)->first();
        abort_if(!$order, 404);
        if ((int)$order->status !== 0) {
            return back()->with('err', '只有待支付订单可以取消');
        }
        DB::table('recharge_orders')->where('id', $id)->where('status', 0)->update(['status' => 2]);
        $this->logAction($request, '取消充值订单', $order->order_no);
        return back()->with('ok', '订单已取消');
    }
}
