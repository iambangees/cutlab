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
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|ERR_TUNNEL|fonts\.googleapis|fonts\.gstatic/.test(m.text()))errors.push(m.text());}); /* Google Fonts unreachable in sandbox; system fallbacks apply */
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
 // v2: icon system rendered, no emoji in UI chrome (sticker content excluded)
 const iconCount=await page.$$eval('svg.ic',n=>n.length);
 log('svg icons rendered in chrome (>=30)',iconCount>=30,'count='+iconCount);
 const emojiInChrome=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;const bad=[];
  document.querySelectorAll('header, #tabs, #transport, #tlTools, footer, #tabBody, #modal').forEach(root=>{
   const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;
   while(node=walker.nextNode()){const p=node.parentElement;
    if(p.closest('#stickerGrid'))continue; /* emoji sticker content picker */
    if(EMOJI.test(node.textContent))bad.push(node.textContent.trim().slice(0,40));}});
  return bad;});
 log('no emoji in UI chrome (DOM scan)',emojiInChrome.length===0,emojiInChrome.join(' | '));
 // v2: text style library
 const styleCards=await page.$$eval('#styleGrid .styleCard',n=>n.length);
 log('text style cards >=12',styleCards>=12,'count='+styleCards);
 await page.click('#styleGrid .styleCard[data-style="neon-glow"]');await sleep(250);
 log('neon style applied to text',await page.evaluate(()=>window.__cutlab.project.texts.some(t=>t.text==='Test caption'&&t.style==='neon-glow'&&t.font==='grotesk')));
 const fontBtns=await page.$$eval('#fontRow button',n=>n.length);
 log('font choices >=6',fontBtns>=6,'count='+fontBtns);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-textstyles.png')});
 // v2: drawn sticker shapes + colour
 await page.click('#tabs button[data-tab="sticker"]');await sleep(200);
 const shapeBtns=await page.$$eval('#shapeGrid button',n=>n.length);
 log('drawn sticker shapes >=12',shapeBtns>=12,'count='+shapeBtns);
 await page.click('#shapeGrid button[data-shape="crown"]');await sleep(250);
 log('shape sticker added',await page.evaluate(()=>window.__cutlab.project.texts.some(t=>t.shape==='crown')));
 await page.click('#stickerColors .swatch[data-c="#ff4d8d"]');await sleep(200);
 log('sticker recoloured',await page.evaluate(()=>window.__cutlab.project.texts.some(t=>t.shape==='crown'&&t.color==='#ff4d8d')));
 // v2: transitions + effects chips
 await page.click('#tabs button[data-tab="clip"]');await sleep(200);
 const trChips=await page.$$eval('#clipProps [data-tr]',n=>n.map(x=>x.dataset.tr));
 log('transition chips incl wipe/glitch/flash',['wipe','circle','blur','glitch','flash'].every(t=>trChips.includes(t)),trChips.join(','));
 await page.click('#clipProps [data-tr="glitch"]');await sleep(150);
 await page.click('#clipProps [data-fx="kenburns"]');await sleep(150);
 log('glitch transition + kenburns effect set',await page.evaluate(()=>window.__cutlab.project.clips.some(c=>c.transition==='glitch'&&c.effect==='kenburns')));
 // v2: keyboard shortcut space toggles play
 await page.evaluate(()=>{document.activeElement&&document.activeElement.blur();});
 await page.keyboard.press('Space');await sleep(350);
 const playingNow=await page.evaluate(()=>window.__cutlab.playing);
 await page.keyboard.press('Space');await sleep(200);
 log('space toggles play/pause',playingNow===true&&await page.evaluate(()=>window.__cutlab.playing)===false);
 // aspect switch
 await page.select('#aspectSel','16:9');await sleep(200);
 const dims=await page.$eval('#preview',c=>[c.width,c.height]);
 log('aspect 16:9 canvas',dims[0]>dims[1],dims.join('x'));
 await page.select('#aspectSel','9:16');await sleep(200);
 // filter preset
 await page.click('#tabs button[data-tab="filter"]');
 log('filter presets = 10',await page.$$eval('#presetGrid .preset',n=>n.length)===10);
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
