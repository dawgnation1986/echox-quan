<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Admin\Concerns\AdminOps;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * 功能开关：控制 APP 各功能模块的开启 / 关闭（app_config 的 feature.<key> = 1/0）。
 * APP 启动 / 回到前台时拉 GET /api/features，没下发的 key 默认开启。
 */
class FeatureController extends Controller
{
    use AdminOps;

    /** 全部可开关功能：分组 => key => [名称, 说明] */
    public static function catalog(): array
    {
        return [
            '首页与内容区' => [
                'home.source' => ['源码社区', '首页「源码社区」内容区；关闭后点 Logo 或顶部切换都会提示「抱歉，该区暂未开放」'],
                'home.community' => ['社区（论坛）', '首页「社区」内容区；关闭后点 Logo 或顶部切换都会提示「抱歉，该区暂未开放」'],
                'home.banner' => ['首页轮播横幅', '社区首页顶部的轮播图'],
                'home.quick' => ['快捷入口区', '首页「发帖 / 发消息 / 找朋友 / 技术交流 / 发现圈子」和快捷图标'],
                'home.rank' => ['排行榜', '首页快捷入口里的排行榜'],
                'home.shop' => ['回生点商城（入口）', '首页快捷入口里的回生点商城'],
                'home.activities' => ['活动中心', '首页快捷入口里的活动'],
                'home.websites' => ['我的网站', '首页快捷入口里的我的网站'],
                'home.chat' => ['加入群聊', '首页快捷入口和源码首页里的群聊房间'],
            ],
            '源码社区' => [
                'source.detail' => ['源码详情页', '点开源码后的详情页'],
                'source.publish' => ['发布源码', '发布 / 我的发布'],
                'source.download' => ['源码下载', '下载管理及相关入口'],
                'source.comment' => ['源码评论', '源码详情里的评论区'],
                'source.favorite' => ['收藏源码', '收藏夹'],
                'source.balance_price' => ['余额定价购买', '用现金余额定价的源码购买'],
                'source.link' => ['外链发布 / 链接交付', '用外链代替文件上传的源码交付'],
                'source.my' => ['我的发布', '我的源码列表'],
            ],
            '社区（论坛）' => [
                'forum.nodes' => ['节点', '社区底部「节点」页'],
                'forum.compose' => ['发帖', '社区发帖 / 编辑帖子'],
                'forum.reply' => ['回帖', '帖子回复'],
                'forum.like' => ['点赞', '帖子 / 回复点赞'],
                'forum.dynamics' => ['动态流', '社区动态'],
                'forum.search' => ['论坛搜索', '搜帖子、用户、找朋友'],
                'forum.my' => ['我的帖子 / 收藏', '我的帖子、收藏、回复'],
            ],
            '消息与通讯' => [
                'msg.notifications' => ['通知中心', '消息通知页面与首页铃铛'],
                'msg.notify_tabs' => ['通知分类 Tab', '通知中心「全部 / 互动 / 订单 / 私信 / 系统」分类'],
                'msg.dm' => ['私信', '私信聊天与会话列表'],
                'msg.voice' => ['语音消息', '私信 / 群聊里发语音'],
                'msg.red_packet' => ['红包', '私信 / 群聊里的红包'],
                'msg.gift' => ['礼物', '私信里送礼物'],
                'call.voice' => ['语音通话', '1 对 1 语音通话入口与接听'],
                'call.video' => ['视频通话', '1 对 1 视频通话入口与接听'],
                'call.member_picker' => ['群聊选人通话', '群聊顶栏的选人发起通话'],
                'call.minimize' => ['通话最小化 / 悬浮窗', '通话中最小化小窗、切后台系统悬浮窗'],
                'call.switch_voice' => ['视频切语音', '视频通话中「切语音」按钮'],
                'call.proximity' => ['贴耳熄屏', '语音通话时距离感应熄屏'],
                'call.flip' => ['翻转摄像头', '视频通话本地小窗翻转'],
                'call.ring' => ['来电铃声', '来电循环铃声（关掉只保留震动）'],
            ],
            '商城与钱包' => [
                'shop.goods' => ['商城商品', '回生点 / 余额商城'],
                'shop.orders' => ['订单', '商城订单与详情'],
                'shop.coupons' => ['优惠券', '优惠券卡包与兑换'],
                'wallet.coin' => ['回生点', '回生点页面与流水'],
                'wallet.balance' => ['现金余额', '现金余额相关展示'],
                'wallet.recharge' => ['充值', '充值 / 兑换套餐'],
                'wallet.privacy' => ['余额隐私隐藏', '隐藏余额的开关'],
            ],
            '账号与会员' => [
                'auth.register' => ['新用户注册', '注册入口'],
                'user.edit_profile' => ['编辑资料', '修改昵称头像简介'],
                'user.security' => ['安全中心', '安全中心（余额隐私等）'],
                'user.vip' => ['VIP 会员', 'VIP 中心'],
                'user.level' => ['等级体系', '等级页面'],
                'user.invite' => ['邀请好友', '邀请奖励'],
            ],
            '工具与 Agent' => [
                'tools.menu' => ['工具页', '底部「工具」页'],
                'tools.download' => ['下载管理', '内置 / 外置下载目录管理'],
                'tools.text' => ['文本工具', 'JSON / Base64 / URL / 时间戳等纯 JS 工具'],
                'tools.agent' => ['Agent 助手', 'Agent 对话与工作空间'],
                'tools.agent_skills' => ['Agent 技能插件', '插件库与技能安装'],
                'tools.ssh' => ['SSH 终端', 'SSH 远程连接'],
                'tools.terminal' => ['本地终端', '本地 sh 终端'],
                'tools.express' => ['快递查询', '快递物流查询'],
                'tools.plugins' => ['插件商店（实验）', '云端模块下载 / 启用停用 / 热加载'],
            ],
            '服务与其他' => [
                'support.feedback' => ['意见反馈', '意见反馈提交'],
                'support.service' => ['在线客服', '客服会话与工作台'],
                'support.service_sessions' => ['客服会话记录', '历史客服会话列表'],
                'app.update' => ['检查更新', 'APP 版本更新'],
                'app.voice_asr' => ['语音转文字', 'Agent / 聊天语音输入转写'],
                'admin.panel' => ['APP 内管理后台入口', '从 APP 进入管理后台'],
            ],
        ];
    }

