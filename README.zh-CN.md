<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/banner-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/banner-light.svg" />
    <img src="./assets/banner-dark.svg" alt="Web Architecture Playbook — 让 AI 编程助手不再写出“一上线就崩”的玩具代码" width="100%"/>
  </picture>
</p>

<p align="center">
  <strong>让 Claude Code、Cursor、Windsurf 与 Antigravity 告别“一上线就崩”的玩具代码。</strong><br/>
  开箱即用的 2026 生产级 Web 架构 Agent Skill + 4 个零依赖 Node.js CLI：3 秒完成 26 项 OWASP 审计、<code>--ai-prompt</code> 一键生成 AI 修复指令、交互式容量计算与 PR 自动门禁。
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/web-architecture-playbook"><img src="https://img.shields.io/npm/v/web-architecture-playbook?color=38bdf8&amp;label=npm" alt="npm version"/></a>
  <a href="https://www.npmjs.com/package/web-architecture-playbook"><img src="https://img.shields.io/npm/dw/web-architecture-playbook?color=3FB950&amp;label=downloads" alt="npm weekly downloads"/></a>
  <a href="https://github.com/marketplace/actions/web-architecture-playbook-audit"><img src="https://img.shields.io/badge/Marketplace-GitHub%20Action-58A6FF.svg" alt="GitHub Actions Marketplace"/></a>
  <a href="https://github.com/jimalik0113-coder/web-architecture-playbook/actions/workflows/ci.yml"><img src="https://github.com/jimalik0113-coder/web-architecture-playbook/actions/workflows/ci.yml/badge.svg" alt="CI"/></a>
  <a href="https://jimalik0113-coder.github.io/web-architecture-playbook/"><img src="https://img.shields.io/badge/在线计算器-GitHub%20Pages-3FB950.svg" alt="在线交互计算器"/></a>
  <img src="https://img.shields.io/badge/dependencies-zero-a78bfa.svg" alt="零依赖"/>
  <img src="https://img.shields.io/badge/audit%20rules-26-f59e0b.svg" alt="26 条审计规则"/>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-yellow.svg" alt="MIT License"/></a>
</p>

<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="https://www.npmjs.com/package/web-architecture-playbook">npm 包主页</a> · <a href="https://github.com/marketplace/actions/web-architecture-playbook-audit">GitHub Action</a> · <a href="https://jimalik0113-coder.github.io/web-architecture-playbook/">在线互动计算器</a> · <a href="./SKILL.md">Agent 入口 (SKILL.md)</a> · <a href="./CONTRIBUTING.md">参与贡献</a>
</p>

---

### 3 秒免费体检你的项目 & 一键生成 AI 修复指令（无需安装）

```bash
# 1. 扫描你的项目（或本地复现 ./examples/vulnerable-starter）
npx web-architecture-playbook audit .

# 2. 直接输出按优先级排好的 AI 修复提示词，复制喂给 Claude Code / Cursor 闭环修到 Grade A+
npx web-architecture-playbook audit . --ai-prompt
```

