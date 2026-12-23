#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Auth, parseClient } from './auth.js';
import { Moodlist } from './moodlist.js';
import { buildServer } from './server.js';
import { Store } from './store.js';
import { YouTube } from './youtube.js';

const HELP = `Usage: moodlist-mcp <command>

  setup <file>       Save the OAuth client file downloaded from Google Cloud
  login [--no-open]  Sign in to Google (opens your browser)
  logout             Revoke access and delete the sign-in and stored YouTube data
  status             Show sign-in state and today's estimated quota use
  serve              Run the MCP server (Claude starts this for you)`;

function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

const NOTICE = `Moodlist uses YouTube API Services. By signing in you agree to:
  YouTube Terms of Service  https://www.youtube.com/t/terms
  Moodlist privacy policy   PRIVACY.md in this project
  Google Privacy Policy     https://policies.google.com/privacy
`;

const store = new Store();
const auth = new Auth(store);
const youtube = new YouTube({ auth, store });
const moodlist = new Moodlist(youtube, store);
const [command, ...args] = process.argv.slice(2);

try {
  store.purgeCache();
  if (command === 'setup' && args[0]) {
    const json = JSON.parse(fs.readFileSync(args[0], 'utf8'));
    parseClient(json);
    store.write('client_secret.json', json);
    console.log(`Saved to ${store.dir}. You can delete the downloaded file. Next: moodlist-mcp login`);
  } else if (command === 'login') {
    console.log(NOTICE);
    await auth.login((url) => {
      console.log(`Sign in to Google at:\n${url}\n`);
      if (!args.includes('--no-open')) openBrowser(url);
    });
    console.log('Signed in.');
  } else if (command === 'logout') {
    const revoked = await auth.logout();
    console.log('Deleted the sign-in and stored YouTube data from this computer. Your playlists on YouTube are not affected.');
    if (!revoked) {
      console.log('Google could not be reached to revoke access. Do it at https://security.google.com/settings/security/permissions');
      process.exitCode = 1;
    }
  } else if (command === 'status') {
    console.log(`${auth.status()}\n${moodlist.usage()}`);
  } else if (command === 'serve') {
    await buildServer({ moodlist, auth, youtube }).connect(new StdioServerTransport());
  } else {
    console.log(HELP);
    if (command && command !== 'help' && command !== '--help') process.exitCode = 1;
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