    /** 展平后的 key => [名称, 说明] */
    public static function flat(): array
    {
        $flat = [];
        foreach (self::catalog() as $items) {
            foreach ($items as $key => $meta) {
                $flat[$key] = $meta;
            }
        }
        return $flat;
    }

    public function index(Request $request)
    {
        $stored = DB::table('app_config')->where('k', 'like', 'feature.%')->pluck('v', 'k');
        $groups = [];
        $total = 0;
        $off = 0;
        foreach (self::catalog() as $group => $items) {
            $list = [];
            foreach ($items as $key => $meta) {
                $enabled = ((string)($stored['feature.' . $key] ?? '1')) !== '0';
                $list[] = [
                    'key' => $key,
                    'name' => $meta[0],
                    'desc' => $meta[1] ?? '',
                    'enabled' => $enabled,
                ];
                $total++;
                if (!$enabled) {
                    $off++;
                }
            }
            $groups[$group] = $list;
        }
        return view('admin.features', compact('groups', 'total', 'off'));
    }

    public function save(Request $request)
    {
        $key = trim((string)$request->input('key'));
        $flat = self::flat();
        $ajax = $request->ajax() || $request->expectsJson();
        if ($key === '' || !isset($flat[$key])) {
            if ($ajax) {
                return response()->json(['ok' => false, 'message' => '功能不存在，请刷新页面'], 422);
            }
            return back()->with('err', '功能不存在');
        }
        $enabled = in_array(strtolower((string)$request->input('enabled', '0')), ['1', 'true', 'on'], true);
        DB::table('app_config')->updateOrInsert(
            ['k' => 'feature.' . $key],
            ['v' => $enabled ? '1' : '0', 'updated_at' => now()]
        );
        $name = $flat[$key][0];
        $this->logAction($request, '功能开关', $name . '（' . $key . '）→ ' . ($enabled ? '开启' : '关闭'));
        if ($ajax) {
            return response()->json(['ok' => true, 'key' => $key, 'enabled' => $enabled, 'name' => $name]);
        }
        return back()->with('ok', '已' . ($enabled ? '开启' : '关闭') . '「' . $name . '」');
    }

    public function reset(Request $request)
    {
        DB::table('app_config')->where('k', 'like', 'feature.%')->delete();
        $this->logAction($request, '功能开关', '全部恢复为开启');
        if ($request->ajax() || $request->expectsJson()) {
            return response()->json(['ok' => true]);
        }
        return back()->with('ok', '所有功能开关已恢复为开启');
    }
}
