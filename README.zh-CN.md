# moodlist-mcp

[English](README.md) | **简体中文**

跟 Claude 说一个心情或场景，它就帮你配好一张歌单，在 YouTube Music 里打开就能听。

> "写代码要专注的，20 首，不要人声。"
> "打游戏要燃的，不要 dubstep。"
> "去掉第 3 首，再加两首像第 1 首那样的。"

Claude 负责选歌；这个小型 MCP server 用 YouTube 官方接口搜歌，优先选官方音源，尽量避开翻唱、现场版和转传，再把歌单建在你自己的账号里。歌单默认私密。不需要另外的 AI key。

## 工具

| 工具 | 作用 |
|---|---|
| `create_playlist` | 搜歌并建一张新歌单 |
| `add_songs` | 往歌单里加歌，已有的会跳过 |
| `remove_songs` | 从歌单里删歌 |
| `show_playlist` | 列出歌单里的歌 |
| `list_playlists` | 列出你的歌单 |
| `status` | 查看登录状态和当天的额度用量（估算） |

## 安装

需要 [Node.js](https://nodejs.org) 20 或以上，以及一个有 YouTube 频道的 Google 账号（没有频道的账号不能建歌单）。

**1. 下载代码**

```sh
git clone https://github.com/yongsoonhong/moodlist-mcp.git
cd moodlist-mcp
npm install
```

**2. 创建你自己的 Google 凭证**（免费）

1. [新建 Google Cloud 项目](https://console.cloud.google.com/projectcreate)。
2. [开启 YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)。
3. 在 [Google Auth Platform](https://console.cloud.google.com/auth/overview) 里设置应用，受众选 **External**。
4. 在 **Audience** 里，把你听歌用的 Google 账号加为测试用户。
5. 在 **Clients** 里创建 **Desktop app** 类型的凭证，并下载 JSON 文件。密钥只显示这一次。

**3. 登录**

```sh
node src/cli.js setup 下载的文件路径.json
node src/cli.js login
```

Google 会提示应用未经验证，这是正常的，因为它就是你刚建的应用。应用处于"Testing"状态时，登录 7 天后失效，重新运行 `login` 即可。

**4. 连接 Claude Code**，用完整路径：

```sh
claude mcp add --scope user moodlist -- node 完整路径/moodlist-mcp/src/cli.js serve
```

其他 MCP 客户端用同样的 `node … serve` 命令，通过 stdio 连接。

## 限制

- Google 默认每天给 100 次搜索和 10,000 点额度。每首新歌用 1 次搜索和约 51 点，所以 20 首的歌单一天大约能建 5 张。搜过的歌会记住 30 天，不再消耗搜索次数。
- 选歌不一定每次都准。没把握的会标出来，找不到合适的会直接告诉你，不会乱猜。
- 设置环境变量 `MOODLIST_REGION`（例如 `US`），可以只搜在该国家能播放的视频。

## 隐私和条款

工具在你的电脑上运行，使用 YouTube API 服务。使用本工具即表示同意 [YouTube 服务条款](https://www.youtube.com/t/terms)和本项目的[隐私政策](PRIVACY.md)，另见 [Google 隐私政策](https://policies.google.com/privacy)。

要撤销授权并删除登录信息和保存的 YouTube 数据，运行 `node src/cli.js logout`。凭证存在用户文件夹的 `.moodlist` 里，不要分享这个文件夹，也不要把凭证放进公开项目。只用一个 Google Cloud 项目；为了多拿额度而建多个项目，违反 YouTube 的规定。

本项目可配合 YouTube 使用，但与 YouTube、Google、Anthropic 没有关联，也未获其认可。[MIT 许可证](LICENSE)。
