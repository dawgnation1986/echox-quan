-- express_cache 原主键只有 no：文字物流和地图轨迹都往同一行写，
-- 后写的会顶掉先写的（文字查询写回时公司列还保留 MAP:xxx，地图接口就拿到没有 points 的文字结果）。
-- 主键改成 (no, company)，不同通道、不同公司的缓存互不覆盖。
ALTER TABLE express_cache DROP PRIMARY KEY, ADD PRIMARY KEY (no, company);
