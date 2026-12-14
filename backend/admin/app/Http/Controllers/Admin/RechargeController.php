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
            'wallet_exchange_ratio' => $this->configGet('wallet_exchange_ratio', $this->configGet('recharge_ratio', '5')),
            'wallet_exchange_enabled' => $this->configGet('wallet_exchange_enabled', '1'),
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
        $this->configSet('wallet_exchange_ratio', (string)max(1, (int)$request->input('wallet_exchange_ratio', 5)));
        $this->configSet('wallet_exchange_enabled', $request->boolean('wallet_exchange_enabled') ? '1' : '0');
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
        $creditType = (string)$request->input('credit_type', 'coin') === 'balance' ? 'balance' : 'coin';
        if ($title === '' || $price <= 0 || ($creditType === 'coin' && $coin <= 0)) {
            return back()->with('err', '请填写套餐名称、售价，回生点套餐还要填回生点数量');
        }
        $id = DB::table('recharge_packages')->insertGetId([
            'title' => $title,
            'coin' => $coin,
            'bonus' => max(0, (int)$request->input('bonus')),
            'credit_type' => $creditType,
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
        $creditType = (string)$request->input('credit_type', $row->credit_type ?? 'coin') === 'balance' ? 'balance' : 'coin';
        DB::table('recharge_packages')->where('id', $id)->update([
            'title' => $title,
            'coin' => max(0, (int)$request->input('coin')),
            'bonus' => max(0, (int)$request->input('bonus')),
            'credit_type' => $creditType,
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
        $source = trim((string)$request->query('source', ''));
        $from = trim((string)$request->query('from', ''));
        $to = trim((string)$request->query('to', ''));
        $page = max(1, (int)$request->query('page', 1));
        $per = 30;

        $query = DB::table('recharge_orders')
            ->leftJoin('users', 'users.id', '=', 'recharge_orders.user_id')
            ->select('recharge_orders.*', 'users.nickname', 'users.username');
        if ($status !== '' && $status !== null) {
            $query->where('recharge_orders.status', (int)$status);
        }
        if ($source !== '') {
            if ($source === 'manual') {
                $query->where('recharge_orders.pay_source', '!=', 'epay');
            } else {
                $query->where('recharge_orders.pay_source', $source);
            }
        }
        if ($keyword !== '') {
            $query->where(function ($sub) use ($keyword) {
                $sub->where('recharge_orders.order_no', 'like', '%' . $keyword . '%')
                    ->orWhere('recharge_orders.trade_no', 'like', '%' . $keyword . '%')
                    ->orWhere('users.username', 'like', '%' . $keyword . '%')
                    ->orWhere('users.nickname', 'like', '%' . $keyword . '%');
            });
        }
        if ($from !== '') {
            $query->where('recharge_orders.created_at', '>=', $from . ' 00:00:00');
        }
        if ($to !== '') {
            $query->where('recharge_orders.created_at', '<=', $to . ' 23:59:59');
        }

        $total = (clone $query)->count();
        $pager = $this->pagination($total, $per, $page);
        $rows = $query->orderByDesc('recharge_orders.id')
            ->forPage($pager['page'], $per)
            ->get();

        $stats = [
            'pending' => DB::table('recharge_orders')->where('status', 0)->count(),
            'paid' => DB::table('recharge_orders')->where('status', 1)->count(),
            'amount' => (float)DB::table('recharge_orders')->where('status', 1)->sum('amount'),
            'today_amount' => (float)DB::table('recharge_orders')->where('status', 1)
                ->whereDate('paid_at', now()->toDateString())->sum('amount'),
            'refund' => DB::table('recharge_orders')->where('status', 3)->count(),
            'refund_amount' => (float)DB::table('recharge_orders')->where('status', 3)->sum('amount'),
        ];

        return view('admin.recharge_orders', compact(
            'rows', 'status', 'keyword', 'source', 'from', 'to', 'stats', 'pager'
        ));
    }

    public function orderPaid(Request $request, int $id)
    {
        $order = DB::table('recharge_orders')->where('id', $id)->first();
        abort_if(!$order, 404);
        if ((int)$order->status !== 0) {
            return back()->with('err', '该订单当前状态不能确认到账');
        }
        $adminId = (int)$request->session()->get('admin_id');
        $remark = mb_substr(trim((string)$request->input('remark', '')), 0, 200);
        $isBalance = ($order->credit_type ?? 'coin') === 'balance';
        $total = (int)$order->coin + (int)$order->bonus;
        $cash = round((float)($order->balance_amount ?? 0), 2) ?: round((float)$order->amount, 2);

        $vipLevel = (int)(DB::table('users')->where('id', $order->user_id)->value('vip_level') ?? 0);
        $vipBonus = $isBalance ? 0 : (int)round($total * min(9, max(0, $vipLevel)) / 100);
        $credit = $total + $vipBonus;

        DB::transaction(function () use ($id, $order, $credit, $vipBonus, $adminId, $remark, $isBalance, $cash) {
            $updated = DB::table('recharge_orders')
                ->where('id', $id)
                ->where('status', 0)
                ->update([
                    'status' => 1,
                    'paid_at' => now(),
                    'admin_id' => $adminId,
                    'remark' => $remark,
                    'pay_source' => 'manual',
                ]);
            if ($updated < 1) {
                return;
            }

            if ($isBalance) {
                $before = (float)(DB::table('users')->where('id', $order->user_id)->value('balance') ?? 0);
                $after = round($before + $cash, 2);
                DB::table('users')->where('id', $order->user_id)->update(['balance' => $after]);
                DB::table('balance_logs')->insert([
                    'user_id' => $order->user_id,
                    'type' => 'recharge',
                    'title' => mb_substr('余额充值 ' . $order->order_no . ' +' . number_format($cash, 2), 0, 120),
                    'amount' => $cash,
                    'balance' => $after,
                    'created_at' => now(),
                ]);
                $this->pushNotify(
                    (int)$order->user_id,
                    'coin',
                    '余额到账 +￥' . number_format($cash, 2),
                    '订单 ' . $order->order_no . ' · ' . $order->title . '，当前余额 ￥' . number_format($after, 2),
                    0,
                    0
                );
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
            $this->pushNotify(
                (int)$order->user_id,
                'coin',
                '充值到账 +' . $credit . ' 回生点',
                '订单 ' . $order->order_no . ' · ' . $order->title
                    . ($vipBonus > 0 ? '，VIP 加赠 +' . $vipBonus : '') . '，当前回生点 ' . $balance,
                0,
                0
            );
        });

        $this->logAction($request, '充值到账', $order->order_no . ' +' . ($isBalance ? '￥' . number_format($cash, 2) : $credit . ' 点'));
        return back()->with('ok', $isBalance
            ? '已确认到账，用户余额 +￥' . number_format($cash, 2)
            : '已确认到账，用户回生点 +' . $credit . ($vipBonus > 0 ? '（含 VIP 加赠 +' . $vipBonus . '）' : ''));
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

    /**
     * 退款：只做账务冲正（扣回已发回生点 + 标记状态）。
     * 网关后台不提供接口退款，实际款项需要在易支付商户后台手动操作。
     */
    public function orderRefund(Request $request, int $id)
    {
        $order = DB::table('recharge_orders')->where('id', $id)->first();
        abort_if(!$order, 404);
        if ((int)$order->status !== 1) {
            return back()->with('err', '只有已到账的订单可以退款');
        }
        $reason = mb_substr(trim((string)$request->input('reason', '')), 0, 200);
        if ($reason === '') {
            return back()->with('err', '请填写退款原因，方便对账');
        }

        $userId = (int)$order->user_id;
        $isBalance = ($order->credit_type ?? 'coin') === 'balance';
        $cash = round((float)($order->balance_amount ?? 0), 2) ?: round((float)$order->amount, 2);
        $base = (int)$order->coin + (int)$order->bonus;
        $vipLevel = (int)(DB::table('users')->where('id', $userId)->value('vip_level') ?? 0);
        $coinCredit = $isBalance ? 0 : $base + (int)round($base * min(9, max(0, $vipLevel)) / 100);
        $adminId = (int)$request->session()->get('admin_id');
        $ok = false;
        $balance = 0;
        $deducted = 0;

        DB::transaction(function () use ($id, $order, $userId, $cash, $coinCredit, $isBalance, $reason, $adminId, &$ok, &$balance, &$deducted) {
            $updated = DB::table('recharge_orders')
                ->where('id', $id)
                ->where('status', 1)
                ->update([
                    'status' => 3,
                    'refund_status' => 1,
                    'refund_at' => now(),
                    'refund_reason' => $reason,
                    'admin_id' => $adminId,
                ]);
            if ($updated < 1) {
                return;
            }

            if ($isBalance) {
                $before = (float)(DB::table('users')->where('id', $userId)->value('balance') ?? 0);
                $deducted = min($before, $cash);
                $after = round($before - $deducted, 2);
                DB::table('users')->where('id', $userId)->update(['balance' => $after]);
                DB::table('balance_logs')->insert([
                    'user_id' => $userId,
                    'type' => 'refund',
                    'title' => mb_substr('余额退款冲正 ' . $order->order_no . ' -' . number_format($deducted, 2)
                        . ($deducted + 0.001 < $cash ? '（差额 ' . number_format($cash - $deducted, 2) . ' 已透支）' : ''), 0, 120),
                    'amount' => -$deducted,
                    'balance' => $after,
                    'created_at' => now(),
                ]);
                $balance = (int)$after;
                $this->pushNotify(
                    $userId,
                    'coin',
                    '余额充值已退款 -￥' . number_format($deducted, 2),
                    '订单 ' . $order->order_no . ' 已退款，原因：' . $reason . '，当前余额 ￥' . number_format($after, 2),
                    0,
                    0
                );
                $ok = true;
                return;
            }

            // 余额不够扣时只扣到 0，剩余记在流水标题里，便于人工追
            $before = (int)(DB::table('users')->where('id', $userId)->value('coin') ?? 0);
            $deducted = min($before, $coinCredit);
            DB::table('users')->where('id', $userId)->update(['coin' => $before - $deducted]);
            $balance = $before - $deducted;

            DB::table('coin_logs')->insert([
                'user_id' => $userId,
                'type' => 'refund',
                'title' => mb_substr('充值退款冲正 ' . $order->order_no . ' -' . $deducted
                    . ($deducted < $coinCredit ? '（差额 ' . ($coinCredit - $deducted) . ' 已透支）' : ''), 0, 120),
                'amount' => -$deducted,
                'balance' => $balance,
                'created_at' => now(),
            ]);
            $this->pushNotify(
                $userId,
                'coin',
                '充值订单已退款 -' . $deducted . ' 回生点',
                '订单 ' . $order->order_no . ' 已退款，原因：' . $reason . '，当前回生点 ' . $balance,
                0,
                0
            );
            $ok = true;
        });

        if (!$ok) {
            return back()->with('err', '退款失败，订单状态可能已变化');
        }
        $this->logAction($request, '充值退款', $order->order_no . ' -' . ($isBalance ? '￥' . number_format($deducted, 2) : $deducted . ' 点') . ' · ' . $reason);
        return back()->with('ok', '已冲正 ' . ($isBalance ? '￥' . number_format($deducted, 2) : $deducted . ' 回生点') . '，请到易支付商户后台完成实际退款');
    }
}
