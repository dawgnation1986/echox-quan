<?php
/**
 * Echox 源码社区 —— 种子数据（含封面图生成）
 * 运行：php database/seed.php
 */
declare(strict_types=1);

$root = dirname(__DIR__);
$cfg = require $root . '/server/config.php';
$c = $cfg['db'];
$pdo = new PDO(
    sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $c['host'], $c['port'], $c['name']),
    $c['user'],
    $c['pass'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
);

$uploadDir = $root . '/storage/uploads';
foreach (['covers', 'screens', 'avatars', 'sources', 'icons', 'logs'] as $dir) {
    if (!is_dir($uploadDir . '/' . $dir)) {
        mkdir($uploadDir . '/' . $dir, 0777, true);
    }
}
if (!is_dir($root . '/storage/logs')) {
    mkdir($root . '/storage/logs', 0777, true);
}

/* ---------------------------------------------------------------- 图片工具 */

function hex_rgb(string $hex): array
{
    $hex = ltrim($hex, '#');
    return [hexdec(substr($hex, 0, 2)), hexdec(substr($hex, 2, 2)), hexdec(substr($hex, 4, 2))];
}

function gradient_image(int $w, int $h, array $from, array $to, bool $diagonal = true): GdImage
{
    $img = imagecreatetruecolor($w, $h);
    imagealphablending($img, true);
    for ($y = 0; $y < $h; $y++) {
        for ($x = 0; $x < $w; $x += 4) {
            $t = $diagonal ? ($x / $w * 0.35 + $y / $h * 0.65) : ($y / $h);
            $r = (int)($from[0] + ($to[0] - $from[0]) * $t);
            $g = (int)($from[1] + ($to[1] - $from[1]) * $t);
            $b = (int)($from[2] + ($to[2] - $from[2]) * $t);
            $color = imagecolorallocate($img, $r, $g, $b);
            imagefilledrectangle($img, $x, $y, $x + 4, $y + 1, $color);
        }
    }
    return $img;
}

function soft_circle(GdImage $img, int $cx, int $cy, int $size, int $alpha): void
{
    for ($i = 6; $i >= 1; $i--) {
        $r = (int)($size / 2 * $i / 6);
        $a = max(0, min(127, (int)($alpha + ($i - 1) * 8)));
        $color = imagecolorallocatealpha($img, 255, 255, 255, $a);
        imagefilledellipse($img, $cx, $cy, $r * 2, $r * 2, $color);
    }
}

function monogram(GdImage $img, string $text, int $centerX, int $centerY, int $scale, array $rgb, int $alpha = 0): void
{
    $font = 5;
    $tw = imagefontwidth($font) * strlen($text);
    $th = imagefontheight($font);
    $tmp = imagecreatetruecolor($tw, $th);
    imagealphablending($tmp, false);
    imagesavealpha($tmp, true);
    $transparent = imagecolorallocatealpha($tmp, 0, 0, 0, 127);
    imagefilledrectangle($tmp, 0, 0, $tw, $th, $transparent);
    $color = imagecolorallocate($tmp, $rgb[0], $rgb[1], $rgb[2]);
    imagestring($tmp, $font, 0, 0, $text, $color);
    $dstW = $tw * $scale;
    $dstH = $th * $scale;
    $target = imagecreatetruecolor($dstW, $dstH);
    imagealphablending($target, false);
    imagesavealpha($target, true);
    imagefilledrectangle($target, 0, 0, $dstW, $dstH, $transparent);
    imagecopyresampled($target, $tmp, 0, 0, 0, 0, $dstW, $dstH, $tw, $th);
    imagealphablending($img, true);
    imagecopy($img, $target, $centerX - (int)($dstW / 2), $centerY - (int)($dstH / 2), 0, 0, $dstW, $dstH);
    imagedestroy($tmp);
    imagedestroy($target);
}

