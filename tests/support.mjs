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
  const live=process.env.SITE_URL;
  // Test the single-threaded path used by static hosting without changing
  // the protections in the distributed local server.
  const plain=`import serve
class Static(serve.Handler):
    def send_header(self, name, value):
        if name not in ('Cross-Origin-Opener-Policy','Cross-Origin-Embedder-Policy'):
            super().send_header(name,value)
serve.Handler=Static
serve.main()`;
  const args = process.env.WEB_RUNTIME==='1' ? ['-B','-c',plain] : ['-B','serve.py'];
  let server;
  async function start() {
    if (live) {
      const origin=new URL(live);
      if (origin.href!=='https://jayantkjais.github.io/frameassay/') throw Error('Use the published Page URL.');
      return origin.href;
    }
    const local=server=spawn(process.env.PY || 'python3',args,{cwd:process.env.PORTABLE_APP || new URL('../',import.meta.url),stdio:['ignore','pipe','inherit']});
    const reader=createInterface({input:local.stdout});
    return Promise.race([
      once(reader,'line').then(([url])=>url),
      once(local,'exit').then(()=>{ throw Error('Local server stopped.'); })
    ]);
  }
  try {
    const url=await start();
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
    if (server?.exitCode === null) server.kill();
    await rm(temp,{recursive:true,force:true});
  }
}
