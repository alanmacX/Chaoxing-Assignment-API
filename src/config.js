import { homedir } from 'node:os';
import { resolve } from 'node:path';

function intFromEnv(value, fallback) {
  if (value == null || value === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(env = process.env) {
  return {
    host: env.HOST || '127.0.0.1',
    port: intFromEnv(env.PORT, 8787),
    dataDir: resolve(env.DATA_DIR || './data'),
    apiToken: env.API_TOKEN || '',
    corsOrigin: env.CORS_ORIGIN || '',
    requestConcurrency: intFromEnv(env.REQUEST_CONCURRENCY, 6),
    userAgent: {
      mobile:
        env.CHAOXING_MOBILE_UA ||
        'Mozilla/5.0 (Linux; Android 12; MI10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Mobile Safari/537.36 com.chaoxing.mobile/ChaoXingStudy_3_6.7.2_android_phone_10831_263',
      desktop:
        env.CHAOXING_DESKTOP_UA ||
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
    defaultCookieDir: resolve(homedir(), '.chaoxing-assignment-api'),
  };
}