function rounded_box(GdImage $img, int $x1, int $y1, int $x2, int $y2, int $radius, int $color): void
{
    imagefilledrectangle($img, $x1 + $radius, $y1, $x2 - $radius, $y2, $color);
    imagefilledrectangle($img, $x1, $y1 + $radius, $x2, $y2 - $radius, $color);
    foreach ([[$x1 + $radius, $y1 + $radius], [$x2 - $radius, $y1 + $radius], [$x1 + $radius, $y2 - $radius], [$x2 - $radius, $y2 - $radius]] as $pt) {
        imagefilledellipse($img, $pt[0], $pt[1], $radius * 2, $radius * 2, $color);
    }
}

/** 生成 3:4 封面 */
function make_cover(string $slug, array $palette, string $mark): string
{
    global $uploadDir;
    $w = 640;
    $h = 854;
    $img = gradient_image($w, $h, $palette[0], $palette[1]);
    soft_circle($img, (int)($w * 0.8), (int)($h * 0.18), 620, 96);
    soft_circle($img, (int)($w * 0.15), (int)($h * 0.85), 700, 108);

    $grid = imagecolorallocatealpha($img, 255, 255, 255, 118);
    for ($x = 0; $x < $w; $x += 48) {
        imageline($img, $x, 0, $x, $h, $grid);
    }
    for ($y = 0; $y < $h; $y += 48) {
        imageline($img, 0, $y, $w, $y, $grid);
    }
    $card = imagecolorallocatealpha($img, 255, 255, 255, 112);
    rounded_box($img, 56, 56, $w - 56, $h - 56, 40, $card);
    $white = imagecolorallocate($img, 255, 255, 255);
    monogram($img, $mark, (int)($w / 2), (int)($h / 2) - 30, 7, [255, 255, 255]);
    $line = imagecolorallocatealpha($img, 255, 255, 255, 70);
    imagefilledrectangle($img, (int)($w / 2) - 60, (int)($h / 2) + 50, (int)($w / 2) + 60, (int)($h / 2) + 56, $line);
    imagejpeg($img, $uploadDir . '/covers/' . $slug . '.jpg', 88);
    imagedestroy($img);
    return 'covers/' . $slug . '.jpg';
}

/** 生成手机截图 */
function make_screen(string $slug, int $index, array $palette): string
{
    global $uploadDir;
    $w = 480;
    $h = 854;
    $img = gradient_image($w, $h, $palette[0], $palette[1]);
    soft_circle($img, (int)($w * 0.7), (int)($h * 0.15), 420, 100);
    $panel = imagecolorallocatealpha($img, 255, 255, 255, 108);
    rounded_box($img, 32, 90, $w - 32, $h - 40, 34, $panel);

    $bar = imagecolorallocatealpha($img, 255, 255, 255, 60);
    $accent = imagecolorallocatealpha($img, 37, 99, 235, 40);
    $y = 130;
    $heights = [[130, 26], [220, 18], [180, 18], [250, 26], [160, 18], [210, 18]];
    $i = 0;
    while ($y < $h - 120) {
        $item = $heights[($i + $index) % count($heights)];
        rounded_box($img, 60, $y, 60 + $item[0], $y + $item[1], (int)($item[1] / 2), $i % 3 === 0 ? $accent : $bar);
        $y += $item[1] + 18;
        if ($i % 3 === 2) {
            rounded_box($img, 60, $y, $w - 60, $y + 120, 26, $accent);
            $y += 150;
        }
        $i++;
    }
    $name = 'screens/' . $slug . '-' . $index . '.jpg';
    imagejpeg($img, $uploadDir . '/' . $name, 86);
    imagedestroy($img);
    return $name;
}

