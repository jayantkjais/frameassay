import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

export async function browserTest(task) {
  const temp = await mkdtemp(join(tmpdir(), 'frameassay-'));
  let browser;
  const server = spawn(process.env.PY || 'python3', ['-B','serve.py'], {cwd:process.env.PORTABLE_APP || new URL('../',import.meta.url),stdio:['ignore','pipe','inherit']});
  try {
    const reader = createInterface({input:server.stdout});
    const url = await Promise.race([
      once(reader, 'line').then(([url]) => url),
      once(server, 'exit').then(() => { throw Error('Local server stopped.'); })
    ]);
    browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN, channel: process.env.CHROME_BIN ? undefined : 'chrome',
      headless:true, artifactsDir:temp, downloadsPath:temp,
      args:['--disable-background-networking','--disable-sync','--disable-component-update',
        '--disable-crash-reporter','--disable-breakpad','--no-first-run',
        '--disk-cache-dir='+temp+'/cache','--crash-dumps-dir='+temp+'/crashes']
    });
    return await task({url,browser,temp});
  } finally {
    await browser?.close();
    if (server.exitCode === null) server.kill();
    await rm(temp,{recursive:true,force:true});
  }
}
