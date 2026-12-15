const http=require('http'),fs=require('fs'),path=require('path');
const puppeteer=require('/home/hatch/workspace/demo-video/node_modules/puppeteer');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const results=[];function log(n,ok,x){results.push(ok);console.log((ok?'PASS':'FAIL')+' — '+n+(x?' :: '+x:''));}
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';
 fs.readFile(path.join(__dirname,'site',p),(e,d)=>{if(e){res.writeHead(404);res.end();return;}
 res.writeHead(200,{'Content-Type':MIME[path.extname(p)]||'application/octet-stream'});res.end(d);});});
(async()=>{await new Promise(r=>server.listen(0,r));const port=server.address().port;
 const browser=await puppeteer.launch({args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 const page=await browser.newPage();await page.setViewport({width:1280,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto('http://localhost:'+port+'/',{waitUntil:'networkidle0'});
 await page.waitForFunction(()=>window.__cutlab&&window.__cutlab.project.clips.length===3,{timeout:15000});
 log('sample project loads (3 clips)',true);
 log('total duration 9s',await page.evaluate(()=>Math.abs(window.__cutlab.total()-9)<.01));
 log('timeline clips rendered',await page.$$eval('#trackMain .tclip',n=>n.length)===3);
 log('text clips rendered',await page.$$eval('#trackText .tclip',n=>n.length)===3);
 log('audio clip rendered',await page.$$eval('#trackAudio .tclip',n=>n.length)===1);
 // pixel check: render t=1, canvas not black, has bright pixels (gradient+text)
 const px=await page.evaluate(()=>{window.__cutlab.setPlayhead(1);
  const c=document.getElementById('preview'),x=c.getContext('2d');
  const d=x.getImageData(0,0,c.width,c.height).data;let bright=0,sum=0;
  for(let i=0;i<d.length;i+=40){sum+=d[i]+d[i+1]+d[i+2];if(d[i]+d[i+1]+d[i+2]>420)bright++;}
  return{bright,avg:sum/(d.length/40)};});
 log('preview renders colour+text pixels',px.bright>20&&px.avg>60,JSON.stringify(px));
 // split at 1.5
 await page.evaluate(()=>window.__cutlab.setPlayhead(1.5));
 await page.click('#splitBtn');await sleep(300);
 log('split makes 4 clips',await page.evaluate(()=>window.__cutlab.project.clips.length)===4);
 // add text
 await page.click('#tabs button[data-tab="text"]');
 await page.$eval('#textInput',i=>i.value='Test caption');
 await page.click('#addTextBtn');await sleep(300);
 log('text overlay added',await page.evaluate(()=>window.__cutlab.project.texts.some(t=>t.text==='Test caption')));
 // aspect switch
 await page.select('#aspectSel','16:9');await sleep(200);
 const dims=await page.$eval('#preview',c=>[c.width,c.height]);
 log('aspect 16:9 canvas',dims[0]>dims[1],dims.join('x'));
 await page.select('#aspectSel','9:16');await sleep(200);
 // filter preset
 await page.click('#tabs button[data-tab="filter"]');
 await page.click('#presetGrid .preset[data-p="mono"]');await sleep(200);
 log('mono preset applied',await page.evaluate(()=>window.__cutlab.project.clips.some(c=>c.preset==='mono')));
 // export short: trim project to ~2s by deleting clips via API state? use export on full but cap: set clips dur small
 await page.evaluate(()=>{const p=window.__cutlab.project;p.clips=p.clips.slice(0,1);p.clips[0].trimEnd=2;p.audios[0].dur=2;});
 await page.click('#exportBtn');await sleep(400);
 await page.click('#startExport');
 await page.waitForFunction(()=>document.querySelector('#expOut a[download]'),{timeout:30000});
 const exp=await page.$eval('#expOut',e=>e.textContent);
 log('export produces downloadable video',/MB/.test(exp),exp.slice(0,60));
 await page.click('#modalClose');
 await page.screenshot({path:path.join(__dirname,'test-screenshot-desktop.png')});
 // mobile
 await page.setViewport({width:360,height:740});await sleep(500);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no horizontal overflow 360px',!overflow);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-mobile.png')});
 log('zero page errors',errors.length===0,errors.slice(0,3).join(' | '));
 await browser.close();server.close();
 const passed=results.filter(Boolean).length;
 console.log(passed+'/'+results.length+' browser tests passed');
 process.exit(passed===results.length?0:1);})().catch(e=>{console.error(e);process.exit(1);});