function make_avatar(string $slug, array $palette, string $letter): string
{
    global $uploadDir;
    $s = 200;
    $img = imagecreatetruecolor($s, $s);
    imagealphablending($img, false);
    imagesavealpha($img, true);
    $transparent = imagecolorallocatealpha($img, 0, 0, 0, 127);
    imagefilledrectangle($img, 0, 0, $s, $s, $transparent);
    imagealphablending($img, true);
    for ($y = 0; $y < $s; $y++) {
        $t = $y / $s;
        $color = imagecolorallocate(
            $img,
            (int)($palette[0][0] + ($palette[1][0] - $palette[0][0]) * $t),
            (int)($palette[0][1] + ($palette[1][1] - $palette[0][1]) * $t),
            (int)($palette[0][2] + ($palette[1][2] - $palette[0][2]) * $t)
        );
        imageline($img, 0, $y, $s, $y, $color);
    }
    imagefilledellipse($img, (int)($s * 0.7), (int)($s * 0.25), 260, 260, imagecolorallocatealpha($img, 255, 255, 255, 108));
    monogram($img, $letter, (int)($s / 2), (int)($s / 2), 5, [255, 255, 255]);
    $mask = imagecreatetruecolor($s, $s);
    imagesavealpha($mask, true);
    imagealphablending($mask, false);
    imagefilledrectangle($mask, 0, 0, $s, $s, imagecolorallocatealpha($mask, 0, 0, 0, 127));
    imagefilledellipse($mask, (int)($s / 2), (int)($s / 2), $s, $s, imagecolorallocate($mask, 255, 255, 255));
    imagepng($mask, $uploadDir . '/avatars/' . $slug . '-mask.png');
    $out = imagecreatetruecolor($s, $s);
    imagealphablending($out, false);
    imagesavealpha($out, true);
    $transparentOut = imagecolorallocatealpha($out, 0, 0, 0, 127);
    imagefilledrectangle($out, 0, 0, $s, $s, $transparentOut);
    for ($y = 0; $y < $s; $y++) {
        for ($x = 0; $x < $s; $x++) {
            $alpha = (imagecolorat($mask, $x, $y) >> 24) & 0x7F;
            if ($alpha < 120) {
                imagesetpixel($out, $x, $y, imagecolorallocatealpha($out, (imagecolorat($img, $x, $y) >> 16) & 0xFF, (imagecolorat($img, $x, $y) >> 8) & 0xFF, imagecolorat($img, $x, $y) & 0xFF, 0));
            }
        }
    }
    imagepng($out, $uploadDir . '/avatars/' . $slug . '.png');
    imagedestroy($img);
    imagedestroy($mask);
    imagedestroy($out);
    @unlink($uploadDir . '/avatars/' . $slug . '-mask.png');
    return 'avatars/' . $slug . '.png';
}

/* ---------------------------------------------------------------- 清空数据 */

$pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
foreach (['users', 'tokens', 'captchas', 'types', 'sources', 'comments', 'comment_likes', 'favorites', 'downloads', 'rewards', 'notes', 'websites', 'goods', 'orders', 'messages', 'feedbacks', 'announcements'] as $t) {
    $pdo->exec('TRUNCATE TABLE `' . $t . '`');
}
$pdo->exec('SET FOREIGN_KEY_CHECKS = 1');

/* ---------------------------------------------------------------- 分类 */

$types = [
    ['游戏', 'game', '#6366f1', 1],
    ['工具', 'tool', '#3b82f6', 2],
    ['社交', 'social', '#0ea5e9', 3],
    ['影音', 'media', '#8b5cf6', 4],
    ['学习', 'study', '#10b981', 5],
    ['生活', 'life', '#f59e0b', 6],
    ['效率', 'efficiency', '#ef4444', 7],
];
$typeIds = [];
$stmtType = $pdo->prepare('INSERT INTO types (name, slug, color, sort) VALUES (?,?,?,?)');
foreach ($types as $t) {
    $stmtType->execute($t);
    $typeIds[$t[1]] = (int)$pdo->lastInsertId();
}

/* ---------------------------------------------------------------- 用户 */

