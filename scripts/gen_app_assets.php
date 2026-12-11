<?php
/**
 * 生成 App 图标资源（纯 GD，无外部依赖）
 * php scripts/gen_app_assets.php
 */

$out = __DIR__ . '/../app/assets';
if (!is_dir($out)) {
    mkdir($out, 0777, true);
}

$font = 'C:/Windows/Fonts/consolab.ttf';
if (!is_file($font)) {
    fwrite(STDERR, "字体缺失: {$font}\n");
    exit(1);
}

/** 圆角矩形 */
function round_rect($img, int $x1, int $y1, int $x2, int $y2, int $r, int $color): void
{
    imagefilledrectangle($img, $x1 + $r, $y1, $x2 - $r, $y2, $color);
    imagefilledrectangle($img, $x1, $y1 + $r, $x2, $y2 - $r, $color);
    $d = $r * 2;
    imagefilledellipse($img, $x1 + $r, $y1 + $r, $d, $d, $color);
    imagefilledellipse($img, $x2 - $r, $y1 + $r, $d, $d, $color);
    imagefilledellipse($img, $x1 + $r, $y2 - $r, $d, $d, $color);
    imagefilledellipse($img, $x2 - $r, $y2 - $r, $d, $d, $color);
}

/** 对角渐变底 */
function gradient(int $size): \GdImage
{
    $small = imagecreatetruecolor(64, 64);
    $from = [37, 99, 235];   // #2563eb
    $to = [96, 165, 250];    // #60a5fa
    for ($y = 0; $y < 64; $y++) {
        for ($x = 0; $x < 64; $x++) {
            $t = ($x + $y) / 126;
            $r = (int)round($from[0] + ($to[0] - $from[0]) * $t);
            $g = (int)round($from[1] + ($to[1] - $from[1]) * $t);
            $b = (int)round($from[2] + ($to[2] - $from[2]) * $t);
            imagesetpixel($small, $x, $y, imagecolorallocate($small, $r, $g, $b));
        }
    }
    $big = imagecreatetruecolor($size, $size);
    imagecopyresampled($big, $small, 0, 0, 0, 0, $size, $size, 64, 64);
    imagedestroy($small);
    return $big;
}

/** 居中绘制 “</>” */
function draw_glyph($img, int $size, int $color, float $scale = 0.46): void
{
    $text = '</>';
    $fontSize = (int)($size * $scale);
    $box = imagettfbbox($fontSize, 0, 'C:/Windows/Fonts/consolab.ttf', $text);
    $w = $box[2] - $box[0];
    $h = $box[1] - $box[7];
    $x = (int)(($size - $w) / 2 - $box[0]);
    $y = (int)(($size - $h) / 2 - $box[7]);
    imagettftext($img, $fontSize, 0, $x, $y, $color, 'C:/Windows/Fonts/consolab.ttf', $text);
}

/* ---------------------------------------------------------- 主图标 1024 */
$size = 1024;
$img = gradient($size);
$white = imagecolorallocate($img, 255, 255, 255);
$shadow = imagecolorallocatealpha($img, 15, 23, 42, 96);
$soft = imagecolorallocatealpha($img, 255, 255, 255, 112);

imagefilledellipse($img, (int)($size * 0.86), (int)($size * 0.12), (int)($size * 0.5), (int)($size * 0.5), $soft);
imagefilledellipse($img, (int)($size * 0.1), (int)($size * 0.95), (int)($size * 0.42), (int)($size * 0.42), $soft);

$cardSize = 560;
$cardX = ($size - $cardSize) / 2;
$cardY = ($size - $cardSize) / 2;
round_rect($img, (int)$cardX, (int)($cardY + 26), (int)($cardX + $cardSize), (int)($cardY + $cardSize + 26), 148, $shadow);
round_rect($img, (int)$cardX, (int)$cardY, (int)($cardX + $cardSize), (int)($cardY + $cardSize), 148, $white);
draw_glyph($img, $size, imagecolorallocate($img, 37, 99, 235), 0.4);
imagepng($img, $out . '/icon.png');
imagedestroy($img);

/* --------------------------------------------------- 自适应图标（透明底） */
$size = 1024;
$img = imagecreatetruecolor($size, $size);
imagesavealpha($img, true);
imagefill($img, 0, 0, imagecolorallocatealpha($img, 0, 0, 0, 127));
$white = imagecolorallocate($img, 255, 255, 255);
$shadow = imagecolorallocatealpha($img, 15, 23, 42, 110);
$cardSize = 600;
$cardX = ($size - $cardSize) / 2;
$cardY = ($size - $cardSize) / 2;
round_rect($img, (int)$cardX, (int)($cardY + 20), (int)($cardX + $cardSize), (int)($cardY + $cardSize + 20), 158, $shadow);
round_rect($img, (int)$cardX, (int)$cardY, (int)($cardX + $cardSize), (int)($cardY + $cardSize), 158, $white);
draw_glyph($img, $size, imagecolorallocate($img, 37, 99, 235), 0.42);
imagepng($img, $out . '/adaptive-icon.png');
imagedestroy($img);

/* ------------------------------------------------------------- 启动图 512 */
$size = 512;
$img = imagecreatetruecolor($size, $size);
imagesavealpha($img, true);
imagefill($img, 0, 0, imagecolorallocatealpha($img, 0, 0, 0, 127));
$grad = gradient($size);
round_rect($img, 0, 0, $size, $size, 118, imagecolorallocate($img, 37, 99, 235));
imagecopyresampled($img, $grad, 0, 0, 0, 0, $size, $size, $size, $size);
// 重新裁出圆角：先画渐变，再用透明角覆盖
$corner = imagecolorallocatealpha($img, 0, 0, 0, 127);
for ($i = 0; $i < 118; $i++) {
    $w = (int)round(118 - sqrt(max(0, 118 * 118 - (118 - $i) * (118 - $i))));
    if ($w > 0) {
        imageline($img, 0, $i, $w, $i, $corner);
        imageline($img, $size - $w, $i, $size, $i, $corner);
        imageline($img, 0, $size - $i, $w, $size - $i, $corner);
        imageline($img, $size - $w, $size - $i, $size, $size - $i, $corner);
    }
}
$soft = imagecolorallocatealpha($img, 255, 255, 255, 110);
imagefilledellipse($img, (int)($size * 0.84), (int)($size * 0.14), (int)($size * 0.46), (int)($size * 0.46), $soft);
draw_glyph($img, $size, imagecolorallocate($img, 255, 255, 255), 0.4);
imagepng($img, $out . '/splash-icon.png');
imagedestroy($img);
imagedestroy($grad);

/* -------------------------------------------------------------- web 图标 */
$size = 96;
$img = gradient($size);
$white = imagecolorallocate($img, 255, 255, 255);
round_rect($img, 18, 18, 78, 78, 16, $white);
draw_glyph($img, $size, imagecolorallocate($img, 37, 99, 235), 0.28);
imagepng($img, $out . '/favicon.png');
imagedestroy($img);

echo "assets generated: icon.png / adaptive-icon.png / splash-icon.png / favicon.png\n";
