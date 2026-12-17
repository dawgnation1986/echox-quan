<?php
/**
 * 数据库升级与结构检查工具，install.php（首次安装）与 Laravel 后台「设置 → 数据检查」共用。
 *
 * - echox_upgrade_files()  按依赖顺序返回所有 upgrade_*.sql（仅老站升级用，新装以 schema.sql 为准）
 * - echox_run_sql_file()   逐条执行一个 SQL 文件，已存在的表/列/索引自动跳过（便于反复补装）
 * - echox_schema_check()   对照 schema_manifest.php 检查表和关键字段是否齐全
 */
declare(strict_types=1);

if (!defined('ECHOX_SQL_TOOLS')) {
    define('ECHOX_SQL_TOOLS', true);

    /** 去掉 CREATE DATABASE / USE，避免把表建到写死的 echox 库 */
    function echox_strip_db_switch(string $sql): string
    {
        $sql = preg_replace('/^[ \t]*CREATE[ \t]+DATABASE\b[^;]*;/im', '', $sql) ?? $sql;
        $sql = preg_replace('/^[ \t]*USE[ \t]+`?[A-Za-z0-9_]+`?[ \t]*;/im', '', $sql) ?? $sql;
        return $sql;
    }

    /** 按分号切分 SQL（跳过注释与引号内的分号），不依赖 DELIMITER */
    function echox_split_sql(string $sql): array
    {
        $out = [];
        $buf = '';
        $len = strlen($sql);
        $inSingle = $inDouble = $inBacktick = false;
        $inLineComment = $inBlockComment = false;

        for ($i = 0; $i < $len; $i++) {
            $ch   = $sql[$i];
            $next = $i + 1 < $len ? $sql[$i + 1] : '';

            if ($inLineComment) {
                if ($ch === "\n") {
                    $inLineComment = false;
                    $buf .= $ch;
                }
                continue;
            }
            if ($inBlockComment) {
                if ($ch === '*' && $next === '/') {
                    $inBlockComment = false;
                    $i++;
                }
                continue;
            }
            if (!$inSingle && !$inDouble && !$inBacktick) {
                if ($ch === '-' && $next === '-') {
                    $inLineComment = true;
                    $i++;
                    continue;
                }
                if ($ch === '#') {
                    $inLineComment = true;
                    continue;
                }
                if ($ch === '/' && $next === '*') {
                    $inBlockComment = true;
                    $i++;
                    continue;
                }
            }
            if ($ch === "'" && !$inDouble && !$inBacktick) {
                if ($inSingle && $next === "'") {
                    $buf .= "''";
                    $i++;
                    continue;
                }
                $inSingle = !$inSingle;
                $buf .= $ch;
                continue;
            }
            if ($ch === '\\' && $inSingle) {
                $buf .= $ch . $next;
                $i++;
                continue;
            }
            if ($ch === '"' && !$inSingle && !$inBacktick) {
                $inDouble = !$inDouble;
                $buf .= $ch;
                continue;
            }
            if ($ch === '`' && !$inSingle && !$inDouble) {
                $inBacktick = !$inBacktick;
                $buf .= $ch;
                continue;
            }
            if ($ch === ';' && !$inSingle && !$inDouble && !$inBacktick) {
                $stmt = trim($buf);
                if ($stmt !== '') {
                    $out[] = $stmt;
                }
                $buf = '';
                continue;
            }
            $buf .= $ch;
        }
        $stmt = trim($buf);
        if ($stmt !== '') {
            $out[] = $stmt;
        }
        return $out;
    }

    /** 表已存在 / 列已存在 / 索引已存在 / 重复主键 / DROP 不存在对象：补装时都视为已装过 */
    function echox_is_duplicate_error(PDOException $e): bool
    {
        $driverCode = (int)($e->errorInfo[1] ?? 0);
        if (in_array($driverCode, [1050, 1060, 1061, 1068, 1091], true)) {
            return true;
        }
        $msg = $e->getMessage();
        return (bool)preg_match('/Duplicate column|Duplicate key name|Multiple primary key|already exists|Can\'t DROP/i', $msg);
    }

    /** 按执行顺序返回 upgrade_*.sql（chat_images 依赖 forum_replies，排在所有 forum 脚本之后） */
    function echox_upgrade_files(string $sqlDir): array
    {
        $dir = rtrim($sqlDir, '/\\');
        $files = glob($dir . '/upgrade_*.sql') ?: [];
        sort($files, SORT_STRING);
        $late = [];
        $normal = [];
        foreach ($files as $file) {
            if (basename($file) === 'upgrade_20261217_chat_images.sql') {
                $late[] = $file;
            } else {
                $normal[] = $file;
            }
        }
        return array_merge($normal, $late);
    }

    /** 逐条执行一个 SQL 文件；重复对象跳过，其它错误抛出 RuntimeException */
    function echox_run_sql_file(PDO $pdo, string $path, bool $lenient = true): array
    {
        if (!is_file($path)) {
            throw new RuntimeException('缺少 SQL 文件：' . basename($path));
        }
        $sql = echox_strip_db_switch((string)file_get_contents($path));
        $statements = echox_split_sql($sql);
        $executed = 0;
        $skipped = 0;
        foreach ($statements as $idx => $stmt) {
            try {
                // 用 query() 而不是 exec()：动态守卫里的 'SELECT 1' / EXECUTE 可能返回结果集，
                // exec() 不取走结果会让下一条语句报 unbuffered queries active。
                $st = $pdo->query($stmt);
                if ($st instanceof PDOStatement) {
                    try {
                        $st->fetchAll();
                    } catch (Throwable $ignore) {
                        // 无结果集的语句 fetchAll 会抛，忽略即可
                    }
                    $st->closeCursor();
                }
                $executed++;
            } catch (PDOException $e) {
                if ($lenient && echox_is_duplicate_error($e)) {
                    $skipped++;
                    continue;
                }
                $snippet = preg_replace('/\s+/', ' ', substr($stmt, 0, 180));
                throw new RuntimeException(
                    '执行 ' . basename($path) . ' 第 ' . ($idx + 1) . ' 条语句失败：' . $e->getMessage() . ' | ' . $snippet,
                    0,
                    $e
                );
            }
        }
        return ['file' => basename($path), 'executed' => $executed, 'skipped' => $skipped];
    }

    /**
     * 依次执行一组升级脚本；脚本之间有先后依赖时（如迁移脚本要读后面脚本建的表），
     * 失败的脚本会在下一轮自动重跑，最多跑 $maxRounds 轮，直到没有失败或连续两轮错误相同。
     */
    function echox_run_upgrade_set(PDO $pdo, string $sqlDir, array $fileNames, int $maxRounds = 4): array
    {
        $dir = rtrim($sqlDir, '/\\');
        $executed = 0;
        $skipped = 0;
        $rounds = 0;
        $prevErrors = null;
        $errors = [];
        for ($round = 1; $round <= max(1, $maxRounds); $round++) {
            $rounds = $round;
            $errors = [];
            foreach ($fileNames as $name) {
                $path = $dir . '/' . basename((string)$name);
                try {
                    $r = echox_run_sql_file($pdo, $path, true);
                    $executed += $r['executed'];
                    $skipped += $r['skipped'];
                } catch (RuntimeException $e) {
                    $errors[basename($path)] = $e->getMessage();
                }
            }
            if (!$errors) {
                break;
            }
            if ($prevErrors !== null && $errors === $prevErrors) {
                break;
            }
            $prevErrors = $errors;
        }
        return [
            'ok' => empty($errors),
            'files' => count($fileNames),
            'executed' => $executed,
            'skipped' => $skipped,
            'rounds' => $rounds,
            'errors' => $errors,
        ];
    }

    /** 读取结构检查清单 */
    function echox_schema_manifest(): array
    {
        static $manifest = null;
        if ($manifest === null) {
            $manifest = require __DIR__ . '/schema_manifest.php';
        }
        return $manifest;
    }

    /**
     * 检查当前库是否装齐清单里的表和字段。
     * 返回：['ok'=>bool,'tables'=>[...],'missing_tables'=>[...],'columns'=>[...],'missing_columns'=>[...],'files'=>[缺失项对应的升级脚本]]
     */
    function echox_schema_check(PDO $pdo, ?string $dbName = null): array
    {
        if ($dbName === null || $dbName === '') {
            $dbName = (string)$pdo->query('SELECT DATABASE()')->fetchColumn();
        }
        $manifest = echox_schema_manifest();

        $tStmt = $pdo->prepare('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?');
        $tStmt->execute([$dbName]);
        $existingTables = array_flip(array_map('strval', $tStmt->fetchAll(PDO::FETCH_COLUMN) ?: []));

        $cStmt = $pdo->prepare('SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ?');
        $cStmt->execute([$dbName]);
        $existingColumns = [];
        foreach ($cStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $existingColumns[$row['TABLE_NAME']][$row['COLUMN_NAME']] = true;
        }

        $tables = [];
        $missingTables = [];
        foreach (($manifest['tables'] ?? []) as $table => $file) {
            $exists = isset($existingTables[$table]);
            $tables[] = ['name' => $table, 'file' => $file, 'exists' => $exists];
            if (!$exists) {
                $missingTables[] = ['name' => $table, 'file' => $file];
            }
        }

        $columns = [];
        $missingColumns = [];
        foreach (($manifest['columns'] ?? []) as $table => $cols) {
            $tableExists = isset($existingTables[$table]);
            foreach ($cols as $column => $file) {
                $exists = $tableExists && isset($existingColumns[$table][$column]);
                $columns[] = ['table' => $table, 'name' => $column, 'file' => $file, 'exists' => $exists];
                if (!$exists) {
                    $missingColumns[] = ['table' => $table, 'name' => $column, 'file' => $file];
                }
            }
        }

        // 缺失项对应的升级脚本（schema.sql 不参与自动补装：它带 DROP TABLE）
        $files = [];
        $manual = [];
        foreach (array_merge($missingTables, $missingColumns) as $item) {
            $file = (string)($item['file'] ?? '');
            if ($file === '' || $file === 'schema.sql') {
                $manual[] = $item;
                continue;
            }
            $files[$file] = true;
        }
        $ordered = [];
        foreach (echox_upgrade_files(dirname(__DIR__) . '/database') as $path) {
            if (isset($files[basename($path)])) {
                $ordered[] = basename($path);
                unset($files[basename($path)]);
            }
        }
        // 清单里登记但文件缺失的也带上，方便页面提示
        foreach (array_keys($files) as $extra) {
            $ordered[] = $extra;
        }

        return [
            'ok' => empty($missingTables) && empty($missingColumns),
            'db' => $dbName,
            'tables' => $tables,
            'missing_tables' => $missingTables,
            'columns' => $columns,
            'missing_columns' => $missingColumns,
            'files' => $ordered,
            'manual' => $manual,
            'total_tables' => count($tables),
            'total_columns' => count($columns),
        ];
    }
}
