# Wayline Admin

Wayline 内部运营后台，基于 React、shadcn-admin 的应用结构和 cybercore-css 视觉系统。

## Local development

安装依赖并启动 Vite 开发服务器：

```bash
pnpm install
pnpm dev
```

顶部环境开关可以在开发与生产 Gateway 间切换，两套环境的登录凭证相互隔离。开发模式默认直连
`https://back-wayline-gateway-dev.wayline-cc4.workers.dev`，生产环境使用
`https://back-wayline-gateway-prod.wayline-cc4.workers.dev`；正式构建中的生产环境默认改用同源
`/api-gateway`。可通过 `VITE_API_DEVELOPMENT_BASE_URL` 和 `VITE_API_PRODUCTION_BASE_URL` 分别覆盖。
开发和生产环境的相对 OSS 对象路径默认从 Supabase 的 `wayline` 公开 bucket 读取，可通过
`VITE_OSS_DEVELOPMENT_BASE_URL` 和 `VITE_OSS_PRODUCTION_BASE_URL` 分别覆盖。
如需连接本地 Gateway，可参考 `.env.example` 使用 `/gateway` 代理。

## Quality checks

```bash
pnpm check
```

系统设计和当前实现范围见 [docs/SDD.md](docs/SDD.md)。
