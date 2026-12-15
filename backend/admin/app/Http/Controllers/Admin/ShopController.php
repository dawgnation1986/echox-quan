<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ShopController extends Controller
{
    use AdminOps;

    public function goods(Request $request)
    {
        $rows = DB::table('goods')->orderByDesc('id')->get();
        return view('admin.goods', compact('rows'));
    }

    public function goodsStore(Request $request)
    {
        $name = mb_substr(trim((string)$request->input('name')), 0, 60);
        if ($name === '') {
            return back()->with('err', '请填写商品名称');
        }
        $creditType = (string)$request->input('price_currency', 'coin') === 'balance' ? 'balance' : 'coin';
        $id = DB::table('goods')->insertGetId([
            'name' => $name,
            'description' => mb_substr(trim((string)$request->input('description')), 0, 300),
            'cover' => trim((string)$request->input('cover')),
            'price' => $creditType === 'coin' ? max(0, (int)$request->input('price')) : 0,
            'price_currency' => $creditType,
            'price_balance' => $creditType === 'balance' ? round(max(0, (float)$request->input('price_balance')), 2) : 0,
            'stock' => max(0, (int)$request->input('stock')),
            'category' => mb_substr(trim((string)$request->input('category')), 0, 20) ?: '实物',
            'status' => 1,
            'created_at' => now(),
        ]);
        $this->logAction($request, '新增商品', "#{$id} {$name}");
        return back()->with('ok', '商品已上架');
    }

    public function goodsUpdate(Request $request, int $id)
    {
        $row = DB::table('goods')->where('id', $id)->first();
        abort_if(!$row, 404);

        $creditType = (string)$request->input('price_currency', $row->price_currency ?? 'coin') === 'balance' ? 'balance' : 'coin';
        DB::table('goods')->where('id', $id)->update([
            'name' => mb_substr(trim((string)$request->input('name')), 0, 60),
            'description' => mb_substr(trim((string)$request->input('description')), 0, 300),
            'cover' => trim((string)$request->input('cover')),
            'price' => $creditType === 'coin' ? max(0, (int)$request->input('price')) : 0,
            'price_currency' => $creditType,
            'price_balance' => $creditType === 'balance' ? round(max(0, (float)$request->input('price_balance')), 2) : 0,
            'stock' => max(0, (int)$request->input('stock')),
            'category' => mb_substr(trim((string)$request->input('category')), 0, 20),
            'status' => (int)$request->input('status') === 1 ? 1 : 0,
        ]);
        $this->logAction($request, '编辑商品', "#{$id}");
        return back()->with('ok', '商品已保存');
    }

    public function goodsDelete(Request $request, int $id)
    {
        DB::table('goods')->where('id', $id)->delete();
        $this->logAction($request, '删除商品', "#{$id}");
        return back()->with('ok', '商品已删除');
    }

    /** 订单物流：转发给接口服务查，带内部密钥，AppCode 不落到这里 */
    public function orderExpress(Request $request, int $id)
    {
        $order = DB::table('orders')->where('id', $id)->first();
        if (!$order) {
            return response()->json(['error' => '订单不存在'], 404);
        }
        $no = preg_replace('/\s+/', '', (string)$order->tracking_no);
        if ($no === '') {
            return response()->json(['error' => '这个订单还没填运单号']);
        }
        $phone = preg_replace('/\D+/', '', (string)$order->contact);
        $phone4 = strlen($phone) >= 4 ? substr($phone, -4) : '';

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
        $key = trim((string)DB::table('app_config')->where('k', 'admin_api_key')->value('v'));
        $url = rtrim($base, '/') . '/api/express/track?no=' . rawurlencode($no)
            . '&company=' . rawurlencode((string)$order->express_company)
            . '&phone=' . rawurlencode($phone4);

        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 28,
            CURLOPT_HTTPHEADER => ['X-Admin-Key: ' . $key, 'Accept: application/json'],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_SSL_VERIFYHOST => 0,
        ]);
        $body = curl_exec($ch);
        curl_close($ch);
        $json = json_decode((string)$body, true);
        if (!is_array($json)) {
            return response()->json(['error' => '物流服务没有响应，稍后再试']);
        }
        if (empty($json['success'])) {
            return response()->json(['error' => (string)($json['message'] ?? '查询失败')]);
        }
        return response()->json($json['data']);
    }

    /** 订单地图轨迹：转发到接口服务的 /api/express/map，返回 trail_url 与路线 */
    public function orderExpressMap(Request $request, int $id)
    {
        $order = DB::table('orders')->where('id', $id)->first();
        if (!$order) {
            return response()->json(['error' => '订单不存在'], 404);
        }
        $no = preg_replace('/\s+/', '', (string)$order->tracking_no);
        if ($no === '') {
            return response()->json(['error' => '这个订单还没填运单号']);
        }
        $phone = preg_replace('/\D+/', '', (string)$order->contact);
        $phone4 = strlen($phone) >= 4 ? substr($phone, -4) : '';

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
        $key = trim((string)DB::table('app_config')->where('k', 'admin_api_key')->value('v'));
        $url = rtrim($base, '/') . '/api/express/map?no=' . rawurlencode($no)
            . '&company=' . rawurlencode((string)$order->express_company)
            . '&phone=' . rawurlencode($phone4)
            . '&to=' . rawurlencode((string)$order->address);

        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 28,
            CURLOPT_HTTPHEADER => ['X-Admin-Key: ' . $key, 'Accept: application/json'],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_SSL_VERIFYHOST => 0,
        ]);
        $body = curl_exec($ch);
        curl_close($ch);
        $json = json_decode((string)$body, true);
        if (!is_array($json)) {
            return response()->json(['error' => '地图轨迹服务没有响应，稍后再试']);
        }
        if (empty($json['success'])) {
            return response()->json(['error' => (string)($json['message'] ?? '查询失败')]);
        }
        return response()->json($json['data']);
    }

    public function orders(Request $request)
    {
        $status = $request->query('status', '');
        $query = DB::table('orders')
            ->leftJoin('users', 'users.id', '=', 'orders.user_id')
            ->select('orders.*', 'users.nickname', 'users.username');
        if ($status !== '' && $status !== null) {
            $query->where('orders.status', (int)$status);
        }
        $rows = $query->orderByDesc('orders.id')->limit(120)->get();
        return view('admin.orders', compact('rows', 'status'));
    }

    public function orderStatus(Request $request, int $id)
    {
        $order = DB::table('orders')->where('id', $id)->first();
        abort_if(!$order, 404);

        $status = (int)$request->input('status');
        if (!in_array($status, [0, 1, 2, 3], true)) {
            return back()->with('err', '订单状态不合法');
        }
        $express = mb_substr(trim((string)$request->input('express_company')), 0, 30);
        $tracking = mb_substr(trim((string)$request->input('tracking_no')), 0, 64);

        DB::table('orders')->where('id', $id)->update([
            'status' => $status,
            'express_company' => $express,
            'tracking_no' => $tracking,
        ]);
        $labels = [0 => '待发货', 1 => '已发货', 2 => '已完成', 3 => '已取消'];
        $content = '订单 ' . $order->order_no . ' · ' . $order->goods_name;
        if ($tracking !== '') {
            $content .= ' · ' . ($express !== '' ? $express . ' ' : '') . $tracking;
        }
        $this->pushNotify(
            (int)$order->user_id,
            'order',
            '订单状态更新：' . $labels[$status],
            $content,
            0,
            $id
        );
        $this->logAction($request, '订单状态', $order->order_no . ' -> ' . $labels[$status]);
        return back()->with('ok', '订单已更新为' . $labels[$status]);
    }
}
