const { getDefaultConfig } = require('expo/metro-config');
const http = require('http');

const config = getDefaultConfig(__dirname);

/**
 * 把 /api 与 /uploads 代理到本机 PHP 服务（127.0.0.1:8090）。
 * 这样局域网、tunnel（exp.direct）等任何调试模式下，
 * 手机都可以通过当前的 Metro 主机地址访问接口，无需单独暴露 8090 端口。
 */
config.server.enhanceMiddleware = (metroMiddleware) => (req, res, next) => {
  const url = req.url || '';
  if (!/^\/(api|uploads)(\/|$|\?)/.test(url)) {
    return metroMiddleware(req, res, next);
  }

  const proxy = http.request(
    {
      host: '127.0.0.1',
      port: 8090,
      path: url,
      method: req.method,
      headers: { ...req.headers, host: '127.0.0.1:8090' },
    },
    (upstream) => {
      res.writeHead(upstream.statusCode || 502, upstream.headers);
      upstream.pipe(res);
    },
  );

  proxy.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(
      JSON.stringify({
        success: false,
        code: 502,
        message: 'PHP API 未启动，请先运行 scripts/start-api.ps1',
        data: null,
      }),
    );
  });

  req.pipe(proxy);
};

module.exports = config;
