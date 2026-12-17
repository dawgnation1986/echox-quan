<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * 活动中心管理。
 * 图文活动只发内容；大转盘、砸金蛋、抽签要靠 activity_prizes 里的奖品和权重
 * 来决定抽中什么，权重越大越容易中，库存填 -1 表示不限量。
 */
class ActivityController extends Controller
{
    use AdminOps;

    private const KINDS = ['post' => '图文活动', 'wheel' => '大转盘', 'egg' => '砸金蛋', 'lotto' => '抽签'];
    private const PRIZE_KINDS = ['none' => '谢谢参与', 'coin' => '回生点', 'balance' => '余额', 'coupon' => '优惠券'];

    public function index(Request $request)
    {
        $rows = DB::table('activities')->orderByDesc('sort')->orderByDesc('id')->get();
        $prizeCount = [];
        $prizes = [];
        $prizeOdds = [];
        $activityWeights = [];
        foreach (DB::table('activity_prizes')->orderBy('id')->get() as $p) {
            $prizeCount[$p->activity_id] = ($prizeCount[$p->activity_id] ?? 0) + 1;
            $prizes[$p->activity_id][] = $p;
        }
        // 当前有效权重合计与各奖品实际中奖概率（已发完或权重为 0 的不参与）
        foreach ($prizes as $activityId => $list) {
            $total = 0;
            foreach ($list as $p) {
                $left = (int)$p->stock < 0 ? PHP_INT_MAX : (int)$p->stock - (int)$p->issued;
                if ($left > 0 && (int)$p->weight > 0) {
                    $total += (int)$p->weight;
                }
            }
            $activityWeights[$activityId] = $total;
            foreach ($list as $p) {
                $left = (int)$p->stock < 0 ? PHP_INT_MAX : (int)$p->stock - (int)$p->issued;
                $eligible = $left > 0 && (int)$p->weight > 0;
                $prizeOdds[$p->id] = $total > 0 && $eligible ? round((int)$p->weight / $total * 100, 1) : 0.0;
            }
        }
        $editPrizeId = (int)$request->query('edit_prize', 0);
        $editPrize = $editPrizeId > 0 ? DB::table('activity_prizes')->where('id', $editPrizeId)->first() : null;
        $coupons = DB::table('coupons')->where('status', 1)->orderByDesc('id')->limit(50)->get();
        $logs = DB::table('activity_logs')
            ->join('users', 'users.id', '=', 'activity_logs.user_id')
            ->select('activity_logs.*', 'users.nickname', 'users.username')
            ->orderByDesc('activity_logs.id')
            ->limit(30)
            ->get();

        return view('admin.activities', [
            'rows' => $rows,
            'prizeCount' => $prizeCount,
            'prizes' => $prizes,
            'prizeOdds' => $prizeOdds,
            'activityWeights' => $activityWeights,
            'editPrize' => $editPrize,
            'coupons' => $coupons,
            'logs' => $logs,
            'kinds' => self::KINDS,
            'prizeKinds' => self::PRIZE_KINDS,
        ]);
    }

    public function store(Request $request)
    {
        $data = $this->payload($request);
        if (is_string($data)) {
            return back()->with('err', $data);
        }
        $data['created_at'] = now();
        $data['updated_at'] = now();
        DB::table('activities')->insert($data);
        $this->logAction($request, '新建活动', $data['title']);
        return back()->with('ok', '活动已创建，去配奖品吧');
    }

    public function update(Request $request, int $id)
    {
        $row = DB::table('activities')->where('id', $id)->first();
        if (!$row) {
            return back()->with('err', '活动不存在');
        }
        $data = $this->payload($request, $row);
        if (is_string($data)) {
            return back()->with('err', $data);
        }
        $data['updated_at'] = now();
        DB::table('activities')->where('id', $id)->update($data);
        $this->logAction($request, '编辑活动', '#' . $id . ' ' . $data['title']);
        return back()->with('ok', '活动已更新');
    }

    public function destroy(Request $request, int $id)
    {
        DB::table('activity_prizes')->where('activity_id', $id)->delete();
        DB::table('activities')->where('id', $id)->delete();
        $this->logAction($request, '删除活动', '#' . $id);
        return back()->with('ok', '活动已删除，参与记录保留');
    }

    /** 奖品表单校验与整理；出错返回字符串 */
    private function prizePayload(Request $request, int $issued = 0): array|string
    {
        $name = mb_substr(trim((string)$request->input('name')), 0, 60);
        if ($name === '') {
            return '请填写奖品名称';
        }
        $kind = (string)$request->input('kind', 'none');
        if (!isset(self::PRIZE_KINDS[$kind])) {
            $kind = 'none';
        }
        $value = round(max(0, (float)$request->input('value', 0)), 2);
        if ($kind === 'coin' && $value < 1) {
            return '回生点奖品至少 1 点';
        }
        if ($kind === 'balance' && $value <= 0) {
            return '余额奖品要大于 0';
        }
        $couponId = (int)$request->input('coupon_id', 0);
        if ($kind === 'coupon' && !DB::table('coupons')->where('id', $couponId)->exists()) {
            return '请选择要发的优惠券';
        }
        // 权重就是中奖概率的相对值：0 表示暂不中这个奖，越大越容易中
        $weight = max(0, min(100000, (int)$request->input('weight', 10)));
        $stock = (int)$request->input('stock', -1);
        if ($stock < 0) {
            $stock = -1;
        }
        if ($stock >= 0 && $stock < $issued) {
            return '库存不能小于已发数量（已发 ' . $issued . ' 个）';
        }
        return [
            'name' => $name,
            'kind' => $kind,
            'value' => $value,
            'coupon_id' => $kind === 'coupon' ? $couponId : 0,
            'weight' => $weight,
            'stock' => $stock,
        ];
    }