$users = [
    ['luna', 'luna@echox.dev', '云栖小鹿', '独立开发者，把想法做成 App 是我的浪漫', 2, 1280, 862, [7, 102, 235], [14, 165, 233], 'L'],
    ['atlas', 'atlas@echox.dev', '阿特拉斯', '全栈工程师 / 开源爱好者', 1, 640, 534, [99, 102, 241], [236, 72, 153], 'A'],
    ['nova', 'nova@echox.dev', '新星工作室', '三人小队，专做 UI 精致的安卓应用', 3, 5200, 2140, [16, 185, 129], [59, 130, 246], 'N'],
    ['kai', 'kai@echox.dev', '开开同学', '在校学生，学习中，请多指教', 0, 120, 168, [249, 115, 22], [244, 63, 94], 'K'],
    ['echo', 'echo@echox.dev', '回声', '只做小而美的工具类应用', 1, 980, 733, [30, 64, 175], [6, 182, 212], 'E'],
    ['mika', 'mika@echox.dev', '米卡', '设计师转前端，喜欢折腾交互细节', 0, 340, 402, [236, 72, 153], [129, 140, 248], 'M'],
    ['orion', 'orion@echox.dev', '猎户座', '游戏开发 / 像素风爱好者', 2, 1600, 1180, [2, 132, 199], [56, 189, 248], 'O'],
    ['demo', 'demo@echox.dev', '体验官', '欢迎来体验 Echox 源码社区', 1, 999, 260, [37, 99, 235], [16, 185, 129], 'D'],
];
$stmtUser = $pdo->prepare('INSERT INTO users (username, email, password, nickname, avatar, bio, coin, heat, vip_level, vip_expire, sign_streak, last_signin, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
$userIds = [];
$password = password_hash('demo123', PASSWORD_DEFAULT);
foreach ($users as $i => $u) {
    $avatar = make_avatar($u[0], [$u[7], $u[8]], $u[9]);
    $stmtUser->execute([
        $u[0], $u[1], $password, $u[2], $avatar, $u[3], $u[5], $u[6], $u[4],
        $u[4] > 0 ? date('Y-m-d H:i:s', strtotime('+' . (30 * $u[4]) . ' days')) : null,
        random_int(1, 12),
        date('Y-m-d', strtotime('-' . random_int(0, 2) . ' day')),
        date('Y-m-d H:i:s', strtotime('-' . random_int(20, 400) . ' day')),
    ]);
    $userIds[$u[0]] = (int)$pdo->lastInsertId();
}

/* ---------------------------------------------------------------- 源码 */

$sourcesData = [
    ['悬浮时钟 Pro · 极简桌面时钟', 'clock', 'tool', 'com.echox.clock', '2.4.0', '悬浮于任意界面之上的极简时钟，支持毫秒与毫秒级跳动动画。', 0, '时钟,悬浮窗,极简', 'nova'],
    ['瀑布流图片社区完整 App', 'waterfall', 'social', 'com.novastudio.waterfall', '1.8.2', '双列瀑布流、沉浸式大图、点赞收藏，完整前后端逻辑开源。', 20, '瀑布流,社区,图片', 'nova'],
    ['仿聊天界面 UI 组件库', 'chatui', 'social', 'com.echox.chatui', '3.1.0', '高还原度聊天界面组件，气泡、表情、语音一应俱全。', 0, '聊天,UI,组件', 'luna'],
    ['2048 数字合成游戏源码', 'game2048', 'game', 'com.orion.game2048', '1.2.1', '完整的 2048 游戏实现，含手势判断与最高分云同步。', 0, '小游戏,2048,休闲', 'orion'],
    ['天气预警 · 桌面组件版', 'weather', 'life', 'com.echox.weather', '2.0.6', '分钟级降雨提醒、七日预报、桌面小组件与动态背景。', 10, '天气,小组件,生活', 'echo'],
    ['本地音乐播放器 Material 版', 'music', 'media', 'com.echox.music', '1.6.3', '支持本地曲库扫描、歌词滚动、均衡器与睡眠定时。', 0, '音乐,播放器,Material', 'luna'],
    ['番茄专注 · 学习计时器', 'tomato', 'efficiency', 'com.echox.tomato', '1.4.0', '番茄工作法加白噪音，专注记录可生成周报图表。', 0, '专注,番茄钟,效率', 'atlas'],
    ['轻记账 · 多账本记账 App', 'ledger', 'tool', 'com.echox.ledger', '2.2.4', '多账本、分类预算、图表统计，数据支持 CSV 导出。', 15, '记账,财务,图表', 'atlas'],
    ['短视频上下滑列表源码', 'shortvideo', 'media', 'com.novastudio.shortvideo', '1.0.9', '抖音式上下滑动播放，预加载与手势进度条完整实现。', 30, '短视频,视频,播放器', 'nova'],
    ['单词卡片 · 记忆曲线版', 'wordcard', 'study', 'com.echox.wordcard', '1.3.6', '基于艾宾浩斯曲线的单词记忆 App，含发音与例句。', 0, '学习,单词,记忆', 'kai'],
    ['极简待办清单', 'todo', 'efficiency', 'com.echox.todo', '1.1.8', '手势滑动完成、四象限优先级、桌面小部件。', 0, '待办,清单,效率', 'atlas'],
    ['像素跳一跳小游戏', 'jump', 'game', 'com.orion.jump', '1.0.4', '像素风格跳跃游戏，含排行榜与音效系统。', 0, '游戏,像素,休闲', 'orion'],
    ['电影票选座交互 Demo', 'seat', 'life', 'com.echox.seat', '1.0.2', '双指缩放选座、已售座位状态、订单确认动效。', 0, '选座,电影,交互', 'mika'],
    ['个人博客 App 模板', 'blogapp', 'study', 'com.echox.blogapp', '1.5.0', '适配 Markdown 渲染、代码高亮与阅读模式。', 0, '博客,Markdown,阅读', 'kai'],
    ['校园二手交易平台', 'campus', 'life', 'com.novastudio.campus', '2.0.0', '同校交易、聊天议价、信用评价完整闭环。', 25, '校园,二手,交易', 'nova'],
    ['蓝牙心率监测 App', 'blehr', 'tool', 'com.echox.blehr', '1.2.7', 'BLE 心率设备连接、实时曲线与运动记录导出。', 0, '蓝牙,BLE,健康', 'echo'],
    ['OCR 文字识别 Demo', 'ocr', 'tool', 'com.echox.ocr', '1.1.1', '相册选图识别、框选区域识别、识别结果一键复制。', 0, 'OCR,识别,相机', 'echo'],
    ['电子书阅读器 · 仿真翻页', 'reader', 'study', 'com.echox.reader', '2.3.2', '支持 epub/txt、仿真翻页、书签与夜间模式。', 10, '阅读,电子书,翻页', 'luna'],
    ['健身打卡 · 训练计划', 'fitness', 'life', 'com.echox.fitness', '1.7.5', '训练计划、组间计时、体测数据可视化。', 0, '健身,打卡,计划', 'mika'],
    ['弹幕播放器组件', 'danmaku', 'media', 'com.echox.danmaku', '1.0.8', '高性能弹幕渲染，支持轨道避让与自定义样式。', 0, '弹幕,播放器,组件', 'orion'],
    ['五子棋 AI 对战', 'gomoku', 'game', 'com.orion.gomoku', '1.3.0', '极小化极大算法 AI，支持难度分级与复盘。', 0, '五子棋,AI,游戏', 'orion'],
    ['桌面小组件合集', 'widgets', 'tool', 'com.echox.widgets', '1.4.2', '时钟、天气、电量、快捷指令共 12 款小组件。', 10, '小组件,桌面,工具', 'atlas'],
    ['菜谱推荐 · 今日吃什么', 'recipe', 'life', 'com.echox.recipe', '1.2.3', '按食材推荐菜谱，含步骤图解与采购清单。', 0, '菜谱,美食,推荐', 'kai'],
    ['快递查询小工具', 'express', 'tool', 'com.echox.express', '1.0.6', '单号识别、物流时间轴、多包裹同时追踪。', 0, '快递,查询,工具', 'echo'],
];

$palettes = [
    [[37, 99, 235], [14, 165, 233]],
    [[99, 102, 241], [236, 72, 153]],
    [[16, 185, 129], [59, 130, 246]],
    [[249, 115, 22], [236, 72, 153]],
    [[30, 64, 175], [6, 182, 212]],
    [[139, 92, 246], [56, 189, 248]],
    [[15, 23, 42], [59, 130, 246]],
    [[244, 63, 94], [251, 113, 133]],
];

$stmtSource = $pdo->prepare('INSERT INTO sources (user_id, type_id, title, pkg, version, intro, detail, cover, screenshots, file_path, file_name, file_size, download_count, view_count, favorite_count, comment_count, price, tags, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)');

$sourceIds = [];
foreach ($sourcesData as $i => $s) {
    [$title, $slug, $typeSlug, $pkg, $version, $intro, $price, $tags, $author] = $s;
    $palette = $palettes[$i % count($palettes)];
    $mark = strtoupper(preg_replace('/[^a-zA-Z]/', '', $slug));
    $cover = make_cover($slug, $palette, substr($mark, 0, 2));
    $screens = [make_screen($slug, 1, $palette), make_screen($slug, 2, $palette), make_screen($slug, 3, $palette)];

    $zipName = $slug . '-source.zip';
    $zipPath = $uploadDir . '/sources/' . $zipName;
    $detail = "## 项目简介\n\n{$intro}\n\n## 技术栈\n\n- 语言：Kotlin / Java\n- 构建：Gradle 8.x\n- 最低支持：Android 8.0\n\n## 使用说明\n\n1. 解压后使用 Android Studio 打开工程；\n2. 修改 `applicationId` 为你自己的包名；\n3. 同步 Gradle 后即可运行。\n\n## 版权声明\n\n本源码由 Echox 社区作者原创发布，仅用于学习交流，请勿用于商业倒卖。";
    if (class_exists('ZipArchive')) {
        $zip = new ZipArchive();
        if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE) === true) {
            $zip->addFromString('README.md', "# {$title}\n\n版本：{$version}\n包名：{$pkg}\n作者：{$author}\n\n{$detail}\n");
            $zip->addFromString('app/src/main/java/MainActivity.kt', "package {$pkg}\n\nimport android.os.Bundle\nimport androidx.appcompat.app.AppCompatActivity\n\nclass MainActivity : AppCompatActivity() {\n    override fun onCreate(savedInstanceState: Bundle?) {\n        super.onCreate(savedInstanceState)\n        setContentView(R.layout.activity_main)\n    }\n}\n");
            $zip->close();
        }
    } else {
        file_put_contents($zipPath, "{$title}\n{$detail}\n");
    }

    $downloads = random_int(120, 9600);
    $createdAt = date('Y-m-d H:i:s', strtotime('-' . ($i * 17 + random_int(2, 20)) . ' hours'));
    $stmtSource->execute([
        $userIds[$author],
        $typeIds[$typeSlug],
        $title,
        $pkg,
        $version,
        $intro,
        $detail,
        $cover,
        json_encode($screens, JSON_UNESCAPED_SLASHES),
        'sources/' . $zipName,
        $title . '.zip',
        filesize($zipPath) + random_int(480000, 8600000),
        $downloads,
        (int)($downloads * random_int(15, 40) / 10),
        (int)($downloads * random_int(3, 9) / 100),
        0,
        $price,
        $tags,
        $createdAt,
        $createdAt,
    ]);
    $sourceIds[$slug] = (int)$pdo->lastInsertId();
}

