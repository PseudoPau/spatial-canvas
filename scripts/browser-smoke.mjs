// Optional test dependency: npm install --prefix .tools/browser-check playwright
import { chromium } from '../.tools/browser-check/node_modules/playwright/index.mjs';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browserName=process.argv[2]??'edge'; const exe=process.env.BROWSER_EXECUTABLE ?? (browserName==='chrome'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe');
const profile=resolve(`.tools/browser-check/profiles/${browserName}-${Date.now()}`);
const results=[];let ctx,canvas;
const server=createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(`<!doctype html><meta charset="utf-8"><title>${({'/research':'研究浏览器工作流','/history':'浏览器历史能保存什么','/paths':'怎样继续上次的探索','/compare':'比较记录与整理工具','/paused':'暂停期间的私密页面','/excluded':'排除网站测试','/resumed':'继续研究工作流'})[req.url]??'示例资料'}</title><h1>浏览器工作流研究 · 演示资料</h1><a href="/history">查看浏览器历史资料</a><br><a href="/paths" target="_blank" rel="opener">打开探索路径分支</a><br><a href="/compare">比较工具</a><p>用于隔离测试的本地示例，不包含真实浏览数据。</p>`)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port,base=`http://127.0.0.1:${port}`;
async function launch(){
 ctx=await chromium.launchPersistentContext(profile,{executablePath:exe,headless:true,viewport:{width:1280,height:800},deviceScaleFactor:1,args:browserName==='chrome'?['--enable-unsafe-extension-debugging','--restore-last-session']:['--restore-last-session',`--disable-extensions-except=${resolve('dist')}`,`--load-extension=${resolve('dist')}`],ignoreDefaultArgs:['--disable-extensions']});
 if(browserName==='chrome'){const session=await ctx.browser().newBrowserCDPSession();await session.send('Extensions.loadUnpacked',{path:resolve('dist')});await session.detach();}
 const worker=ctx.serviceWorkers()[0]??await ctx.waitForEvent('serviceworker',{timeout:15000});
 const origin=worker.url().split('/background.js')[0];canvas=await ctx.newPage();await canvas.goto(origin+'/index.html');
 await canvas.getByRole('heading',{name:'我的探索',exact:true}).waitFor();return worker;
}
async function request(value){const result=await canvas.evaluate(req=>chrome.runtime.sendMessage(req),value);if(!result.ok)throw new Error(result.error);return result;}
async function workspace(){return(await request({type:'workspace:get'})).workspace;}
async function until(fn,label){for(let i=0;i<80;i++){if(await fn())return;await new Promise(r=>setTimeout(r,75));}throw new Error('timeout: '+label);}
async function record(label,fn){await fn();results.push({name:label,status:'pass'});console.log('PASS',label);}
async function typed(page,path){const cdp=await ctx.newCDPSession(page);await cdp.send('Page.navigate',{url:path,transitionType:'typed'});await page.waitForLoadState('load');await cdp.detach();}
try{
 await launch();
 results.push({name:'Browser version',status:await ctx.browser().version()});
 const research=await ctx.newPage();await typed(research,base+'/research'); const untouched=await ctx.newPage();await typed(untouched,base+'/untouched');
 await record('Fresh install: no page capture before consent',async()=>{await new Promise(r=>setTimeout(r,400));const w=await workspace();assert.equal(w.recording.consent,'pending');assert.equal(Object.keys(w.pages).length,0);});
 await canvas.getByRole('button',{name:'暂不记录',exact:true}).click();
 await record('Decline: browsing stays unrecorded',async()=>{await typed(research,base+'/history');await new Promise(r=>setTimeout(r,350));const w=await workspace();assert.equal(w.recording.consent,'declined');assert.equal(Object.keys(w.pages).length,0);});
 await canvas.getByRole('button',{name:/已暂停|未开启|未记录|开启记录|开始记录/}).first().click();
 await canvas.getByRole('button',{name:'开始记录',exact:true}).click();
 await until(async()=> (await workspace()).recording.consent==='granted','grant');
 await record('Grant: existing pre-consent pages are not backfilled',async()=>{assert.equal(Object.keys((await workspace()).pages).length,0);});
 await typed(research,base+'/research');
 await until(async()=>Object.values((await workspace()).pages).some(p=>p.url===base+'/research'),'typed capture');
 const root=Object.values((await workspace()).pages).find(p=>p.url===base+'/research');
 await record('Typed navigation begins a new exploration',async()=>{assert(root.drillId);assert.equal(root.openerNodeId,undefined);});
 await research.bringToFront();const [branch]=await Promise.all([ctx.waitForEvent('page'),research.getByRole('link',{name:'打开探索路径分支'}).click()]);await branch.waitForLoadState();
 await research.bringToFront();await research.getByRole('link',{name:'查看浏览器历史资料'}).click();
 await until(async()=>Object.keys((await workspace()).pages).length===3,'3 steps');
 await record('Same-tab navigation and new-tab branch preserve source',async()=>{const w=await workspace();const history=Object.values(w.pages).find(p=>p.url===base+'/history'),paths=Object.values(w.pages).find(p=>p.url===base+'/paths');assert.equal(history.openerNodeId,root.id);assert.equal(paths.openerNodeId,root.id);assert.equal(paths.drillId,root.drillId);});
 const pathId=Object.values((await workspace()).pages).find(p=>p.url===base+'/paths').id;
 await branch.close();
 await until(async()=> (await workspace()).pages[pathId].status==='closed','close');
 await record('Closing parks record and keeps path',async()=>{const w=await workspace();assert.equal(Object.keys(w.pages).length,3);assert.equal(w.pages[pathId].openerNodeId,root.id);});
 const reopened=await request({type:'page:reopen',id:pathId});
 await until(async()=> (await workspace()).pages[pathId].status==='open','reopen');
 await record('Reopening binds original record without duplication',async()=>{assert.equal(Object.keys((await workspace()).pages).length,3);});
 await request({type:'recording:update',patch:{paused:true}});await typed(research,base+'/paused');
 await record('Pause prevents capture',async()=>{await new Promise(r=>setTimeout(r,300));assert(!Object.values((await workspace()).pages).some(p=>p.url.endsWith('/paused')));});
 await request({type:'recording:update',patch:{paused:false,excludedDomains:['localhost']}});await typed(research,`http://localhost:${port}/excluded`);
 await record('Excluded domain prevents capture',async()=>{await new Promise(r=>setTimeout(r,300));assert(!Object.values((await workspace()).pages).some(p=>p.url.includes('localhost')));});
 await typed(research,base+'/resumed');await until(async()=>Object.values((await workspace()).pages).some(p=>p.url.endsWith('/resumed')),'resume');
 await record('Resume does not invent a source across interruption',async()=>{assert.equal(Object.values((await workspace()).pages).find(p=>p.url.endsWith('/resumed')).openerNodeId,undefined);});
 await request({type:'entity:update',kind:'page',id:root.id,patch:{note:'这是演示笔记：保留作为研究起点。',tags:['演示']}});
 const before=await workspace(); const options={scope:'workspace',target:'all',status:'closed',preserveResearch:true,preserveStarred:true,closeTabs:false};
 const cleaned=await request({type:'workspace:cleanup',options});
 await record('Cleanup removes closed temporary steps and protects notes',async()=>{assert(cleaned.removedCount>0);const w=await workspace();assert(w.pages[root.id]);assert(Object.keys(w.pages).length<Object.keys(before.pages).length);});
 await request({type:'workspace:undo'});
 await record('Undo restores deleted records and sources',async()=>{const w=await workspace();assert.equal(Object.keys(w.pages).length,Object.keys(before.pages).length);assert.equal(w.pages[pathId].openerNodeId,root.id);});
 const [download]=await Promise.all([canvas.waitForEvent('download'),canvas.getByRole('button',{name:'导出备份',exact:true}).click()]);const file=resolve('.tools/browser-check/export.json');await download.saveAs(file);const backup=JSON.parse(await readFile(file,'utf8'));
 await record('UI JSON export contains notes and path',async()=>{assert.equal(backup.pages[root.id].note,'这是演示笔记：保留作为研究起点。');});
 const beforeImport=Object.keys((await workspace()).pages).length;await canvas.locator('input[type=file]').setInputFiles(file);await canvas.getByRole('status').filter({hasText:'备份已合并到画布'}).waitFor();
 await record('UI JSON import merges without duplicates',async()=>{await new Promise(r=>setTimeout(r,350));assert.equal(Object.keys((await workspace()).pages).length,beforeImport);});
 await request({type:'drill:update',id:root.drillId,question:'[演示] 怎样在查资料时保留来路？',summary:'比较浏览器历史与探索路径，确认关闭页面后如何继续。'});
 await request({type:'drill:topic',id:root.drillId,title:'浏览器工作流'});
 const counts=Object.keys((await workspace()).pages).length;await ctx.close();ctx=undefined;await launch();
 await record('Full browser restart preserves records and notes',async()=>{await until(async()=>Object.keys((await workspace()).pages).length===counts,'restart');assert.equal((await workspace()).pages[root.id].note,'这是演示笔记：保留作为研究起点。');assert.equal((await workspace()).recording.consent,'granted');assert(!Object.values((await workspace()).pages).some(p=>p.url.endsWith('/untouched')));});
 // Reopen two sample steps for production screenshot; all content is local demonstration data.
 await request({type:'page:reopen',id:pathId});await request({type:'page:reopen',id:root.id});
 await mkdir('store-assets/screenshots',{recursive:true});
 await canvas.reload();await canvas.getByRole('heading',{name:'继续你的探索',exact:true}).waitFor();await new Promise(r=>setTimeout(r,400));
 await canvas.screenshot({path:`store-assets/screenshots/${browserName}-home-1280x800.png`});
 await canvas.locator('.exploration-card').filter({hasText:'[演示] 怎样在查资料时保留来路？'}).click();await canvas.locator('.react-flow').waitFor();await new Promise(r=>setTimeout(r,700));
 await canvas.screenshot({path:`store-assets/screenshots/${browserName}-path-1280x800.png`});
 results.push({name:'Screenshots',status:'production extension UI, 1280x800, isolated local demonstration data'});
}catch(e){try{await writeFile(`.tools/browser-check/failure-${browserName}.json`,JSON.stringify(await workspace(),null,2));}catch{}results.push({name:'FAIL',status:String(e.stack??e)});console.error(e);process.exitCode=1;}finally{await ctx?.close();server.close();await writeFile(`.tools/browser-check/results-${browserName}.json`,JSON.stringify({date:new Date().toISOString(),browser:browserName,profile,results},null,2));}