    public function prizeStore(Request $request, int $id)
    {
        if (!DB::table('activities')->where('id', $id)->exists()) {
            return back()->with('err', '活动不存在');
        }
        $data = $this->prizePayload($request, 0);
        if (is_string($data)) {
            return back()->with('err', $data);
        }
        DB::table('activity_prizes')->insert($data + ['activity_id' => $id, 'issued' => 0]);
        $this->logAction($request, '新增活动奖品', '活动 #' . $id . ' · ' . $data['name']);
        return back()->with('ok', '奖品已加入');
    }

    /** 单独编辑某个奖品：名称/类型/数值/优惠券/权重(中奖概率)/库存 */
    public function prizeUpdate(Request $request, int $id)
    {
        $prize = DB::table('activity_prizes')->where('id', $id)->first();
        if (!$prize) {
            return back()->with('err', '奖品不存在');
        }
        $data = $this->prizePayload($request, (int)$prize->issued);
        if (is_string($data)) {
            return redirect('/admin/activities?edit_prize=' . $id . '#prize-edit')->with('err', $data);
        }
        DB::table('activity_prizes')->where('id', $id)->update($data);
        $this->logAction($request, '编辑活动奖品', '活动 #' . $prize->activity_id . ' · #' . $id . ' ' . $data['name']);
        return redirect('/admin/activities?edit_prize=' . $id . '#prize-edit')->with('ok', '奖品已更新，中奖概率与库存已按新值生效');
    }

    public function prizeDelete(Request $request, int $id)
    {
        DB::table('activity_prizes')->where('id', $id)->delete();
        $this->logAction($request, '删除活动奖品', '#' . $id);
        return back()->with('ok', '奖品已删除');
    }

    /** 表单字段整理；出错返回字符串 */
    private function payload(Request $request, ?object $row = null)
    {
        $title = mb_substr(trim((string)$request->input('title')), 0, 80);
        if ($title === '') {
            return '请填写活动标题';
        }
        $kind = (string)$request->input('kind', 'post');
        if (!isset(self::KINDS[$kind])) {
            $kind = 'post';
        }
        $cover = trim((string)$request->input('cover', ''));
        $file = $request->file('cover_file');
        if ($file && $file->isValid()) {
            $ext = strtolower((string)$file->getClientOriginalExtension());
            if (in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true) && (int)$file->getSize() <= 8 * 1024 * 1024) {
                $dir = base_path('../storage/uploads/activities');
                if (!is_dir($dir)) {
                    mkdir($dir, 0777, true);
                }
                $name = date('Ymd') . '-' . bin2hex(random_bytes(6)) . '.' . $ext;
                $file->move($dir, $name);
                $cover = 'activities/' . $name;
            }
        }

        $images = [];
        foreach ((array)$request->input('images', []) as $line) {
            $line = trim((string)$line);
            if ($line !== '') {
                $images[] = $line;
            }
        }

        // 图文活动的配图也支持直接上传，和封面同一个目录
        $files = $request->file('image_files');
        if ($files) {
            if (!is_array($files)) {
                $files = [$files];
            }
            foreach ($files as $img) {
                if (count($images) >= 9) {
                    break;
                }
                if (!$img || !$img->isValid()) {
                    continue;
                }
                $ext = strtolower((string)$img->getClientOriginalExtension());
                if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true) || (int)$img->getSize() > 8 * 1024 * 1024) {
                    continue;
                }
                $dir = base_path('../storage/uploads/activities');
                if (!is_dir($dir)) {
                    mkdir($dir, 0777, true);
                }
                $fname = date('Ymd') . '-' . bin2hex(random_bytes(6)) . '.' . $ext;
                $img->move($dir, $fname);
                $images[] = 'activities/' . $fname;
            }
        }

        $startAt = trim((string)$request->input('start_at', ''));
        $endAt = trim((string)$request->input('end_at', ''));

        // 列表里的快捷编辑只提交标题、形态、状态，没提交的字段沿用原值，免得一保存把正文和配图清空
        $quick = $row !== null && !$request->has('cost_coin');
        return [
            'title' => $title,
            'subtitle' => $request->has('subtitle') ? mb_substr(trim((string)$request->input('subtitle')), 0, 160) : (string)($row->subtitle ?? ''),
            'cover' => $cover !== '' ? $cover : (string)($row->cover ?? ''),
            'kind' => $kind,
            'content' => $request->has('content') ? mb_substr((string)$request->input('content', ''), 0, 20000) : (string)($row->content ?? ''),
            'images' => $images ? json_encode($images, JSON_UNESCAPED_SLASHES) : ($row ? $row->images : null),
            'cost_coin' => $quick ? (int)$row->cost_coin : max(0, (int)$request->input('cost_coin', 0)),
            'per_day' => $quick ? (int)$row->per_day : max(0, min(50, (int)$request->input('per_day', 0))),
            'start_at' => $request->has('start_at')
                ? ($startAt !== '' ? date('Y-m-d H:i:s', strtotime($startAt)) : null)
                : ($row->start_at ?? null),
            'end_at' => $request->has('end_at')
                ? ($endAt !== '' ? date('Y-m-d H:i:s', strtotime($endAt)) : null)
                : ($row->end_at ?? null),
            'status' => (int)$request->input('status', 1) === 1 ? 1 : 0,
            'sort' => $request->has('sort') ? (int)$request->input('sort', 0) : (int)($row->sort ?? 0),
            // 0 所有人可见；填用户 ID 则只有该用户能在 APP 里看到并参与（用于内部测试）
            'audience_user_id' => $request->has('audience_user_id')
                ? max(0, (int)$request->input('audience_user_id', 0))
                : (int)($row->audience_user_id ?? 0),
        ];
    }
}
