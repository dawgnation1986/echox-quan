-- 源码支持发布外部链接：link_url 非空即链接发布；link_trusted 记录发布者是否确认来源可信
ALTER TABLE sources
  ADD COLUMN link_url VARCHAR(500) NOT NULL DEFAULT '' AFTER file_size,
  ADD COLUMN link_trusted TINYINT(1) NOT NULL DEFAULT 0 AFTER link_url;