*(手机浏览？直接打开 **[在线互动架构计算器与 26 条规则浏览器](https://jimalik0113-coder.github.io/web-architecture-playbook/)** 零命令行 5 秒体验！)*

<p align="center">
  <img src="./assets/demo.gif" alt="终端实测演示：毫秒级扫描 26 项生产与 OWASP 隐患、计算 130 倍均值陷阱与连接池、通过 Grade A+ 与 Git 规范守卫" width="920"/>
</p>

---

## 装前 vs 装后：为什么普通 Prompt 解决不了生产稳定性？

大多数 AI 编程助手要么把 500 DAU 的小站**过度设计成 K8s + 微服务 + Kafka**，要么悄悄埋下**一上线就出 P0 事故的暗坑**。直接往系统提示词里塞 5 万字规则会撑爆上下文并拉低推理质量；本仓库采用 **渐进式披露（`SKILL.md` + 8 份按需加载手册）** + **4 个确定性可执行 CLI**，让规范从“口头建议”变成“自动化门禁”：

| 生产维度 | 普通 AI 默认输出（上线即踩坑） | 加载 Web Architecture Playbook 后 |
| :--- | :--- | :--- |
| **浏览器认证** | 把长期 JWT 存进 `localStorage`（一行 XSS 全偷光） | **IETF RFC 10017 BFF**（`HttpOnly; Secure; SameSite=Lax`）+ PKCE + CSRF + CSP |
| **数据库变更** | 直接 `ALTER TABLE DROP/RENAME` 锁表并打崩线上旧副本 | **三阶段 Expand-and-Contract** 零停机迁移 + `WHERE id < :cursor` 游标分页 |
| **高并发互斥锁** | 裸用 Redis `SET NX` + 裸 `DEL`（GC 停顿致超卖/一席双占） | **etcd Lease + 单调递增围栏令牌**（`WHERE last_token < ?`）+ 数据库唯一索引 |
| **2026 K8s 入口** | 仍生成已于 `2026-03-24` 退役的社区 `ingress-nginx` snippet | **Kubernetes Gateway API**（平台管 `Gateway` 证书，业务管 `HTTPRoute` 原生灰度） |
| **容量与连接池** | 按全天均值 QPS 估机器、单副本盲开 100 连接打爆数据库 | 自动预警 **130 倍均值陷阱**、输出 **PgBouncer 连接池公式**与 `5.71 MB` 布隆估算 |
| **Git 与发布** | 直接提交 `main`、部署 `:latest`、缺少优雅停机发版掉 `502` | 分支保护 + **Conventional Commits** + `gitleaks` + `GIT_SHA` 镜像 + **`SIGTERM` 排空** |

---

## 核心工程效果与可复现基准（2026 校订）

本 Skill 的每一条铁律均可在本地 3 秒复现验证——在 `<10 ms` 内将未受约束 AI 生成样本的隐患从 **`GRADE F`（4 HIGH, 6 MEDIUM）清零至 `GRADE A+`**，自动预警 **130 倍突发均值陷阱**，并锚定 **`28 ms` 端到端同步延迟预算**：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/architecture-benchmark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/architecture-benchmark-light.svg" />
    <img src="./assets/architecture-benchmark-dark.svg" alt="核心工程效果与基准：(a) 26 条自动审计 GRADE F 到 A+，(b) 195 万 DAU 130 倍均值陷阱，(c) 28ms 端到端同步延迟预算" width="100%"/>
  </picture>
</p>

**一行命令本地复现 `GRADE F (10) → GRADE A+ (0)` 样本对比**：

```bash
npx web-architecture-playbook audit ./examples/vulnerable-starter
npx web-architecture-playbook audit ./examples/production-ready --strict
```

---

## 一键安装（支持 Claude Code / Cursor / Antigravity / Windsurf / Codex）

```bash
# 方式 A：通过 npx 一键安装到对应 Agent Skill 目录（仅需 Node.js >= 18，零外部依赖）
npx web-architecture-playbook install claude       # ~/.claude/skills/
npx web-architecture-playbook install cursor       # .cursor/skills/
npx web-architecture-playbook install antigravity  # ~/.gemini/config/skills/
npx web-architecture-playbook install project      # .agents/skills/（团队 Git 共享）

# 方式 B：直接 Git 克隆
git clone https://github.com/jimalik0113-coder/web-architecture-playbook.git ~/.gemini/config/skills/web-architecture-playbook
```

---

## 4 个零依赖 CLI 工具速查

```bash
# 1. 26 项 OWASP 与生产审计 + --ai-prompt 自动生成 AI 修复指令
npx web-architecture-playbook audit . --strict
npx web-architecture-playbook audit . --ai-prompt

# 2. 开箱预设档位（startup | growth | scale）或零依赖交互问答向导
npx web-architecture-playbook advisor --preset growth
npx web-architecture-playbook advisor --interactive

# 3. 一键脚手架生产基线（.gitignore / .env.example / PR 核查模板 / CI+gitleaks / 固定版本非 root Dockerfile）
npx web-architecture-playbook scaffold ./my-app --stack node --dry-run

# 4. 提交与 PR 前置 Git 守卫（拦截 main 直推、校验 Conventional Commits、冲突标记、暂存区密钥/.env）
npx web-architecture-playbook git-check . --msg "feat(orders): add Idempotency-Key" --strict
```

---

## 10 行 GitHub Action 守卫每次 PR + Grade A+ 自传播徽章

将以下配置放入 `.github/workflows/wap-audit.yml`，自动对每个 PR 输出 Markdown 评级报告并在出现 `HIGH` 风险时拦停合入：

```yaml
name: Production Architecture Audit
on: [pull_request]
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: jimalik0113-coder/web-architecture-playbook@v3.2.0
        with:
          path: "."
          strict: "true"
```

通过 `--strict` 拿到 **Grade A+** 后，欢迎将以下徽章贴到你的项目 README：

```markdown
[![Web Architecture Grade A+](https://img.shields.io/badge/Web%20Arch%20Audit-Grade%20A%2B-3FB950.svg)](https://github.com/jimalik0113-coder/web-architecture-playbook)
```

---

## 知识库结构（按需加载）

- **[SKILL.md](./SKILL.md)**：Agent 主入口（5 步闭环、4 阶段选型矩阵、16 条生产铁律、任务路由表）
- **[00 · Git 协作、CI/CD、零停机迁移与 API 卫生](./references/00-git-cicd-and-engineering-workflow.md)**
- **[01 · 基础链路、PEWMA 负载均衡、缓存与布隆、Docker 8 类 Namespace](./references/01-foundations-and-scaling.md)**
- **[02 · 微服务、Protobuf 线编码、K8s/KEDA、熔断舱壁、Gateway API 与服务网格](./references/02-microservices-and-mesh.md)**
- **[03 · Kafka 削峰、TiDB HTAP、PostgreSQL RLS、Outbox + Saga 与围栏令牌锁](./references/03-async-data-and-consistency.md)**
- **[04 · RFC 10017 BFF、SPIFFE/SPIRE、OTel LGTM、CFS 限流、28ms 延迟预算与 FinOps](./references/04-security-observability-sre.md)**
- **[05 · 5 套生产高危故障应急 Runbook](./references/05-incident-runbooks.md)**
- **[06 · 25 份开箱即用生产配置与 SQL/Lua/CI 蓝图](./references/06-production-configs.md)**
- **[07 · HTTP/CDN 缓存、Core Web Vitals、OWASP 实战加固、连接池公式与测试金字塔](./references/07-frontend-perf-security-and-testing.md)**

---

## 欢迎拿自己的项目跑一遍并提 PR！

如果你在真实项目中踩过其他生产坑，欢迎提交 PR 补充第 27、28 条审计规则或新蓝图（见 [CONTRIBUTING.md](./CONTRIBUTING.md)）。本地运行 `npm test` 即可跑完 153 项全量自动化测试。

## 开源协议

[MIT](./LICENSE)
