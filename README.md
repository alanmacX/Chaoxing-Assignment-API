# Chaoxing Assignment API

这是一个从原 App 中提取出来的学习通作业列表服务。它不是绑定某个 App 或某种后端语言的 SDK，而是一个独立 REST API：Java、Python、Go、Node、Swift、PHP 后端都可以通过 HTTP 调用。

## 核心流程

1. 调 `POST /v1/sessions/qr` 创建学习通扫码会话，拿到二维码。
2. 用户用学习通 App 扫码并确认。
3. 后端轮询 `POST /v1/sessions/{sessionId}/qr/poll`，直到返回 `confirmed`。
4. 调 `GET /v1/sessions/{sessionId}/assignments` 获取作业列表。

服务端保存每个 `sessionId` 对应的学习通 cookie，调用方不需要理解超星的 cookie 和移动端请求头细节。

## 运行

```bash
npm test
npm start
```

默认监听 `http://127.0.0.1:8787`，会话数据默认存在 `./data`。

可用环境变量：

```bash
PORT=8787
HOST=127.0.0.1
DATA_DIR=./data
API_TOKEN=optional-secret
REQUEST_CONCURRENCY=6
CORS_ORIGIN=*
```

如果设置了 `API_TOKEN`，除 `/health` 外的请求都需要：

```text
Authorization: Bearer optional-secret
```

## API 示例

创建二维码会话：

```bash
curl -X POST http://127.0.0.1:8787/v1/sessions/qr
```

返回：

```json
{
  "ok": true,
  "data": {
    "sessionId": "7d61b0ff-9f6f-4a0f-aee8-33bcd70045a4",
    "uuid": "...",
    "qrPngBase64": "...",
    "qrImageDataUrl": "data:image/png;base64,..."
  }
}
```

轮询扫码状态：

```bash
curl -X POST http://127.0.0.1:8787/v1/sessions/7d61b0ff-9f6f-4a0f-aee8-33bcd70045a4/qr/poll
```

获取作业：

```bash
curl "http://127.0.0.1:8787/v1/sessions/7d61b0ff-9f6f-4a0f-aee8-33bcd70045a4/assignments"
```

包含已提交作业：

```bash
curl "http://127.0.0.1:8787/v1/sessions/7d61b0ff-9f6f-4a0f-aee8-33bcd70045a4/assignments?includeSubmitted=true"
```

返回原始解析结果，不做“未完成、有截止时间、未过期”过滤：

```bash
curl "http://127.0.0.1:8787/v1/sessions/7d61b0ff-9f6f-4a0f-aee8-33bcd70045a4/assignments?raw=true"
```

完整接口说明在 [docs/openapi.yaml](docs/openapi.yaml)。

## 从原项目提取出来的逻辑

- 课程接口：`mooc1-api.chaoxing.com/mycourse/backclazzdata`
- 作业接口：`mooc1-api.chaoxing.com/work/task-list`
- 作业接口必须使用移动端 User-Agent 和 `X-Requested-With: com.chaoxing.mobile`
- `task-list` 返回 HTML，需要解析 `<li onclick="goTask(this);"...>` 中的作业 ID、标题、状态和剩余时间
- “剩余 X 天 X 小时 X 分钟”会转换成近似绝对截止时间
- 默认作业列表只返回未完成、未过期且能解析出截止时间的作业
