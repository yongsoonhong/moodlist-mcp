# Privacy policy

Moodlist (`moodlist-mcp`) is an open-source tool that runs on your own computer. Its author runs no server for it and receives none of your data.

**What it accesses.** With your permission, it uses YouTube API Services to search for music videos, and to read, create and change playlists in your YouTube account. Google's permission screen covers your whole YouTube account because there is no playlist-only permission; the tool only makes the calls listed here.

**What it stores.** In the `.moodlist` folder in your user folder, on your computer only:

- your Google OAuth client file and sign-in tokens
- search matches (video ID, title, channel, length), deleted after 30 days, the next time the tool runs
- a count of today's API calls

**Who receives data.** Search words and playlist changes go to YouTube. The tool returns song and playlist details to the AI app that you connect it to, such as Claude, which handles them under its own privacy policy. Nothing is sold, used for ads, or sent anywhere else.

**How to remove it.** Run `node src/cli.js logout`. It revokes the tool's access and deletes the sign-in and stored YouTube data at once. Delete the `.moodlist` folder to remove the rest. You can also revoke access at <https://security.google.com/settings/security/permissions>. None of this deletes data held by YouTube: playlists stay in your account until you delete them there. The tool uses no cookies and shows no ads.

By using this tool you also agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms). Google's data handling is described in the [Google Privacy Policy](https://policies.google.com/privacy).

Questions: open an issue in this repository.

---

## 隐私政策

Moodlist（`moodlist-mcp`）是在你自己电脑上运行的开源工具。作者没有为它架设服务器，也不会收到你的任何数据。

**访问什么：**经你授权后，通过 YouTube API 服务搜索音乐视频，以及读取、新建和修改你 YouTube 账号里的歌单。Google 没有"只管理歌单"的权限，所以授权页显示的是整个 YouTube 账号；工具只做这里列出的操作。

**保存什么：**只存在你电脑用户文件夹的 `.moodlist` 里，包括 Google OAuth 凭证和登录令牌、搜歌结果（视频 ID、标题、频道、时长，满 30 天后，在下次运行工具时删除），以及当天的接口调用次数。

**谁会收到数据：**搜索词和歌单改动会发给 YouTube；歌曲和歌单信息会返回给你连接的 AI 应用（例如 Claude），由它按自己的隐私政策处理。数据不会出售、不用于广告，也不会发到其他地方。

**怎样删除：**运行 `node src/cli.js logout`，会立即撤销授权，并删除登录信息和保存的 YouTube 数据；再删除 `.moodlist` 文件夹即可清除其余内容。也可以在 <https://security.google.com/settings/security/permissions> 撤销授权。这些都不会删除 YouTube 那边的数据，已建的歌单要到 YouTube 里自己删除。本工具不使用 cookie，也没有广告。

使用本工具也表示你同意 [YouTube 服务条款](https://www.youtube.com/t/terms)。Google 如何处理数据见 [Google 隐私政策](https://policies.google.com/privacy)。

有问题请在本仓库提 issue。