/* ---------------------------------------------------------------- 评论 */

$commentsData = [
    ['clock', 'atlas', '悬浮窗权限的处理很细致，直接拿来改成了我们的样式，感谢作者！', 0, 128],
    ['clock', 'kai', '毫秒动画很顺滑，学到了不少自定义 View 的写法。', 0, 64],
    ['clock', 'mika', '配色很舒服，希望后续能加个字体选择。', 0, 32],
    ['waterfall', 'luna', '双列高度计算那块写得很优雅，已收藏。', 0, 96],
    ['waterfall', 'orion', '图片加载用了什么库？看起来预加载做得不错。', 0, 21],
    ['chatui', 'nova', '组件拆得很干净，直接接进项目两天就上线了。', 0, 156],
    ['chatui', 'demo', '语音气泡的动画能不能出个详细说明？', 0, 12],
    ['game2048', 'mika', '手势判断有点小问题，快速滑动时会漏判，其他都很棒。', 0, 44],
    ['weather', 'atlas', '小组件刷新逻辑写得很稳，学习了。', 0, 78],
    ['music', 'kai', '歌词滚动的实现思路清晰，感谢分享。', 0, 51],
    ['ledger', 'luna', '图表用的是自绘吧？性能很好。', 0, 38],
    ['shortvideo', 'orion', '预加载三个视频的策略很实用，已用于线上项目。', 0, 112],
    ['todo', 'demo', '四象限优先级的设计很有意思。', 0, 18],
    ['reader', 'atlas', '仿真翻页效果太赞了，代码注释也足。', 0, 87],
];
$stmtComment = $pdo->prepare('INSERT INTO comments (source_id, user_id, parent_id, content, like_count, created_at) VALUES (?,?,?,?,?,?)');
foreach ($commentsData as $ci => $cm) {
    [$slug, $user, $content, $parent, $likes] = $cm;
    if (!isset($sourceIds[$slug])) {
        continue;
    }
    $stmtComment->execute([
        $sourceIds[$slug],
        $userIds[$user],
        $parent,
        $content,
        $likes,
        date('Y-m-d H:i:s', strtotime('-' . random_int(1, 96) . ' hours')),
    ]);
    $pdo->exec('UPDATE sources SET comment_count = comment_count + 1 WHERE id = ' . (int)$sourceIds[$slug]);
}

