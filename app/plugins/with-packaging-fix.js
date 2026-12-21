const { withAppBuildGradle } = require('expo/config-plugins');

// jsch 与 jspecify 的 jar 里都带 META-INF/versions/9/OSGI-INF/MANIFEST.MF，
// release 打包合并 Java 资源时会报重复文件。这个文件只是 OSGi 元数据，直接排除。
module.exports = function withPackagingFix(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('with-packaging-fix: 需要 Groovy 版 app/build.gradle');
    }
    let src = cfg.modResults.contents;
    if (!src.includes('echoxPackagingFix')) {
      const idx = src.indexOf('android {');
      if (idx === -1) {
        throw new Error('with-packaging-fix: 没找到 android 配置块');
      }
      const inject =
        'android {\n' +
        '    // echoxPackagingFix: 排除 jsch / jspecify 冲突的 OSGI 清单\n' +
        '    packaging {\n' +
        '        resources {\n' +
        '            excludes += "META-INF/versions/9/OSGI-INF/MANIFEST.MF"\n' +
        '        }\n' +
        '    }\n';
      src = src.slice(0, idx) + inject + src.slice(idx + 'android {'.length);
      cfg.modResults.contents = src;
    }
    return cfg;
  });
};
