<?php
/**
 * 语音识别（语音转文字）接口
 *
 * 设备没有系统语音识别服务（常见于没有 Google 语音服务的国产安卓机）时，
 * APP 会录下音频调用 POST /voice/transcribe，由服务端转写成文字。
 *
 * 引擎在后台「系统设置 → 语音识别」里选择（存在 app_config 表）：
 *   asr_engine = local   本地 Whisper（本机 echox-asr 服务，默认，免 Key）
 *   asr_engine = openai  任意 OpenAI 兼容的 /audio/transcriptions 接口（OpenAI / Groq / 硅基流动…）
 *   asr_engine = tencent 腾讯云一句话识别（SentenceRecognition）
 *
 * 说明：宝塔 PHP 默认禁用 proc_open 且 open_basedir 限制在站点目录内，
 * 所以本地 Whisper 不直接从 PHP 起进程，而是走本机 127.0.0.1:7883 的 Go 小服务
 * （echox-asr：ffmpeg 转 16k wav + whisper-cli 识别，模型目录 /opt/echox-rtc/whisper）。
 */
declare(strict_types=1);

const ASR_DEFAULT_LOCAL_URL = 'http://127.0.0.1:7883';

function asr_cfg(string $key, string $default = ''): string
{
    return trim(app_config('asr_' . $key, $default));
}

function asr_local_url(): string
{
    return rtrim(asr_cfg('local_url', ASR_DEFAULT_LOCAL_URL), '/');
}

function asr_audio_mime(string $ext): string
{
    $map = [
        'm4a' => 'audio/mp4',
        'mp4' => 'audio/mp4',
        'mp3' => 'audio/mpeg',
        'wav' => 'audio/wav',
        'ogg' => 'audio/ogg',
        'webm' => 'audio/webm',
        'aac' => 'audio/aac',
        'amr' => 'audio/amr',
        '3gp' => 'audio/3gpp',
    ];
    return $map[$ext] ?? 'audio/mp4';
}

/** 本地语音识别服务（echox-asr）：上传音频 → 文本 */
function asr_local(string $src): string
{
    $ext = strtolower(pathinfo($src, PATHINFO_EXTENSION)) ?: 'm4a';
    $fields = [
        'audio' => new CURLFile($src, asr_audio_mime($ext), 'voice.' . $ext),
    ];
    $model = asr_cfg('local_model', '');
    if ($model !== '') {
        $fields['model'] = $model;
    }
    $ch = curl_init(asr_local_url() . '/transcribe');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $fields,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 45,
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false) {
        throw new RuntimeException('本地语音识别服务未启动，请稍后重试或联系管理员');
    }
    $json = json_decode((string)$body, true);
    if (is_array($json) && !empty($json['error'])) {
        throw new RuntimeException((string)$json['error']);
    }
    if ($status >= 400 || !is_array($json)) {
        throw new RuntimeException('语音识别失败，请重试');
    }
    return trim((string)($json['text'] ?? ''));
}

/** 借助 echox-asr 把任意上传音频转成 16k 单声道 wav，返回临时 wav 路径 */
function asr_convert_wav16k(string $src, string $tmpBase): string
{
    $ext = strtolower(pathinfo($src, PATHINFO_EXTENSION)) ?: 'm4a';
    $ch = curl_init(asr_local_url() . '/convert');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => [
            'audio' => new CURLFile($src, asr_audio_mime($ext), 'voice.' . $ext),
        ],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 25,
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($body === false || $status >= 400 || strlen((string)$body) <= 44) {
        if ($ext === 'wav') {
            return $src;
        }
        throw new RuntimeException('音频格式转换失败，请重试');
    }
    $wav = $tmpBase . '.wav';
    file_put_contents($wav, $body);
    return $wav;
}

/** OpenAI 兼容 /audio/transcriptions（OpenAI / Groq / SiliconFlow 等） */
function asr_openai(string $src): string
{
    $base = rtrim(asr_cfg('base_url', 'https://api.openai.com/v1'), '/');
    $key = asr_cfg('api_key');
    $model = asr_cfg('model', 'whisper-1');
    if ($key === '') {
        throw new RuntimeException('后台尚未配置语音识别 API Key，请在「系统设置 → 语音识别」中填写');
    }
    $ext = strtolower(pathinfo($src, PATHINFO_EXTENSION)) ?: 'm4a';
    $fields = [
        'file' => new CURLFile($src, asr_audio_mime($ext), 'voice.' . $ext),
        'model' => $model,
        'language' => 'zh',
        'response_format' => 'json',
    ];
    $ch = curl_init($base . '/audio/transcriptions');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $fields,
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $key],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 45,
    ]);
    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);
    if ($body === false) {
        throw new RuntimeException('语音识别服务连接失败：' . ($curlErr ?: '网络异常'));
    }
    $json = json_decode((string)$body, true);
    if ($status < 200 || $status >= 300) {
        $msg = is_array($json) ? (string)($json['error']['message'] ?? $json['message'] ?? '') : '';
        throw new RuntimeException('语音识别服务返回错误' . ($msg !== '' ? '：' . mb_substr($msg, 0, 120) : '（HTTP ' . $status . '）'));
    }
    if (is_array($json) && isset($json['text'])) {
        return trim((string)$json['text']);
    }
    if (is_string($body) && $body !== '' && $json === null) {
        return trim($body);
    }
    return '';
}

