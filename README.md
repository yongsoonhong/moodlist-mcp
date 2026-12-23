# moodlist-mcp

**English** | [简体中文](README.zh-CN.md)

Tell Claude a mood or a situation, and get a playlist you can open in YouTube Music.

> "Make me a playlist for focused coding, 20 songs, no vocals."
> "Something to get hyped for gaming. No dubstep."
> "Take out the third song and add two more like the first."

Claude chooses the songs. This small MCP server finds them with the official YouTube Data API, prefers official audio over covers, live versions and re-uploads, and builds the playlist in your own account. Playlists are private unless you ask otherwise. No separate AI key is needed.

## Tools

| Tool | What it does |
|---|---|
| `create_playlist` | Find songs and put them in a new playlist |
| `add_songs` | Add songs to a playlist, skipping ones already in it |
| `remove_songs` | Remove songs from a playlist |
| `show_playlist` | List the songs in a playlist |
| `list_playlists` | List your playlists |
| `status` | Show sign-in state and today's estimated quota use |

## Set up

You need [Node.js](https://nodejs.org) 20 or later, and a Google account that has a YouTube channel (YouTube does not allow playlists without one).

**1. Get the code**

```sh
git clone https://github.com/yongsoonhong/moodlist-mcp.git
cd moodlist-mcp
npm install
```

**2. Create your own Google credential** (free)

1. [Create a Google Cloud project](https://console.cloud.google.com/projectcreate).
2. [Enable YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com).
3. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), set up the app with the **External** audience.
4. Under **Audience**, add the Google account you listen with as a test user.
5. Under **Clients**, create a client of type **Desktop app** and download its JSON file. Google shows the secret only once.

**3. Sign in**

```sh
node src/cli.js setup path/to/client_secret.json
node src/cli.js login
```

Google warns that the app is unverified. That is expected: it is the app you just made. While the app's status is "Testing", Google ends the sign-in after 7 days, and you run `login` again.

**4. Connect Claude Code**, using the full path:

```sh
claude mcp add --scope user moodlist -- node /full/path/to/moodlist-mcp/src/cli.js serve
```

For other MCP clients, run the same `node … serve` command over stdio.

## Limits

- By default, Google allows 100 searches and 10,000 units a day. Each new song takes 1 search and about 51 units, so expect about five 20-song playlists a day. Matches are remembered for 30 days and cost no search.
- Matching is not perfect. Uncertain picks are marked, and songs without a good match are reported instead of guessed.
- Set `MOODLIST_REGION` (for example `US`) to search for videos playable in that country.

## Privacy and terms

The tool runs on your computer and uses YouTube API Services. By using it you agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms) and this project's [privacy policy](PRIVACY.md). See also the [Google Privacy Policy](https://policies.google.com/privacy).

To revoke access and delete the sign-in and stored YouTube data, run `node src/cli.js logout`. Credentials stay in `.moodlist` in your user folder; never share that folder, or put your credential in a public project. Use one Google Cloud project; making more to get extra quota breaks YouTube's rules.

Works with YouTube, but is not affiliated with or endorsed by YouTube, Google or Anthropic. [MIT license](LICENSE).