/* ---------------------------------------------------------------- 收藏 / 下载记录 / 打赏 */

$demoId = $userIds['demo'];
$lunaId = $userIds['luna'];
$favSlugs = ['clock', 'waterfall', 'reader', 'widgets', 'danmaku'];
$stmtFav = $pdo->prepare('INSERT INTO favorites (user_id, source_id, created_at) VALUES (?,?,NOW())');
foreach ($favSlugs as $slug) {
    $stmtFav->execute([$demoId, $sourceIds[$slug]]);
    $pdo->exec('UPDATE sources SET favorite_count = favorite_count + 1 WHERE id = ' . (int)$sourceIds[$slug]);
}
$stmtDl = $pdo->prepare('INSERT INTO downloads (user_id, source_id, created_at) VALUES (?,?,?)');
for ($i = 0; $i < 12; $i++) {
    $stmtDl->execute([$demoId, $sourceIds[array_rand($sourceIds)], date('Y-m-d H:i:s', strtotime('-' . random_int(1, 200) . ' hours'))]);
}
$pdo->prepare('INSERT INTO rewards (source_id, user_id, amount, created_at) VALUES (?,?,?,NOW())')
    ->execute([$sourceIds['clock'], $demoId, 10]);
$pdo->prepare('INSERT INTO rewards (source_id, user_id, amount, created_at) VALUES (?,?,?,NOW())')
    ->execute([$sourceIds['reader'], $lunaId, 5]);

