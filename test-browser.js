const http=require('http'),fs=require('fs'),path=require('path');
const puppeteer=require('/home/hatch/workspace/demo-video/node_modules/puppeteer');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const results=[];function log(n,ok,x){results.push(ok);console.log((ok?'PASS':'FAIL')+' — '+n+(x?' :: '+x:''));}
const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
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

 // Day 10: templates picker (desktop)
 log('template cards = 12',await page.$$eval('#tplGrid .tplCard',n=>n.length)===12);
 log('template themes = 4',await page.$$eval('#tplThemes [data-theme]',n=>n.length)===4);
 log('template previews have slot bars',await page.$$eval('#tplGrid .tplPrev .tplBars i',n=>n.length)>=45);
 log('template categories = 7',await page.$$eval('#tplCats [data-cat]',n=>n.length)===7);
 await page.click('#tplCats [data-cat="sell"]');await sleep(250);
 log('sell category filters to 3',await page.$$eval('#tplGrid .tplCard',n=>n.length)===3);
 await page.$eval('#tplSearch',i=>{i.value='unboxing';i.dispatchEvent(new Event('input',{bubbles:true}));});await sleep(250);
 log('template search finds unboxing',await page.$$eval('#tplGrid .tplCard',n=>n.length)===1&&
  await page.$eval('#tplGrid .tplCard b',n=>/Unboxing/.test(n.textContent)));
 await page.$eval('#tplSearch',i=>{i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.click('#tplCats [data-cat="all"]');await sleep(250);
 await page.select('#tplSort','shortest');await sleep(250);
 log('shortest sort puts meme first',await page.$eval('#tplGrid .tplCard b',n=>/Meme/.test(n.textContent)));
 await page.select('#tplSort','recommended');await sleep(200);
 await page.evaluate(()=>document.querySelector('#tplGrid [data-fav="product-ad"]').click());await sleep(200);
 await page.click('#tplCats [data-cat="favourites"]');await sleep(250);
 log('favourite filter shows saved template',await page.$$eval('#tplGrid .tplCard',n=>n.length)===1);
 await page.click('#tplCats [data-cat="all"]');await sleep(250);
 await page.evaluate(()=>document.querySelector('#tplGrid [data-preview="how-to"]').scrollIntoView({block:'center'}));await sleep(350);
 await page.click('#tplGrid [data-preview="how-to"]');await sleep(350);
 log('storyboard preview opens with scenes',await page.evaluate(()=>
  !document.getElementById('modal').hidden&&
  document.querySelectorAll('#tplSceneBars [data-scene]').length===5&&
  /The problem/.test(document.getElementById('tplStageScene').textContent)));
 await page.screenshot({path:path.join(__dirname,'test-screenshot-template-preview.png')});
 await page.click('#tplPreviewNext');await sleep(200);
 log('storyboard next scene',await page.evaluate(()=>
  window.__cutlab.templates.state().preview.scene===1&&
  /Step 1/.test(document.getElementById('tplStageScene').textContent)));
 await page.click('#tplPreviewPlay');await sleep(1800);
 log('storyboard plays forward',await page.evaluate(()=>
  window.__cutlab.templates.state().preview.playing&&
  window.__cutlab.templates.state().preview.scene===2));
 await page.click('#tplPreviewPlay');await sleep(150);
 await page.evaluate(()=>document.getElementById('modalClose').click());await sleep(200);
 await page.evaluate(()=>document.getElementById('brandCard').scrollIntoView({block:'center'}));await sleep(350);
 await page.$eval('#brandName',i=>{i.value='Bangees Labs';i.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.$eval('#brandHandle',i=>{i.value='@bangeeslabs';i.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.$eval('#brandTagline',i=>{i.value='Ideas into products';i.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.click('#brandEnabled');await sleep(300);
 log('brand kit preview + count state',await page.evaluate(()=>
  /@bangeeslabs/.test(document.getElementById('brandPreview').textContent)&&
  /brand kit on/.test(document.getElementById('tplCount').textContent)&&
  window.__cutlab.templates.state().brand.enabled));
 await page.evaluate(()=>document.getElementById('tplGrid').scrollIntoView({block:'start'}));await sleep(400);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-templates.png')});
 await page.evaluate(()=>{document.getElementById('tabBody').scrollTop=0;window.scrollTo(0,0);});await sleep(250);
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
 // Day 1: silence remover on a synthetic talking clip (2s voice,1.5s silence,2s voice,1s silence,.5s voice)
 const os=require('os'),{execSync}=require('child_process');
 const wavPath=path.join(os.tmpdir(),'cutlab-talk.wav'),mp4Path=path.join(os.tmpdir(),'cutlab-talk.mp4');
 {const sr=44100,parts=[[2,.5],[1.5,0],[2,.5],[1,0],[.5,.5]];
  const total=parts.reduce((a,p)=>a+p[0],0),n=Math.round(total*sr);
  const buf=Buffer.alloc(44+n*2);buf.write('RIFF',0);buf.writeUInt32LE(36+n*2,4);buf.write('WAVEfmt ',8);
  buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);buf.writeUInt32LE(sr,24);
  buf.writeUInt32LE(sr*2,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36);
  buf.writeUInt32LE(n*2,40);let t=0;
  for(const[dur,amp]of parts){const m=Math.round(dur*sr);
   for(let i=0;i<m;i++)buf.writeInt16LE(Math.round(amp*Math.sin(2*Math.PI*220*(t+i/sr))*32767),44+(Math.round(t*sr)+i)*2);
   t+=dur;}
  fs.writeFileSync(wavPath,buf);
  execSync('ffmpeg -y -f lavfi -i color=c=purple:s=270x480:r=30:d=7 -i '+wavPath+
   ' -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest '+mp4Path,{stdio:'pipe'});}
 await page.click('#tabs button[data-tab="media"]');await sleep(200);
 const clipsBefore=await page.evaluate(()=>window.__cutlab.project.clips.length);
 const mediaInput=await page.$('#mediaInput');await mediaInput.uploadFile(mp4Path);
 await page.waitForFunction(n=>window.__cutlab.project.clips.length===n+1&&
  window.__cutlab.project.clips[n].duration>6.5,{timeout:15000},clipsBefore);
 log('synthetic talking clip imported',true);
 const totalBefore=await page.evaluate(()=>window.__cutlab.total());
 await page.evaluate(()=>{const els=document.querySelectorAll('#trackMain .tclip');
  const n=els[els.length-1];n.scrollIntoView({inline:'center'});
  n.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:600,clientY:600}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:600,clientY:600}));});
 await sleep(300);
 await page.evaluate(()=>{window.scrollTo(0,0);document.querySelector('#tabs button[data-tab="tools"]').click();});
 await sleep(300);
 log('tools tab + silence card visible',await page.$eval('#silenceCard',e=>!!e.offsetParent));
 await page.evaluate(()=>document.getElementById('silAnalyse').click());
 await page.waitForFunction(()=>/Silences/.test(document.getElementById('silStats').textContent),{timeout:20000});
 const silStats=await page.$eval('#silStats',e=>e.textContent.replace(/\s+/g,' '));
 log('analysis finds 2 silences, saves ~2.0s',/^2Silences2\.0sTimesaved/.test(silStats.replace(/ /g,'')),silStats);
 log('cut list rows = 2',await page.$$eval('#silCuts .cutRow',n=>n.length)===2);
 log('waveform shown',await page.$eval('#silWave',e=>!e.hidden));
 await page.evaluate(()=>document.querySelector('#silPresets [data-preset="tight"]').click());await sleep(250);
 const tightStats=await page.$eval('#silStats',e=>e.textContent.replace(/\s+/g,' '));
 log('tight preset saves more',/2\.3sTimesaved/.test(tightStats.replace(/ /g,'')),tightStats);
 await page.evaluate(()=>document.querySelector('#silPresets [data-preset="balanced"]').click());await sleep(250);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-silence.png')});
 await page.evaluate(()=>document.getElementById('silApply').click());await sleep(600);
 const afterApply=await page.evaluate(()=>({clips:window.__cutlab.project.clips.length,total:window.__cutlab.total()}));
 log('apply splits clip, total drops ~2.0s',
  afterApply.clips===clipsBefore+3&&Math.abs((totalBefore-afterApply.total)-2.02)<.25,
  JSON.stringify({totalBefore,afterApply}));
 await page.click('#undoBtn');await sleep(400);
 const afterUndo=await page.evaluate(()=>({clips:window.__cutlab.project.clips.length,total:window.__cutlab.total()}));
 log('undo restores pre-cut timeline',
  afterUndo.clips===clipsBefore+1&&Math.abs(afterUndo.total-totalBefore)<.05,JSON.stringify(afterUndo));
 await page.click('#redoBtn');await sleep(400);
 log('redo reapplies cuts',await page.evaluate(()=>window.__cutlab.project.clips.length)===clipsBefore+3);

 // Day 2: beat markers on the generated 112 BPM loop + snap + auto-cut
 await page.evaluate(()=>{window.scrollTo(0,0);
  document.querySelector('#tabs button[data-tab="tools"]').click();
  document.getElementById('beatCard').scrollIntoView();});
 await sleep(300);
 log('beat card visible',await page.$eval('#beatCard',e=>!!e.offsetParent));
 log('silence apply hidden when no analysis',await page.$eval('#silApply',e=>!e.offsetParent));
 await page.evaluate(()=>document.getElementById('beatAnalyse').click());
 await page.waitForFunction(()=>/BPM/.test(document.getElementById('beatStats').textContent),{timeout:20000});
 const beatStats=await page.$eval('#beatStats',e=>e.textContent.replace(/\s+/g,' '));
 const bpmFound=parseInt(beatStats,10);
 log('beat detected ~112 BPM',bpmFound>=109&&bpmFound<=115,beatStats);
 const markerCount=await page.$$eval('.beatMarker',n=>n.length);
 log('beat markers on timeline >=10',markerCount>=10,'count='+markerCount);
 log('downbeat markers present',await page.$$eval('.beatMarker.down',n=>n.length)>=2);
 log('beat waveform shown',await page.$eval('#beatWave',e=>!e.hidden));
 const beatTimes=await page.evaluate(()=>window.__cutlab.beats.times());
 log('first beat near music start',beatTimes.length>10&&beatTimes[0]<0.6,beatTimes.slice(0,3).join(','));
 await page.screenshot({path:path.join(__dirname,'test-screenshot-beat.png')});
 await page.evaluate(()=>document.querySelector('#beatDivision [data-div="2"]').click());await sleep(250);
 const halfMarkers=await page.$$eval('.beatMarker',n=>n.length);
 log('every-2-beats halves markers',halfMarkers<markerCount&&halfMarkers>=Math.floor(markerCount/2)-1,
  markerCount+' -> '+halfMarkers);
 await page.evaluate(()=>document.querySelector('#beatDivision [data-div="1"]').click());await sleep(250);
 // snap: ruler click 0.1s past a beat lands exactly on it
 const snapped=await page.evaluate(()=>{
  const times=window.__cutlab.beats.times();const target=times[3];
  const ruler=document.getElementById('ruler'),rect=ruler.getBoundingClientRect();
  const pxPerSec=46; /* default zoom */
  const x=rect.left+(target+0.1)*pxPerSec;
  ruler.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:x,clientY:rect.top+5}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:x,clientY:rect.top+5}));
  return{target,playhead:window.__cutlab.playhead};});
 log('ruler seek snaps to beat',Math.abs(snapped.playhead-snapped.target)<0.02,JSON.stringify(snapped));
 // manual tempo + reset
 await page.evaluate(()=>{const s=document.getElementById('beatBpm');s.value=90;
  s.dispatchEvent(new Event('input',{bubbles:true}));});await sleep(250);
 log('manual tempo 90 BPM applied',await page.evaluate(()=>Math.round(window.__cutlab.project.beats.bpm))===90);
 await page.evaluate(()=>document.getElementById('beatReset').click());await sleep(250);
 const bpmReset=await page.evaluate(()=>Math.round(window.__cutlab.project.beats.bpm));
 log('reset restores detected tempo',bpmReset>=109&&bpmReset<=115,'bpm='+bpmReset);
 // auto-cut
 const preCut=await page.evaluate(()=>({clips:window.__cutlab.project.clips.length,total:window.__cutlab.total()}));
 const cutLabel=await page.$eval('#beatAutoCut',e=>e.textContent);
 log('auto-cut preview counts cuts',/Auto-cut: \d+ cuts?/.test(cutLabel),cutLabel.trim());
 await page.evaluate(()=>document.getElementById('beatAutoCut').click());await sleep(600);
 const postCut=await page.evaluate(()=>({clips:window.__cutlab.project.clips.length,total:window.__cutlab.total()}));
 log('auto-cut splits clips, duration preserved',
  postCut.clips>preCut.clips&&Math.abs(postCut.total-preCut.total)<0.05,
  JSON.stringify({preCut,postCut}));
 await page.click('#undoBtn');await sleep(400);
 log('undo restores pre-auto-cut clips',
  await page.evaluate(()=>window.__cutlab.project.clips.length)===preCut.clips);

 // Day 5: auto-captions (UI + transcript apply + edit + import; model download not run in sandbox)
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="tools"]').click();
  document.getElementById('captionCard').scrollIntoView();});await sleep(350);
 log('caption card visible',await page.$eval('#captionCard',e=>!!e.offsetParent));
 const capModels=await page.$$eval('#capModels button',n=>n.map(x=>x.textContent));
 log('caption model choices with sizes',capModels.length===2&&/41 MB/.test(capModels[0])&&/77 MB/.test(capModels[1]),capModels.join(' | '));
 const capNote=await page.$eval('#captionCard',e=>e.textContent);
 log('download consent + on-device honesty',/downloads ~41 MB once|Already downloaded/.test(capNote)&&/never leaves your device/.test(capNote));
 log('sample captions on timeline',await page.$$eval('#trackCaptions .tclip',n=>n.length)===3);
 const applied=await page.evaluate(()=>window.__cutlab.captions.applyTranscript({text:'Hello brave new world today',chunks:[
  {text:' Hello',timestamp:[0.2,0.6]},{text:' brave',timestamp:[0.6,1.0]},
  {text:' new',timestamp:[1.0,1.3]},{text:' world',timestamp:[1.3,1.7]},
  {text:' today',timestamp:[1.7,2.1]}]},3,'Tiny model'));
 log('word transcript becomes captions',applied===1&&
  await page.evaluate(()=>window.__cutlab.project.captions.cues[0].text)==='Hello brave new world today');
 log('word timing labelled',await page.evaluate(()=>window.__cutlab.project.captions.wordTimed)===true);
 log('caption editor rows rendered',await page.$$eval('#capCues .cueRow',n=>n.length)===1);
 log('caption style library in card',await page.$$eval('#capStyles .styleCard',n=>n.length)>=12);
 await page.evaluate(()=>document.querySelector('#capStyles [data-capstyle="karaoke"]').click());await sleep(200);
 log('caption style switches',await page.evaluate(()=>window.__cutlab.project.captions.style)==='karaoke');
 await page.evaluate(()=>document.querySelector('#capPos [data-pos="lower"]').click());await sleep(150);
 log('caption position switches',await page.evaluate(()=>window.__cutlab.project.captions.position)==='lower');
 await page.evaluate(()=>{const i=document.querySelector('#capCues [data-cuetext="0"]');
  i.value='Hello brave new Lagos today';i.dispatchEvent(new Event('change',{bubbles:true}));});await sleep(200);
 log('cue text editable',await page.evaluate(()=>window.__cutlab.project.captions.cues[0].text)==='Hello brave new Lagos today');
 const srtOut=await page.evaluate(()=>window.__cutlab.captions.srt());
 log('SRT export content',/00:00:00,200 --> 00:00:02,100/.test(srtOut)&&/Lagos/.test(srtOut),srtOut.replace(/\n/g,' '));
 const vttOut=await page.evaluate(()=>window.__cutlab.captions.vtt());
 log('VTT export content',vttOut.startsWith('WEBVTT')&&/00:00:00\.200/.test(vttOut));
 await page.evaluate(()=>{const r=document.getElementById('capWords');r.value=2;
  r.dispatchEvent(new Event('change',{bubbles:true}));});await sleep(250);
 log('words-per-caption regroups',await page.evaluate(()=>window.__cutlab.project.captions.cues.length)===3);
 const imported=await page.evaluate(()=>window.__cutlab.captions.importText(
  '1\n00:00:00,200 --> 00:00:01,800\nCaptions burned into export\n'));
 log('SRT import replaces cues',imported===1&&
  await page.evaluate(()=>window.__cutlab.project.captions.cues[0].text)==='Captions burned into export');
 await page.evaluate(()=>{window.__cutlab.setPlayhead(0.8);
  document.getElementById('captionCard').scrollIntoView();});await sleep(300);
 const emojiInCap=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.getElementById('captionCard').textContent);});
 log('no emoji in caption card (DOM scan)',!emojiInCap);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-captions.png')});
 // Day 6: transcript editing (filler finder + select words + cut + undo)
 await page.evaluate(()=>{window.__cutlab.project.captions.maxWords=6;
  window.__cutlab.captions.applyTranscript({text:'Um welcome to my channel uh today sha we cook',chunks:[
   {text:' Um',timestamp:[0.2,0.6]},{text:' welcome',timestamp:[0.6,1.1]},
   {text:' to',timestamp:[1.1,1.4]},{text:' my',timestamp:[1.4,1.7]},
   {text:' channel',timestamp:[1.7,2.3]},{text:' uh',timestamp:[2.6,3.0]},
   {text:' today',timestamp:[3.0,3.6]},{text:' sha',timestamp:[3.6,4.0]},
   {text:' we',timestamp:[4.0,4.4]},{text:' cook',timestamp:[4.4,5.2]}]},6,'Tiny model');
  document.getElementById('transcriptCard').scrollIntoView();});
 await sleep(400);
 log('transcript card visible',await page.$eval('#transcriptCard',e=>!!e.offsetParent));
 log('transcript words rendered',await page.$$eval('#txWords .txWord',n=>n.length)===10);
 log('hesitation fillers highlighted (um, uh)',
  await page.$$eval('#txWords .txWord.filler',n=>n.map(x=>x.textContent).join(','))==='Um,uh');
 await page.evaluate(()=>document.querySelector('#txGroups [data-txgroup="pidgin"]').click());
 await sleep(200);
 log('pidgin group adds sha',
  await page.$$eval('#txWords .txWord.filler',n=>n.length)===3);
 await page.evaluate(()=>document.querySelector('#txGroups [data-txgroup="pidgin"]').click());
 await sleep(200);
 log('pidgin group off again',await page.$$eval('#txWords .txWord.filler',n=>n.length)===2);
 await page.evaluate(()=>document.getElementById('txSelFillers').click());await sleep(250);
 log('select fillers selects 2 words',
  await page.evaluate(()=>window.__cutlab.transcript.state().sel.size)===2);
 const txCutLabel=await page.$eval('#txCut',e=>e.textContent);
 log('cut preview counts words + seconds',/Cut 2 words · save 0\.7s/.test(txCutLabel),txCutLabel.trim());
 await page.screenshot({path:path.join(__dirname,'test-screenshot-transcript.png')});
 const txBefore=await page.evaluate(()=>({total:window.__cutlab.total(),
  clips:window.__cutlab.project.clips.length}));
 await page.evaluate(()=>document.getElementById('txCut').click());await sleep(600);
 const txAfter=await page.evaluate(()=>({total:window.__cutlab.total(),
  clips:window.__cutlab.project.clips.length,
  text:window.__cutlab.project.captions.cues.map(c=>c.text).join(' ')}));
 log('transcript cut removes filler time from video',
  Math.abs((txBefore.total-txAfter.total)-0.72)<0.05,
  JSON.stringify({txBefore,txAfter}));
 log('cut splits clips',txAfter.clips>txBefore.clips,txBefore.clips+' -> '+txAfter.clips);
 log('captions follow the cut (um/uh gone, sha stays)',
  !/\bUm\b/.test(txAfter.text)&&!/\buh\b/.test(txAfter.text)&&/sha/.test(txAfter.text),
  txAfter.text);
 await page.click('#undoBtn');await sleep(500);
 const txUndone=await page.evaluate(()=>({total:window.__cutlab.total(),
  text:window.__cutlab.project.captions.cues.map(c=>c.text).join(' ')}));
 log('undo restores video + words',
  Math.abs(txUndone.total-txBefore.total)<0.05&&/\bUm\b/.test(txUndone.text),
  JSON.stringify(txUndone));
 // search + select matches
 await page.evaluate(()=>{document.getElementById('transcriptCard').scrollIntoView();
  document.getElementById('txQuery').value='cook';
  document.getElementById('txFind').click();});await sleep(250);
 log('search finds cook',/1 match/.test(await page.$eval('#txBody',e=>e.textContent)));
 await page.evaluate(()=>document.getElementById('txSelFound').click());await sleep(200);
 log('select matches selects 1',
  await page.evaluate(()=>window.__cutlab.transcript.state().sel.size)===1);
 await page.evaluate(()=>document.getElementById('txClear').click());await sleep(200);
 // tap-tap range selection
 await page.evaluate(()=>{document.querySelector('#txWords [data-txword="1"]').click();});
 await sleep(200);
 await page.evaluate(()=>{document.querySelector('#txWords [data-txword="3"]').click();});
 await sleep(250);
 log('tap-tap selects a run of 3',
  await page.evaluate(()=>window.__cutlab.transcript.state().sel.size)===3);
 log('tightness presets = 3',await page.$$eval('#txTight button',n=>n.length)===3);
 await page.evaluate(()=>document.querySelector('#txTight [data-txtight="tight"]').click());
 await sleep(200);
 const txTightLabel=await page.$eval('#txCut',e=>e.textContent);
 log('tight cut saves more than balanced',/save 1\.[0-9]s/.test(txTightLabel),txTightLabel.trim());
 await page.evaluate(()=>{document.querySelector('#txTight [data-txtight="balanced"]').click();
  document.getElementById('txClear').click();});await sleep(200);
 const emojiInTx=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.getElementById('transcriptCard').textContent);});
 log('no emoji in transcript card (DOM scan)',!emojiInTx);

 // Day 7: overlay (PiP) track
 log('sample overlay on its own track',
  await page.evaluate(()=>window.__cutlab.project.overlays.length)===1&&
  await page.$$eval('#trackOverlay .tclip',n=>n.length)===1);
 await page.evaluate(()=>{const p=window.__cutlab.project;
  p.overlays[0].start=.4;p.overlays[0].dur=4;
  window.__cutlab.setPlayhead(1.5);
  document.querySelector('#tabs button[data-tab="media"]').click();
  const n=document.querySelector('#trackOverlay .tclip');
  n.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:300,clientY:600}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:300,clientY:600}));});
 await sleep(350);
 log('overlay props open with 9 layouts',
  await page.$$eval('#overlayProps .ovLayout',n=>n.length)===9);
 await page.evaluate(()=>document.querySelector('#overlayProps [data-ovlayout="circle-cam"]').click());
 await sleep(250);
 log('circle cam layout applied',await page.evaluate(()=>{
  const o=window.__cutlab.project.overlays[0];
  return o.shape==='circle'&&o.layout==='circle-cam'&&o.x>.7;}));
 await page.evaluate(()=>document.querySelector('#overlayProps [data-ovblend="screen"]').click());
 await sleep(200);
 log('screen blend applied',await page.evaluate(()=>
  window.__cutlab.project.overlays[0].blend==='screen'));
 await page.evaluate(()=>{document.querySelector('#overlayProps [data-ovlayout="reaction-br"]').click();
  document.querySelector('#overlayProps [data-ovblend="normal"]').click();
  window.__cutlab.setPlayhead(1.5);});
 await sleep(250);
 const ovPx=await page.evaluate(()=>{
  const c=document.getElementById('preview'),x=c.getContext('2d');
  const o=window.__cutlab.project.overlays[0];
  const eff=window.__cutlab.helpers.kfSample(o,1.5-o.start);
  const px=()=>Array.from(x.getImageData(Math.floor(eff.x*c.width),Math.floor(eff.y*c.height),1,1).data);
  window.__cutlab.render(1.5,true);const withOv=px();
  const keep=o.start;o.start=99;window.__cutlab.render(1.5,true);const without=px();
  o.start=keep;window.__cutlab.render(1.5,true);
  return{withOv,without};});
 log('overlay actually paints over main clip',
  ovPx.withOv.join()!==ovPx.without.join(),JSON.stringify(ovPx));
 const ovBeforeDrag=await page.evaluate(()=>{const o=window.__cutlab.project.overlays[0];
  return window.__cutlab.helpers.kfSample(o,window.__cutlab.playhead-o.start).x;});
 await page.evaluate(()=>{
  const c=document.getElementById('preview'),r=c.getBoundingClientRect();
  const o=window.__cutlab.project.overlays[0];
  const eff=window.__cutlab.helpers.kfSample(o,window.__cutlab.playhead-o.start);
  const cx=r.left+eff.x*r.width,cy=r.top+eff.y*r.height;
  c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:cx,clientY:cy,pointerId:1}));
  window.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:cx-r.width*.25,clientY:cy,pointerId:1}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:cx-r.width*.25,clientY:cy,pointerId:1}));});
 await sleep(350);
 const ovAfterDrag=await page.evaluate(()=>{const o=window.__cutlab.project.overlays[0];
  return window.__cutlab.helpers.kfSample(o,window.__cutlab.playhead-o.start).x;});
 log('dragging preview moves overlay (snaps left corner)',
  ovAfterDrag<ovBeforeDrag-.2,ovBeforeDrag+' -> '+ovAfterDrag);
 await page.evaluate(()=>{const o=window.__cutlab.project.overlays[0];
  o.x=.76;o.y=.64;window.__cutlab.setPlayhead(1.5);
  document.getElementById('overlayProps').scrollIntoView();});
 await sleep(300);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-overlay.png')});
 const ovCountBefore=await page.evaluate(()=>window.__cutlab.project.overlays.length);
 const overlayInput=await page.$('#overlayInput');
 await overlayInput.uploadFile(mp4Path);
 await page.waitForFunction(n=>window.__cutlab.project.overlays.length===n+1,
  {timeout:15000},ovCountBefore);
 const upOv=await page.evaluate(()=>{const o=window.__cutlab.project.overlays.at(-1);
  return{type:o.type,volume:o.volume,ratio:o.ratio,dur:o.dur};});
 log('video imported as overlay, muted by default, real ratio',
  upOv.type==='video'&&upOv.volume===0&&Math.abs(upOv.ratio-270/480)<.02&&upOv.dur>0,
  JSON.stringify(upOv));
 await page.evaluate(()=>{const p=window.__cutlab.project,o=p.overlays.at(-1);
  o.start=0;o.dur=4;window.__cutlab.setPlayhead(1.5);});
 await sleep(200);
 await page.click('#splitBtn');await sleep(400);
 log('split works on overlay',await page.evaluate(()=>
  window.__cutlab.project.overlays.length)===ovCountBefore+2);
 await page.click('#delBtn');await sleep(300);
 log('delete works on overlay piece',await page.evaluate(()=>
  window.__cutlab.project.overlays.length)===ovCountBefore+1);
 const emojiInOv=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.getElementById('overlayProps').textContent);});
 log('no emoji in overlay props (DOM scan)',!emojiInOv);
 /* clean up for export section: keep only the sample overlay, inside 2s */
 await page.evaluate(()=>{const p=window.__cutlab.project;
  p.overlays=p.overlays.slice(0,1);
  Object.assign(p.overlays[0],{start:.2,dur:1.6,layout:'reaction-br',
   x:.76,y:.67,size:.42,shape:'rounded',blend:'normal'});});


 // Day 8: keyframes (presets, diamonds, easing, auto-key, text)
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="media"]').click();
  const n=document.querySelector('#trackOverlay .tclip');
  n.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:300,clientY:600}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:300,clientY:600}));});
 await sleep(350);
 log('keyframe panel with 12 animation presets',
  await page.$$eval('#overlayProps .kfPresets button',n=>n.length)>=12);
 log('keyframe property groups = 4 + graph curve drawn',
  await page.$$eval('#overlayProps .kfGroups button',n=>n.length)===4&&
  await page.$$eval('#overlayProps .kfGraph polyline',n=>n.length)>=1);
 log('diamond strip markers from sample float',
  await page.$$eval('#overlayProps .kfMark',n=>n.length)>=2);
 log('timeline clip shows keyframe diamonds',
  await page.$$eval('#trackOverlay .kfDiamond',n=>n.length)>=2);
 log('desktop panel scrolls internally, preview stays on screen',
  await page.evaluate(()=>{const tb=document.getElementById('tabBody');
   const c=document.getElementById('preview').getBoundingClientRect();
   return tb.scrollHeight>tb.clientHeight&&c.top>=0&&c.top<220;}));
 await page.evaluate(()=>document.querySelector('#overlayProps [data-kfpreset="pop-in"]').click());
 await sleep(300);
 const popState=await page.evaluate(()=>{const o=window.__cutlab.project.overlays[0];
  const H=window.__cutlab.helpers;
  return{scaleKf:(o.kf.scale||[]).length,anim:o.anim,
   s0:H.kfSample(o,0).scale,s1:H.kfSample(o,1.2).scale,
   o0:H.kfSample(o,0).opacity};});
 log('pop-in preset writes scale+opacity diamonds, replaces entrance',
  popState.scaleKf>=2&&popState.anim==='none'&&popState.s0<.4&&
  Math.abs(popState.s1-1)<.01&&popState.o0===0,JSON.stringify(popState));
 await page.evaluate(()=>{window.__cutlab.setPlayhead(0.9);
  const tb=document.getElementById('tabBody');
  const panel=document.querySelector('#overlayProps .kfPanel');
  tb.scrollTop+=panel.getBoundingClientRect().top-tb.getBoundingClientRect().top-8;
  window.scrollTo(0,0);});
 await sleep(300);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-keyframes.png')});
 // add a diamond by hand: opacity group at local 0.8s
 await page.evaluate(()=>document.querySelector('#overlayProps [data-kfgroup="opacity"]').click());
 await sleep(200);
 await page.evaluate(()=>{window.__cutlab.setPlayhead(1.0);
  document.querySelector('#overlayProps [data-kfadd]').click();});
 await sleep(300);
 log('add diamond at playhead (opacity)',
  await page.evaluate(()=>{const o=window.__cutlab.project.overlays[0];
   return !!window.__cutlab.helpers.kfAt(o,'opacity',0.8);}));
 log('easing curve chips = 6',
  await page.$$eval('#overlayProps .kfSel [data-kfease]',n=>n.length)===6);
 await page.evaluate(()=>document.querySelector('#overlayProps .kfSel [data-kfease="bounce"]').click());
 await sleep(250);
 log('bounce easing stored on the diamond',
  await page.evaluate(()=>{const o=window.__cutlab.project.overlays[0];
   const k=window.__cutlab.helpers.kfAt(o,'opacity',0.8);
   return k&&k.e==='bounce';}));
 await page.evaluate(()=>document.querySelector('#overlayProps [data-kfdel]').click());
 await sleep(250);
 log('delete diamond removes it',
  await page.evaluate(()=>{const o=window.__cutlab.project.overlays[0];
   return !window.__cutlab.helpers.kfAt(o,'opacity',0.8);}));
 // auto-key: pan preset, then drag on preview writes a diamond, base stays
 await page.evaluate(()=>{document.querySelector('#overlayProps [data-kfpreset="pan"]').click();});
 await sleep(300);
 const panDrag=await page.evaluate(()=>{
  const c=document.getElementById('preview'),r=c.getBoundingClientRect();
  const o=window.__cutlab.project.overlays[0],H=window.__cutlab.helpers;
  const eff=H.kfSample(o,0);
  const cx=r.left+eff.x*r.width,cy=r.top+eff.y*r.height;
  c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:cx,clientY:cy,pointerId:2}));
  window.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:cx-r.width*.2,clientY:cy,pointerId:2}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:cx-r.width*.2,clientY:cy,pointerId:2}));
  return{baseX:o.x,effX:H.kfSample(o,0).x};});
 await sleep(300);
 log('drag auto-keys position diamond, base untouched',
  Math.abs(panDrag.baseX-.76)<.01&&panDrag.effX<.5,JSON.stringify(panDrag));
 // text keyframes
 await page.click('#tabs button[data-tab="text"]');await sleep(200);
 await page.evaluate(()=>{const n=document.querySelector('#trackText .tclip');
  n.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:300,clientY:600}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:300,clientY:600}));});
 await sleep(350);
 log('text keyframe panel with presets',
  await page.$$eval('#textProps .kfPresets button',n=>n.length)>=12);
 await page.evaluate(()=>document.querySelector('#textProps [data-kfpreset="slide-left"]').click());
 await sleep(300);
 const txKf=await page.evaluate(()=>{const t=window.__cutlab.project.texts[0];
  const H=window.__cutlab.helpers;
  return{hasX:!!(t.kf&&t.kf.x&&t.kf.x.length>=2),anim:t.anim,
   x0:H.kfSample(t,0).x,baseX:t.x};});
 log('slide-left preset keyframes text position',
  txKf.hasX&&txKf.anim==='none'&&txKf.x0<txKf.baseX-.3,JSON.stringify(txKf));
 // compositor proof: opacity keyframe hides the overlay at the same time
 const kfPx=await page.evaluate(()=>{
  const o=window.__cutlab.project.overlays[0];
  const c=document.getElementById('preview'),x=c.getContext('2d');
  const px=()=>Array.from(x.getImageData(Math.floor(.9*c.width),
   Math.floor(.62*c.height),1,1).data);
  o.kf={opacity:[{t:0,v:0,e:'linear'},{t:o.dur,v:0,e:'linear'}]};
  window.__cutlab.render(o.start+.5,true);const hidden=px();
  o.kf=null;window.__cutlab.render(o.start+.5,true);const shown=px();
  window.__cutlab.helpers.kfApplyPreset(o,'pop-in');o.anim='none';
  window.__cutlab.render(o.start+.5,true);
  return{hidden,shown};});
 log('opacity keyframe actually hides overlay in compositor',
  kfPx.hidden.join()!==kfPx.shown.join(),JSON.stringify(kfPx));
 const emojiInKf=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.querySelector('#overlayProps').textContent)||
   EMOJI.test(document.querySelector('#textProps').textContent);});
 log('no emoji in keyframe panels (DOM scan)',!emojiInKf);


 // Day 9: background removal + chroma key (synthetic green screen)
 const gsData=await page.evaluate(()=>{
  const c=document.createElement('canvas');c.width=400;c.height=400;
  const x=c.getContext('2d');x.fillStyle='#00b140';x.fillRect(0,0,400,400);
  x.fillStyle='#dc281e';x.beginPath();x.arc(200,200,95,0,7);x.fill();
  x.fillStyle='#dca082';x.fillRect(170,285,60,115);
  return c.toDataURL('image/png');});
 const gsPath=path.join(__dirname,'test-greenscreen.png');
 fs.writeFileSync(gsPath,Buffer.from(gsData.split(',')[1],'base64'));
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="media"]').click();
  window.__cutlab.setPlayhead(0.5);});
 const ovBefore9=await page.evaluate(()=>window.__cutlab.project.overlays.length);
 const ovInput9=await page.$('#overlayInput');
 await ovInput9.uploadFile(gsPath);
 await page.waitForFunction(n=>window.__cutlab.project.overlays.length===n+1,
  {timeout:10000},ovBefore9);
 await sleep(400);
 await page.evaluate(()=>{const o=window.__cutlab.project.overlays.at(-1);
  Object.assign(o,{start:.2,dur:3,x:.5,y:.5,size:.9,anim:'none',kf:null,
   shadow:false,borderW:0,opacity:1,blend:'normal',rotation:0});
  window.__cutlab.setPlayhead(0.7);});
 log('bg panel on overlay: 3 modes',
  await page.$$eval('#overlayProps .bgPanel [data-bgmode]',n=>n.length)===3);
 await page.evaluate(()=>document.querySelector('#overlayProps [data-bgmode="chroma"]').click());
 await sleep(300);
 log('chroma on: replace chips, key presets, 3 sliders',
  await page.evaluate(()=>{const o=window.__cutlab.project.overlays.at(-1);
   return o.bg&&o.bg.mode==='chroma';})&&
  await page.$$eval('#overlayProps [data-bgreplace]',n=>n.length)===4&&
  await page.$$eval('#overlayProps [data-bgkeypreset]',n=>n.length)===4&&
  await page.$$eval('#overlayProps .bgPanel [data-bgrange]',n=>n.length)===3);
 const chromaPx=await page.evaluate(()=>{
  window.__cutlab.render(0.7,true);
  const c=document.getElementById('preview'),x=c.getContext('2d');
  const px=(fx,fy)=>Array.from(x.getImageData(
   Math.floor(fx*c.width),Math.floor(fy*c.height),1,1).data);
  return{centre:px(.5,.5),corner:px(.1,.28)};});
 log('chroma pixel proof: subject kept, green screen gone',
  chromaPx.centre[0]>150&&chromaPx.centre[1]<100&&
  !(chromaPx.corner[1]>120&&chromaPx.corner[0]<80&&chromaPx.corner[2]<110),
  JSON.stringify(chromaPx));
 await page.evaluate(()=>document.querySelector('#overlayProps [data-bgreplace="gradient"]').click());
 await sleep(300);
 log('gradient backdrop: 6 designed gradients',
  await page.$$eval('#overlayProps .bgGradient',n=>n.length)===6);
 const gradPx=await page.evaluate(()=>{
  window.__cutlab.render(0.7,true);
  const c=document.getElementById('preview'),x=c.getContext('2d');
  return Array.from(x.getImageData(Math.floor(.1*c.width),
   Math.floor(.28*c.height),1,1).data);});
 log('gradient actually paints behind cutout (violet corner)',
  gradPx[2]>170&&gradPx[2]>gradPx[0],JSON.stringify(gradPx));
 await page.evaluate(()=>document.querySelector('#overlayProps [data-bgreplace="blur"]').click());
 await sleep(250);
 log('blur replace adds blur slider',
  await page.$$eval('#overlayProps [data-bgrange="blur"]',n=>n.length)===1);
 await page.evaluate(()=>document.querySelector('#overlayProps [data-bgmode="person"]').click());
 await sleep(300);
 log('person mode: explicit download consent, nothing auto-downloaded',
  await page.$$eval('#overlayProps [data-bgload]',n=>n.length)===1&&
  await page.evaluate(()=>document.querySelector('#overlayProps .bgPanel').textContent.includes('244 KB')&&
   window.__cutlab.background.seg().status==='idle'));
 log('person edge/feather sliders + invert present',
  await page.$$eval('#overlayProps [data-bgrange="edge"], #overlayProps [data-bgrange="feather"], #overlayProps [data-bginvert]',n=>n.length)===3);
 // fake a person mask (left half person) to prove mask compositing
 const maskPx=await page.evaluate(()=>{
  const o=window.__cutlab.project.overlays.at(-1);
  o.bg=Object.assign({},o.bg,{replace:'color',color:'#ffffff'});
  const seg=window.__cutlab.background.seg();
  const data=new Float32Array(40*40);
  for(let y=0;y<40;y++)for(let x=0;x<20;x++)data[y*40+x]=1;
  seg.masks[o.id]={data,w:40,h:40};
  window.__cutlab.render(0.7,true);
  const c=document.getElementById('preview'),x=c.getContext('2d');
  const px=(fx,fy)=>Array.from(x.getImageData(
   Math.floor(fx*c.width),Math.floor(fy*c.height),1,1).data);
  const left=px(.42,.5),right=px(.58,.5);
  delete seg.masks[o.id];
  return{left,right};});
 log('person mask composites: kept half red, dropped half not',
  maskPx.left[0]>150&&!(maskPx.right[0]>150&&maskPx.right[1]<100),
  JSON.stringify(maskPx));
 await page.evaluate(()=>{document.querySelector('#overlayProps [data-bgmode="chroma"]').click();
  document.querySelector('#overlayProps [data-bgreplace="transparent"]').click();});
 await sleep(300);
 const emojiInBg=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.querySelector('#overlayProps .bgPanel').textContent);});
 log('no emoji in background panel (DOM scan)',!emojiInBg);
 await page.evaluate(()=>{window.__cutlab.setPlayhead(0.7);
  const tb=document.getElementById('tabBody');
  const panel=document.querySelector('#overlayProps .bgPanel');
  tb.scrollTop+=panel.getBoundingClientRect().top-tb.getBoundingClientRect().top-8;
  window.scrollTo(0,0);});
 await sleep(300);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-bgremove.png')});
 // main clip gets the same panel
 await page.click('#tabs button[data-tab="clip"]');await sleep(300);
 log('bg panel also on main clip',
  await page.$$eval('#clipProps .bgPanel [data-bgmode]',n=>n.length)===3);
 await page.evaluate(()=>{const p=window.__cutlab.project;
  p.overlays=p.overlays.slice(0,1);
  Object.assign(p.overlays[0],{start:.2,dur:1.6,bg:null});});

 // Day 3: export presets + cover picker, then a real short export
 await page.evaluate(()=>{const p=window.__cutlab.project;p.clips=p.clips.slice(0,1);p.clips[0].trimEnd=2;p.clips[0].preset='none';p.clips[0].effect='none';p.clips[0].transition='none';p.clips[0].adj={};p.audios[0].dur=2;});
 try{const cdp=await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior',{behavior:'deny'});}catch(e){}
 await page.click('#exportBtn');await sleep(500);
 log('export preset cards = 8',await page.$$eval('#expPresets .expPreset',n=>n.length)===8);
 // Day 4: engine picker + capability probe
 log('export engine chips = 3',await page.$$eval('#expEngine button',n=>n.length)===3);
 await page.waitForFunction(()=>/Fast export ready|cannot fast-export/.test(document.getElementById('expEngineNote').textContent),{timeout:20000});
 const probe=await page.evaluate(()=>window.__cutlab.exports.probe());
 log('fast-export probe resolved',!!probe&&typeof probe.probe==='object',
  JSON.stringify(probe.probe)+' pick='+(probe.pick?probe.pick.label:'none'));
 await page.evaluate(()=>document.querySelector('#expEngine [data-engine="fast"]').click());await sleep(200);
 log('fast engine selectable',await page.evaluate(()=>window.__cutlab.exports.state().engine)==='fast');
 await page.evaluate(()=>document.querySelector('#expEngine [data-engine="auto"]').click());await sleep(200);
 const sum0=await page.$eval('#expSummary',e=>e.textContent.replace(/\s+/g,' '));
 log('default TikTok 1080x1920 + estimate',/1080×1920/.test(sum0)&&/Estimated file/.test(sum0),sum0.slice(0,90));
 log('safe frame overlay shown for TikTok',await page.$eval('#safeOverlay',e=>!e.hidden));
 await page.waitForFunction(()=>document.querySelectorAll('#coverStrip .coverThumb img').length>=6,{timeout:20000});
 log('cover strip has 6 frame choices',true);
 await page.waitForFunction(()=>{const i=document.getElementById('coverImg');return i&&i.src.startsWith('blob:');},{timeout:10000});
 log('cover preview rendered',true);
 const estBalanced=await page.evaluate(()=>window.__cutlab.exports.estimate());
 await page.evaluate(()=>document.querySelector('#expQuality [data-quality="small"]').click());await sleep(200);
 const estSmall=await page.evaluate(()=>window.__cutlab.exports.estimate());
 log('smaller quality lowers estimate',estSmall<estBalanced*0.6,estBalanced+' -> '+estSmall);
 await page.evaluate(()=>document.querySelector('#expQuality [data-quality="balanced"]').click());await sleep(200);
 await page.evaluate(()=>document.querySelector('#expPresets [data-preset="youtube"]').click());await sleep(600);
 const sumYt=await page.$eval('#expSummary',e=>e.textContent.replace(/\s+/g,' '));
 log('YouTube preset 1920x1080',/1920×1080/.test(sumYt),sumYt.slice(0,60));
 log('crop warning + match button for mismatched aspect',
  await page.$eval('#expCrop',e=>/centre-crop/.test(e.textContent)&&!!document.getElementById('matchAspect')));
 await page.evaluate(()=>document.getElementById('matchAspect').click());await sleep(400);
 log('match aspect switches project to 16:9',
  await page.evaluate(()=>window.__cutlab.project.aspect)==='16:9');
 await page.evaluate(()=>document.querySelector('#expPresets [data-preset="tiktok"]').click());await sleep(400);
 await page.evaluate(()=>document.getElementById('matchAspect').click());await sleep(600);
 log('match aspect back to 9:16',await page.evaluate(()=>window.__cutlab.project.aspect)==='9:16');
 await page.waitForFunction(()=>document.querySelectorAll('#coverStrip .coverThumb img').length>=6,{timeout:20000});
 await page.evaluate(()=>document.querySelectorAll('#coverStrip .coverThumb')[3].click());await sleep(500);
 log('cover thumb sets cover moment',
  await page.evaluate(()=>window.__cutlab.exports.state().coverTime)>0.8);
 await page.evaluate(()=>{const c=document.getElementById('coverTitleOn');c.checked=true;
  c.dispatchEvent(new Event('change',{bubbles:true}));
  const t=document.getElementById('coverTitle');t.value='Lagos vibes';t.dispatchEvent(new Event('input',{bubbles:true}));});
 await sleep(700);
 const coverDl=await page.evaluate(()=>window.__cutlab.exports.downloadCover());
 log('cover JPG downloads at preset size',
  coverDl&&coverDl.type==='image/jpeg'&&coverDl.w===1080&&coverDl.h===1920&&coverDl.size>10000,
  JSON.stringify(coverDl));
 const emojiInModal=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.getElementById('modal').textContent);});
 log('no emoji in export modal (DOM scan)',!emojiInModal);
 await page.evaluate(()=>{document.querySelector('#modal .sheet').scrollTop=0;});await sleep(300);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-export.png')});
 // cancel path (realtime mode + small preset: deterministic timing,
 // and the sandbox main thread saturates encoding 1080x1920 realtime)
 await page.evaluate(()=>{document.querySelector('#expPresets [data-preset="whatsapp"]').click();
  document.querySelector('#expEngine [data-engine="realtime"]').click();});await sleep(400);
 await page.evaluate(()=>document.getElementById('startExport').click());
 for(let i=0;i<50;i++){const dis=await page.evaluate(()=>document.getElementById('startExport').disabled);
  if(dis)break;await sleep(100);}
 await page.evaluate(()=>document.getElementById('cancelExport').click());
 await page.waitForFunction(()=>/cancelled/.test(document.getElementById('expOut').textContent),{timeout:15000,polling:200});
 log('export cancel discards cleanly',true);
 log('cancel recorded, no file',await page.evaluate(()=>window.__cutlab.exports.last().engine)==='cancelled');
 await page.evaluate(()=>document.querySelector('#expEngine [data-engine="auto"]').click());await sleep(200);
 // real export on WhatsApp preset (720x1280, small file)
 await page.evaluate(()=>{document.querySelector('#modal .sheet').scrollTop=0;
  document.querySelector('#expPresets [data-preset="whatsapp"]').click();});await sleep(600);
 const sumWa=await page.$eval('#expSummary',e=>e.textContent.replace(/\s+/g,' '));
 log('WhatsApp preset 720x1280',/720×1280/.test(sumWa),sumWa.slice(0,60));
 await page.evaluate(()=>document.getElementById('startExport').scrollIntoView());
 await page.evaluate(()=>document.getElementById('startExport').click());
 await page.waitForFunction(()=>document.querySelector('#expOut a[download]'),{timeout:30000});
 const exp=await page.$eval('#expOut',e=>e.textContent.replace(/\s+/g,' '));
 const expName=await page.$eval('#expOut a[download]',a=>a.getAttribute('download'));
 log('export produces downloadable video',/MB|KB/.test(exp)&&/estimated/.test(exp),exp.slice(0,80));
 log('export filename carries preset',/whatsapp\.(mp4|webm)$/.test(expName),expName);
 const lastExp=await page.evaluate(()=>window.__cutlab.exports.last());
 log('export engine + speed readout',/rendered in/.test(exp)&&
  (probe.pick?lastExp.engine==='fast':lastExp.engine==='realtime'),
  JSON.stringify(lastExp));
 if(probe.pick)log('fast export timings + honest speed readout',
  lastExp.timings&&lastExp.timings.encode>0&&/faster than realtime|slower than realtime|about realtime/.test(exp),
  'elapsed='+lastExp.elapsed.toFixed(2)+'s speed='+lastExp.speed.toFixed(2)+'x timings='+JSON.stringify(lastExp.timings));
 const outDur=await page.evaluate(()=>new Promise(res=>{const v=document.querySelector('#expOut video');
  if(!v)return res(-1);if(v.readyState>=1)return res(v.duration);
  v.addEventListener('loadedmetadata',()=>res(v.duration),{once:true});
  setTimeout(()=>res(-2),8000);}));
 log('exported file duration ~2s',outDur>1.7&&outDur<2.4,'dur='+outDur);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-fast-export.png')});
 await page.click('#modalClose');

 // Day 11: audio polish (desktop)
 await page.click('#tabs button[data-tab="audio"]');await sleep(350);
 log('duck card + voice card + sfx grid render',
  await page.evaluate(()=>!!document.getElementById('duckCard')&&
   !!document.getElementById('voiceCard')&&
   document.querySelectorAll('#sfxGrid .sfxItem').length===12));
 log('duck presets = 3, EQ presets = 7',
  await page.evaluate(()=>document.querySelectorAll('#duckPresets [data-duck]').length===3&&
   document.querySelectorAll('#eqPresets [data-eq]').length===7));
 await page.evaluate(()=>document.getElementById('duckAnalyse').scrollIntoView({block:'center'}));
 await page.click('#duckAnalyse');
 await page.waitForFunction(()=>window.__cutlab.project.audioFx&&
  window.__cutlab.project.audioFx.duck.on&&
  window.__cutlab.project.audioFx.duck.segments.length>0,{timeout:15000});
 log('analyse voice builds duck map',await page.evaluate(()=>{
  const dk=window.__cutlab.project.audioFx.duck;
  return dk.segments.length>0&&/voice found/i.test(document.getElementById('duckStatus').textContent);}));
 log('duck lane canvas painted',await page.evaluate(()=>{
  const cv=document.getElementById('duckLane'),d=cv.getContext('2d')
   .getImageData(0,0,cv.width,cv.height).data;let lit=0;
  for(let i=0;i<d.length;i+=40)if(d[i]+d[i+1]+d[i+2]>180)lit++;
  return lit>30;}));
 await page.evaluate(()=>document.querySelector('#duckPresets [data-duck="strong"]').scrollIntoView({block:'center'}));await sleep(300);
 await page.click('#duckPresets [data-duck="strong"]');await sleep(250);
 log('strong duck preset applies',await page.evaluate(()=>
  window.__cutlab.project.audioFx.duck.preset==='strong'&&
  window.__cutlab.helpers.duckGainAt(
   window.__cutlab.project.audioFx.duck.segments,
   window.__cutlab.project.audioFx.duck.segments[0].start+.05,
   {level:.17})<.3));
 await page.evaluate(()=>document.querySelector('#eqPresets [data-eq="voice-clear"]').scrollIntoView({block:'center'}));
 await page.click('#eqPresets [data-eq="voice-clear"]');await sleep(300);
 log('voice-clear EQ set on polish target',await page.evaluate(()=>{
  const t=window.__cutlab.audio.polishTarget();
  return t&&t.item.fx&&t.item.fx.eq==='voice-clear';}));
 await page.evaluate(()=>document.getElementById('gateOn').scrollIntoView({block:'center'}));
 await page.click('#gateOn');
 await page.waitForFunction(()=>{const t=window.__cutlab.audio.polishTarget();
  return t&&t.item.fx&&t.item.fx.gateOn&&t.item.fx.gateEnv&&
   t.item.fx.gateEnv.levels.length>10;},{timeout:15000});
 log('noise gate on with analysed envelope',true);
 await page.evaluate(()=>document.getElementById('normBtn').scrollIntoView({block:'center'}));
 await page.click('#normBtn');
 await page.waitForFunction(()=>{const t=window.__cutlab.audio.polishTarget();
  return t&&t.item.fx&&t.item.fx.normLabel&&t.item.fx.normLabel.length>10;},{timeout:15000});
 log('loudness normalise measures + labels',await page.evaluate(()=>{
  const t=window.__cutlab.audio.polishTarget();
  return /dB/.test(t.item.fx.normLabel)&&t.item.fx.normGain>=.2&&t.item.fx.normGain<=4;}));
 const sfxBefore=await page.evaluate(()=>window.__cutlab.project.audios.length);
 await page.evaluate(()=>{window.__cutlab.setPlayhead(1);
  document.querySelector('#sfxGrid [data-sfxadd="pop"]').scrollIntoView({block:'center'});});
 await sleep(300);
 await page.click('#sfxGrid [data-sfxadd="pop"]');
 await page.waitForFunction(n=>window.__cutlab.project.audios.length===n+1,
  {timeout:15000},sfxBefore);
 log('SFX pop added at playhead as audio clip',await page.evaluate(()=>{
  const a=window.__cutlab.project.audios[window.__cutlab.project.audios.length-1];
  return a.kind==='sfx'&&a.sfx==='pop'&&Math.abs(a.start-1)<.15&&a.dur>0;}));
 log('SFX blob renders real audio',await page.evaluate(async()=>{
  const b=await window.__cutlab.audio.makeSfxBlob('whoosh');
  return b.size>5000&&b.type==='audio/wav';}));
 const emojiAudio=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;const bad=[];
  document.querySelectorAll('#audioPolish,#sfxPanel').forEach(root=>{
   const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
   while(n=w.nextNode())if(EMOJI.test(n.textContent))bad.push(n.textContent.trim().slice(0,40));});
  return bad;});
 log('no emoji in audio polish UI (DOM scan)',emojiAudio.length===0,emojiAudio.join(' | '));
 await page.evaluate(()=>{document.getElementById('duckCard').scrollIntoView({block:'start'});window.scrollTo(0,0);});
 await sleep(350);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-audio.png')});
 await page.screenshot({path:path.join(__dirname,'test-screenshot-desktop.png')});
 // Day 12: colour grade (desktop) — fresh sample so state is known
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  window.__cutlab.setPlayhead(1);});
 await sleep(400);
 await page.click('#tabs button[data-tab="filter"]');await sleep(400);
 log('look cards = Original + 8 looks, HSL ranges = 8, grade sliders = 9',
  await page.evaluate(()=>document.querySelectorAll('#colourPanel .lookCard').length===9&&
   document.querySelectorAll('#colourPanel [data-hslrange]').length===8&&
   document.querySelectorAll('#colourPanel [data-grade]').length===9));
 log('look thumbs are real frame previews',
  await page.$eval('#colourPanel .lookCard[data-look="blockbuster"] .lookThumb',
   n=>/data:image/.test(n.style.backgroundImage)));
 log('sample Sunset clip carries Golden Hour grade',
  await page.evaluate(()=>{const g=window.__cutlab.project.clips[1].grade;
   return g&&g.look==='golden'&&g.amount===.85;}));
 log('histogram canvas painted + stats labelled',
  await page.evaluate(()=>{const cv=document.getElementById('histCanvas');
   const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;
   let lit=0;for(let i=0;i<d.length;i+=40)if(d[i]+d[i+1]+d[i+2]>120)lit++;
   return lit>40&&/brightness/.test(document.getElementById('histStats').textContent);}));
 const pxBefore=await page.evaluate(()=>{window.__cutlab.setPlayhead(1);
  const c=document.getElementById('preview'),x=c.getContext('2d');
  const d=x.getImageData(0,0,c.width,c.height).data;let s=[0,0,0],n=0;
  for(let i=0;i<d.length;i+=160){s[0]+=d[i];s[1]+=d[i+1];s[2]+=d[i+2];n++;}
  return s.map(v=>v/n);});
 await page.evaluate(()=>document.querySelector(
  '#colourPanel .lookCard[data-look="silver-mono"]').scrollIntoView({block:'center'}));
 await sleep(350);
 await page.click('#colourPanel .lookCard[data-look="silver-mono"]');await sleep(400);
 const pxMono=await page.evaluate(()=>{window.__cutlab.setPlayhead(1);
  const c=document.getElementById('preview'),x=c.getContext('2d');
  const d=x.getImageData(0,0,c.width,c.height).data;let s=[0,0,0],n=0;
  for(let i=0;i<d.length;i+=160){s[0]+=d[i];s[1]+=d[i+1];s[2]+=d[i+2];n++;}
  return s.map(v=>v/n);});
 log('silver mono look applies + desaturates preview pixels',
  await page.evaluate(()=>window.__cutlab.project.clips[0].grade.look==='silver-mono'&&
   !!window.__cutlab.colour.bakedFor(window.__cutlab.project.clips[0]))&&
  Math.abs(pxMono[0]-pxMono[2])<Math.abs(pxBefore[0]-pxBefore[2]),
  JSON.stringify({before:pxBefore.map(Math.round),mono:pxMono.map(Math.round)}));
 log('WebGL LUT pipeline available (or CPU fallback baked)',
  await page.evaluate(()=>typeof window.__cutlab.colour.glOk()==='boolean'));
 await page.evaluate(()=>{const i=document.getElementById('lookAmt');
  i.value=50;i.dispatchEvent(new Event('input',{bubbles:true}));});
 await sleep(250);
 log('look amount slider halves the look',
  await page.evaluate(()=>window.__cutlab.project.clips[0].grade.amount===.5));
 await page.evaluate(()=>{document.querySelector(
   '#colourPanel [data-hslrange="blue"]').click();
  const i=document.querySelector('#colourPanel [data-hsl="h"]');
  i.value=60;i.dispatchEvent(new Event('input',{bubbles:true}));
  const t=document.querySelector('#colourPanel [data-grade="temp"]');
  t.value=40;t.dispatchEvent(new Event('input',{bubbles:true}));});
 await sleep(300);
 log('HSL blue hue + temperature sliders write grade',
  await page.evaluate(()=>{const g=window.__cutlab.project.clips[0].grade;
   return g.hsl.blue.h===60&&g.temp===40;}));
 await page.evaluate(()=>document.getElementById('autoEnhanceBtn')
  .scrollIntoView({block:'center'}));
 await sleep(350);
 await page.click('#autoEnhanceBtn');
 await page.waitForFunction(()=>{const g=window.__cutlab.project.clips[0].grade;
  return g.auto&&g.auto.label&&g.auto.label.length>3;},{timeout:15000});
 log('auto-enhance reads frame and labels what it did',true,
  await page.evaluate(()=>window.__cutlab.project.clips[0].grade.auto.label));
 await page.evaluate(()=>{const sel=document.getElementById('matchRef');
  sel.value=window.__cutlab.project.clips[1].id;
  sel.dispatchEvent(new Event('change',{bubbles:true}));
  document.getElementById('matchBtn').scrollIntoView({block:'center'});});
 await sleep(350);
 await page.click('#matchBtn');
 await page.waitForFunction(()=>{const g=window.__cutlab.project.clips[0].grade;
  return g.match&&g.match.refName==='Sunset';},{timeout:15000});
 log('match-colour copies Sunset balance onto clip 1',true);
 await page.evaluate(()=>document.getElementById('lutImportBtn')
  .scrollIntoView({block:'center'}));
 await sleep(350);
 const [lutChooser]=await Promise.all([page.waitForFileChooser({timeout:10000}),
  page.click('#lutImportBtn')]);
 await lutChooser.accept([path.join(__dirname,'test-lut.cube')]);
 await page.waitForFunction(()=>window.__cutlab.colour.luts().length===1&&
  window.__cutlab.project.clips[0].grade.look==='custom',{timeout:15000});
 log('.cube LUT imported, stored and applied',
  await page.evaluate(()=>window.__cutlab.colour.luts()[0].name==='Test Warm'&&
   window.__cutlab.colour.luts()[0].size===8&&
   document.querySelectorAll('#colourPanel .lookCard').length===10));
 await page.evaluate(()=>document.getElementById('gradeApplyAll')
  .scrollIntoView({block:'center'}));
 await sleep(350);
 await page.click('#gradeApplyAll');await sleep(300);
 log('apply grade to all clips',
  await page.evaluate(()=>window.__cutlab.project.clips
   .every(c=>c.grade&&c.grade.look==='custom')));
 await page.click('#gradeReset');await sleep(300);
 log('reset grade clears selected clip only',
  await page.evaluate(()=>!window.__cutlab.helpers.gradeActive(
   window.__cutlab.project.clips[0])&&
   window.__cutlab.project.clips[1].grade.look==='custom'));
 const emojiColour=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;const bad=[];
  document.querySelectorAll('#colourPanel').forEach(root=>{
   const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
   while(n=w.nextNode())if(EMOJI.test(n.textContent))bad.push(n.textContent.trim().slice(0,40));});
  return bad;});
 log('no emoji in colour panel (DOM scan)',emojiColour.length===0,
  emojiColour.join(' | '));
 await page.evaluate(()=>{document.querySelector(
   '#colourPanel .lookCard[data-look="blockbuster"]').click();
  document.getElementById('colourPanel').scrollIntoView({block:'start'});
  window.scrollTo(0,0);});
 await sleep(500);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-colour.png')});
 // overlay look picker
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="media"]').click();
  const n=document.querySelector('#trackOverlay .tclip');
  n.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:150,clientY:600}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:150,clientY:600}));});
 await sleep(400);
 log('overlay look chips = Original + 8 + imported',
  await page.$$eval('#overlayProps [data-ovlook]',n=>n.length)===9&&
  await page.$$eval('#overlayProps [data-ovlooklut]',n=>n.length)===1);
 await page.evaluate(()=>document.querySelector(
  '#overlayProps [data-ovlook="night-city"]').click());
 await sleep(300);
 log('overlay night-city look applies',
  await page.evaluate(()=>window.__cutlab.project.overlays[0].grade.look==='night-city'));
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="filter"]').click();
  window.scrollTo(0,0);});
 await sleep(300);

 // Day 13: speed ramp + reverse + freeze + boomerang (desktop)
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  window.__cutlab.setPlayhead(1);});
 await sleep(400);
 await page.click('#tabs button[data-tab="clip"]');await sleep(400);
 log('speed studio: 8 ramp cards, 7 constant chips, 3 time effects',
  await page.evaluate(()=>document.querySelectorAll('#clipProps .rampCard').length===8&&
   document.querySelectorAll('#clipProps [data-constspeed]').length===7&&
   document.querySelectorAll('#clipProps .timeFxCard').length===3));
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-ramp="hero"]').scrollIntoView({block:'center'}));
 await sleep(300);
 await page.click('#clipProps [data-ramp="hero"]');await sleep(400);
 log('hero ramp stretches clip + graph dots + timeline badge',
  await page.evaluate(()=>{const c=window.__cutlab.project.clips[0];
   const H=window.__cutlab.helpers;
   return c.ramp&&c.ramp.preset==='hero'&&H.clipDur(c)>3.6&&
    document.querySelectorAll('#rampGraph .rampDot').length===5&&
    !!document.querySelector('#trackMain .timeBadge');}));
 log('hero midpoint slow-mo in compositor mapping',
  await page.evaluate(()=>{const c=window.__cutlab.project.clips[0];
   const H=window.__cutlab.helpers,d=H.clipDur(c);
   return Math.abs(H.sourceTime(c,d/2)-1.5)<.01&&
    Math.abs(H.instantSpeed(c,d/2)-.25)<.01;}));
 await page.evaluate(()=>{const i=document.querySelector(
   '#clipProps [data-pt-speed="2"]');
  i.value=0.5;i.dispatchEvent(new Event('input',{bubbles:true}));
  i.dispatchEvent(new Event('change',{bubbles:true}));});
 await sleep(400);
 log('point slider makes custom ramp',
  await page.evaluate(()=>{const c=window.__cutlab.project.clips[0];
   return c.ramp.preset==='custom'&&
    Math.abs(c.ramp.points[2].s-.5)<.001;}));
 await page.evaluate(()=>{window.__cutlab.setPlayhead(0.25);
  document.getElementById('spAddPt').scrollIntoView({block:'center'});});
 await sleep(300);
 await page.click('#spAddPt');await sleep(400);
 log('add point at playhead grows curve',
  await page.evaluate(()=>window.__cutlab.project.clips[0]
   .ramp.points.length===6));
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-timefx="reverse"]').scrollIntoView({block:'center'}));
 await sleep(300);
 await page.click('#clipProps [data-timefx="reverse"]');await sleep(400);
 log('reverse toggle + honest preview note',
  await page.evaluate(()=>window.__cutlab.project.clips[0].reverse===true&&
   /Fast export renders it smooth/.test(
    document.getElementById('clipProps').textContent)));
 const durBeforeBoom=await page.evaluate(()=>
  window.__cutlab.helpers.clipDur(window.__cutlab.project.clips[0]));
 await page.click('#clipProps [data-timefx="boomerang"]');await sleep(400);
 log('boomerang doubles clip duration',
  await page.evaluate(d=>Math.abs(window.__cutlab.helpers
   .clipDur(window.__cutlab.project.clips[0])-2*d)<.01,durBeforeBoom));
 await page.evaluate(()=>{window.__cutlab.setPlayhead(1);
  document.querySelector('#clipProps [data-timefx="freeze"]')
   .scrollIntoView({block:'center'});});
 await sleep(300);
 await page.click('#clipProps [data-timefx="freeze"]');await sleep(400);
 log('freeze captures playhead frame + hold controls',
  await page.evaluate(()=>{const c=window.__cutlab.project.clips[0];
   return c.freeze===true&&c.freezeAt>0&&
    !!document.getElementById('spFreezeDur');}));
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-freezedur="3"]').scrollIntoView({block:'center'}));
 await sleep(300);
 await page.click('#clipProps [data-freezedur="3"]');await sleep(400);
 const freezePx=await page.evaluate(()=>{
  const grab=t=>{window.__cutlab.setPlayhead(t);
   const c=document.getElementById('preview');
   /* centre-left patch: pure clip, clear of overlay/text/captions */
   const d=c.getContext('2d').getImageData(
    Math.floor(c.width*.05),Math.floor(c.height*.38),
    Math.floor(c.width*.4),Math.floor(c.height*.24)).data;
   let s=0;for(let i=0;i<d.length;i+=16)s+=d[i]+d[i+1]+d[i+2];
   return s;};
  return[grab(0.4),grab(2.4)];});
 log('freeze holds identical frame + 3s duration',
  freezePx[0]===freezePx[1]&&await page.evaluate(()=>
   Math.abs(window.__cutlab.helpers
    .clipDur(window.__cutlab.project.clips[0])-3)<.01),
  JSON.stringify(freezePx));
 const emojiSpeed=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;const bad=[];
  document.querySelectorAll('.speedCard').forEach(root=>{
   const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
   while(n=w.nextNode())if(EMOJI.test(n.textContent))
    bad.push(n.textContent.trim().slice(0,40));});
  return bad;});
 log('no emoji in speed studio (DOM scan)',emojiSpeed.length===0,
  emojiSpeed.join(' | '));
 await page.evaluate(()=>{document.querySelector('.speedCard')
   .scrollIntoView({block:'start'});window.scrollTo(0,0);});
 await sleep(500);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-speed.png')});
 await page.evaluate(()=>document.getElementById('spReset')
  .scrollIntoView({block:'center'}));await sleep(300);
 await page.click('#spReset');await sleep(400);
 log('reset time clears ramp/reverse/boomerang/freeze',
  await page.evaluate(()=>{const c=window.__cutlab.project.clips[0];
   return !c.ramp&&!c.reverse&&!c.boomerang&&!c.freeze&&c.speed===1&&
    Math.abs(window.__cutlab.total()-9)<.01;}));
 /* reversed clip audio in the fast-export mix: a riser played
    backwards must put its energy at the end, not the start */
 const revAudio=await page.evaluate(async()=>{
  const blob=await window.__cutlab.audio.makeSfxBlob('riser');
  await window.__cutlab.speed.setBlob('revtest',blob);
  const p=window.__cutlab.project;
  const saved={clips:p.clips,audios:p.audios,overlays:p.overlays};
  p.clips=[{id:'revtest',type:'video',name:'Riser clip',trimStart:0,
   trimEnd:1.4,speed:1,reverse:true,volume:1,preset:'none',adj:{},
   transition:'none',zoom:1,opacity:1}];
  p.audios=[];p.overlays=[];
  const mix=await window.__cutlab.speed.buildMix(1.4);
  p.clips=saved.clips;p.audios=saved.audios;p.overlays=saved.overlays;
  if(!mix.buffer)return null;
  const d=mix.buffer.getChannelData(0),sr=mix.buffer.sampleRate;
  const rms=(a,b)=>{let s=0,n=0;
   for(let i=Math.floor(a*sr);i<Math.floor(b*sr)&&i<d.length;i++){
    s+=d[i]*d[i];n++;}return Math.sqrt(s/Math.max(1,n));};
  return{first:rms(0,.35),last:rms(1.05,1.4),sources:mix.sources};});
 log('fast mix reverses clip audio (energy moves to the end)',
  !!revAudio&&revAudio.sources>=1&&revAudio.last>revAudio.first*1.5,
  JSON.stringify(revAudio));
 /* real fast export of a reverse+boomerang clip */
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  const p=window.__cutlab.project;
  p.clips=p.clips.slice(0,1);
  Object.assign(p.clips[0],{trimStart:0,trimEnd:1.2,reverse:true,
   boomerang:true,transition:'none',effect:'none'});
  p.texts=[];p.overlays=[];p.captions=null;
  if(p.audios[0])p.audios[0].dur=2.4;});
 await sleep(300);
 await page.click('#exportBtn');await sleep(600);
 await page.evaluate(()=>{document.querySelector(
   '#expPresets [data-preset="whatsapp"]').click();
  document.querySelector('#expEngine [data-engine="fast"]').click();});
 await sleep(500);
 await page.evaluate(()=>document.getElementById('startExport')
  .scrollIntoView());
 await page.evaluate(()=>document.getElementById('startExport').click());
 await page.waitForFunction(()=>document.querySelector('#expOut a[download]'),
  {timeout:60000});
 const revExpDur=await page.evaluate(()=>new Promise(res=>{
  const v=document.querySelector('#expOut video');
  if(!v)return res(-1);if(v.readyState>=1)return res(v.duration);
  v.addEventListener('loadedmetadata',()=>res(v.duration),{once:true});
  setTimeout(()=>res(-2),8000);}));
 log('reverse+boomerang fast export duration ~2.4s',
  revExpDur>2.1&&revExpDur<2.8,'dur='+revExpDur);
 await page.click('#modalClose');await sleep(300);
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  window.__cutlab.setPlayhead(1);});
 await sleep(400);


 // mobile
 await page.setViewport({width:360,height:740});await sleep(500);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no horizontal overflow 360px',!overflow);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-mobile.png')});
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="audio"]').click();
  document.getElementById('sfxPanel').scrollIntoView();});await sleep(450);
 const overflowAudio=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with audio polish',!overflowAudio);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-audio-mobile.png')});
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="filter"]').click();
  document.getElementById('colourPanel').scrollIntoView();});await sleep(500);
 const overflowColour=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with colour panel',!overflowColour);
 log('look grid visible on mobile',
  await page.$$eval('#colourPanel .lookCard',n=>n.length)>=9);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-colour-mobile.png')});

 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="clip"]').click();
  document.querySelector('.speedCard').scrollIntoView({block:'start'});});
 await sleep(500);
 const overflowSpeed=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with speed studio',!overflowSpeed);
 log('ramp cards visible on mobile',
  await page.$$eval('#clipProps .rampCard',n=>n.length)===8);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-speed-mobile.png')});

 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="tools"]').click();
  document.getElementById('silenceCard').scrollIntoView();});await sleep(400);
 const overflow2=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with tools tab',!overflow2);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-silence-mobile.png')});
 await page.evaluate(()=>document.getElementById('beatCard').scrollIntoView());await sleep(400);
 const overflow3=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with beat card',!overflow3);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-beat-mobile.png')});
 await page.evaluate(()=>document.getElementById('captionCard').scrollIntoView());await sleep(400);
 const overflowCap=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with caption card',!overflowCap);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-captions-mobile.png')});
 await page.evaluate(()=>document.getElementById('transcriptCard').scrollIntoView());await sleep(400);
 const overflowTx=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with transcript card',!overflowTx);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-transcript-mobile.png')});
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="media"]').click();
  document.getElementById('overlayProps').scrollIntoView();});await sleep(400);
 const overflowOv=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with overlay props',!overflowOv);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-overlay-mobile.png')});
 await page.evaluate(()=>{const n=document.querySelector('#trackOverlay .tclip');
  n.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:150,clientY:600}));
  window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientX:150,clientY:600}));});
 await sleep(350);
 await page.evaluate(()=>document.querySelector('#overlayProps .kfPanel').scrollIntoView());
 await sleep(400);
 const overflowKf=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with keyframe panel',!overflowKf);
 log('keyframe presets visible on mobile',
  await page.$$eval('#overlayProps .kfPresets button',n=>n.length)>=12);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-keyframes-mobile.png')});
 await page.evaluate(()=>{document.querySelector('#overlayProps [data-bgmode="chroma"]').click();});
 await sleep(300);
 await page.evaluate(()=>document.querySelector('#overlayProps .bgPanel').scrollIntoView());
 await sleep(400);
 const overflowBg=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with background panel',!overflowBg);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-bgremove-mobile.png')});
 await page.evaluate(()=>{document.querySelector('#overlayProps [data-bgmode="none"]').click();});

 // Day 10: use a template, swap a slot, save + reuse own template (mobile)
 await page.evaluate(()=>{document.querySelector('#tabs button[data-tab="media"]').click();
  document.getElementById('tplGrid').scrollIntoView();});await sleep(400);
 const overflowTpl=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with templates',!overflowTpl);
 await page.click('#tplThemes [data-theme="ocean"]');await sleep(250);
 log('ocean theme selected',await page.$eval('#tplThemes [data-theme="ocean"]',n=>n.classList.contains('on')));
 const tapTpl=async sel=>{await page.evaluate(q=>document.querySelector(q).scrollIntoView({block:'center'}),sel);await sleep(400);await page.click(sel);};
 await tapTpl('#tplGrid [data-tpl="product-ad"]');
 await page.waitForFunction(()=>window.__cutlab.project.templateId==='product-ad'&&
  window.__cutlab.project.clips.length===4&&window.__cutlab.project.audios.length===1&&
  document.querySelectorAll('#slotPanel .slotRow').length===4,{timeout:15000});
 log('product ad template loaded (4 placeholder slots)',
  await page.evaluate(()=>window.__cutlab.templates.slots().length===4&&
   window.__cutlab.templates.slots().every(s=>!s.filled)));
 log('slot checklist rows = 4',await page.$$eval('#slotPanel .slotRow',n=>n.length)===4);
 log('template beat included',await page.evaluate(()=>window.__cutlab.project.audios.length===1));
 log('brand kit applied to product template',await page.evaluate(()=>
  window.__cutlab.project.brand&&window.__cutlab.project.brand.name==='Bangees Labs'&&
  window.__cutlab.project.texts.some(t=>t.brand&&t.text==='@bangeeslabs')));
 await page.evaluate(()=>document.querySelector('#slotPanel .slotRow [data-slot]').scrollIntoView({block:'center'}));await sleep(400);
 const [chooser]=await Promise.all([page.waitForFileChooser({timeout:10000}),
  page.click('#slotPanel .slotRow [data-slot]')]);
 await chooser.accept([path.join(__dirname,'test-greenscreen.png')]);
 await page.waitForFunction(()=>window.__cutlab.templates.slots()[0].filled,{timeout:15000});
 log('slot replaced with photo, pacing kept',await page.evaluate(()=>
  window.__cutlab.project.clips[0].type==='image'&&
  Math.abs(window.__cutlab.helpers.clipDur(window.__cutlab.project.clips[0])-2.5)<.01));
 log('slot progress shows 1 of 4',await page.$eval('#slotPanel .slotHead',n=>/1 of 4/.test(n.textContent)));
 await page.evaluate(()=>document.getElementById('slotPanel').scrollIntoView());await sleep(350);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-templates-mobile.png')});
 await page.$eval('#tplName',i=>i.value='My weekly ad');
 await tapTpl('#saveTplBtn');await sleep(500);
 log('own template saved + listed',await page.$$eval('#myTplList .myTpl',n=>n.length)===1);
 await tapTpl('#myTplList [data-mytpl]');
 await page.waitForFunction(()=>window.__cutlab.project.clips.length===4&&
  window.__cutlab.templates.slots().every(s=>!s.filled)&&
  document.querySelectorAll('#slotPanel .slotRow').length===4,{timeout:15000});
 log('own template reused with slots reset',true);
 await page.evaluate(()=>document.getElementById('tplGrid').scrollIntoView());await sleep(300);
 await tapTpl('#tplGrid [data-tpl="talking-head"]');
 await page.waitForFunction(()=>window.__cutlab.project.templateId==='talking-head'&&
  document.querySelectorAll('#slotPanel .slotRow').length===4,{timeout:15000});
 log('talking head ships captions + 9:16',await page.evaluate(()=>
  window.__cutlab.project.captions.cues.length===4&&window.__cutlab.project.aspect==='9:16'));
 const emojiTpl=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;const bad=[];
  document.querySelectorAll('#tplGrid,#slotPanel,#myTplList,#tplThemes,#tplCats,#brandCard').forEach(root=>{
   const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
   while(n=w.nextNode())if(EMOJI.test(n.textContent))bad.push(n.textContent.trim().slice(0,40));});
  return bad;});
 log('no emoji in templates UI (DOM scan)',emojiTpl.length===0,emojiTpl.join(' | '));
 await page.evaluate(()=>{window.scrollTo(0,0);document.getElementById('exportBtn').click();});await sleep(900);
 const overflow4=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with export modal',!overflow4);
 log('export presets visible on mobile',await page.$$eval('#expPresets .expPreset',n=>n.length)===8);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-export-mobile.png')});
 await page.evaluate(()=>document.getElementById('modalClose').click());await sleep(200);
 // Day 14: hardening + delight (mobile viewport, talking-head project)
 log('tour prompt offered to new users',
  await page.$eval('#tourPrompt',n=>!n.hidden));
 await page.evaluate(()=>document.getElementById('tourPromptStart').click());
 await sleep(450);
 log('tour opens at step 1 with spotlight',
  await page.evaluate(()=>!document.getElementById('tourOverlay').hidden&&
   /Welcome to CutLab/.test(document.querySelector('.tourCard h3').textContent)&&
   document.querySelectorAll('.tourDots i').length===7));
 await page.evaluate(()=>document.getElementById('tourNext').click());
 await sleep(350);
 log('tour next switches to media step',
  await page.evaluate(()=>window.__cutlab.health.tourState().step===1&&
   document.querySelector('#tabs button[data-tab="media"]').classList.contains('on')));
 const emojiTour=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.getElementById('tourOverlay').textContent);});
 log('no emoji in tour (DOM scan)',!emojiTour);
 await page.evaluate(()=>document.getElementById('tourSkip').click());
 await sleep(250);
 log('tour skip closes + prompt retired',
  await page.evaluate(()=>document.getElementById('tourOverlay').hidden&&
   document.getElementById('tourPrompt').hidden));
 await page.evaluate(()=>document.querySelector(
  '#tabs button[data-tab="tools"]').click());
 await sleep(400);
 await page.evaluate(()=>document.getElementById('healthCard')
  .scrollIntoView({block:'start'}));
 await sleep(300);
 log('health card: 4 preview qualities + 5 perf rows',
  await page.evaluate(()=>document.querySelectorAll('#healthBody [data-pq]').length===4&&
   document.querySelectorAll('#healthBody .perfRow').length===5));
 await page.evaluate(()=>document.querySelector(
  '#healthBody [data-pq="smooth"]').click());
 await sleep(300);
 log('smooth preview renders 360 tall, export untouched',
  await page.evaluate(()=>window.__cutlab.health.quality()==='smooth'&&
   document.getElementById('preview').height===360));
 await page.evaluate(()=>{window.__cutlab.setPlayhead(0);
  document.getElementById('playBtn').click();});
 await sleep(1400);
 await page.evaluate(()=>document.getElementById('playBtn').click());
 const fpsInfo=await page.evaluate(()=>window.__cutlab.health.perf());
 log('preview fps measured live',fpsInfo.frames>20&&fpsInfo.fps>0,
  JSON.stringify(fpsInfo));
 await page.evaluate(()=>document.querySelector(
  '#healthBody [data-pq="full"]').click());
 await sleep(300);
 log('full preview restored 720 tall',
  await page.evaluate(()=>document.getElementById('preview').height===720));
 const backupInfo=await page.evaluate(async()=>{
  const built=await window.__cutlab.health.buildBackup();
  const v=window.__cutlab.helpers.validateProjectFile(built.file);
  return{ok:v.ok,media:built.file.media.length,missing:built.missing,
   name:built.file.project.name};});
 log('project backup builds + validates',backupInfo.ok,
  JSON.stringify(backupInfo));
 await sleep(700); /* let autosave write the recovery copy */
 const recInfo=await page.evaluate(async()=>{
  const d=await window.__cutlab.health.checkRecovery(false);
  return{show:d.show,reason:d.reason,
   banner:!document.getElementById('recoveryBanner').hidden};});
 log('crash recovery offered after unclean shutdown',
  recInfo.show&&recInfo.banner,JSON.stringify(recInfo));
 await page.evaluate(()=>document.getElementById('recBannerRestore').click());
 await sleep(500);
 log('recovery restore hides banner, project intact',
  await page.evaluate(()=>document.getElementById('recoveryBanner').hidden&&
   window.__cutlab.project.clips.length>0));
 const importInfo=await page.evaluate(async()=>{
  const H=window.__cutlab.helpers;
  const proj={id:'old1',name:'Imported Edit',aspect:'9:16',
   clips:[{id:'oldclip',type:'image',name:'pic',duration:2,
    trimStart:0,trimEnd:2,speed:1,preset:'none',adj:{},volume:1,
    transition:'none',zoom:1,opacity:1}],
   overlays:[],texts:[],audios:[],captions:null,updated:Date.now()};
  /* 1x1 transparent PNG */
  const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  const file=H.buildProjectFile(proj,
   [{id:'oldclip',name:'pic',type:'image/png',data:png}]);
  const check=await window.__cutlab.health.importBackup(file);
  return{ok:check.ok,name:window.__cutlab.project.name,
   clipId:window.__cutlab.project.clips[0].id,
   clips:window.__cutlab.project.clips.length};});
 log('backup import remaps ids, project loads',
  importInfo.ok&&importInfo.name==='Imported Edit'&&
  importInfo.clipId!=='oldclip'&&importInfo.clips===1,
  JSON.stringify(importInfo));
 await page.evaluate(()=>document.getElementById('undoBtn').click());
 await sleep(400);
 log('undo after import restores previous project',
  await page.evaluate(()=>window.__cutlab.project.name!=='Imported Edit'));
 const opfsInfo=await page.evaluate(async()=>({
  opfs:!!(navigator.storage&&navigator.storage.getDirectory),
  last:window.__cutlab.exports.last()}));
 log('fast export streamed via OPFS when available',
  !opfsInfo.opfs||!opfsInfo.last||opfsInfo.last.engine!=='fast'||
  opfsInfo.last.streamed===true,JSON.stringify(opfsInfo));
 const emojiHealth=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;const bad=[];
  document.querySelectorAll('#healthCard,#recoveryBanner').forEach(root=>{
   const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;
   while(n=w.nextNode())if(EMOJI.test(n.textContent))bad.push(n.textContent.trim().slice(0,40));});
  return bad;});
 log('no emoji in health card (DOM scan)',emojiHealth.length===0,
  emojiHealth.join(' | '));
 await page.evaluate(()=>{document.getElementById('healthCard')
  .scrollIntoView({block:'start'});});
 await sleep(500);
 const overflowHealth=await page.evaluate(()=>
  document.documentElement.scrollWidth>document.documentElement.clientWidth+1);
 log('no overflow 360px with health card',!overflowHealth);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-health-mobile.png')});
 await page.setViewport({width:1280,height:900});await sleep(400);
 await page.evaluate(()=>{document.querySelector(
  '#tabs button[data-tab="tools"]').click();
  document.getElementById('healthCard').scrollIntoView({block:'start'});});
 await sleep(450);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-health.png')});


 // Day 15: motion tracking (tap-object end to end on a synthetic
 // moving target; face/person are consent-gated, no CDN in sandbox)
 const trackMp4=path.join(os.tmpdir(),'cutlab-track.mp4');
 execSync('ffmpeg -y -f lavfi -i color=c=0x14213d:s=270x480:r=30:d=3 '+
  '-f lavfi -i color=c=white:s=70x70:r=30:d=3 '+
  '-f lavfi -i color=c=0x14213d:s=34x34:r=30:d=3 '+
  '-filter_complex "[0]drawgrid=w=45:h=45:t=1:c=white@0.25[bg];'+
  '[bg][1]overlay=x=\'40+60*t\':y=\'300-40*t\'[a];'+
  '[a][2]overlay=x=\'58+60*t\':y=\'318-40*t\'" '+
  '-c:v libx264 -pix_fmt yuv420p -an -shortest '+trackMp4,
  {stdio:'pipe'});
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  const p=window.__cutlab.project;
  p.clips=[];p.texts=[];p.overlays=[];p.audios=[];p.captions=null;});
 await page.click('#tabs button[data-tab="media"]');await sleep(250);
 const trackInput=await page.$('#mediaInput');
 await trackInput.uploadFile(trackMp4);
 await page.waitForFunction(()=>window.__cutlab.project.clips.length===1&&
  window.__cutlab.project.clips[0].duration>2.9,{timeout:15000});
 log('moving-target clip imported',true);
 await page.evaluate(()=>window.__cutlab.setPlayhead(0.2));
 await page.click('#tabs button[data-tab="sticker"]');await sleep(250);
 await page.evaluate(()=>document.querySelector(
  '#shapeGrid button[data-shape="crown"]').click());await sleep(300);
 await page.click('#tabs button[data-tab="text"]');await sleep(300);
 log('tracking panel with 3 modes + 5 placements',
  await page.$$eval('#textProps .trackPanel [data-trackmode]',
   n=>n.length)===3&&
  await page.$$eval('#textProps .trackPanel [data-trackplace]',
   n=>n.length)===5);
 await page.evaluate(()=>document.querySelector(
  '#textProps [data-trackmode="face"]').click());await sleep(250);
 log('face mode is consent-gated, nothing auto-downloads',
  await page.$eval('#textProps .trackPanel',
   e=>/230 KB/.test(e.textContent)&&
    !!e.querySelector('[data-trackload]'))&&
  await page.evaluate(()=>window.__cutlab.tracking.models.face
   .status)==='idle');
 await page.evaluate(()=>document.querySelector(
  '#textProps [data-trackmode="person"]').click());await sleep(250);
 log('person mode: 5 body anchors + 5.5 MB consent note',
  await page.$$eval('#textProps [data-trackanchor]',
   n=>n.length)===5&&
  await page.$eval('#textProps .trackPanel',
   e=>/5\.5 MB/.test(e.textContent)));
 await page.evaluate(()=>{document.querySelector(
   '#textProps [data-trackmode="tap"]').click();
  document.querySelector('#textProps [data-trackplace="on"]').click();});
 await sleep(250);
 /* target centre at t=0.2: ((40+12+35)/270, (300-8+35)/480) */
 await page.evaluate(()=>document.querySelector(
  '#textProps [data-trackpick]').click());await sleep(200);
 const picked=await page.evaluate(()=>{
  const c=document.getElementById('preview'),
   r=c.getBoundingClientRect();
  c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,
   clientX:r.left+r.width*(87/270),
   clientY:r.top+r.height*(327/480),pointerId:7}));
  const pt=window.__cutlab.tracking.ui.point;
  return pt?{x:pt.x,y:pt.y,t:pt.t}:null;});
 await sleep(250);
 log('tap on preview sets the target',
  !!picked&&Math.abs(picked.x-87/270)<.02&&
  Math.abs(picked.y-327/480)<.02,JSON.stringify(picked));
 await page.evaluate(()=>document.querySelector(
  '#textProps [data-trackrun]').click());
 await page.waitForFunction(()=>{
  const t=window.__cutlab.project.texts[0];
  return t&&t.track&&t.kf&&t.kf.x&&t.kf.x.length>=15;},
  {timeout:40000,polling:300});
 const tracked=await page.evaluate(()=>{
  const t=window.__cutlab.project.texts[0],
   H=window.__cutlab.helpers;
  const a=H.kfSample(t,0),b=H.kfSample(t,t.dur);
  return{meta:t.track,anim:t.anim,x0:a.x,y0:a.y,x1:b.x,y1:b.y,
   diamonds:t.kf.x.length};});
 log('sticker tracked the moving target (x .32 -> .77)',
  Math.abs(tracked.x0-87/270)<.07&&
  Math.abs(tracked.x1-207/270)<.07&&
  tracked.y1<tracked.y0-.08&&tracked.anim==='none',
  JSON.stringify(tracked));
 log('track meta honest: found most of the scan',
  tracked.meta.mode==='tap'&&tracked.meta.foundPct>=80&&
  tracked.diamonds>=15,JSON.stringify(tracked.meta));
 const emojiTrack=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.querySelector(
   '#textProps .trackPanel').textContent);});
 log('no emoji in tracking panel (DOM scan)',!emojiTrack);
 await page.evaluate(()=>{window.__cutlab.setPlayhead(1.2);
  const tb=document.getElementById('tabBody');
  const panel=document.querySelector('#textProps .trackPanel');
  tb.scrollTop+=panel.getBoundingClientRect().top-
   tb.getBoundingClientRect().top-8;window.scrollTo(0,0);});
 await sleep(400);
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-tracking.png')});
 /* undo removes the whole track, redo brings it back, clear works */
 await page.evaluate(()=>document.getElementById('undoBtn').click());
 await sleep(400);
 log('undo removes tracking + diamonds',
  await page.evaluate(()=>{const t=window.__cutlab.project.texts[0];
   return !t.track&&!(t.kf&&t.kf.x);}));
 await page.evaluate(()=>document.getElementById('redoBtn').click());
 await sleep(400);
 log('redo restores tracking',
  await page.evaluate(()=>{const t=window.__cutlab.project.texts[0];
   return !!t.track&&t.kf.x.length>=15;}));
 /* real export with the tracked sticker riding the target */
 await page.evaluate(()=>{window.scrollTo(0,0);
  document.getElementById('exportBtn').click();});
 await sleep(700);
 await page.evaluate(()=>{document.querySelector(
   '#expPresets [data-preset="whatsapp"]').click();
  document.querySelector('#expEngine [data-engine="realtime"]')
   .click();});
 await sleep(400);
 await page.evaluate(()=>document.getElementById('startExport')
  .scrollIntoView());
 await page.evaluate(()=>document.getElementById('startExport').click());
 await page.waitForFunction(()=>
  document.querySelector('#expOut a[download]'),{timeout:45000});
 log('export with tracked sticker still green',true);
 await page.evaluate(()=>document.querySelector('#modalClose')
  .click());await sleep(300);
 await page.evaluate(()=>document.querySelector(
  '#textProps [data-trackclear]').click());await sleep(350);
 log('clear tracking removes position diamonds',
  await page.evaluate(()=>{const t=window.__cutlab.project.texts[0];
   return !t.track&&!(t.kf&&t.kf.x);}));
 /* mobile: panel fits 360px */
 await page.setViewport({width:360,height:740});await sleep(400);
 await page.evaluate(()=>{document.querySelector(
   '#tabs button[data-tab="text"]').click();
  document.querySelector('#textProps .trackPanel')
   .scrollIntoView({block:'start'});});
 await sleep(450);
 const overflowTrack=await page.evaluate(()=>
  document.documentElement.scrollWidth>
  document.documentElement.clientWidth+1);
 log('no overflow 360px with tracking panel',!overflowTrack);
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-tracking-mobile.png')});
 await page.setViewport({width:1280,height:900});await sleep(300);


 // Day 16: auto-reframe (wide clip -> 9:16 crop follows the subject;
 // smart focus needs no download, face/person consent-gated)
 const rfMp4=path.join(os.tmpdir(),'cutlab-reframe.mp4');
 execSync('ffmpeg -y -f lavfi -i color=c=0x14213d:s=640x360:r=30:d=3 '+
  '-f lavfi -i color=c=white:s=70x70:r=30:d=3 '+
  '-f lavfi -i color=c=0x14213d:s=34x34:r=30:d=3 '+
  '-filter_complex "[0][1]overlay=x=\'40+160*t\':y=145[a];'+
  '[a][2]overlay=x=\'58+160*t\':y=163" '+
  '-c:v libx264 -pix_fmt yuv420p -an -shortest '+rfMp4,
  {stdio:'pipe'});
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  const p=window.__cutlab.project;
  p.clips=[];p.texts=[];p.overlays=[];p.audios=[];p.captions=null;});
 await page.click('#tabs button[data-tab="media"]');await sleep(250);
 const rfInput=await page.$('#mediaInput');
 await rfInput.uploadFile(rfMp4);
 await page.waitForFunction(()=>window.__cutlab.project.clips.length===1&&
  window.__cutlab.project.clips[0].duration>2.9,{timeout:15000});
 log('wide clip imported for reframe',true);
 await page.click('#tabs button[data-tab="clip"]');await sleep(300);
 log('reframe panel: 4 aspects + 3 modes + 3 engines',
  await page.$$eval('#clipProps .rfPanel [data-rfaspect]',
   n=>n.length)===4&&
  await page.$$eval('#clipProps .rfPanel [data-rfmode]',
   n=>n.length)===3&&
  await page.$$eval('#clipProps .rfPanel [data-rfengine]',
   n=>n.length)===3);
 log('crop honesty: 640x360 into 9:16 shows crop -68%',
  await page.$eval('#clipProps .rfPanel',
   e=>/crop −68%/.test(e.textContent)&&
    /keeps about 32%/.test(e.textContent)));
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfengine="face"]').click());await sleep(250);
 log('face engine consent-gated, nothing auto-downloads',
  await page.$eval('#clipProps .rfPanel',
   e=>/230 KB/.test(e.textContent)&&
    !!e.querySelector('[data-rfload]'))&&
  await page.evaluate(()=>window.__cutlab.tracking.models.face
   .status)==='idle');
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfengine="smart"]').click());await sleep(250);
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfrun]').click());
 await page.waitForFunction(()=>{
  const c=window.__cutlab.project.clips[0];
  return c.reframe&&c.reframe.keys&&c.reframe.keys.length>=5;},
  {timeout:40000,polling:300});
 const rfState=await page.evaluate(()=>{
  const c=window.__cutlab.project.clips[0],H=window.__cutlab.helpers;
  return{engine:c.reframe.engine,foundPct:c.reframe.foundPct,
   keys:c.reframe.keys.length,
   x0:H.reframeAt(c.reframe,0).x,x1:H.reframeAt(c.reframe,3).x,
   aspect:window.__cutlab.project.aspect};});
 log('smart focus followed the subject (x left -> right)',
  rfState.engine==='smart'&&rfState.foundPct>=80&&
  rfState.x0<.35&&rfState.x1>.65&&rfState.aspect==='9:16',
  JSON.stringify(rfState));
 /* pixel proof: at t=1.5 the white subject sits centre-frame */
 const rfPx=await page.evaluate(async()=>{
  const c=window.__cutlab.project.clips[0];
  await window.__cutlab.reframe.capture(c,1.5);
  window.__cutlab.setPlayhead(1.5);
  const cv=document.getElementById('preview'),
   x=cv.getContext('2d');
  const d=x.getImageData(Math.floor(cv.width*.4),
   Math.floor(cv.height*.4),Math.floor(cv.width*.2),
   Math.floor(cv.height*.2)).data;
  let bright=0;
  for(let i=0;i<d.length;i+=4)
   if(d[i]+d[i+1]+d[i+2]>600)bright++;
  return{bright:bright,w:cv.width,h:cv.height};});
 log('subject is centre-frame in the 9:16 crop (pixels)',
  rfPx.bright>200&&rfPx.h>rfPx.w,JSON.stringify(rfPx));
 const emojiRf=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.querySelector(
   '#clipProps .rfPanel').textContent);});
 log('no emoji in reframe panel (DOM scan)',!emojiRf);
 await page.evaluate(()=>{window.__cutlab.setPlayhead(1.5);
  const tb=document.getElementById('tabBody');
  const panel=document.querySelector('#clipProps .rfPanel');
  tb.scrollTop+=panel.getBoundingClientRect().top-
   tb.getBoundingClientRect().top-8;window.scrollTo(0,0);});
 await sleep(400);
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-reframe.png')});
 /* aspect variant preview: same keys, 16:9 canvas */
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfaspect="16:9"]').click());await sleep(350);
 log('aspect variant switches preview to 16:9, keys kept',
  await page.evaluate(()=>{
   const cv=document.getElementById('preview');
   const c=window.__cutlab.project.clips[0];
   return window.__cutlab.project.aspect==='16:9'&&
    cv.width>cv.height&&c.reframe.keys.length>=5;}));
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfaspect="9:16"]').click());await sleep(350);
 /* blur fill: whole frame, gaps are blurred picture not black */
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfmode="blur"]').click());await sleep(300);
 const blurPx=await page.evaluate(async()=>{
  const c=window.__cutlab.project.clips[0];
  await window.__cutlab.reframe.capture(c,1.5);
  window.__cutlab.setPlayhead(1.5);
  const cv=document.getElementById('preview'),
   x=cv.getContext('2d');
  const top=x.getImageData(Math.floor(cv.width/2),4,1,1).data;
  const band=x.getImageData(Math.floor(cv.width*.4),
   Math.floor(cv.height*.45),Math.floor(cv.width*.2),
   Math.floor(cv.height*.1)).data;
  let bright=0;
  for(let i=0;i<band.length;i+=4)
   if(band[i]+band[i+1]+band[i+2]>600)bright++;
  return{top:[top[0],top[1],top[2]],bright:bright,
   mode:c.reframe.mode};});
 log('blur fill: gaps are blurred picture, subject visible',
  blurPx.mode==='blur'&&blurPx.top[2]>30&&blurPx.bright>50,
  JSON.stringify(blurPx));
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfmode="fill"]').click());await sleep(250);
 /* manual override: tap subject writes a key at the playhead */
 await page.evaluate(()=>{window.__cutlab.setPlayhead(1.5);
  document.querySelector('#clipProps [data-rfpick]').click();});
 await sleep(200);
 const rfTap=await page.evaluate(()=>{
  const cv=document.getElementById('preview'),
   r=cv.getBoundingClientRect();
  cv.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,
   clientX:r.left+r.width*.5,clientY:r.top+r.height*.5,
   pointerId:9}));
  const c=window.__cutlab.project.clips[0];
  const near=c.reframe.keys.find(k=>Math.abs(k.t-1.5)<.16);
  return near?{t:near.t,x:near.x,y:near.y}:null;});
 log('tap on preview writes a manual crop key',
  !!rfTap&&rfTap.x>.35&&rfTap.x<.65,JSON.stringify(rfTap));
 /* undo/redo + clear */
 await page.evaluate(()=>document.getElementById('undoBtn').click());
 await sleep(350);
 log('undo removes the manual key tap',
  await page.evaluate(()=>{
   const c=window.__cutlab.project.clips[0];
   return !!c.reframe&&c.reframe.keys.length>=5;}));
 await page.evaluate(()=>document.getElementById('redoBtn').click());
 await sleep(350);
 /* real export with the moving crop */
 await page.evaluate(()=>{window.scrollTo(0,0);
  document.getElementById('exportBtn').click();});
 await sleep(700);
 await page.evaluate(()=>{document.querySelector(
   '#expPresets [data-preset="whatsapp"]').click();
  document.querySelector('#expEngine [data-engine="realtime"]')
   .click();});
 await sleep(400);
 await page.evaluate(()=>document.getElementById('startExport')
  .scrollIntoView());
 await page.evaluate(()=>document.getElementById('startExport').click());
 await page.waitForFunction(()=>
  document.querySelector('#expOut a[download]'),{timeout:45000});
 log('export with auto-reframe crop still green',true);
 await page.evaluate(()=>document.querySelector('#modalClose')
  .click());await sleep(300);
 await page.evaluate(()=>document.querySelector(
  '#clipProps [data-rfclear]').click());await sleep(300);
 log('clear reframe returns to centre crop',
  await page.evaluate(()=>
   !window.__cutlab.project.clips[0].reframe));
 /* mobile: panel fits 360px */
 await page.setViewport({width:360,height:740});await sleep(400);
 await page.evaluate(()=>{document.querySelector(
   '#tabs button[data-tab="clip"]').click();
  document.querySelector('#clipProps .rfPanel')
   .scrollIntoView({block:'start'});});
 await sleep(450);
 const overflowRf=await page.evaluate(()=>
  document.documentElement.scrollWidth>
  document.documentElement.clientWidth+1);
 log('no overflow 360px with reframe panel',!overflowRf);
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-reframe-mobile.png')});
 await page.setViewport({width:1280,height:900});await sleep(300);


 /* Day 17: first-edit path */
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  document.querySelector('#tabs button[data-tab="media"]').click();
  document.getElementById('tabBody').scrollTop=0;window.scrollTo(0,0);});
 await sleep(500);
 const fe1=await page.evaluate(()=>({
  card:!!document.querySelector('#firstEdit .feCard'),
  paths:document.querySelectorAll('#firstEdit [data-fepath]').length,
  steps:document.querySelectorAll('#firstEdit .feSteps li').length,
  next:document.getElementById('feNext').textContent.trim(),
  bulk:!!document.getElementById('feBulk'),
  state:window.__cutlab.firstEdit.state()}));
 log('first-edit card: 4 paths, 4 steps, sample blocks export',
  fe1.card&&fe1.paths===4&&fe1.steps===4&&fe1.bulk&&
  /Replace next sample/.test(fe1.next)&&
  fe1.state.sampleRemaining===3&&fe1.state.nextId==='media',
  JSON.stringify(fe1.state));
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-onboarding.png')});
 await page.evaluate(()=>document.querySelector(
  '#firstEdit [data-fepath="talking"]').click());await sleep(250);
 log('first-edit goal switch remembers talking path',
  await page.evaluate(()=>localStorage.getItem('cutlab-first-goal')==='talking'&&
   /Talking to camera template/.test(document.getElementById('feTemplate').textContent)));
 /* bulk sample-to-own with three real image files */
 const bulkInput=await page.$('#bulkSlotInput');
 await bulkInput.uploadFile(path.join(__dirname,'test-greenscreen.png'),
  path.join(__dirname,'test-greenscreen.png'),
  path.join(__dirname,'test-greenscreen.png'));
 await page.waitForFunction(()=>
  window.__cutlab.firstEdit.state().sampleRemaining===0,{timeout:15000});
 await sleep(400);
 const fe2=await page.evaluate(()=>({
  state:window.__cutlab.firstEdit.state(),
  next:document.getElementById('feNext').textContent.trim(),
  types:window.__cutlab.project.clips.map(c=>c.type)}));
 log('bulk replace fills all sample slots, ready to export',
  fe2.state.ready&&fe2.state.pct===100&&
  /Export my video/.test(fe2.next)&&
  fe2.types.every(t=>t==='image'),JSON.stringify(fe2));
 /* dismiss + reopen */
 await page.evaluate(()=>document.getElementById('feDismiss').click());
 await sleep(200);
 const dismissed=await page.evaluate(()=>
  !!document.getElementById('feReopen'));
 await page.evaluate(()=>document.getElementById('feReopen').click());
 await sleep(200);
 log('first-edit guide dismisses and reopens',dismissed&&
  await page.evaluate(()=>!!document.querySelector('#firstEdit .feCard')));
 /* empty project empty-states */
 await page.evaluate(()=>document.getElementById('projectsBtn').click());
 await sleep(400);
 await page.evaluate(()=>document.getElementById('newProj').click());
 await sleep(500);
 const fe3=await page.evaluate(()=>({
  timelineEmpty:!document.getElementById('timelineEmpty').hidden,
  stageHint:document.getElementById('stageHint').textContent,
  next:document.getElementById('feNext').textContent.trim(),
  state:window.__cutlab.firstEdit.state()}));
 log('empty project: timeline + stage + card all say what to do',
  fe3.timelineEmpty&&/first video/.test(fe3.stageHint)&&
  /Add my video/.test(fe3.next)&&fe3.state.nextId==='media',
  JSON.stringify(fe3));
 const feEmoji=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.getElementById('firstEdit').textContent);});
 log('no emoji in first-edit card',!feEmoji);
 await page.setViewport({width:360,height:740});await sleep(400);
 await page.evaluate(()=>{document.querySelector(
   '#tabs button[data-tab="media"]').click();
  document.getElementById('firstEdit').scrollIntoView({block:'start'});});
 await sleep(450);
 log('no overflow 360px with first-edit card',
  await page.evaluate(()=>document.documentElement.scrollWidth<=
   document.documentElement.clientWidth+1));
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-onboarding-mobile.png')});
 await page.setViewport({width:1280,height:900});await sleep(300);



 /* Day 18.5: dashboard shell — rail | stage | inspector, timeline below */
 await page.evaluate(async()=>{await window.__cutlab.loadSample();
  document.querySelector('#tabs button[data-tab="media"]').click();
  document.getElementById('tabBody').scrollTop=0;window.scrollTo(0,0);});
 await page.setViewport({width:1280,height:900});await sleep(600);
 const dash=await page.evaluate(()=>{
  const r=id=>{const b=document.getElementById(id).getBoundingClientRect();return{left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height};};
  const rail=r('tabs'),stage=r('stageWrap'),insp=r('tabBody'),tl=r('timelineWrap'),pv=r('preview');
  const labels=[...document.querySelectorAll('.tlabel')].map(n=>n.getBoundingClientRect());
  return{rail,stage,insp,tl,pv,
   labelsVisible:labels.every(b=>b.left>=tl.left-1&&b.right<=tl.right+1&&b.width>=58),
   centreDelta:Math.abs((pv.left+pv.width/2)-(stage.left+stage.width/2)),
   ctx:document.getElementById('ctxSelection').textContent,
   inspTitle:document.getElementById('inspectorTitle').textContent,
   noOverflow:document.documentElement.scrollWidth<=document.documentElement.clientWidth+1};});
 log('dashboard desktop: rail/stage/inspector in place, timeline below',
  dash.rail.right<=dash.stage.left+1&&dash.stage.right<=dash.insp.left+1&&
  dash.tl.top>=dash.stage.bottom-1&&dash.tl.left<=dash.rail.left+1&&dash.noOverflow,
  JSON.stringify({rail:dash.rail.left,stage:dash.stage.left,insp:dash.insp.left,tl:dash.tl.top}));
 log('dashboard desktop: preview centred, labels unclipped, context live',
  dash.centreDelta<3&&dash.labelsVisible&&/Purple intro/.test(dash.ctx)&&dash.inspTitle==='Media',
  'centreDelta='+dash.centreDelta.toFixed(1)+' ctx='+dash.ctx);
 await page.screenshot({path:path.join(__dirname,'test-screenshot-dashboard.png')});
 await page.setViewport({width:360,height:740});await sleep(600);
 await page.evaluate(()=>window.scrollTo(0,0));await sleep(250);
 const dashM=await page.evaluate(()=>{
  const r=id=>{const b=document.getElementById(id).getBoundingClientRect();return{left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height};};
  const stage=r('stageWrap'),tl=r('timelineWrap'),tabs=r('tabs'),body=r('tabBody'),pv=r('preview');
  const labels=[...document.querySelectorAll('.tlabel')].map(n=>n.getBoundingClientRect());
  return{stage,tl,tabs,body,
   labelsVisible:labels.every(b=>b.left>=tl.left-1&&b.right<=tl.right+1),
   centreDelta:Math.abs((pv.left+pv.width/2)-(stage.left+stage.width/2)),
   noOverflow:document.documentElement.scrollWidth<=document.documentElement.clientWidth+1};});
 log('dashboard mobile: stage/timeline/tools/inspector stacked, no overlap',
  dashM.stage.bottom<=dashM.tl.top+1&&dashM.tl.bottom<=dashM.tabs.top+1&&
  dashM.tabs.bottom<=dashM.body.top+1&&dashM.noOverflow);
 log('dashboard mobile: preview centred, labels unclipped',
  dashM.centreDelta<3&&dashM.labelsVisible,'centreDelta='+dashM.centreDelta.toFixed(1));
 await page.screenshot({path:path.join(__dirname,'test-screenshot-dashboard-mobile.png')});
 await page.setViewport({width:1280,height:900});await sleep(300);

 /* Day 18.6: minimise timeline, stage/inspector take the room */
 await page.setViewport({width:1280,height:900});await sleep(500);
 await page.evaluate(()=>{localStorage.removeItem('cutlab-timeline-layout');
  window.__cutlab.timelineLayout.setCollapsed(false,false);
  document.getElementById('tlHeightSel').value='standard';
  document.getElementById('tlHeightSel').dispatchEvent(new Event('change'));
  window.scrollTo(0,0);});
 await sleep(550);
 const tlBefore=await page.evaluate(()=>{
  const r=id=>document.getElementById(id).getBoundingClientRect();
  return{stage:r('stageWrap').height,preview:r('preview').height,
   insp:r('tabBody').height,tl:r('timelineWrap').height,
   track:r('trackMain').height,
   state:window.__cutlab.timelineLayout.state()};});
 await page.evaluate(()=>document.getElementById('tlToggleBtn').click());
 await sleep(600);
 const tlAfter=await page.evaluate(()=>{
  const r=id=>document.getElementById(id).getBoundingClientRect();
  return{stage:r('stageWrap').height,preview:r('preview').height,
   insp:r('tabBody').height,tl:r('timelineWrap').height,
   mini:!document.getElementById('miniTimeline').hidden,
   scrollHidden:getComputedStyle(document.getElementById('timelineScroll')).display==='none',
   segs:document.querySelectorAll('.miniSeg').length,
   expanded:document.getElementById('tlToggleBtn').getAttribute('aria-expanded'),
   label:document.getElementById('tlToggleLabel').textContent,
   stored:JSON.parse(localStorage.getItem('cutlab-timeline-layout')),
   state:window.__cutlab.timelineLayout.state()};});
 log('timeline minimised: mini strip shows, tracks hide',
  tlAfter.mini&&tlAfter.scrollHidden&&tlAfter.segs===3&&
  tlAfter.expanded==='false'&&/Show timeline/.test(tlAfter.label)&&
  tlAfter.state.collapsed&&tlAfter.stored.collapsed,
  JSON.stringify(tlAfter.state));
 log('timeline minimised: stage, preview and inspector grow',
  tlAfter.tl<tlBefore.tl-100&&tlAfter.stage>tlBefore.stage+100&&
  tlAfter.preview>tlBefore.preview+60&&tlAfter.insp>tlBefore.insp+100,
  'tl '+Math.round(tlBefore.tl)+'->'+Math.round(tlAfter.tl)+
  ' stage '+Math.round(tlBefore.stage)+'->'+Math.round(tlAfter.stage)+
  ' preview '+Math.round(tlBefore.preview)+'->'+Math.round(tlAfter.preview));
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-dashboard-collapsed.png')});
 /* Mini strip seeks */
 const miniBox=await page.evaluate(()=>{
  const b=document.getElementById('miniTrack').getBoundingClientRect();
  return{x:b.left,y:b.top,width:b.width,height:b.height};});
 await page.mouse.click(miniBox.x+miniBox.width*.75,miniBox.y+miniBox.height/2);
 await sleep(250);
 const miniSeek=await page.evaluate(()=>({t:window.__cutlab.playhead,
  label:document.getElementById('miniTime').textContent,
  ph:document.getElementById('miniPlayhead').style.left}));
 log('mini timeline click seeks with playhead + time',
  Math.abs(miniSeek.t-6.75)<.35&&/0:06/.test(miniSeek.label)&&
  parseFloat(miniSeek.ph)>70,JSON.stringify(miniSeek));
 /* Persistence across reload, then T restores */
 await page.reload({waitUntil:'networkidle2'});await sleep(900);
 const persisted=await page.evaluate(()=>({
  collapsed:document.body.classList.contains('tl-collapsed'),
  state:window.__cutlab.timelineLayout.state()}));
 log('timeline layout persists across reload',
  persisted.collapsed&&persisted.state.collapsed,JSON.stringify(persisted.state));
 await page.evaluate(()=>document.body.focus());
 await page.keyboard.press('t');await sleep(550);
 log('T shortcut restores the timeline',
  await page.evaluate(()=>!document.body.classList.contains('tl-collapsed')&&
   document.getElementById('tlToggleBtn').getAttribute('aria-expanded')==='true'));
 /* Height presets + drag handle */
 const presetH=await page.evaluate(async()=>{
  const sel=document.getElementById('tlHeightSel'),out={};
  for(const v of ['compact','standard','roomy']){
   sel.value=v;sel.dispatchEvent(new Event('change'));
   await new Promise(r=>setTimeout(r,420));
   out[v]=document.getElementById('trackMain').getBoundingClientRect().height;}
  return out;});
 log('timeline height presets compact < standard < roomy',
  presetH.compact<presetH.standard-6&&presetH.roomy>presetH.standard+8,
  JSON.stringify(presetH));
 await page.evaluate(()=>{const sel=document.getElementById('tlHeightSel');
  sel.value='standard';sel.dispatchEvent(new Event('change'));});
 await sleep(450);
 const handleBox=await page.evaluate(()=>{
  const b=document.getElementById('tlDragHandle').getBoundingClientRect();
  return{x:b.left+b.width/2,y:b.top+b.height/2};});
 await page.mouse.move(handleBox.x,handleBox.y);
 await page.mouse.down();
 await page.mouse.move(handleBox.x,handleBox.y-70,{steps:8});
 await page.mouse.up();await sleep(450);
 const dragged=await page.evaluate(()=>({
  state:window.__cutlab.timelineLayout.state(),
  track:document.getElementById('trackMain').getBoundingClientRect().height,
  sel:document.getElementById('tlHeightSel').value}));
 log('drag handle grows timeline to a custom height',
  dragged.state.scale>1.15&&dragged.sel==='custom'&&
  dragged.track>presetH.standard+6,JSON.stringify(dragged));
 const tlEmoji=await page.evaluate(()=>{
  const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  return EMOJI.test(document.getElementById('timelineWrap').textContent);});
 log('no emoji in timeline chrome',!tlEmoji);
 /* Mobile: collapsed stage grows, nothing overflows */
 await page.evaluate(()=>{const sel=document.getElementById('tlHeightSel');
  sel.value='standard';sel.dispatchEvent(new Event('change'));});
 await page.setViewport({width:360,height:740});await sleep(600);
 await page.evaluate(()=>window.scrollTo(0,0));await sleep(250);
 const mobBefore=await page.evaluate(()=>({
  stage:document.getElementById('stage').getBoundingClientRect().height,
  preview:document.getElementById('preview').getBoundingClientRect().height}));
 await page.evaluate(()=>document.getElementById('tlToggleBtn').click());
 await sleep(650);await page.evaluate(()=>window.scrollTo(0,0));await sleep(200);
 const mobAfter=await page.evaluate(()=>({
  stage:document.getElementById('stage').getBoundingClientRect().height,
  preview:document.getElementById('preview').getBoundingClientRect().height,
  mini:!document.getElementById('miniTimeline').hidden,
  noOverflow:document.documentElement.scrollWidth<=
   document.documentElement.clientWidth+1}));
 log('mobile minimised: stage + preview grow, no overflow',
  mobAfter.mini&&mobAfter.noOverflow&&
  mobAfter.stage>mobBefore.stage+50&&mobAfter.preview>mobBefore.preview+30,
  'stage '+Math.round(mobBefore.stage)+'->'+Math.round(mobAfter.stage)+
  ' preview '+Math.round(mobBefore.preview)+'->'+Math.round(mobAfter.preview));
 await page.evaluate(()=>{document.getElementById('toast').hidden=true;});
 await page.screenshot({path:path.join(__dirname,
  'test-screenshot-dashboard-mobile-collapsed.png')});
 await page.evaluate(()=>{window.__cutlab.timelineLayout.setCollapsed(false,false);
  const sel=document.getElementById('tlHeightSel');
  sel.value='standard';sel.dispatchEvent(new Event('change'));});
 await page.setViewport({width:1280,height:900});await sleep(400);

 log('zero page errors',errors.length===0,errors.slice(0,3).join(' | '));
 await browser.close();server.close();
 const passed=results.filter(Boolean).length;
 console.log(passed+'/'+results.length+' browser tests passed');
 process.exit(passed===results.length?0:1);})().catch(e=>{console.error(e);process.exit(1);});