/** 腾讯云一句话识别（SentenceRecognition，TC3-HMAC-SHA256 签名） */
function asr_tencent(string $src, string $tmpBase): string
{
    $secretId = asr_cfg('tencent_secret_id');
    $secretKey = asr_cfg('tencent_secret_key');
    $region = asr_cfg('tencent_region', 'ap-shanghai');
    if ($secretId === '' || $secretKey === '') {
        throw new RuntimeException('后台尚未配置腾讯云 SecretId / SecretKey，请在「系统设置 → 语音识别」中填写');
    }
    $wav = asr_convert_wav16k($src, $tmpBase);
    $data = (string)file_get_contents($wav);
    if ($wav !== $src) {
        @unlink($wav);
    }
    if ($data === '') {
        throw new RuntimeException('语音文件读取失败，请重试');
    }
    $payload = json_encode([
        'EngSerViceType' => '16k_zh',
        'SourceType' => 1,
        'VoiceFormat' => 'wav',
        'Data' => base64_encode($data),
        'DataLen' => strlen($data),
        'ProjectId' => 0,
        'SubServiceType' => 2,
    ], JSON_UNESCAPED_UNICODE);

    $host = 'asr.tencentcloudapi.com';
    $service = 'asr';
    $action = 'SentenceRecognition';
    $version = '2019-08-23';
    $timestamp = time();
    $date = gmdate('Y-m-d', $timestamp);
    $hashedPayload = hash('sha256', (string)$payload);
    $contentType = 'application/json; charset=utf-8';
    $canonicalHeaders = "content-type:{$contentType}\nhost:{$host}\nx-tc-action:" . strtolower($action) . "\n";
    $signedHeaders = 'content-type;host;x-tc-action';
    $canonicalRequest = "POST\n/\n\n{$canonicalHeaders}\n{$signedHeaders}\n{$hashedPayload}";
    $credentialScope = "{$date}/{$service}/tc3_request";
    $stringToSign = "TC3-HMAC-SHA256\n{$timestamp}\n{$credentialScope}\n" . hash('sha256', $canonicalRequest);
    $secretDate = hash_hmac('sha256', $date, 'TC3' . $secretKey, true);
    $secretService = hash_hmac('sha256', $service, $secretDate, true);
    $secretSigning = hash_hmac('sha256', 'tc3_request', $secretService, true);
    $signature = hash_hmac('sha256', $stringToSign, $secretSigning);
    $authorization = "TC3-HMAC-SHA256 Credential={$secretId}/{$credentialScope}, SignedHeaders={$signedHeaders}, Signature={$signature}";

    $ch = curl_init('https://' . $host);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => [
            'Authorization: ' . $authorization,
            'Content-Type: ' . $contentType,
            'X-TC-Action: ' . $action,
            'X-TC-Timestamp: ' . $timestamp,
            'X-TC-Version: ' . $version,
            'X-TC-Region: ' . $region,
        ],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 45,
    ]);
    $body = curl_exec($ch);
    $curlErr = curl_error($ch);
    curl_close($ch);
    if ($body === false) {
        throw new RuntimeException('腾讯云语音识别连接失败：' . ($curlErr ?: '网络异常'));
    }
    $json = json_decode((string)$body, true);
    $resp = is_array($json) ? ($json['Response'] ?? null) : null;
    if (!is_array($resp)) {
        throw new RuntimeException('腾讯云语音识别返回异常，请重试');
    }
    if (isset($resp['Error']['Message'])) {
        throw new RuntimeException('腾讯云语音识别失败：' . mb_substr((string)$resp['Error']['Message'], 0, 120));
    }
    return trim((string)($resp['Result'] ?? ''));
}

/** POST /voice/transcribe：上传音频返回识别文字 */
function api_voice_transcribe(): void
{
    require_user();
    $file = $_FILES['audio'] ?? $_FILES['voice'] ?? $_FILES['file'] ?? null;
    if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_fail('请选择要识别的语音');
    }
    if ((int)($file['size'] ?? 0) <= 0) {
        json_fail('语音文件为空');
    }
    if ((int)($file['size'] ?? 0) > 10 * 1024 * 1024) {
        json_fail('语音不能超过 10MB');
    }
    $ext = strtolower(pathinfo((string)($file['name'] ?? ''), PATHINFO_EXTENSION));
    $allow = ['m4a', 'aac', 'mp3', 'wav', 'ogg', 'webm', 'amr', '3gp', 'mp4'];
    if (!in_array($ext, $allow, true)) {
        json_fail('不支持的音频格式');
    }
    $dir = ROOT_PATH . '/storage/tmp/asr';
    if (!is_dir($dir) && !@mkdir($dir, 0777, true) && !is_dir($dir)) {
        json_fail('服务器临时目录不可写', 500, 500);
    }
    $base = $dir . '/in_' . date('YmdHis') . '_' . bin2hex(random_bytes(4));
    $src = $base . '.' . $ext;
    if (!move_uploaded_file($file['tmp_name'], $src)) {
        json_fail('语音保存失败，请重试', 500, 500);
    }
    $engine = strtolower(asr_cfg('engine', 'local'));
    if ($engine === '') {
        $engine = 'local';
    }
    $text = '';
    $error = '';
    try {
        if ($engine === 'openai') {
            $text = asr_openai($src);
        } elseif ($engine === 'tencent') {
            $text = asr_tencent($src, $base);
        } elseif ($engine === 'local') {
            $text = asr_local($src);
        } else {
            throw new RuntimeException('语音识别引擎配置无效，请在后台重新选择');
        }
    } catch (Throwable $ex) {
        $error = $ex->getMessage();
        log_line('asr fail[' . $engine . ']: ' . $error);
    }
    @unlink($src);
    @unlink($base . '.wav');
    if ($error !== '') {
        json_fail($error);
    }
    $text = trim((string)preg_replace('/\s+/u', ' ', $text));
    if ($text === '') {
        json_fail('没听清，请再说一次');
    }
    json_ok(['text' => $text], '识别成功');
}