/* ---------------------------------------------------------------- 牛币商城 */

$goodsData = [
    ['Echox 定制机械键盘键帽', 'PBT 材质，主题配色「深海蓝」，全套 104 键。', 1200, 12, '数码', [[37, 99, 235], [14, 165, 233]], 'KB'],
    ['源码社区周边卫衣', '加绒宽松版型，胸口刺绣 Echox 标识，尺码 S-XXL。', 800, 30, '服饰', [[15, 23, 42], [59, 130, 246]], 'HD'],
    ['年度 VIP 会员', '解锁专属标识、无限收藏夹与优先审核通道。', 2000, 999, '虚拟', [[99, 102, 241], [236, 72, 153]], 'VIP'],
    ['程序员超大桌垫', '900x400mm 加厚防滑，蓝灰渐变几何图案。', 300, 50, '办公', [[30, 64, 175], [6, 182, 212]], 'MAT'],
    ['牛币礼包 1000', '直接到账 1000 牛币，可用于打赏与兑换。', 1000, 999, '虚拟', [[16, 185, 129], [59, 130, 246]], 'COIN'],
    ['限量金属贴纸套装', '六枚装拉丝金属贴纸，防水防晒。', 150, 88, '周边', [[249, 115, 22], [236, 72, 153]], 'STK'],
];
$stmtGoods = $pdo->prepare('INSERT INTO goods (name, description, cover, price, stock, category, status, created_at) VALUES (?,?,?,?,?,?,1,NOW())');
foreach ($goodsData as $g) {
    $gSlug = 'goods-' . substr(md5($g[0]), 0, 6);
    $cover = make_cover($gSlug, [$g[5][0], $g[5][1]], $g[6]);
    $stmtGoods->execute([$g[0], $g[1], $cover, $g[2], $g[3], $g[4]]);
}

