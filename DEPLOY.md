# ARTIST 上线步骤（0 元 · 免实名 · 免备案）

需要准备：一个 GitHub 账号（已有）、一个能收邮件的邮箱。不用银行卡、不用身份证。

整个网站 + 后台只跑 **一个免费服务**，网址就是平台送的 `xxx.onrender.com`，自带 HTTPS，钱包可以直接连。

---

## 第一步：把代码推到 GitHub

仓库已经建好并推送成功：`https://github.com/1198553627a-cpu/Artist`（目前是公开仓库，介意可在 Settings 里改为 Private）

在这台电脑上打开「命令提示符」（按 Win+R，输入 `cmd` 回车），复制粘贴这一行回车：

```
cd /d D:\ARTIST-deploy && git push -u origin main
```

- 第一次会弹出 GitHub 登录窗口：用 `1198553627a-cpu` 这个账号登录，点一下授权就行（只用登这一次）。
- 推成功后，刷新 GitHub 仓库页面能看到 `backend`、`frontend` 等文件夹就对了。
- 如果提示要填用户名密码：用户名填 GitHub 账号，密码处点「用浏览器登录」。

## 第二步：建免费数据库（Neon）

1. 浏览器打开 `https://neon.tech`，点右上角 **Sign up**，用 GitHub 账号登录（免费，不用绑卡）。
2. 点 **Create project**，名字随便起；Region 选 **Oregon (US West)**（本项目已建好俄勒冈数据库，直接用）。
3. 建好后页面上会显示一条 **Connection string**（连接串），以 `postgresql://` 开头、以 `?sslmode=require` 结尾。点复制，先粘到记事本里存着 —— 下面要用，叫它「数据库连接串」。

## 第三步：在 Render 建免费服务器（网站 + 后台一起）

1. 浏览器打开 `https://render.com`，点 **Get Started**，选 **Sign in with GitHub**（用 GitHub 登录，免费档不用绑卡）。
2. 进去后点 **New +** → **Web Service**。
3. 在列表里找到 `artist` 仓库，点 **Connect**。
4. 照着下面一项一项填 / 粘：

| 项目 | 填什么 |
|---|---|
| Name | 随便起个英文名，比如 `artist-site`。这个会变成网址 `https://artist-site.onrender.com` |
| Region | 选 **Oregon (US West)**，和数据库 Neon 在同一个地区；别选新加坡，否则服务器和数据库跨洋变慢 |
| Branch | `main` |
| Root Directory | 留空不填 |
| Runtime | Node |
| Instance Type | 选 **Free** |
| Build Command | 见下方第一段 |
| Start Command | 见下方第二段 |

**Build Command**（整段复制）：

```
cd backend && npm install --omit=optional && npm run build && cd ../frontend && npm install && npm run build && rm -rf ../backend/public && cp -r dist ../backend/public
```

**Start Command**（整段复制）：

```
node backend/scripts/ensure-schema.js && node --env-file=backend/.env.render backend/dist/main.js
```

5. 页面往下拉到 **Environment Variables**（环境变量），点 **Add Environment Variable**，加两条：

| Key | Value |
|---|---|
| `DATABASE_URL` | 粘贴第二步存的那条「数据库连接串」 |
| `JWT_SECRET` | 点输入框旁边的 **Generate** 按钮随机生成一个就行，不用自己编 |

6. 点最下面的 **Create Web Service**，等 3～5 分钟，顶部变成绿色 **Live** 就好了。
7. 打开 `https://你的服务名.onrender.com`，能看到 ARTIST 页面就成功了。

## 用的时候要知道的

- **免费档 15 分钟没人访问会睡着**，第一个人打开要等 30 秒～1 分钟，之后就快了。人少完全没问题。
- 收款地址、打款地址、BSC 主网链都写在代码里的 `.env.render` 里了，不用在后台填。
- 提现打款还是你自己用打款钱包转 USDT、再把交易哈希填回后台核验，跟以前一样。
- 数据库在 Neon，不跟着服务器休眠，数据一直存着。
- 现在网址是平台送的三级域名（`xxx.onrender.com`）：**0 元、免实名、免备案**。等以后有用户想换正式域名，再花 12 元买个 `.top` 就行。

## 可选：让签名提示显示自己的网址

登录时钱包里会显示一行 "xxx wants you to sign in..."。默认显示 `localhost`，不影响使用。
想让它显示正确域名：Render 后台 → 服务 → Environment → 加一条：

```
AUTH_DOMAIN = 你的服务名.onrender.com
```

## 以后改代码怎么更新

改完代码推到 GitHub（`git push`），Render 会自动重新部署，不用手动操作。