/* ---------------------------------------------------------------- 公告 / 群聊 / 备忘录 / 网站 / 反馈 */

$pdo->prepare('INSERT INTO announcements (title, content, level, active, created_at) VALUES (?,?,?,1,NOW())')
    ->execute(['Echox 源码社区正式上线', '我们上线了源码广场、备忘录与我的网站功能，欢迎发布你的第一个作品。', 'primary']);
$pdo->prepare('INSERT INTO announcements (title, content, level, active, created_at) VALUES (?,?,?,1,NOW())')
    ->execute(['发布规范更新', '请勿上传包含第三方版权资源的源码，一经核实将下架处理。', 'warning']);
$pdo->prepare('INSERT INTO announcements (title, content, level, active, created_at) VALUES (?,?,?,1,NOW())')
    ->execute(['签到奖励翻倍', '连续签到 7 天以上，每日牛币奖励提升至 15。', 'success']);

$messages = [
    ['nova', '新版本的瀑布流组件已经开源了，欢迎大家试用反馈'],
    ['luna', '刚上传了阅读器的翻页更新，仿真效果更自然了'],
    ['mika', '有没有同学一起做一个组件库？我负责视觉'],
    ['atlas', '可以，我这边可以出基础脚手架'],
    ['orion', '像素风的素材我可以提供一套'],
    ['kai', '请问 BLE 那篇源码需要什么权限配置？'],
    ['echo', '需要蓝牙扫描与位置权限，README 里有说明'],
    ['demo', '社区氛围真好，先收藏一波'],
];
$stmtMsg = $pdo->prepare('INSERT INTO messages (user_id, content, created_at) VALUES (?,?,?)');
foreach ($messages as $i => $m) {
    $stmtMsg->execute([$userIds[$m[0]], $m[1], date('Y-m-d H:i:s', strtotime('-' . (count($messages) - $i) * 13 . ' minutes'))]);
}

$notes = [
    ['阅读器翻页优化点', "1. 预渲染下一页 Bitmap\n2. 手势速度阈值调至 800\n3. 贝塞尔曲线控制点改为动态计算", '#3b82f6', 1],
    ['本周待办', "整理组件库目录\n补充 README 截图\n发布 1.4.2 版本", '#10b981', 0],
    ['灵感碎片', '做一个「源码书架」，像书一样翻阅别人的项目结构。', '#f59e0b', 0],
];
$stmtNote = $pdo->prepare('INSERT INTO notes (user_id, title, content, color, pinned, created_at, updated_at) VALUES (?,?,?,?,?,NOW(),NOW())');
foreach ($notes as $n) {
    $stmtNote->execute([$demoId, $n[0], $n[1], $n[2], $n[3]]);
}

$pdo->prepare('INSERT INTO websites (user_id, name, url, description, clicks, created_at) VALUES (?,?,?,?,?,NOW())')
    ->execute([$demoId, 'Echox 源码社区', 'https://space.webcat.top', '我的主要作品发布地', 328]);
$pdo->prepare('INSERT INTO websites (user_id, name, url, description, clicks, created_at) VALUES (?,?,?,?,?,NOW())')
    ->execute([$demoId, '个人博客', 'https://blog.echox.dev', '记录开发日常与踩坑笔记', 96]);

$pdo->prepare('INSERT INTO feedbacks (user_id, type, content, contact, reply, status, created_at) VALUES (?,?,?,?,?,1,NOW())')
    ->execute([$demoId, '建议', '希望发布页支持多张截图拖拽排序。', 'demo@echox.dev', '已排入下个版本迭代，感谢建议！']);

echo "种子数据完成：\n";
echo '  用户 ' . count($userIds) . " 位（演示账号 demo / demo123）\n";
echo '  分类 ' . count($typeIds) . " 个，源码 " . count($sourceIds) . " 份，商品 " . count($goodsData) . " 件\n";
