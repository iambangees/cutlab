'use strict';
const H=window.CutHelpers,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const I=(n,s)=>H.icon(n,s||20);
function hydrateIcons(root){(root||document).querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=I(el.dataset.icon,+(el.dataset.iconSize||20));});}
hydrateIcons();
const canvas=$('#preview'),ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
let project=null,playhead=0,playing=false,pxPerSec=46,sel={kind:'clip',id:null};
const TL_GUTTER=72; /* Day 18.5: timeline label gutter, one source */
let mediaEls={}; // id -> {el,type,url,thumb}
let undoStack=[],redoStack=[],rafId=null,lastTs=0,exporting=false;

/* ---------- IndexedDB ---------- */
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open('cutlab',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('kv');r.result.createObjectStore('blobs');};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function kvSet(k,v){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error);});}
async function kvGet(k){const db=await idb();return new Promise(res=>{const q=db.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>res(null);});}
async function blobSet(k,v){const db=await idb();return new Promise((res,rej)=>{const t=db.transaction('blobs','readwrite');t.objectStore('blobs').put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error);});}
async function blobGet(k){const db=await idb();return new Promise(res=>{const q=db.transaction('blobs').objectStore('blobs').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>res(null);});}

function blankProject(name){return{id:H.uid(),name:name||'Untitled project',aspect:'9:16',clips:[],overlays:[],texts:[],audios:[],captions:null,audioFx:H.defaultAudioFx(),updated:Date.now()};}
function audioFx(){const fx=project.audioFx;
 if(!fx||!fx.duck||!Array.isArray(fx.duck.segments))
  project.audioFx=H.normalizeAudioFx(fx);
 return project.audioFx;}
function itemFx(item){item.fx=H.normalizeItemFx(item);return item.fx;}
function overlays(){if(!project.overlays)project.overlays=[];return project.overlays;}
function snapshot(){undoStack.push(JSON.stringify(project));if(undoStack.length>60)undoStack.shift();redoStack=[];}
let saveTimer=null;
function save(){project.updated=Date.now();clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{
 await kvSet('project:'+project.id,JSON.parse(JSON.stringify(project)));
 let list=(await kvGet('projects'))||[];list=list.filter(p=>p.id!==project.id);
 list.unshift({id:project.id,name:project.name,updated:project.updated});await kvSet('projects',list);
 await kvSet('lastProject',project.id);
 /* Day 14: second autosave copy for crash recovery */
 await kvSet('recovery',{project:JSON.parse(JSON.stringify(project)),
  savedAt:Date.now()});},350);}
function toast(msg,iconName){const t=$('#toast');t.innerHTML=I(iconName||'checkCircle',19)+'<span></span>';
 t.querySelector('span').textContent=msg;t.hidden=false;clearTimeout(t._h);t._h=setTimeout(()=>t.hidden=true,3400);}

/* ---------- sample media ---------- */
function sampleClip(hue,label,dur){return{id:H.uid(),type:'sample',name:label,hue:hue,duration:dur,trimStart:0,trimEnd:dur,speed:1,preset:'none',adj:{},volume:1,transition:'crossfade',zoom:1,opacity:1};}
async function makeBeatBlob(seconds){
 const sr=44100,oc=new OfflineAudioContext(2,sr*seconds,sr);
 const bpm=112,beat=60/bpm;
 function kick(t){const o=oc.createOscillator(),g=oc.createGain();o.frequency.setValueAtTime(150,t);o.frequency.exponentialRampToValueAtTime(45,t+.12);
  g.gain.setValueAtTime(.9,t);g.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(g).connect(oc.destination);o.start(t);o.stop(t+.18);}
 function hat(t,open){const len=sr*(open?.18:.05),buf=oc.createBuffer(1,len,sr),d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*(1-i/len);
  const src=oc.createBufferSource();src.buffer=buf;const f=oc.createBiquadFilter();f.type='highpass';f.frequency.value=7000;
  const g=oc.createGain();g.gain.value=.25;src.connect(f).connect(g).connect(oc.destination);src.start(t);}
 function bass(t,freq){const o=oc.createOscillator(),g=oc.createGain();o.type='triangle';o.frequency.value=freq;
  g.gain.setValueAtTime(.35,t);g.gain.exponentialRampToValueAtTime(.001,t+beat*.9);o.connect(g).connect(oc.destination);o.start(t);o.stop(t+beat);}
 const notes=[55,55,65.4,49];
 for(let bar=0;bar*4*beat<seconds;bar++)for(let b=0;b<4;b++){const t=(bar*4+b)*beat;if(t>=seconds)break;
  if(b%2===0)kick(t);hat(t,b===3);hat(t+beat/2,false);bass(t,notes[bar%4]);}
 const buf=await oc.startRendering();return wavBlob(buf);}
function wavBlob(buf){const nCh=buf.numberOfChannels,len=buf.length*2*nCh+44,ab=new ArrayBuffer(len),v=new DataView(ab);
 const ws=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
 ws(0,'RIFF');v.setUint32(4,len-8,true);ws(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);
 v.setUint16(22,nCh,true);v.setUint32(24,buf.sampleRate,true);v.setUint32(28,buf.sampleRate*nCh*2,true);
 v.setUint16(32,nCh*2,true);v.setUint16(34,16,true);ws(36,'data');v.setUint32(40,len-44,true);
 let off=44;const chans=[];for(let c=0;c<nCh;c++)chans.push(buf.getChannelData(c));
 for(let i=0;i<buf.length;i++)for(let c=0;c<nCh;c++){const s=H.clamp(chans[c][i],-1,1);v.setInt16(off,s*32767,true);off+=2;}
 return new Blob([ab],{type:'audio/wav'});}
async function loadSample(){
 snapshot();project=blankProject('Sample — Lagos vibes');
 project.clips=[sampleClip(265,'Purple intro',3),sampleClip(18,'Sunset',3),sampleClip(160,'Mint outro',3)];
 /* Day 17: sample graphics are slots, so sample-to-own is one tap
    per clip (or one bulk pick) instead of delete-and-rebuild. */
 const slotHints=['Your opening shot','Your main moment','Your closing shot'];
 project.clips.forEach((c,i)=>{c.slot={label:c.name,hint:slotHints[i],filled:false};});
 /* Day 16 demo: Mint outro crop glides across the frame */
 project.clips[2].reframe={mode:'fill',x:.3,y:.5,zoom:1.15,
  keys:[{t:0,x:.3,y:.5},{t:1.5,x:.5,y:.45},{t:3,x:.7,y:.5}],
  engine:null,foundPct:null,aspect:'9:16'};
 project.clips[1].preset='vivid';
 /* Day 12 demo: Sunset clip carries a Golden Hour grade */
 project.clips[1].grade=Object.assign(H.defaultGrade(),
  {look:'golden',amount:.85,temp:8});
 project.texts=[{id:H.uid(),text:'CutLab',start:.3,dur:2.4,x:.5,y:.16,size:64,color:'#ffffff',bg:false,anim:'pop',kind:'text',style:'gradient',font:'montserrat'},
  {id:H.uid(),text:'made on my phone',start:3.3,dur:2.4,x:.5,y:.85,size:40,color:'#ffe08a',bg:false,anim:'typewriter',kind:'text',style:'handwritten',font:'caveat'},
  {id:H.uid(),text:'',shape:'flame',start:6.2,dur:2.2,x:.82,y:.2,size:96,color:'#fb923c',bg:false,anim:'pop',kind:'sticker'}];
 project.overlays=[{id:H.uid(),type:'sample',name:'Reaction cam',hue:190,start:.4,dur:8.2,duration:8.2,trimStart:0,speed:1,ratio:4/3,layout:'reaction-br',x:.76,y:.67,size:.42,hFrac:null,shape:'rounded',radius:.12,rotation:0,opacity:1,borderW:3,borderColor:'#ffffff',blend:'normal',anim:'pop',fit:'cover',shadow:true,flip:false,volume:0,kf:H.kfPresetKf('float',8.2,{x:.76,y:.67})}];
 project.captions={cues:[
  {id:H.uid(),start:.3,end:2.7,text:'Welcome to CutLab',words:[{w:'Welcome',start:.3,end:1.1},{w:'to',start:1.1,end:1.5},{w:'CutLab',start:1.5,end:2.7}]},
  {id:H.uid(),start:3.3,end:5.7,text:'captions made on my phone',words:[{w:'captions',start:3.3,end:4.1},{w:'made',start:4.1,end:4.6},{w:'on',start:4.6,end:4.9},{w:'my',start:4.9,end:5.2},{w:'phone',start:5.2,end:5.7}]},
  {id:H.uid(),start:6.2,end:8.6,text:'no watermark, ever',words:[{w:'no',start:6.2,end:6.7},{w:'watermark,',start:6.7,end:7.8},{w:'ever',start:7.8,end:8.6}]}],
  style:'bold-caption',position:'bottom',size:44,karaoke:true,background:true,show:true,maxWords:6,wordTimed:true,source:'Sample captions'};
 const beat=await makeBeatBlob(9);const aid=H.uid();await blobSet(aid,beat);
 project.audios=[{id:aid,name:'Generated beat',start:0,dur:9,duration:9,volume:.8,fadeIn:.3,fadeOut:1}];
 /* Day 11 demo: beat dips under each caption line (auto-duck) */
 project.audioFx=H.defaultAudioFx();
 project.audioFx.duck={on:true,preset:'balanced',attack:.18,release:.45,
  segments:H.voiceSegmentsFromCues(project.captions.cues),source:'caption lines'};
 await ensureMedia();playhead=0;sel={kind:'clip',id:project.clips[0].id};
 refresh();save();toast('Sample loaded — press play, then try Export','sparkles');}


/* ---------- Day 10: templates ----------
   Starter projects with labelled placeholder slots (helpers TEMPLATES).
   Using one never destroys work: the current project is already
   autosaved and stays under Projects; undo also brings it back. */
function esc(t){return String(t==null?'':t).replace(/[&<>"']/g,
 ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
let tplTheme='signature',pendingSlotId=null,tplCategory='all',tplQuery='',tplSort='recommended';
let tplFavourites=[],brandKit=H.normalizeBrandKit(null),tplPreviewTimer=null,tplPreviewState=null;
try{tplTheme=H.templateTheme(localStorage.getItem('cutlab-tpl-theme')).id;
 tplCategory=H.templateCategory(localStorage.getItem('cutlab-tpl-category')).id;
 tplSort=localStorage.getItem('cutlab-tpl-sort')||'recommended';
 tplFavourites=JSON.parse(localStorage.getItem('cutlab-tpl-favourites')||'[]');
 if(!Array.isArray(tplFavourites))tplFavourites=[];
 brandKit=H.normalizeBrandKit(JSON.parse(localStorage.getItem('cutlab-brand-kit')||'null'));}catch(e){}
function saveTplPrefs(){try{localStorage.setItem('cutlab-tpl-theme',tplTheme);
 localStorage.setItem('cutlab-tpl-category',tplCategory);
 localStorage.setItem('cutlab-tpl-sort',tplSort);
 localStorage.setItem('cutlab-tpl-favourites',JSON.stringify(tplFavourites));}catch(e){}}
function saveBrandKit(){brandKit=H.normalizeBrandKit(brandKit);
 try{localStorage.setItem('cutlab-brand-kit',JSON.stringify(brandKit));}catch(e){}
 renderBrandPreview();renderTemplates();}
function renderBrandPreview(){const box=$('#brandPreview');if(!box)return;
 const label=brandKit.handle||brandKit.name||'Your brand';
 box.innerHTML='<span class="brandBug" style="background:linear-gradient(135deg,'+
  brandKit.primary+','+brandKit.secondary+')"></span><small></small>';
 box.querySelector('.brandBug').textContent=label;
 box.querySelector('small').textContent=brandKit.enabled?
  ((brandKit.name||'Your name')+(brandKit.tagline?' · '+brandKit.tagline:'')+
   ' — applied to the next template you start.'):
  'Turn it on and every new template starts already wearing your colours and name.';}
function initBrandKit(){
 const fields={brandEnabled:'enabled',brandName:'name',brandHandle:'handle',
  brandTagline:'tagline',brandCta:'cta',brandPrimary:'primary',
  brandSecondary:'secondary',brandStyle:'style',brandPosition:'position',
  brandWatermark:'watermark'};
 Object.entries(fields).forEach(([id,key])=>{const el=$('#'+id);if(!el)return;
  if(el.type==='checkbox')el.checked=!!brandKit[key];else el.value=brandKit[key];
  el.addEventListener(el.type==='color'||el.tagName==='SELECT'?'change':'input',()=>{
   brandKit[key]=el.type==='checkbox'?el.checked:el.value;saveBrandKit();});});
 renderBrandPreview();}
function tplPreview(t){
 const model=H.templatePreviewModel(t,tplTheme);
 const first=model.scenes[0],last=model.scenes[model.scenes.length-1];
 const headline=(t.texts&&t.texts[0]&&t.texts[0].text)||t.name;
 const ar=t.aspect.replace(':','/');
 return '<span class="tplPrev" style="--tpl-ar:'+(parseFloat(t.aspect.split(':')[0])/parseFloat(t.aspect.split(':')[1]))+';aspect-ratio:'+ar+
  ';background:linear-gradient(150deg,hsl('+first.hue+',85%,52%),hsl('+last.hue+',85%,32%))" aria-hidden="true">'+
  '<span class="tplHeadline">'+esc(headline)+'</span>'+
  '<span class="tplSceneLabels">'+model.scenes.map((sc,i)=>'<i style="flex:'+sc.dur+'">'+(i+1)+'</i>').join('')+'</span>'+
  '<span class="tplBars">'+model.scenes.map(sc=>'<i style="flex:'+sc.dur+'"></i>').join('')+'</span>'+
  '<span class="tplPlayhead"></span></span>';}
function renderTemplates(){
 const th=$('#tplThemes');if(!th)return;
 const cats=$('#tplCats');
 if(cats){cats.innerHTML=H.TEMPLATE_CATEGORIES.map(c=>{
   const count=c.id==='all'?H.TEMPLATES.length:
    c.id==='favourites'?tplFavourites.filter(id=>H.templateById(id)).length:
    H.TEMPLATES.filter(t=>t.category===c.id).length;
   return '<button data-cat="'+c.id+'" class="'+(tplCategory===c.id?'on':'')+
    '" aria-pressed="'+(tplCategory===c.id)+'">'+I(c.icon,15)+c.name+
    ' <span class="tplCatCount">'+count+'</span></button>';}).join('');
  $$('#tplCats [data-cat]').forEach(b=>b.onclick=()=>{
   tplCategory=b.dataset.cat;saveTplPrefs();renderTemplates();});}
 th.innerHTML=H.TEMPLATE_THEMES.map(t=>'<button data-theme="'+t.id+'" class="'+
  (tplTheme===t.id?'on':'')+'" aria-pressed="'+(tplTheme===t.id)+'" title="'+t.name+' colour theme">'+
  '<span class="tplDot" style="background:linear-gradient(135deg,'+t.swatch[0]+','+t.swatch[1]+')"></span>'+t.name+'</button>').join('');
 $$('#tplThemes [data-theme]').forEach(b=>b.onclick=()=>{
  tplTheme=b.dataset.theme;saveTplPrefs();renderTemplates();});
 const list=H.filterTemplates(tplCategory,tplQuery,tplFavourites,tplSort);
 const count=$('#tplCount');
 if(count)count.innerHTML=I('layout',14)+'<span>'+list.length+' of '+H.TEMPLATES.length+
  ' templates'+(brandKit.enabled?' · brand kit on ('+esc(brandKit.name||brandKit.handle||'your brand')+')':'')+
  ' · preview any storyboard before you commit</span>';
 $('#tplGrid').innerHTML=list.length?list.map(t=>{
  const fav=tplFavourites.includes(t.id);
  return '<div class="tplCard">'+
  '<button class="tplFav'+(fav?' on':'')+'" data-fav="'+t.id+'" aria-pressed="'+fav+
  '" title="'+(fav?'Remove from favourites':'Save to favourites')+'" aria-label="'+
  (fav?'Remove ':'Save ')+esc(t.name)+' '+(fav?'from':'to')+' favourites">'+I('bookmark',17)+'</button>'+
  tplPreview(t)+
  '<b>'+I(t.icon,16)+esc(t.name)+'</b><small>'+esc(t.tagline)+'</small>'+
  '<span class="tplChips"><span>'+esc(H.templateCategory(t.category).name)+'</span><span>'+
  esc(t.level||'Easy')+'</span><span>'+esc(t.bestFor||'')+'</span></span>'+
  '<span class="tplMeta">'+t.aspect+' · '+Math.round(H.templateDuration(t))+'s · '+
  t.slots.length+' slots'+(t.music?' · beat included':'')+
  (t.captions?' · captions included':'')+'</span>'+
  '<span class="tplActions"><button class="ghost" data-preview="'+t.id+'" title="Preview the '+
  esc(t.name)+' storyboard">'+I('eye',16)+' Preview</button>'+
  '<button class="tplUse" data-tpl="'+t.id+'" title="Start from the '+esc(t.name)+' template">'+
  I('layout',16)+' Use</button></span></div>';}).join(''):
  '<div class="tplEmpty">'+I('search',28)+'<b>No templates match that</b>'+
  '<span>Try a shorter search, or clear the category filter.</span><br>'+
  '<button class="ghost" id="tplClear">'+I('x',15)+' Clear search + filters</button></div>';
 $$('#tplGrid [data-tpl]').forEach(b=>b.onclick=()=>loadTemplate(b.dataset.tpl));
 $$('#tplGrid [data-preview]').forEach(b=>b.onclick=()=>openTemplatePreview(b.dataset.preview));
 $$('#tplGrid [data-fav]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.fav;
  tplFavourites=tplFavourites.includes(id)?
   tplFavourites.filter(x=>x!==id):[...tplFavourites,id];
  saveTplPrefs();renderTemplates();
  toast(tplFavourites.includes(id)?'Saved to favourites':'Removed from favourites','bookmark');});
 const clear=$('#tplClear');
 if(clear)clear.onclick=()=>{tplQuery='';tplCategory='all';
  const q=$('#tplSearch');if(q)q.value='';saveTplPrefs();renderTemplates();};}
function stopTemplatePreview(){if(tplPreviewTimer)clearInterval(tplPreviewTimer);
 tplPreviewTimer=null;if(tplPreviewState)tplPreviewState.playing=false;}
function drawTemplatePreview(){
 const st=tplPreviewState;if(!st)return;
 const scene=st.model.scenes[st.scene];if(!scene)return;
 const stage=$('#tplStage');if(!stage)return;
 stage.style.background='linear-gradient(150deg,hsl('+scene.hue+',85%,52%),hsl('+
  ((scene.hue+55)%360)+',85%,30%))';
 $('#tplStageWords').textContent=scene.words[0]||st.model.name;
 $('#tplStageScene').innerHTML='<b></b><small></small>';
 $('#tplStageScene b').textContent=(st.scene+1)+' · '+scene.label+' · '+scene.dur+'s';
 $('#tplStageScene small').textContent=scene.hint+
  (scene.words.length>1?' · Words: '+scene.words.slice(1).join(' / '):'');
 $$('#tplSceneBars [data-scene]').forEach((b,i)=>{
  b.classList.toggle('on',i===st.scene);
  b.setAttribute('aria-pressed',i===st.scene);});
 const play=$('#tplPreviewPlay');
 if(play)play.innerHTML=I(st.playing?'pause':'play',16)+(st.playing?' Pause storyboard':' Play storyboard');}
function openTemplatePreview(id){
 const t=H.templateById(id);if(!t)return;
 stopTemplatePreview();
 const model=H.templatePreviewModel(t,tplTheme);
 tplPreviewState={id,model,scene:0,playing:false};
 openModal(t.name+' — storyboard preview',
  '<div class="tplStage" id="tplStage" style="--tpl-ar:'+(parseFloat(t.aspect.split(':')[0])/parseFloat(t.aspect.split(':')[1]))+';aspect-ratio:'+t.aspect.replace(':','/')+'">'+
  '<div class="tplStageWords" id="tplStageWords"></div>'+
  '<div class="tplStageScene" id="tplStageScene"></div></div>'+
  '<div class="tplSceneBars" id="tplSceneBars" role="group" aria-label="Storyboard scenes">'+
  model.scenes.map((sc,i)=>'<button data-scene="'+i+'" style="flex:'+sc.dur+
   '" title="'+esc(sc.label)+' — '+esc(sc.hint)+'">'+esc(sc.label)+'</button>').join('')+'</div>'+
  '<div class="tplPreviewMeta"><span>'+esc(model.category)+'</span><span>'+esc(model.level)+
  '</span><span>'+model.aspect+'</span><span>'+Math.round(model.duration)+' seconds</span><span>'+
  model.scenes.length+' slots</span>'+(model.music?'<span>Beat included</span>':'')+
  (model.captions.length?'<span>Captions included</span>':'')+
  (brandKit.enabled?'<span>Brand kit will apply</span>':'')+'</div>'+
  '<p class="note">'+I('info',14)+'<span>'+esc(t.tagline)+' Best for: '+esc(model.bestFor)+
  '. Every scene is a labelled slot you swap your own media into.</span></p>'+
  '<div class="tplPreviewControls">'+
  '<button class="ghost" id="tplPreviewPrev">'+I('skipBack',16)+' Previous</button>'+
  '<button class="ghost" id="tplPreviewPlay"></button>'+
  '<button class="ghost" id="tplPreviewNext">Next '+I('skipForward',16)+'</button>'+
  '<button class="big sm" id="tplPreviewUse">'+I('layout',16)+' Use this template</button></div>',
  'tplPreviewSheet');
 $$('#tplSceneBars [data-scene]').forEach(b=>b.onclick=()=>{
  stopTemplatePreview();tplPreviewState.scene=+b.dataset.scene;drawTemplatePreview();});
 $('#tplPreviewPrev').onclick=()=>{stopTemplatePreview();
  tplPreviewState.scene=(tplPreviewState.scene+model.scenes.length-1)%model.scenes.length;
  drawTemplatePreview();};
 $('#tplPreviewNext').onclick=()=>{stopTemplatePreview();
  tplPreviewState.scene=(tplPreviewState.scene+1)%model.scenes.length;
  drawTemplatePreview();};
 $('#tplPreviewPlay').onclick=()=>{
  if(tplPreviewState.playing){stopTemplatePreview();drawTemplatePreview();return;}
  tplPreviewState.playing=true;drawTemplatePreview();
  tplPreviewTimer=setInterval(()=>{
   if($('#modal').hidden||!tplPreviewState){stopTemplatePreview();return;}
   tplPreviewState.scene=(tplPreviewState.scene+1)%model.scenes.length;
   drawTemplatePreview();},1600);};
 $('#tplPreviewUse').onclick=async()=>{stopTemplatePreview();
  $('#modal').hidden=true;await loadTemplate(id);};
 drawTemplatePreview();}
initBrandKit();
const tplSearchEl=$('#tplSearch');
if(tplSearchEl)tplSearchEl.addEventListener('input',()=>{
 tplQuery=tplSearchEl.value;renderTemplates();});
const tplSortEl=$('#tplSort');
if(tplSortEl){tplSortEl.value=tplSort;
 tplSortEl.addEventListener('change',()=>{tplSort=tplSortEl.value;
  saveTplPrefs();renderTemplates();});}
async function applyBuiltTemplate(built,label){
 snapshot();
 project=Object.assign(blankProject(built.name),built);
 delete project.music;
 if(built.music){const secs=Math.ceil(H.totalDur(project.clips));
  const aid=H.uid();await blobSet(aid,await makeBeatBlob(secs));
  project.audios=[{id:aid,name:'Generated beat',start:0,dur:secs,duration:secs,volume:.75,fadeIn:.2,fadeOut:1}];}
 await ensureMedia();playhead=0;
 sel={kind:'clip',id:project.clips[0]&&project.clips[0].id};
 refresh();save();
 const prog=H.templateProgress(project);
 toast(label+' ready — swap your media into '+prog.total+' slots below'+(built.brand?' · brand kit applied':''),'layout');
 const panel=$('#slotPanel');if(panel)panel.scrollIntoView({block:'nearest',behavior:'smooth'});}
async function loadTemplate(id){
 const built=H.buildTemplate(id,{theme:tplTheme,brand:brandKit});
 await applyBuiltTemplate(built,(H.templateById(id)||{}).name||'Template');}
async function renderMyTemplates(){
 const box=$('#myTplList');if(!box)return;
 const list=(await kvGet('myTemplates'))||[];
 box.innerHTML=list.map(r=>'<div class="myTpl">'+I('layout',17)+
  '<span class="slotInfo"><b></b><small>'+esc(r.aspect||'9:16')+' · '+
  (r.clips?r.clips.length:0)+' slots · saved '+
  new Date(r.created||Date.now()).toLocaleDateString()+'</small></span>'+
  '<button data-mytpl="'+r.id+'" title="Start from this template">'+I('layout',15)+' Use</button>'+
  '<button data-mydel="'+r.id+'" title="Delete this template" aria-label="Delete template">'+I('trash',15)+'</button></div>').join('');
 $$('#myTplList .myTpl b').forEach((b,i)=>b.textContent=list[i].name);
 $$('#myTplList [data-mytpl]').forEach(b=>b.onclick=async()=>{
  const rec=((await kvGet('myTemplates'))||[]).find(r=>r.id===b.dataset.mytpl);
  if(rec)await applyBuiltTemplate(H.applyBrandKit(H.instantiateTemplate(rec),brandKit),rec.name);});
 $$('#myTplList [data-mydel]').forEach(b=>b.onclick=async()=>{
  const l=((await kvGet('myTemplates'))||[]).filter(r=>r.id!==b.dataset.mydel);
  await kvSet('myTemplates',l);renderMyTemplates();toast('Template deleted','trash');});}
$('#saveTplBtn').onclick=async()=>{
 if(!project.clips.length)return toast('Add some clips first, then save the shape as a template','info');
 const name=$('#tplName').value.trim()||project.name.replace(/ — my edit$/,'');
 const rec=H.projectToTemplate(project,name);
 const list=((await kvGet('myTemplates'))||[]).filter(r=>r.name!==rec.name);
 list.unshift(rec);await kvSet('myTemplates',list.slice(0,20));
 $('#tplName').value='';renderMyTemplates();
 toast('Saved "'+rec.name+'" — find it under My templates','save');};
function openSlotPicker(id){pendingSlotId=id;$('#slotInput').click();}
async function replaceSlotWithFile(idx,f){
 const clip=project.clips[idx],slotDur=H.clipDur(clip);
 const id=H.uid();await blobSet(id,f);
 const isVideo=f.type.startsWith('video');let duration=slotDur;
 if(isVideo){const url=URL.createObjectURL(f);const v=document.createElement('video');
  v.src=url;v.preload='metadata';
  await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r;});
  duration=v.duration||slotDur;URL.revokeObjectURL(url);}
 project.clips[idx]=H.replaceSlotClip(clip,
  {id,type:isVideo?'video':'image',name:f.name.replace(/\.[^.]+$/,''),duration});
 return{id,isVideo,duration,slotDur,label:clip.slot?clip.slot.label:'Slot'};}
$('#slotInput').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';
 const idx=project.clips.findIndex(c=>c.id===pendingSlotId);
 if(!f||idx<0)return;
 snapshot();const done=await replaceSlotWithFile(idx,f);
 await ensureMedia();sel={kind:'clip',id:done.id};refresh();save();
 const prog=H.templateProgress(project);
 if(prog.remaining===0)toast('All slots filled — edit the words, then Export','checkCircle');
 else toast(done.label+' filled'+
  (done.isVideo&&done.duration>done.slotDur+.05?' (trimmed to the slot — drag its edge to extend)':
   done.isVideo&&done.duration<done.slotDur-.05?' (shorter than the slot, clip shortened)':'')+
  ' · '+prog.remaining+' to go','swap');};
/* Day 17 bulk sample-to-own: pick several files once, they fill the
   open slots in order. Extra files are named, never silently added. */
$('#bulkSlotInput').onchange=async e=>{
 const files=[...e.target.files];e.target.value='';
 if(!files.length)return;
 const plan=H.planSlotFill(H.templateSlots(project),files.length);
 if(!plan.used)return toast('No sample slots left to replace','info');
 snapshot();let lastId=null;
 for(let i=0;i<plan.used;i++){
  const idx=project.clips.findIndex(c=>c.id===plan.slotIds[i]);
  if(idx>=0)lastId=(await replaceSlotWithFile(idx,files[i])).id;}
 await ensureMedia();if(lastId)sel={kind:'clip',id:lastId};
 refresh();save();
 toast(plan.used+' slot'+(plan.used===1?'':'s')+' filled with your media'+
  (plan.remainingAfter?' · '+plan.remainingAfter+' still sample':' — all yours now')+
  (plan.extraFiles?' · '+plan.extraFiles+' extra file'+
   (plan.extraFiles===1?'':'s')+' not used':''),
  plan.remainingAfter?'swap':'checkCircle');};
function renderSlotPanel(){
 const box=$('#slotPanel');if(!box||!project)return;
 const slots=H.templateSlots(project);
 if(!slots.length){box.innerHTML='';return;}
 const prog=H.templateProgress(project);
 box.innerHTML='<div class="slotCard"><div class="slotHead">'+I('swap',17)+
  '<b>Template slots</b><span class="mini">'+prog.filled+' of '+prog.total+' filled</span></div>'+
  '<div class="slotBar" role="progressbar" aria-valuenow="'+prog.pct+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+prog.pct+'%"></i></div>'+
  slots.map((sl,i)=>'<div class="slotRow'+(sl.filled?' done':'')+'">'+
   '<span class="slotNum">'+(sl.filled?I('check',14):(i+1))+'</span>'+
   '<span class="slotInfo"><b></b><small>'+esc(sl.hint)+' · '+H.fmtTime(sl.dur)+
   (sl.filled?' · now: '+esc(sl.name):'')+'</small></span>'+
   '<button data-slot="'+sl.id+'" title="'+(sl.filled?'Swap different media into ':'Add your media to ')+esc(sl.label)+'">'+
   I('swap',15)+(sl.filled?' Swap':' Replace')+'</button></div>').join('')+
  '<p class="note">'+I('info',14)+'<span>Longer video is trimmed to the slot length so the pacing holds — drag the clip edge on the timeline to extend it. Words are editable in the Text tab.</span></p></div>';
 $$('#slotPanel .slotInfo b').forEach((b,i)=>b.textContent=slots[i].label);
 $$('#slotPanel [data-slot]').forEach(b=>b.onclick=()=>openSlotPicker(b.dataset.slot));}

/* ---------- Day 17: 60-second first-edit path ----------
   One card, one next button. State is derived from the project
   (helpers firstEditState), so it stays truthful after undo,
   template swaps and reopening a saved project. */
let firstEditGoal='quick';
try{firstEditGoal=H.firstEditPath(
 localStorage.getItem('cutlab-first-goal')).id;}catch(e){}
function ensureSampleSlots(){
 if(!project)return;
 project.clips.forEach((c,i)=>{
  if(c.type==='sample'&&!c.slot)
   c.slot={label:c.name||('Sample clip '+(i+1)),
    hint:'Swap in your video or photo',filled:false};});}
function firstEditDismissed(){
 try{return localStorage.getItem('cutlab-first-dismissed')===
  (project&&project.id);}catch(e){return false;}}
function switchTab(name){
 const btn=document.querySelector('#tabs button[data-tab="'+name+'"]');
 if(btn)btn.click();}
function renderFirstEdit(){
 const box=$('#firstEdit');if(!box||!project)return;
 ensureSampleSlots();
 const st=H.firstEditState(project),path=H.firstEditPath(firstEditGoal);
 const hint=$('#stageHint');
 if(hint&&!project.clips.length)
  hint.innerHTML=I('film',18)+'<span>Your first video starts below — add media or pick a path</span>';
 if(firstEditDismissed()){
  box.innerHTML='<button class="ghost feReopen" id="feReopen">'+
   I('compass',16)+' First-edit guide · '+st.pct+'% ready</button>';
  $('#feReopen').onclick=()=>{
   try{localStorage.removeItem('cutlab-first-dismissed');}catch(e){}
   renderFirstEdit();};
  return;}
 const nextBtn=
  st.nextId==='media'?(st.clipCount?
   {id:'feNext',icon:'swap',label:'Replace next sample slot'}:
   {id:'feNext',icon:'plus',label:'Add my video / photo'}):
  st.nextId==='words'?{id:'feNext',icon:'type',label:'Add a title'}:
  st.nextId==='sound'?{id:'feNext',icon:'audioLines',label:'Add a generated beat'}:
  {id:'feNext',icon:'download',label:'Export my video'};
 box.innerHTML='<div class="feCard">'+
  '<div class="feHead"><span class="toolTile feTile">'+I('zap',22)+'</span>'+
  '<div><b>Your first video in about a minute</b>'+
  '<small>'+(st.ready?'Everything is in place. Export it.':
   'Four steps. CutLab always shows the next one.')+'</small></div>'+
  '<button class="ghost feDismiss" id="feDismiss" aria-label="Hide first-edit guide">'+
  I('x',15)+'</button></div>'+
  '<div class="chiprow fePaths" role="group" aria-label="What are you making?">'+
  H.FIRST_EDIT_PATHS.map(p=>'<button data-fepath="'+p.id+'" class="'+
   (p.id===firstEditGoal?'on':'')+'">'+I(p.icon,15)+esc(p.name)+'</button>').join('')+
  '</div><p class="note">'+I('info',14)+'<span>'+esc(path.blurb)+
  (path.template?' Starting it keeps your current project saved under Projects.':'')+
  '</span></p>'+
  '<div class="slotBar" role="progressbar" aria-label="First video readiness" aria-valuenow="'+
  st.pct+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+st.pct+'%"></i></div>'+
  '<ol class="feSteps">'+st.steps.map((step,i)=>
   '<li class="'+(step.done?'done':step.id===st.nextId?'next':'')+'">'+
   '<span class="feStepIcon">'+I(step.done?'check':step.icon,16)+'</span>'+
   '<span><b>'+(i+1)+'. '+esc(step.label)+'</b><small>'+esc(step.detail)+'</small></span></li>').join('')+
  '</ol>'+
  (st.sampleOverlays?'<p class="note">'+I('pip',14)+'<span>A sample overlay is still floating on the preview — swap or delete it in the overlay panel below before posting.</span></p>':'')+
  '<button class="big" id="'+nextBtn.id+'">'+I(nextBtn.icon,18)+' '+nextBtn.label+'</button>'+
  '<div class="row feAlt">'+
  (path.template?'<button class="ghost" id="feTemplate">'+I('layout',15)+' Start the '+esc(path.name)+' template</button>':'')+
  (st.sampleRemaining>1?'<button class="ghost" id="feBulk">'+I('swap',15)+' Replace all '+st.sampleRemaining+' samples at once</button>':'')+
  (st.nextId==='words'?'<button class="ghost" id="feCaptions">'+I('captions',15)+' Auto-captions instead</button>':'')+
  (st.nextId==='sound'?'<button class="ghost" id="feMusic">'+I('music',15)+' Add my own music</button>':'')+
  '<button class="ghost" id="feTour">'+I('compass',15)+' Take the tour</button></div></div>';
 $$('#firstEdit [data-fepath]').forEach(b=>b.onclick=()=>{
  firstEditGoal=b.dataset.fepath;
  try{localStorage.setItem('cutlab-first-goal',firstEditGoal);}catch(e){}
  renderFirstEdit();});
 $('#feDismiss').onclick=()=>{
  try{localStorage.setItem('cutlab-first-dismissed',project.id);}catch(e){}
  renderFirstEdit();};
 $('#feNext').onclick=()=>{
  if(st.nextId==='media'){
   if(!st.clipCount)return $('#mediaInput').click();
   const open=H.templateSlots(project).find(s=>!s.filled);
   if(open)return openSlotPicker(open.id);
   return $('#mediaInput').click();}
  if(st.nextId==='words'){switchTab('text');
   const input=$('#textInput');input.focus();input.select();return;}
  if(st.nextId==='sound')return $('#beatBtn').click();
  $('#exportBtn').click();};
 const tpl=$('#feTemplate');
 if(tpl)tpl.onclick=()=>loadTemplate(path.template);
 const bulk=$('#feBulk');
 if(bulk)bulk.onclick=()=>$('#bulkSlotInput').click();
 const caps=$('#feCaptions');
 if(caps)caps.onclick=()=>{switchTab('tools');
  const card=$('#captionCard');
  if(card)card.scrollIntoView({block:'start',behavior:'smooth'});};
 const music=$('#feMusic');
 if(music)music.onclick=()=>{switchTab('audio');$('#audioInput').click();};
 $('#feTour').onclick=()=>startTour();}

/* ---------- media elements ---------- */
async function ensureMedia(){
 const items=[...project.clips.filter(c=>c.type!=='sample'),...overlays().filter(c=>c.type!=='sample'),...project.audios];
 for(const it of items){if(mediaEls[it.id])continue;
  const blob=await blobGet(it.id);if(!blob)continue;
  const url=URL.createObjectURL(blob);
  if(it.type==='image'){const img=new Image();img.src=url;await img.decode().catch(()=>{});
   mediaEls[it.id]={el:img,url,thumb:url};}
  else{const el=document.createElement(it.type==='video'?'video':'audio');
   el.src=url;el.preload='auto';el.playsInline=true;if(it.type==='video')el.muted=false;
   mediaEls[it.id]={el,url};
   if(it.type==='video'){el.addEventListener('loadeddata',()=>{try{const c=document.createElement('canvas');c.width=160;c.height=90;
     c.getContext('2d').drawImage(el,0,0,160,90);mediaEls[it.id].thumb=c.toDataURL();renderTimeline();}catch(e){}},{once:true});}}
 }
}
function total(){return Math.max(H.totalDur(project.clips),...project.audios.map(a=>a.start+a.dur),...overlays().map(o=>o.start+o.dur),0.1);}

/* ---------- compositor ---------- */
function drawSample(c,t,w,h,noLabel,g){g=g||ctx;const hue=(c.hue+t*22)%360;
 const gr=g.createLinearGradient(0,0,w,h);
 gr.addColorStop(0,'hsl('+hue+',85%,55%)');gr.addColorStop(1,'hsl('+((hue+70)%360)+',85%,35%)');
 g.fillStyle=gr;g.fillRect(0,0,w,h);
 g.fillStyle='rgba(255,255,255,.18)';
 for(let i=0;i<5;i++){const x=((i*197+t*60*(i+1))%(w+160))-80,y=(i*131+t*35)%h;
  g.beginPath();g.arc(x,y,34+i*13,0,7);g.fill();}
 g.fillStyle='rgba(255,255,255,.92)';g.textAlign='center';
 if(!noLabel){const label=(c.slot&&!c.slot.filled)?c.slot.label:'CutLab';
  g.font='800 '+Math.round(w*(label.length>12?.075:.11))+'px system-ui';
  g.fillText(label,w/2,h*.52,w*.86);
  if(c.slot&&!c.slot.filled){g.font='600 '+Math.round(w*.045)+'px system-ui';
   g.fillStyle='rgba(255,255,255,.75)';g.fillText('tap Replace in Media to swap yours in',w/2,h*.58,w*.86);}}}

/* ---------- Day 9: background removal + chroma key ----------
   item.bg = {mode:'none'|'person'|'chroma', replace, ...} (helpers
   normalizeBg). The raw frame is painted to a capped-size offscreen,
   alpha is keyed/masked there, then composited over the replacement
   (see-through / blurred / colour / gradient). Person masks come from
   MediaPipe selfie segmentation, loaded ONLY after the user taps the
   download button in the panel (runtime a few MB + ~244 KB model,
   cached by the browser afterwards; frames never leave the device). */
function bgOf(item){return H.normalizeBg(item&&item.bg);}
function bgActive(item){return bgOf(item).mode!=='none'&&!bgPick;}
let bgPick=null; /* {kind,id} while picking a key colour from preview */
const seg={status:'idle',segmenter:null,error:'',masks:{},busy:{},last:{},ts:0};
async function loadSegmenter(){
 if(seg.segmenter)return seg.segmenter;
 if(seg.status==='loading')throw new Error('loading');
 seg.status='loading';seg.error='';refreshBgPanels();
 try{
  const vision=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
  const fileset=await vision.FilesetResolver.forVisionTasks(
   'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
  const opts=delegate=>({baseOptions:{delegate:delegate,
    modelAssetPath:'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'},
   runningMode:'VIDEO',outputCategoryMask:false,outputConfidenceMasks:true});
  try{seg.segmenter=await vision.ImageSegmenter.createFromOptions(fileset,opts('GPU'));}
  catch(e){seg.segmenter=await vision.ImageSegmenter.createFromOptions(fileset,opts('CPU'));}
  seg.status='ready';
 }catch(e){seg.status='error';seg.error=(e&&e.message)||'download failed';}
 refreshBgPanels();
 if(seg.status!=='ready')throw new Error(seg.error||'segmenter failed');
 render(playhead);
 return seg.segmenter;}
/* Run segmentation for one item's current frame; stores the float mask.
   Throttled during playback; fast export awaits it per frame. */
async function segmentItem(item,force){
 if(!item||item.type==='sample'||!seg.segmenter)return false;
 const m=mediaEls[item.id];
 if(!m||!m.el||!(m.el.videoWidth||m.el.naturalWidth))return false;
 const now=performance.now();
 if(seg.busy[item.id])return false;
 if(!force&&seg.last[item.id]&&now-seg.last[item.id]<70)return false;
 seg.busy[item.id]=true;seg.last[item.id]=now;
 try{
  seg.ts=Math.max(seg.ts+1,Math.round(now));
  const result=seg.segmenter.segmentForVideo(m.el,seg.ts);
  const mask=result&&result.confidenceMasks&&result.confidenceMasks[0];
  if(mask){
   seg.masks[item.id]={data:Float32Array.from(mask.getAsFloat32Array()),
    w:mask.width,h:mask.height};
   if(result.close)result.close();
   seg.busy[item.id]=false;
   if(!exporting&&!playing)render(playhead);
   return true;}
 }catch(e){/* one bad frame must not kill playback */}
 seg.busy[item.id]=false;return false;}
function maybeSegment(item){
 if(bgOf(item).mode==='person'&&seg.segmenter)segmentItem(item,false);}
/* Fast export: exact mask per frame for every person-cutout item. */
async function segmentFrameItems(t){
 if(!seg.segmenter)return;
 const jobs=[];
 const at=H.clipAt(project.clips,t);
 if(at&&bgOf(at.clip).mode==='person')jobs.push(segmentItem(at.clip,true));
 for(const ov of overlays())
  if(t>=ov.start&&t<ov.start+ov.dur&&bgOf(ov).mode==='person')
   jobs.push(segmentItem(ov,true));
 if(jobs.length)await Promise.all(jobs);}
/* Paint an item's raw frame covering w x h on context g.
   kind 'clip': full-frame cover. kind 'overlay': cover/contain per fit,
   centred, with the sample label. Returns false when media is missing. */
function paintRaw(g,item,kind,srcT,w,h,local){
 /* Day 16: main clips may carry a reframe (crop follows a focus
    point, blur-fill, or fit+bars). local = clip-local seconds. */
 const rf=kind==='clip'?H.normalizeReframe(item.reframe):null;
 const rfState=rf?H.reframeAt(rf,local==null?0:local):null;
 if(item.type==='sample'){
  if(kind==='overlay'){
   g.save();g.scale(w/405,h/720);drawSample(item,srcT,405,720,true,g);g.restore();
   g.fillStyle='rgba(255,255,255,.95)';g.textAlign='center';g.textBaseline='middle';
   g.font='800 '+Math.max(11,w*.11)+'px system-ui';
   g.fillText(item.name||'Overlay',w/2,h/2);
  }else if(rf){
   /* sample graphics pretend to be a 16:9 source */
   const r=H.reframeRect(1280,720,w,h,rfState);
   if(rfState.mode==='bars'){g.fillStyle='#000';g.fillRect(0,0,w,h);}
   if(rfState.mode==='blur'){
    g.save();g.filter='blur('+Math.max(6,w*.035)+'px) saturate(1.2)';
    const cr=H.coverRect(1280,720,w,h,1.18);
    g.translate(cr.x,cr.y);g.scale(cr.w/1280,cr.h/720);
    drawSample(item,srcT,1280,720,true,g);g.restore();}
   g.save();g.beginPath();g.rect(0,0,w,h);g.clip();
   g.translate(r.x,r.y);g.scale(r.w/1280,r.h/720);
   drawSample(item,srcT,1280,720,false,g);g.restore();
  }else drawSample(item,srcT,w,h,false,g);
  return true;}
 const m=mediaEls[item.id];
 if(m&&m.el&&(m.el.videoWidth||m.el.naturalWidth)){
  const sw=m.el.videoWidth||m.el.naturalWidth,sh=m.el.videoHeight||m.el.naturalHeight;
  if(kind==='overlay'&&item.fit==='contain'){
   const sc=Math.min(w/sw,h/sh);
   g.fillStyle='#14142a';g.fillRect(0,0,w,h);
   g.drawImage(m.el,(w-sw*sc)/2,(h-sh*sc)/2,sw*sc,sh*sc);
  }else if(rf){
   if(rfState.mode==='bars'){g.fillStyle='#000';g.fillRect(0,0,w,h);}
   if(rfState.mode==='blur'){
    g.save();g.filter='blur('+Math.max(6,w*.035)+'px) saturate(1.2)';
    const cr=H.coverRect(sw,sh,w,h,1.18);
    g.drawImage(m.el,cr.x,cr.y,cr.w,cr.h);g.restore();}
   const r=H.reframeRect(sw,sh,w,h,rfState);
   g.drawImage(m.el,r.x,r.y,r.w,r.h);
  }else{const r=H.coverRect(sw,sh,w,h,1);g.drawImage(m.el,r.x,r.y,r.w,r.h);}
  return true;}
 g.fillStyle='#181828';g.fillRect(0,0,w,h);
 g.fillStyle='#888';g.font='600 '+Math.max(12,w*.07)+'px system-ui';
 g.textAlign='center';g.textBaseline='middle';
 g.fillText(item.name||'clip',w/2,h/2);
 return false;}
const cutCache={};
function cutoutCanvas(item,kind,srcT,w,h,local){
 /* Cap keying resolution: 720px wide is plenty for a soft edge and
    keeps phones realtime; the result is scaled up smoothly. */
 const scale=Math.min(1,720/Math.max(1,w));
 const pw=Math.max(2,Math.round(w*scale)),ph=Math.max(2,Math.round(h*scale));
 let slot=cutCache[item.id];
 if(!slot){slot=cutCache[item.id]={canvas:document.createElement('canvas')};}
 if(slot.canvas.width!==pw||slot.canvas.height!==ph){
  slot.canvas.width=pw;slot.canvas.height=ph;}
 const g=slot.canvas.getContext('2d',{willReadFrequently:true});
 g.clearRect(0,0,pw,ph);
 paintGraded(g,item,kind,srcT,pw,ph,local); /* Day 12: grade before keying */
 const bg=bgOf(item);
 try{
  const img=g.getImageData(0,0,pw,ph);
  if(bg.mode==='chroma')H.applyChromaKey(img.data,bg);
  else if(bg.mode==='person'){
   const mask=seg.masks[item.id];
   if(mask)H.applyPersonMask(img.data,pw,ph,mask.data,mask.w,mask.h,bg);
   maybeSegment(item);}
  g.putImageData(img,0,0);
 }catch(e){/* tainted/odd frame: show raw rather than crash */}
 return slot.canvas;}
/* Replacement backdrop inside rect (x,y,w,h); caller clips if needed. */
function paintBgReplace(item,kind,srcT,x,y,w,h,local){
 const bg=bgOf(item);
 if(bg.replace==='transparent')return;
 if(bg.replace==='color'){ctx.fillStyle=bg.color;ctx.fillRect(x,y,w,h);return;}
 if(bg.replace==='gradient'){
  const stops=H.bgGradient(bg.gradient).stops;
  const gr=ctx.createLinearGradient(x,y,x,y+h);
  gr.addColorStop(0,stops[0]);gr.addColorStop(1,stops[1]);
  ctx.fillStyle=gr;ctx.fillRect(x,y,w,h);return;}
 /* blurred: same frame, scaled up a touch so blur edges stay covered */
 ctx.save();
 ctx.filter='blur('+Math.max(2,bg.blur*(w/405))+'px) saturate(1.15)';
 const pad=bg.blur*(w/405)*1.6;
 ctx.translate(x-pad,y-pad);
 ctx.scale((w+pad*2)/w,(h+pad*2)/h);
 paintRaw(ctx,item,kind,srcT,w,h,local);
 ctx.restore();}

/* ---------- Day 12: colour grade ----------
   Looks + imported .cube LUTs + HSL + auto-enhance + match-colour.
   The whole grade bakes into one 33^3 LUT (helpers bakeGradeLut) and
   applies through WebGL (atlas texture, trilinear) so preview, cover
   and both export engines see the identical transform at full
   resolution. No WebGL -> CPU pixel loop capped at 720px wide, like
   chroma keying. Imported LUTs live in IndexedDB (kv 'luts'); clips
   only store the lutId, so undo snapshots stay small. */
let lutLib=[];
async function loadLuts(){const l=await kvGet('luts');
 lutLib=Array.isArray(l)?l.filter(r=>r&&r.id&&r.data&&r.size>=2):[];}
async function saveLuts(){await kvSet('luts',lutLib);}
function lutRecord(id){return lutLib.find(r=>r.id===id)||null;}
function gradeOf(item){return H.normalizeGrade(item);}
const bakedCache=new Map();
function bakedFor(item){
 const g=gradeOf(item);
 if(!H.gradeActive(g))return null;
 const rec=g.look==='custom'?lutRecord(g.lutId):null;
 const key=JSON.stringify(g)+'|'+(rec?rec.id+':'+rec.size:'');
 if(bakedCache.has(key))return bakedCache.get(key);
 const lut=rec?{data:rec.data,size:rec.size,scale:255,
  domainMin:rec.domainMin,domainMax:rec.domainMax}:null;
 const baked=H.bakeGradeLut(g,lut,33);
 if(bakedCache.size>24)bakedCache.delete(bakedCache.keys().next().value);
 bakedCache.set(key,baked);
 return baked;}
const gradeSrc=document.createElement('canvas');
const gradeCpu=document.createElement('canvas');
let glState=null; /* null=untried, false=CPU only, object=ready */
function initGl(){
 if(glState!==null)return glState;
 try{
  const cv=document.createElement('canvas');
  const gl=cv.getContext('webgl',{alpha:true,premultipliedAlpha:false,
   preserveDrawingBuffer:false,antialias:false});
  if(!gl){glState=false;return glState;}
  const vs='attribute vec2 p;varying vec2 vUv;'+
   'void main(){vUv=(p+1.0)/2.0;gl_Position=vec4(p,0.0,1.0);}';
  const fsBody='varying vec2 vUv;uniform sampler2D uSrc;'+
   'uniform sampler2D uLut;uniform float uSize;'+
   'void main(){vec4 src=texture2D(uSrc,vUv);'+
   'vec3 c=clamp(src.rgb,0.0,1.0);float n=uSize-1.0;'+
   'float blue=c.b*n;float b0=floor(blue);float b1=min(b0+1.0,n);'+
   'float bf=blue-b0;'+
   'vec2 uv0=vec2((b0*uSize+c.r*n+0.5)/(uSize*uSize),(c.g*n+0.5)/uSize);'+
   'vec2 uv1=vec2((b1*uSize+c.r*n+0.5)/(uSize*uSize),(c.g*n+0.5)/uSize);'+
   'vec3 graded=mix(texture2D(uLut,uv0).rgb,texture2D(uLut,uv1).rgb,bf);'+
   'gl_FragColor=vec4(graded,src.a);}';
  function shader(type,src){const s=gl.createShader(type);
   gl.shaderSource(s,src);gl.compileShader(s);
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error('shader');
   return s;}
  let prog=null;
  for(const prec of['highp','mediump']){
   try{prog=gl.createProgram();
    gl.attachShader(prog,shader(gl.VERTEX_SHADER,vs));
    gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,
     'precision '+prec+' float;'+fsBody));
    gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error('link');
    break;}catch(e){prog=null;}}
  if(!prog){glState=false;return glState;}
  const buf=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),
   gl.STATIC_DRAW);
  const loc=gl.getAttribLocation(prog,'p');
  gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
  function tex(){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
   return t;}
  glState={cv:cv,gl:gl,prog:prog,srcTex:tex(),lutTex:tex(),lutRef:null,
   uSrc:gl.getUniformLocation(prog,'uSrc'),
   uLut:gl.getUniformLocation(prog,'uLut'),
   uSize:gl.getUniformLocation(prog,'uSize')};
 }catch(e){glState=false;}
 return glState;}
function uploadLutAtlas(baked){
 const st=glState,size=baked.size;
 const data=new Uint8Array(size*size*size*4);
 for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){
  const si=((b*size+g)*size+r)*3;
  const di=(g*size*size+b*size+r)*4;
  data[di]=baked.data[si];data[di+1]=baked.data[si+1];
  data[di+2]=baked.data[si+2];data[di+3]=255;}
 const gl=st.gl;
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,st.lutTex);
 gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size*size,size,0,gl.RGBA,
  gl.UNSIGNED_BYTE,data);
 st.lutRef=baked;}
/* Paint item's frame with its grade into g covering w x h.
   Returns true when a grade was applied. */
function paintGraded(g,item,kind,srcT,w,h,local){
 const baked=bakedFor(item);
 if(!baked){paintRaw(g,item,kind,srcT,w,h,local);return false;}
 const st=initGl();
 if(st){
  if(gradeSrc.width!==w||gradeSrc.height!==h){
   gradeSrc.width=w;gradeSrc.height=h;}
  const sg=gradeSrc.getContext('2d');
  sg.clearRect(0,0,w,h);paintRaw(sg,item,kind,srcT,w,h,local);
  const gl=st.gl;
  if(st.cv.width!==w||st.cv.height!==h){st.cv.width=w;st.cv.height=h;}
  gl.viewport(0,0,w,h);gl.useProgram(st.prog);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,st.srcTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,gradeSrc);
  if(st.lutRef!==baked)uploadLutAtlas(baked);
  gl.uniform1i(st.uSrc,0);gl.uniform1i(st.uLut,1);
  gl.uniform1f(st.uSize,baked.size);
  gl.drawArrays(gl.TRIANGLES,0,3);
  g.drawImage(st.cv,0,0,w,h);
  return true;}
 /* CPU fallback: cap width like chroma keying, scale back up. */
 const scale=Math.min(1,720/Math.max(1,w));
 const pw=Math.max(2,Math.round(w*scale)),ph=Math.max(2,Math.round(h*scale));
 if(gradeCpu.width!==pw||gradeCpu.height!==ph){
  gradeCpu.width=pw;gradeCpu.height=ph;}
 const cg=gradeCpu.getContext('2d',{willReadFrequently:true});
 cg.clearRect(0,0,pw,ph);paintRaw(cg,item,kind,srcT,pw,ph,local);
 try{const img=cg.getImageData(0,0,pw,ph);
  H.applyLutToPixels(img.data,baked);cg.putImageData(img,0,0);}catch(e){}
 g.drawImage(gradeCpu,0,0,w,h);
 return true;}

const colourUI={hslRange:'red',histMode:'rgb',histAfter:true,
 autoStrength:.75,matchRefId:null,busy:false};
function clipSrcTime(c){
 const start=clipStartTime(c.id),local=playhead-start,dur=H.clipDur(c);
 if(local>=0&&local<=dur)return H.sourceTime(c,local);
 return H.sourceTime(c,dur/2);}
function sampleSize(kind,item,maxW){
 if(kind==='overlay'){const r=item.ratio||4/3;
  return{w:maxW,h:Math.max(2,Math.round(maxW/r))};}
 const s=H.aspectSize(project.aspect,720);
 const sc=maxW/s.w;return{w:maxW,h:Math.max(2,Math.round(s.h*sc))};}
/* Small frame pixels for histogram/stats. graded=true applies the
   baked LUT on CPU so the histogram shows the result, not the raw. */
function samplePixels(item,kind,srcT,graded,maxW){
 const sz=sampleSize(kind,item,maxW||160);
 const cv=document.createElement('canvas');cv.width=sz.w;cv.height=sz.h;
 const g=cv.getContext('2d',{willReadFrequently:true});
 paintRaw(g,item,kind,srcT,sz.w,sz.h);
 let img;
 try{img=g.getImageData(0,0,sz.w,sz.h);}catch(e){return null;}
 if(graded){const baked=bakedFor(item);
  if(baked)H.applyLutToPixels(img.data,baked);}
 return img.data;}
async function samplePixelsSeeked(item,kind,srcT){
 const m=mediaEls[item.id];
 if(item.type==='video'&&m&&m.el){
  pause();await seekElement(m.el,srcT);}
 const px=samplePixels(item,kind,srcT,false,160);
 syncMedia(playhead,false);
 if(m&&m.el&&item.type==='video')
  m.el.addEventListener('seeked',()=>render(playhead),{once:true});
 return px;}
function drawHistogram(c){
 const cv=$('#histCanvas'),stats=$('#histStats');
 if(!cv||!c)return;
 const px=samplePixels(c,'clip',clipSrcTime(c),colourUI.histAfter,160);
 const g=cv.getContext('2d'),W=cv.width,Hh=cv.height;
 g.clearRect(0,0,W,Hh);
 g.fillStyle='#0d0d16';g.fillRect(0,0,W,Hh);
 if(!px){if(stats)stats.textContent='No frame to read yet.';return;}
 const bins=H.histogramBins(px,64),st=H.frameStats(px);
 g.strokeStyle='rgba(255,255,255,.09)';g.lineWidth=1;
 [0.25,0.5,0.75].forEach(f=>{g.beginPath();
  g.moveTo(W*f,0);g.lineTo(W*f,Hh);g.stroke();});
 const bw=W/bins.bins;
 function channel(arr,fill){
  g.beginPath();g.moveTo(0,Hh);
  arr.forEach((v,i)=>g.lineTo((i+.5)*bw,Hh-Math.pow(v,.55)*(Hh-14)));
  g.lineTo(W,Hh);g.closePath();g.fillStyle=fill;g.fill();}
 if(colourUI.histMode==='rgb'){
  g.globalCompositeOperation='lighter';
  channel(bins.r,'rgba(244,63,94,.55)');
  channel(bins.g,'rgba(74,222,128,.5)');
  channel(bins.b,'rgba(96,165,250,.55)');
  g.globalCompositeOperation='source-over';
 }else channel(bins.y,'rgba(226,232,240,.75)');
 /* clipping markers */
 g.fillStyle='#fbbf24';
 if(st.clipShadow>.005){g.beginPath();g.moveTo(2,2);g.lineTo(14,2);
  g.lineTo(8,12);g.closePath();g.fill();}
 if(st.clipHigh>.005){g.beginPath();g.moveTo(W-14,2);g.lineTo(W-2,2);
  g.lineTo(W-8,12);g.closePath();g.fill();}
 if(stats)stats.textContent=
  (colourUI.histAfter?'After grade':'Before grade')+
  ' · brightness '+Math.round(st.lumaMean*100)+'%'+
  ' · crushed shadows '+Math.round(st.clipShadow*100)+'%'+
  ' · blown highlights '+Math.round(st.clipHigh*100)+'%'+
  (st.clipShadow>.03||st.clipHigh>.03?
   ' — amber marker means detail is clipping':'');}
let histTimer=null;
function scheduleHistogram(c){
 clearTimeout(histTimer);
 histTimer=setTimeout(()=>drawHistogram(c),90);}
/* Look preview thumbnails: the clip's own frame through each look. */
const lookBakeCache={},lookThumbCache={};
function lookBaked(id,rec){
 const key=id+(rec?':'+rec.id:'');
 if(!lookBakeCache[key]){
  const g=H.defaultGrade();g.look=id;
  if(rec)g.lutId=rec.id;
  lookBakeCache[key]=H.bakeGradeLut(g,rec?
   {data:rec.data,size:rec.size,scale:255,
    domainMin:rec.domainMin,domainMax:rec.domainMax}:null,17);}
 return lookBakeCache[key];}
function lookThumb(c,id,rec){
 const srcT=clipSrcTime(c);
 const key=c.id+'|'+Math.round(srcT*2)+'|'+id+(rec?rec.id:'')+
  '|'+Math.round(playhead*2);
 if(lookThumbCache[key])return lookThumbCache[key];
 const W=120,Hh=76,cv=document.createElement('canvas');
 cv.width=W;cv.height=Hh;
 const g=cv.getContext('2d',{willReadFrequently:true});
 paintRaw(g,c,'clip',srcT,W,Hh);
 if(id!=='none'){
  try{const img=g.getImageData(0,0,W,Hh);
   H.applyLutToPixels(img.data,lookBaked(id,rec));
   g.putImageData(img,0,0);}catch(e){}}
 const url=cv.toDataURL();
 if(Object.keys(lookThumbCache).length>80)
  Object.keys(lookThumbCache).slice(0,40)
   .forEach(k=>delete lookThumbCache[k]);
 lookThumbCache[key]=url;
 return url;}
async function importLutText(text,fallbackName){
 const parsed=H.parseCube(text);
 const bytes=H.lutFloatToBytes(parsed.data);
 const capped=H.resampleLut(bytes,parsed.size,33);
 const name=(parsed.title||fallbackName||'Imported LUT')
  .replace(/\.[^.]+$/,'').slice(0,60);
 const rec={id:H.uid(),name:name,size:capped.size,data:capped.data,
  domainMin:parsed.domainMin,domainMax:parsed.domainMax,
  created:Date.now()};
 lutLib=lutLib.filter(r=>r.name!==name);
 lutLib.unshift(rec);lutLib=lutLib.slice(0,12);
 await saveLuts();
 return rec;}
function applyLookTo(item,lookId,rec){
 item.grade=gradeOf(item);
 item.grade.look=lookId;
 item.grade.lutId=rec?rec.id:null;
 item.grade.lutName=rec?rec.name:'';
 if(item.grade.amount<=0)item.grade.amount=1;}
async function autoEnhanceClip(c){
 if(!c||colourUI.busy)return;
 colourUI.busy=true;renderColourPanel(c);
 try{
  const px=await samplePixelsSeeked(c,'clip',clipSrcTime(c));
  if(!px)throw new Error('no frame');
  const st=H.frameStats(px);
  const fix=H.autoEnhance(st,colourUI.autoStrength);
  snapshot();c.grade=gradeOf(c);
  ['exposure','contrast','saturation','temp','tint','shadows',
   'highlights'].forEach(k=>{c.grade[k]=fix[k];});
  c.grade.auto={label:fix.label};
  toast('Auto-enhance: '+fix.label,'wand');
 }catch(e){toast('Could not read that frame to enhance it','alert');}
 colourUI.busy=false;renderProps();render(playhead);save();}
async function matchClipColour(c){
 if(!c||colourUI.busy)return;
 const ref=project.clips.find(x=>x.id===colourUI.matchRefId&&x.id!==c.id)||
  project.clips.find(x=>x.id!==c.id);
 if(!ref)return toast('Add a second clip to match to','info');
 colourUI.busy=true;renderColourPanel(c);
 try{
  const srcPx=await samplePixelsSeeked(c,'clip',clipSrcTime(c));
  const refMid=H.sourceTime(ref,H.clipDur(ref)/2);
  const refPx=await samplePixelsSeeked(ref,'clip',refMid);
  if(!srcPx||!refPx)throw new Error('no frame');
  const m=H.matchColour(H.frameStats(srcPx),H.frameStats(refPx));
  snapshot();c.grade=gradeOf(c);
  c.grade.match={refId:ref.id,refName:ref.name,
   gain:m.gain,offset:m.offset,amount:1};
  toast('Matched to '+ref.name+' — drag Amount to soften it','match');
 }catch(e){toast('Could not read those frames to match them','alert');}
 colourUI.busy=false;renderProps();render(playhead);save();}
const GRADE_SLIDERS=[
 ['exposure','Exposure','aperture'],['contrast','Contrast','contrast'],
 ['saturation','Saturation','droplet'],['vibrance','Vibrance','sparkles'],
 ['temp','Temperature','thermometer'],['tint','Tint','palette'],
 ['shadows','Shadows','eye'],['highlights','Highlights','sun'],
 ['fade','Fade','wind']];
function gradeSliderHtml(key,label,icon,value){
 return '<label><span class="sliderLabel"><span class="adjLabel">'+
  I(icon,15)+label+'</span><b data-gradeval="'+key+'">'+
  (value>0?'+':'')+Math.round(value)+'</b></span>'+
  '<input type="range" data-grade="'+key+'" min="-100" max="100" step="1" '+
  'value="'+Math.round(value)+'" aria-label="'+label+'"></label>';}
function renderColourPanel(c){
 const box=$('#colourPanel');if(!box)return;
 if(!c){box.innerHTML=emptyState('palette',
  'Select a clip, then grade its colour here — looks, LUTs, HSL, auto-enhance and match-colour.');
  return;}
 const g=gradeOf(c),active=H.gradeActive(g);
 const missingLut=g.look==='custom'&&!lutRecord(g.lutId);
 const others=project.clips.filter(x=>x.id!==c.id);
 if(!others.some(x=>x.id===colourUI.matchRefId))
  colourUI.matchRefId=others.length?others[0].id:null;
 const range=H.HSL_RANGES.find(r=>r.id===colourUI.hslRange)||H.HSL_RANGES[0];
 const hsl=g.hsl[range.id];
 let html='<div class="colourCard">'+
  '<div class="propHead">'+I('palette',15)+'Colour grade'+
  (active?'<span class="gradeBadge">on</span>':'')+
  '<span class="mini gradeClipName">'+esc(c.name)+'</span></div>'+
  '<div class="propHead">'+I('sparkles',15)+'Looks</div>'+
  '<div class="lookGrid">'+
  '<button class="lookCard'+(g.look==='none'?' on':'')+'" data-look="none" '+
   'title="Original colour, no look"><span class="lookThumb" style="background-image:url('+
   lookThumb(c,'none')+')"></span><span class="lookName">Original</span></button>'+
  H.LOOKS.map(l=>'<button class="lookCard'+(g.look===l.id?' on':'')+
   '" data-look="'+l.id+'" title="'+esc(l.name)+' — '+esc(l.desc)+'">'+
   '<span class="lookThumb" style="background-image:url('+
   lookThumb(c,l.id)+')"></span><span class="lookName">'+l.name+
   '</span></button>').join('')+
  lutLib.map(r=>'<button class="lookCard'+
   (g.look==='custom'&&g.lutId===r.id?' on':'')+
   '" data-looklut="'+r.id+'" title="Imported LUT '+esc(r.name)+
   ' ('+r.size+'^3)"><span class="lookThumb" style="background-image:url('+
   lookThumb(c,'custom',r)+')"></span><span class="lookName">'+
   esc(r.name)+'</span></button>').join('')+
  '</div>';
 if(g.look!=='none')
  html+='<label><span class="sliderLabel"><span class="adjLabel">'+
   I('droplet',15)+'Look amount</span><b id="lookAmtVal">'+
   Math.round(g.amount*100)+'%</b></span>'+
   '<input type="range" id="lookAmt" min="0" max="100" step="1" value="'+
   Math.round(g.amount*100)+'" aria-label="Look amount"></label>';
 if(missingLut)
  html+='<p class="note">'+I('alert',14)+'<span>The imported LUT for this clip ('+
   esc(g.lutName||'unnamed')+') is not on this device, so only your sliders apply. Re-import the .cube file to bring the look back.</span></p>';
 html+='<div class="row"><button class="ghost" id="lutImportBtn" style="flex:1">'+
  I('cube',16)+' Import .cube LUT</button>'+
  '<input type="file" id="lutInput" accept=".cube,text/plain" hidden></div>';
 if(lutLib.length)
  html+='<div class="lutList">'+lutLib.map(r=>
   '<div class="lutRow">'+I('cube',15)+'<span class="slotInfo"><b>'+esc(r.name)+
   '</b><small>3D LUT '+r.size+'^3 · stored on this device</small></span>'+
   '<button data-lutapply="'+r.id+'" title="Apply '+esc(r.name)+'">Apply</button>'+
   '<button data-lutdel="'+r.id+'" title="Delete '+esc(r.name)+
   '" aria-label="Delete LUT">'+I('trash',15)+'</button></div>').join('')+'</div>';
 html+='<div class="propHead">'+I('histogram',15)+'Histogram</div>'+
  '<canvas id="histCanvas" width="640" height="180" '+
  'aria-label="Colour histogram of the selected clip"></canvas>'+
  '<div class="chiprow" role="group" aria-label="Histogram mode">'+
  '<button data-histmode="rgb" class="'+(colourUI.histMode==='rgb'?'on':'')+
  '">RGB</button><button data-histmode="luma" class="'+
  (colourUI.histMode==='luma'?'on':'')+'">Brightness</button>'+
  '<button data-histafter="0" class="'+(!colourUI.histAfter?'on':'')+
  '">Before</button><button data-histafter="1" class="'+
  (colourUI.histAfter?'on':'')+'">After</button>'+
  '<button id="histRefresh" title="Re-read the frame at the playhead">'+
  I('rotate',14)+' Re-read frame</button></div>'+
  '<p class="note" id="histStats"></p>'+
  '<div class="propHead">'+I('wand',15)+'Auto-enhance</div>'+
  '<div class="chiprow" role="group" aria-label="Auto-enhance strength">'+
  [[.45,'Gentle'],[.75,'Balanced'],[1,'Strong']].map(([v,n])=>
   '<button data-autostr="'+v+'" class="'+
   (colourUI.autoStrength===v?'on':'')+'">'+n+'</button>').join('')+'</div>'+
  '<button class="big" id="autoEnhanceBtn" '+(colourUI.busy?'disabled':'')+'>'+
  I('wand',17)+(colourUI.busy?' Reading frame…':' Auto-enhance this clip')+
  '</button>'+
  (g.auto&&g.auto.label?'<p class="note">'+I('checkCircle',14)+
   '<span>Last auto-enhance: '+esc(g.auto.label)+'.</span></p>':'')+
  '<p class="note">'+I('info',14)+'<span>Reads the frame at the playhead (or the clip middle), stretches contrast, fixes exposure and colour cast. It replaces the Adjust sliders below — your look, HSL and match stay. Undo brings the old grade back.</span></p>'+
  '<div class="propHead">'+I('match',15)+'Match colour</div>';
 if(others.length){
  html+='<label>Match this clip to <select id="matchRef" '+
   'aria-label="Reference clip">'+others.map(x=>
    '<option value="'+x.id+'"'+(x.id===colourUI.matchRefId?' selected':'')+
    '>'+esc(x.name)+'</option>').join('')+'</select></label>'+
   '<button class="big" id="matchBtn" '+(colourUI.busy?'disabled':'')+'>'+
   I('match',17)+' Match to reference</button>';
 }else html+='<p class="note">'+I('info',14)+
  '<span>Add a second clip and Match colour will copy its brightness and colour balance onto this one — handy when two takes were shot in different light.</span></p>';
 if(g.match)
  html+='<label><span class="sliderLabel"><span class="adjLabel">'+
   I('match',15)+'Match amount</span><b id="matchAmtVal">'+
   Math.round(g.match.amount*100)+'%</b></span>'+
   '<input type="range" id="matchAmt" min="0" max="100" step="1" value="'+
   Math.round(g.match.amount*100)+'" aria-label="Match amount"></label>'+
   '<div class="row"><span class="mini" style="flex:1">Matched to '+
   esc(g.match.refName||'reference clip')+'</span>'+
   '<button class="ghost" id="matchClear">'+I('x',15)+' Clear match</button></div>';
 html+='<div class="propHead">'+I('sliders',15)+'Adjust</div>'+
  '<div class="sliders">'+GRADE_SLIDERS.map(([k,n,ic])=>
   gradeSliderHtml(k,n,ic,g[k])).join('')+'</div>'+
  '<div class="propHead">'+I('palette',15)+'HSL — one colour family at a time</div>'+
  '<div class="hslRanges" role="group" aria-label="Colour family">'+
  H.HSL_RANGES.map(r=>{const v=g.hsl[r.id];
   const touched=v.h||v.s||v.l;
   return '<button data-hslrange="'+r.id+'" class="'+
    (range.id===r.id?'on':'')+'" title="'+r.name+
    (touched?' (adjusted)':'')+'"><span class="hslDot" style="background:'+
    r.color+'"></span>'+r.name.replace(/s$/,'')+
    (touched?'<span class="hslTouched"></span>':'')+'</button>';}).join('')+
  '</div>'+
  '<div class="sliders">'+
  [['h','Hue shift'],['s','Saturation'],['l','Lightness']].map(([k,n])=>
   '<label><span class="sliderLabel"><span class="adjLabel">'+
   '<span class="hslDot" style="background:'+range.color+'"></span>'+
   range.name+' '+n.toLowerCase()+'</span><b data-hslval="'+k+'">'+
   (hsl[k]>0?'+':'')+Math.round(hsl[k])+'</b></span>'+
   '<input type="range" data-hsl="'+k+'" min="-100" max="100" step="1" value="'+
   Math.round(hsl[k])+'" aria-label="'+range.name+' '+n+'"></label>').join('')+
  '</div>'+
  '<p class="note">'+I('info',14)+'<span>HSL only touches that colour family — push Greens saturation for grass, pull Oranges lightness for skin. Grey and white stay put.</span></p>'+
  '<div class="row"><button class="ghost" id="gradeApplyAll" style="flex:1">'+
  I('layers',15)+' Apply grade to all clips</button>'+
  '<button class="ghost" id="gradeReset" style="flex:1">'+
  I('rotate',15)+' Reset grade</button></div>'+
  '<p class="note">'+I('info',14)+'<span>Grade applies to the clip itself, in preview and export. The filter preset and Basic sliders above still apply on top.</span></p>'+
  '</div>';
 box.innerHTML=html;
 const touch=()=>{render(playhead);save();scheduleHistogram(c);};
 $$('#colourPanel [data-look]').forEach(b=>b.onclick=()=>{
  snapshot();applyLookTo(c,b.dataset.look,null);
  renderProps();render(playhead);save();});
 $$('#colourPanel [data-looklut]').forEach(b=>b.onclick=()=>{
  const rec=lutRecord(b.dataset.looklut);if(!rec)return;
  snapshot();applyLookTo(c,'custom',rec);
  renderProps();render(playhead);save();
  toast(rec.name+' applied','cube');});
 const amt=$('#lookAmt');
 if(amt)amt.oninput=e=>{c.grade=gradeOf(c);
  c.grade.amount=+e.target.value/100;
  $('#lookAmtVal').textContent=e.target.value+'%';touch();};
 $('#lutImportBtn').onclick=()=>$('#lutInput').click();
 $('#lutInput').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{const rec=await importLutText(await f.text(),f.name);
   snapshot();applyLookTo(c,'custom',rec);
   renderProps();render(playhead);save();
   toast(rec.name+' imported ('+rec.size+'^3) and applied','cube');
  }catch(err){toast(err.message||'Could not import that LUT','alert');}};
 $$('#colourPanel [data-lutapply]').forEach(b=>b.onclick=()=>{
  const rec=lutRecord(b.dataset.lutapply);if(!rec)return;
  snapshot();applyLookTo(c,'custom',rec);
  renderProps();render(playhead);save();});
 $$('#colourPanel [data-lutdel]').forEach(b=>b.onclick=async()=>{
  const rec=lutRecord(b.dataset.lutdel);
  lutLib=lutLib.filter(r=>r.id!==b.dataset.lutdel);
  await saveLuts();renderProps();render(playhead);
  toast((rec?rec.name:'LUT')+' deleted from this device','trash');});
 $$('#colourPanel [data-histmode]').forEach(b=>b.onclick=()=>{
  colourUI.histMode=b.dataset.histmode;renderColourPanel(c);});
 $$('#colourPanel [data-histafter]').forEach(b=>b.onclick=()=>{
  colourUI.histAfter=b.dataset.histafter==='1';renderColourPanel(c);});
 $('#histRefresh').onclick=async()=>{
  const m=mediaEls[c.id];
  if(c.type==='video'&&m&&m.el){pause();
   await seekElement(m.el,clipSrcTime(c));}
  drawHistogram(c);render(playhead);syncMedia(playhead,false);};
 $$('#colourPanel [data-autostr]').forEach(b=>b.onclick=()=>{
  colourUI.autoStrength=parseFloat(b.dataset.autostr);
  renderColourPanel(c);});
 $('#autoEnhanceBtn').onclick=()=>autoEnhanceClip(c);
 const refSel=$('#matchRef');
 if(refSel)refSel.onchange=e=>{colourUI.matchRefId=e.target.value;};
 const matchBtn=$('#matchBtn');
 if(matchBtn)matchBtn.onclick=()=>matchClipColour(c);
 const matchAmt=$('#matchAmt');
 if(matchAmt)matchAmt.oninput=e=>{c.grade=gradeOf(c);
  if(c.grade.match)c.grade.match.amount=+e.target.value/100;
  $('#matchAmtVal').textContent=e.target.value+'%';touch();};
 const matchClear=$('#matchClear');
 if(matchClear)matchClear.onclick=()=>{snapshot();
  c.grade=gradeOf(c);c.grade.match=null;
  renderProps();render(playhead);save();};
 $$('#colourPanel [data-grade]').forEach(i=>i.oninput=()=>{
  c.grade=gradeOf(c);c.grade[i.dataset.grade]=parseFloat(i.value);
  const lab=$('#colourPanel [data-gradeval="'+i.dataset.grade+'"]');
  if(lab)lab.textContent=(+i.value>0?'+':'')+i.value;
  touch();});
 $$('#colourPanel [data-hslrange]').forEach(b=>b.onclick=()=>{
  colourUI.hslRange=b.dataset.hslrange;renderColourPanel(c);});
 $$('#colourPanel [data-hsl]').forEach(i=>i.oninput=()=>{
  c.grade=gradeOf(c);
  c.grade.hsl[colourUI.hslRange][i.dataset.hsl]=parseFloat(i.value);
  const lab=$('#colourPanel [data-hslval="'+i.dataset.hsl+'"]');
  if(lab)lab.textContent=(+i.value>0?'+':'')+i.value;
  touch();});
 $('#gradeApplyAll').onclick=()=>{
  if(project.clips.length<2)return toast('Only one clip here','info');
  snapshot();const copy=JSON.stringify(gradeOf(c));
  project.clips.forEach(x=>{x.grade=JSON.parse(copy);});
  renderProps();render(playhead);save();
  toast('Grade applied to '+project.clips.length+' clips','layers');};
 $('#gradeReset').onclick=()=>{snapshot();
  c.grade=H.defaultGrade();renderProps();render(playhead);save();
  toast('Colour grade reset','rotate');};
 drawHistogram(c);}
/* Compact look picker for overlays (full grade lives in Filters). */
function ovLookHtml(ov){
 const g=gradeOf(ov);
 return '<div class="propHead">'+I('palette',15)+'Colour look</div>'+
  '<div class="chiprow">'+
  '<button data-ovlook="none" class="'+(g.look==='none'?'on':'')+
  '">Original</button>'+
  H.LOOKS.map(l=>'<button data-ovlook="'+l.id+'" class="'+
   (g.look===l.id?'on':'')+'" title="'+esc(l.desc)+'">'+l.name+'</button>').join('')+
  lutLib.map(r=>'<button data-ovlooklut="'+r.id+'" class="'+
   (g.look==='custom'&&g.lutId===r.id?'on':'')+'" title="Imported LUT">'+
   esc(r.name)+'</button>').join('')+'</div>'+
  (g.look!=='none'?'<label><span class="sliderLabel"><span>Look amount</span><b>'+
   Math.round(g.amount*100)+'%</b></span>'+
   '<input type="range" id="ovLookAmt" min="0" max="100" step="1" value="'+
   Math.round(g.amount*100)+'" aria-label="Overlay look amount"></label>':'')+
  '<p class="note">'+I('info',14)+'<span>Same looks as main clips. For HSL, auto-enhance and match-colour, grade a main clip in the Filters tab.</span></p>';}
function bindOvLook(box,ov){
 box.querySelectorAll('[data-ovlook]').forEach(b=>b.onclick=()=>{
  snapshot();applyLookTo(ov,b.dataset.ovlook,null);
  renderProps();render(playhead);save();});
 box.querySelectorAll('[data-ovlooklut]').forEach(b=>b.onclick=()=>{
  const rec=lutRecord(b.dataset.ovlooklut);if(!rec)return;
  snapshot();applyLookTo(ov,'custom',rec);
  renderProps();render(playhead);save();});
 const amt=box.querySelector('#ovLookAmt');
 if(amt)amt.oninput=e=>{ov.grade=gradeOf(ov);
  ov.grade.amount=+e.target.value/100;render(playhead);save();};}


function drawClip(c,local,w,h,alpha,extraScale,dx,opts){
 opts=opts||{};
 ctx.save();ctx.globalAlpha=(c.opacity==null?1:c.opacity)*alpha;
 const fs=H.filterString(c);
 const filt=(fs==='brightness(1.000) contrast(1.000) saturate(1.000)'&&!opts.extraFilter)?'none':fs+(opts.extraFilter?' '+opts.extraFilter:'');
 let zoom=(c.zoom||1)*(extraScale||1),ox=dx||0,oy=opts.dy||0;
 const prog=opts.dur?H.clamp(local/opts.dur,0,1):0;
 if(c.effect==='kenburns'&&!opts.noEffect){zoom*=1+prog*.18;ox+=(prog-.5)*w*.045;}
 else if(c.effect==='shake'&&!opts.noEffect){ox+=Math.sin(local*47)*w*.006;oy+=Math.cos(local*53)*h*.006;}
 else if(c.effect==='pulse'&&!opts.noEffect){zoom*=1+Math.sin(prog*Math.PI*4)*.045;}
 else if(c.effect==='drift'&&!opts.noEffect){ox+=(prog-.5)*w*.09;}
 ctx.translate(w/2+ox,h/2+oy);ctx.scale(zoom,zoom);ctx.translate(-w/2,-h/2);
 if(bgActive(c)){
  ctx.filter='none';
  paintBgReplace(c,'clip',H.sourceTime(c,local),0,0,w,h,local);
  ctx.filter=filt;
  ctx.drawImage(cutoutCanvas(c,'clip',H.sourceTime(c,local),w,h,local),0,0,w,h);
 }else{
  ctx.filter=filt;
  paintGraded(ctx,c,'clip',H.sourceTime(c,local),w,h,local); /* Day 12 */
 }
 ctx.restore();
 const adj=c.adj||{};if(adj.vignette){const g=ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*.35,w/2,h/2,Math.max(w,h)*.75);
  g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,0,'+adj.vignette+')');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);}}

/* ---------- Day 7: overlay (PiP) compositor ---------- */
function drawOverlay(ov,t,w,h){
 const local=t-ov.start,anim=H.overlayAnim(ov.anim,local);
 ov=H.kfApplyOverlay(ov,local); /* Day 8: keyframed transform */
 const r=H.overlayRect(ov,w,h);
 const cx=r.cx+anim.dx*w,cy=r.cy+anim.dy*h;
 const ow=r.w*anim.scale,oh=r.h*anim.scale;
 const x=cx-ow/2,y=cy-oh/2;
 const rad=ov.shape==='circle'?Math.min(ow,oh)/2:(ov.radius==null?.12:ov.radius)*Math.min(ow,oh);
 const cut=bgActive(ov),seeThrough=cut&&bgOf(ov).replace==='transparent';
 ctx.save();
 ctx.translate(cx,cy);ctx.rotate((ov.rotation||0)*Math.PI/180);ctx.translate(-cx,-cy);
 ctx.globalAlpha=H.clamp(ov.opacity==null?1:ov.opacity,0,1)*anim.opacity;
 ctx.globalCompositeOperation=H.overlayBlend(ov.blend).css;
 if(ov.shadow&&!seeThrough){ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=Math.max(6,w*.03);ctx.shadowOffsetY=w*.012;}
 if(!seeThrough){roundRect(x,y,ow,oh,rad);ctx.fillStyle='#14142a';ctx.fill();}
 ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;
 ctx.save();
 if(!seeThrough){roundRect(x,y,ow,oh,rad);ctx.clip();}
 if(cut&&!seeThrough)paintBgReplace(ov,'overlay',H.overlaySourceTime(ov,t),x,y,ow,oh,local);
 if(ov.flip){ctx.translate(cx,0);ctx.scale(-1,1);ctx.translate(-cx,0);}
 if(cut){
  if(seeThrough&&ov.shadow)
   ctx.filter='drop-shadow(0 '+Math.round(w*.014)+'px '+Math.round(w*.03)+'px rgba(0,0,0,.55))';
  ctx.drawImage(cutoutCanvas(ov,'overlay',H.overlaySourceTime(ov,t),ow,oh,local),x,y,ow,oh);
  ctx.filter='none';
 }else{
  ctx.save();ctx.translate(x,y);
  paintGraded(ctx,ov,'overlay',H.overlaySourceTime(ov,t),ow,oh,local);
  ctx.restore();
 }
 ctx.restore();
 const bw=(ov.borderW==null?3:ov.borderW)*(w/405);
 if(bw>0.2&&!seeThrough){roundRect(x+bw/2,y+bw/2,ow-bw,oh-bw,Math.max(0,rad-bw/2));
  ctx.lineWidth=bw;ctx.strokeStyle=ov.borderColor||'#ffffff';ctx.stroke();}
 ctx.restore();
}
function drawOverlaySelection(t,w,h){
 if(sel.kind!=='overlay')return;
 const found=overlays().find(o=>o.id===sel.id);
 if(!found||t<found.start||t>=found.start+found.dur)return;
 const ov=H.kfApplyOverlay(found,t-found.start);
 const r=H.overlayRect(ov,w,h);
 ctx.save();
 ctx.translate(r.cx,r.cy);ctx.rotate((ov.rotation||0)*Math.PI/180);ctx.translate(-r.cx,-r.cy);
 ctx.strokeStyle='#ff4d8d';ctx.lineWidth=Math.max(2,w/220);ctx.setLineDash([w*.02,w*.014]);
 const rad=ov.shape==='circle'?Math.min(r.w,r.h)/2:(ov.radius||0)*Math.min(r.w,r.h);
 roundRect(r.x,r.y,r.w,r.h,rad);ctx.stroke();
 ctx.setLineDash([]);ctx.fillStyle='#ff4d8d';ctx.strokeStyle='#fff';ctx.lineWidth=2;
 ctx.beginPath();ctx.arc(r.x+r.w,r.y+r.h,Math.max(7,w*.022),0,7);ctx.fill();ctx.stroke();
 ctx.restore();
}

function render(t,skipDom){
 const w=canvas.width,h=canvas.height;
 ctx.filter='none';ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
 const at=H.clipAt(project.clips,t);
 if(at){const mix=H.transitionMix(at.local,at.dur,at.clip.transition);
  const nx=mix&&project.clips[at.index+1];
  if(!mix||!nx){drawClip(at.clip,at.local,w,h,1,1,0,{dur:at.dur});}
  else if(mix.type==='wipe'){
   drawClip(at.clip,at.local,w,h,1,1,0,{dur:at.dur});
   ctx.save();ctx.beginPath();ctx.rect(0,0,mix.p*w,h);ctx.clip();
   drawClip(nx,0,w,h,1,1,0,{dur:H.clipDur(nx)});ctx.restore();
   ctx.fillStyle='rgba(255,255,255,.85)';ctx.fillRect(mix.p*w-1.5,0,3,h);}
  else if(mix.type==='circle'){
   drawClip(at.clip,at.local,w,h,1,1,0,{dur:at.dur});
   ctx.save();ctx.beginPath();ctx.arc(w/2,h/2,mix.p*Math.hypot(w,h)/2,0,7);ctx.clip();
   drawClip(nx,0,w,h,1,1,0,{dur:H.clipDur(nx)});ctx.restore();}
  else if(mix.type==='glitch'){
   const step=Math.floor(mix.p*14),j=((step*2654435761)%100/100-.5)*w*.05;
   drawClip(at.clip,at.local,w,h,1,1,j,{dur:at.dur});
   drawClip(nx,0,w,h,mix.p,1,-j,{dur:H.clipDur(nx),extraFilter:'hue-rotate(80deg) saturate(1.8)'});
   ctx.save();ctx.globalAlpha=.5;
   for(let i=0;i<3;i++){const by=((step*37+i*29)%100)/100*h;
    ctx.beginPath();ctx.rect(0,by,w,h*.045);ctx.clip();
    drawClip(nx,0,w,h,1,1,j*2.2,{dur:H.clipDur(nx)});ctx.restore();ctx.save();ctx.globalAlpha=.5;}
   ctx.restore();}
  else{
   let scale=1,dx=0,alpha=1,extra='';
   if(mix.type==='zoom')scale=1+mix.p*.25;
   if(mix.type==='slide')dx=-mix.p*w*.6;
   if(mix.type==='crossfade'||mix.type==='flash')alpha=1-mix.p;
   if(mix.type==='blur'){alpha=1-mix.p*.35;extra='blur('+(mix.p*14).toFixed(1)+'px)';}
   drawClip(at.clip,at.local,w,h,alpha,scale,dx,{dur:at.dur,extraFilter:extra});
   let na=mix.p,ns=1,ndx=0,nextra='';
   if(mix.type==='zoom'){ns=.85+mix.p*.15;na=1;}
   if(mix.type==='slide'){ndx=(1-mix.p)*w*.6;na=1;}
   if(mix.type==='blur')nextra='blur('+((1-mix.p)*14).toFixed(1)+'px)';
   drawClip(nx,0,w,h,na,ns,ndx,{dur:H.clipDur(nx),extraFilter:nextra});
   if(mix.type==='flash'){ctx.fillStyle='rgba(255,255,255,'+(Math.sin(mix.p*Math.PI)*.92).toFixed(3)+')';ctx.fillRect(0,0,w,h);}}}
 for(const ov of overlays()){if(t>=ov.start&&t<ov.start+ov.dur)drawOverlay(ov,t,w,h);}
 for(const tx of project.texts){if(t<tx.start||t>tx.start+tx.dur)continue;drawText(tx,t,w,h);}
 drawCaptions(t,w,h);
 if(!skipDom)drawOverlaySelection(t,w,h);
 if(!skipDom&&trackUI.point&&Math.abs(t-trackUI.point.t)<.06)
  drawTrackMarkerAt(trackUI.point.x,trackUI.point.y);
 if(!skipDom){$('#timeLabel').textContent=H.fmtTime(t)+' / '+H.fmtTime(total());
  updateMiniPlayhead(t);
  const ph=$('#playhead');if(ph)ph.style.left=(TL_GUTTER+t*pxPerSec)+'px';
  $('#stageHint').style.display=project.clips.length?'none':'flex';
  updateTranscriptActive(t);updateKfPlayhead();}}
function drawText(tx,t,w,h){
 const local=t-tx.start,a=H.textAnim(tx.anim,local,tx.dur);
 const st=H.textStyle(tx.style),kf=H.kfSample(tx,local); /* Day 8 */
 ctx.save();ctx.globalAlpha=a.opacity*H.clamp(kf.opacity,0,1);
 const size=tx.size*(w/405)*((st&&st.sizeBoost)||1);
 ctx.translate(kf.x*w,kf.y*h+a.dy*(h/720));
 ctx.scale(a.scale*kf.scale,a.scale*kf.scale);
 if(kf.rot)ctx.rotate(kf.rot*Math.PI/180);
 if(st&&st.rotate)ctx.rotate(st.rotate);
 if(tx.kind==='sticker'&&tx.shape){const shape=H.stickerShape(tx.shape);
  if(shape){ctx.shadowColor='rgba(0,0,0,.45)';ctx.shadowBlur=size*.12;ctx.shadowOffsetY=size*.04;
   ctx.scale(size/24,size/24);ctx.translate(-12,-12);
   ctx.fillStyle=tx.color||'#ffd23f';ctx.strokeStyle='rgba(255,255,255,.92)';ctx.lineWidth=1.1;ctx.lineJoin='round';
   for(const d of shape.paths){const p=new Path2D(d);ctx.fill(p,'evenodd');ctx.stroke(p);}}
  ctx.restore();return;}
 let shown=tx.text.slice(0,Math.max(1,Math.ceil(tx.text.length*a.chars)));
 if(st&&st.uppercase)shown=shown.toUpperCase();
 ctx.textAlign='center';ctx.textBaseline='middle';
 const fontId=tx.font||(st&&st.font)||'inter';
 ctx.font=((st&&st.italic)?'italic ':'')+((st&&st.weight)||800)+' '+size+'px '+H.fontStack(fontId);
 try{ctx.letterSpacing=((st&&st.spacing)||0)*size+'px';}catch(e){}
 const tw=ctx.measureText(shown).width;
 const useBg=tx.bg||(st&&st.bg);
 if(useBg){ctx.fillStyle=tx.bgColor||(st&&st.bgColor)||'rgba(10,10,20,.62)';
  const pad=size*.34,r=size*((st&&st.bgRadius)!=null?st.bgRadius:.4);
  roundRect(-tw/2-pad,-size*.7,tw+pad*2,size*1.4,r);ctx.fill();}
 let fill=tx.color||'#ffffff';
 if(st&&st.gradient&&!tx.colorCustom){const g=ctx.createLinearGradient(0,-size*.55,0,size*.55);
  g.addColorStop(0,st.gradient[0]);g.addColorStop(1,st.gradient[1]);fill=g;}
 else if(st&&st.fill==='transparent'&&!tx.colorCustom)fill='transparent';
 const sh=st?st.shadow:{color:'rgba(0,0,0,.45)',blur:.14,dx:0,dy:.04};
 if(sh){ctx.shadowColor=sh.color;ctx.shadowBlur=sh.blur*size;ctx.shadowOffsetX=sh.dx*size;ctx.shadowOffsetY=sh.dy*size;}
 if(st&&st.extrude){ctx.shadowBlur=0;ctx.shadowOffsetX=0;ctx.shadowOffsetY=0;ctx.fillStyle=st.extrude;
  for(let i=6;i>=1;i--)ctx.fillText(shown,0,i*size*.022);ctx.fillStyle=fill;}
 const strokeW=st?st.strokeW:.09,strokeC=st?st.stroke:'rgba(0,0,0,.65)';
 if(tx.kind!=='sticker'&&strokeC&&strokeW>0){ctx.lineWidth=Math.max(1.5,size*strokeW);ctx.strokeStyle=strokeC;ctx.lineJoin='round';ctx.strokeText(shown,0,0);}
 if(fill!=='transparent'){ctx.fillStyle=fill;ctx.fillText(shown,0,0);}
 try{ctx.letterSpacing='0px';}catch(e){}
 ctx.restore();}
function roundRect(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}

/* ---------- playback ---------- */
function syncMedia(t,play){
 const at=H.clipAt(project.clips,t);
 const activeEl=at&&mediaEls[at.clip.id]?mediaEls[at.clip.id].el:null;
 project.clips.forEach(c=>{const m=mediaEls[c.id];if(!m||c.type!=='video')return;
  if(at&&at.clip.id===c.id){const st=H.sourceTime(c,at.local);
   const spd=H.instantSpeed(c,at.local); /* Day 13 signed speed */
   const cfx=H.normalizeItemFx(c);
   if(spd<=0){/* freeze or playing backwards: browsers cannot play
      negative rates, so step the element frame by frame, muted.
      Fast export renders this smooth with reversed sound. */
    if(!m.el.paused)m.el.pause();
    if(!m.el.seeking&&Math.abs(m.el.currentTime-st)>1/60)
     try{m.el.currentTime=st;}catch(e){}
    m.el.volume=0;}
   else{
    if(Math.abs(m.el.currentTime-st)>.28)m.el.currentTime=st;
    m.el.playbackRate=H.clamp(spd,H.SPEED_MIN,H.SPEED_MAX);
    m.el.volume=H.clamp((c.volume==null?1:c.volume)*cfx.normGain*
     (cfx.gateOn?H.gateGainAt(cfx.gateEnv,st,cfx.gateDb):1),0,1);
    if(play&&m.el.paused)m.el.play().catch(()=>{});if(!play)m.el.pause();}}
  else if(m.el!==activeEl&&!m.el.paused)m.el.pause();});
 /* Transition partner: hold its first frame (trimEnd when reversed,
    the held frame when frozen) so the blend shows the right shot. */
 if(at){const mix=H.transitionMix(at.local,at.dur,at.clip.transition);
  const nx=mix&&project.clips[at.index+1];
  const nm=nx&&nx.type==='video'?mediaEls[nx.id]:null;
  if(nm&&nm.el!==activeEl){const want=H.sourceTime(nx,0);
   if(!nm.el.paused)nm.el.pause();
   if(!nm.el.seeking&&Math.abs(nm.el.currentTime-want)>.05)
    try{nm.el.currentTime=want;}catch(e){}}}
 overlays().forEach(ov=>{const m=mediaEls[ov.id];if(!m||ov.type!=='video')return;
  if(t>=ov.start&&t<ov.start+ov.dur){const st=H.overlaySourceTime(ov,t);
   if(Math.abs(m.el.currentTime-st)>.28)m.el.currentTime=st;
   m.el.playbackRate=ov.speed||1;
   const ofx=H.normalizeItemFx(ov);
   m.el.volume=H.clamp((ov.volume==null?0:ov.volume)*ofx.normGain*
    (ofx.gateOn?H.gateGainAt(ofx.gateEnv,st,ofx.gateDb):1),0,1);
   if(play&&m.el.paused)m.el.play().catch(()=>{});if(!play)m.el.pause();}
  else if(!m.el.paused)m.el.pause();});
 project.audios.forEach(a=>{const m=mediaEls[a.id];if(!m)return;
  const local=t-a.start;
  if(local>=0&&local<a.dur){const src=(a.offset||0)+local;
   if(Math.abs(m.el.currentTime-src)>.3)m.el.currentTime=src;
   const afx=H.normalizeItemFx(a),dk=audioFx().duck;
   const duck=(dk.on&&a.kind!=='sfx')?H.duckGainAt(dk.segments,t,
    {level:H.duckPreset(dk.preset).level,attack:dk.attack,release:dk.release}):1;
   m.el.volume=H.clamp(a.volume*H.fadeGain(local,a.dur,a.fadeIn,a.fadeOut)*
    afx.normGain*duck*(afx.gateOn?H.gateGainAt(afx.gateEnv,src,afx.gateDb):1),0,1);
   if(play&&m.el.paused)m.el.play().catch(()=>{});if(!play)m.el.pause();}
  else if(!m.el.paused)m.el.pause();});}
const perfState={fps:0,frames:0};
function loop(ts){if(!playing)return;const dt=(ts-lastTs)/1000;lastTs=ts;
 if(dt>0&&dt<.5){const inst=1/dt;perfState.fps=perfState.fps?perfState.fps*.92+inst*.08:inst;perfState.frames++;}
 playhead+=dt;if(playhead>=total()){playhead=total();pause();render(playhead);return;}
 render(playhead);syncMedia(playhead,true);rafId=requestAnimationFrame(loop);}
function setPlayIcon(){$('#playBtn').innerHTML=I(playing?'pause':'play',24);$('#playBtn').setAttribute('aria-label',playing?'Pause':'Play');}
function play(){if(playhead>=total()-.02)playhead=0;playing=true;setPlayIcon();lastTs=performance.now();rafId=requestAnimationFrame(loop);}
function pause(){playing=false;setPlayIcon();cancelAnimationFrame(rafId);syncMedia(playhead,false);}
$('#playBtn').onclick=()=>playing?pause():play();
$('#skipStartBtn').onclick=()=>{pause();playhead=0;render(0);syncMedia(0,false);};
$('#skipEndBtn').onclick=()=>{pause();playhead=total();render(playhead);syncMedia(playhead,false);};

/* ---------- timeline UI ---------- */
function el(html){const d=document.createElement('div');d.innerHTML=html;return d.firstElementChild;}
function renderTimeline(){
 const emptyBox=$('#timelineEmpty');
 if(emptyBox){const empty=!project.clips.length;
  emptyBox.hidden=!empty;
  if(empty)emptyBox.innerHTML=I('film',20)+'<span>No clips yet — add media or start a template in the Media tab, and your story appears here.</span>';}
 const dur=total(),width=Math.max(dur*pxPerSec+80,$('#timelineScroll').clientWidth-TL_GUTTER);
 $('#timeline').style.width=(width+TL_GUTTER)+'px';
 const ruler=$('#ruler');ruler.innerHTML='';ruler.style.width=width+'px';
 const step=pxPerSec>70?1:pxPerSec>34?2:5;
 for(let s=0;s<=dur+step;s+=step){const sp=el('<span>'+H.fmtTime(s)+'</span>');sp.style.left=(s*pxPerSec)+'px';ruler.appendChild(sp);
  const i=document.createElement('i');i.style.left=(s*pxPerSec)+'px';ruler.appendChild(i);}
 const main=$('#trackMain');main.querySelectorAll('.tclip').forEach(n=>n.remove());
 let acc=0;project.clips.forEach(c=>{const d=H.clipDur(c);
  const badge=H.clipTimeBadge(c);
  const n=el('<div class="tclip'+(sel.id===c.id?' sel':'')+(c.slot&&!c.slot.filled?' slotEmpty':'')+'"><div class="thumb"></div><span class="cap"></span>'+(badge?'<span class="timeBadge">'+I(badge.icon,11)+badge.label+'</span>':'')+'<span class="dur">'+H.fmtTime(d)+'</span><div class="handle l"></div><div class="handle r"></div></div>');
  n.style.left=(acc*pxPerSec)+'px';n.style.width=Math.max(28,d*pxPerSec-3)+'px';n.dataset.id=c.id;
  n.querySelector('.cap').textContent=c.name;
  const m=mediaEls[c.id];
  if(c.type==='sample')n.querySelector('.thumb').style.background='linear-gradient(135deg,hsl('+c.hue+',85%,55%),hsl('+((c.hue+70)%360)+',85%,35%))';
  else if(m&&m.thumb)n.querySelector('.thumb').style.backgroundImage='url('+m.thumb+')';
  attachClipDrag(n,c,'clip');main.appendChild(n);acc+=d;});
 const to=$('#trackOverlay');if(to){to.querySelectorAll('.tclip').forEach(n=>n.remove());
  overlays().forEach(ov=>{const n=el('<div class="tclip overlay'+(sel.id===ov.id?' sel':'')+'"><span class="cap"></span>'+kfDiamonds(ov)+'<div class="handle l"></div><div class="handle r"></div></div>');
   n.style.left=(ov.start*pxPerSec)+'px';n.style.width=Math.max(28,ov.dur*pxPerSec-3)+'px';
   n.querySelector('.cap').textContent=ov.name;n.title=ov.name+' overlay';
   attachClipDrag(n,ov,'overlay');to.appendChild(n);});}
 const tt=$('#trackText');tt.querySelectorAll('.tclip').forEach(n=>n.remove());
 project.texts.forEach(tx=>{const n=el('<div class="tclip text'+(sel.id===tx.id?' sel':'')+'"><span class="cap"></span>'+kfDiamonds(tx)+'</div>');
  n.style.left=(tx.start*pxPerSec)+'px';n.style.width=Math.max(28,tx.dur*pxPerSec-3)+'px';
  n.querySelector('.cap').textContent=tx.shape?(H.stickerShape(tx.shape)||{}).name+' sticker':tx.text;attachClipDrag(n,tx,'text');tt.appendChild(n);});
 const tc=$('#trackCaptions');if(tc){tc.querySelectorAll('.tclip').forEach(n=>n.remove());
  ((project.captions&&project.captions.cues)||[]).forEach((cue,i)=>{
   const n=el('<div class="tclip caption"><span class="cap"></span></div>');
   n.style.left=(cue.start*pxPerSec)+'px';
   n.style.width=Math.max(24,(cue.end-cue.start)*pxPerSec-3)+'px';
   n.querySelector('.cap').textContent=cue.text;n.title=cue.text;
   n.onclick=()=>{pause();playhead=H.clamp(cue.start+0.01,0,total());
    render(playhead);syncMedia(playhead,false);
    document.querySelector('#tabs button[data-tab="tools"]').click();
    const row=document.querySelector('#capCues [data-cue="'+i+'"]');
    if(row)row.scrollIntoView({block:'nearest'});};
   tc.appendChild(n);});}
 const ta=$('#trackAudio');ta.querySelectorAll('.tclip').forEach(n=>n.remove());
 project.audios.forEach(a=>{const n=el('<div class="tclip audio'+(sel.id===a.id?' sel':'')+'"><canvas class="wave" width="300" height="32"></canvas><span class="cap"></span></div>');
  n.style.left=(a.start*pxPerSec)+'px';n.style.width=Math.max(28,a.dur*pxPerSec-3)+'px';
  n.querySelector('.cap').textContent=a.name;drawWave(n.querySelector('canvas'),a);
  attachClipDrag(n,a,'audio');ta.appendChild(n);});
 const tl=$('#timeline');tl.querySelectorAll('.beatMarker').forEach(n=>n.remove());
 if(project.beats&&project.beats.show!==false){
  const marks=activeBeatTimes().slice(0,600);
  for(const m of marks){const d=document.createElement('div');
   d.className='beatMarker'+(m.down?' down':'');
   d.style.left=(TL_GUTTER+m.t*pxPerSec)+'px';tl.appendChild(d);}}
 renderMiniTimeline();render(playhead);}
const waveCache={};
async function drawWave(cv,a){const key=a.id+':'+(a.offset||0)+':'+a.dur;
 if(waveCache[key]){paintWave(cv,waveCache[key]);return;}
 const blob=await blobGet(a.id);if(!blob)return;
 try{const ac=new (window.AudioContext||window.webkitAudioContext)();
  const buf=await ac.decodeAudioData(await blob.arrayBuffer());const d=buf.getChannelData(0);
  const off=Math.min(d.length,Math.floor((a.offset||0)*buf.sampleRate));
  const len=Math.max(1,Math.min(d.length-off,Math.floor(a.dur*buf.sampleRate)));
  const peaks=[];const N=120,per=Math.max(1,Math.floor(len/N));
  for(let i=0;i<N;i++){let mx=0;for(let j=0;j<per;j+=40)mx=Math.max(mx,Math.abs(d[off+i*per+j]||0));peaks.push(mx);}
  waveCache[key]=peaks;paintWave(cv,peaks);ac.close();}catch(e){}}
function paintWave(cv,peaks){const c=cv.getContext('2d');c.clearRect(0,0,cv.width,cv.height);c.fillStyle='rgba(255,255,255,.85)';
 const bw=cv.width/peaks.length;peaks.forEach((p,i)=>{const h=Math.max(2,p*cv.height);c.fillRect(i*bw,(cv.height-h)/2,Math.max(1,bw-1),h);});}
function attachClipDrag(node,item,kind){
 node.addEventListener('pointerdown',e=>{
  sel={kind:kind,id:item.id};renderTimeline();renderProps();
  const handle=e.target.classList.contains('handle')?(e.target.classList.contains('l')?'left':'right'):null;
  const startX=e.clientX,orig=JSON.parse(JSON.stringify(item));let moved=false,snapshotTaken=false;
  const clipStartTl=kind==='clip'?clipStartTime(item.id):0;
  function mv(ev){let dx=(ev.clientX-startX)/pxPerSec;if(Math.abs(ev.clientX-startX)>4){moved=true;if(!snapshotTaken){snapshot();snapshotTaken=true;}}
   if(kind==='clip'&&handle==='right'&&beatSnapOn()){
    const desiredEnd=clipStartTl+H.clipDur(orig)+dx;
    dx+=H.snapTime(desiredEnd,beatTimeList(),14/pxPerSec)-desiredEnd;}
   if(kind==='clip'&&handle){const n=H.trimClip(orig,handle,dx);
    item.trimStart=n.trimStart;item.trimEnd=n.trimEnd;
    item.ramp=n.ramp||null;item.speed=n.speed;
    if(n.freezeDur!=null)item.freezeDur=n.freezeDur;}
   else if(kind==='overlay'&&handle==='right'){
    const maxDur=item.type==='video'?Math.max(.3,((item.duration||orig.dur)-(orig.trimStart||0))/(item.speed||1)):60;
    item.dur=H.clamp(orig.dur+dx,.3,maxDur);}
   else if(kind==='overlay'&&handle==='left'){
    const nd=H.clamp(dx,-orig.start,orig.dur-.3);
    item.start=orig.start+nd;item.dur=orig.dur-nd;
    item.trimStart=Math.max(0,(orig.trimStart||0)+nd*(item.speed||1));
    if(orig.kf)item.kf=H.kfRemap(orig.kf,nd,item.dur,H.kfBase(orig));}
   else if(kind==='text'||kind==='audio'||kind==='overlay'){
    const pts=[0,playhead].concat(beatSnapOn()?beatTimeList():[]);
    item.start=Math.max(0,H.snapTime(orig.start+dx,pts,Math.max(.12,14/pxPerSec)));}
   else if(kind==='clip'&&moved){node.style.transform='translateX('+(ev.clientX-startX)+'px)';node.style.zIndex=6;}
   renderTimelineLight(node,item,kind);render(playhead);}
  function up(ev){window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);
   node.style.transform='';
   if(kind==='clip'&&!handle&&moved){const dx=(ev.clientX-startX)/pxPerSec;
    const idx=project.clips.indexOf(item);let acc=0,target=idx;
    project.clips.forEach((c,i)=>{const mid=acc+H.clipDur(c)/2;acc+=H.clipDur(c);
     const myStart=project.clips.slice(0,idx).reduce((a,x)=>a+H.clipDur(x),0);
     if(myStart+dx>mid)target=i;});
    if(target!==idx){project.clips.splice(idx,1);project.clips.splice(target,0,item);}}
   refresh();save();}
  window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);});}
function renderTimelineLight(node,item,kind){
 if(kind==='clip'){node.style.width=Math.max(28,H.clipDur(item)*pxPerSec-3)+'px';}
 else{node.style.left=(item.start*pxPerSec)+'px';
  if(item.dur)node.style.width=Math.max(28,item.dur*pxPerSec-3)+'px';}}
$('#ruler').addEventListener('pointerdown',e=>{pause();
 const rect=$('#timeline').getBoundingClientRect();
 const seek=ev=>{let t=H.clamp((ev.clientX-rect.left-TL_GUTTER)/pxPerSec,0,total());
  if(beatSnapOn())t=H.snapTime(t,beatTimeList(),10/pxPerSec);
  playhead=t;render(playhead);syncMedia(playhead,false);};
 seek(e);const mv=ev=>seek(ev);const up=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);};
 window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);});
$('#zoomIn').onclick=()=>{pxPerSec=H.clamp(pxPerSec*1.3,14,140);renderTimeline();};
$('#zoomOut').onclick=()=>{pxPerSec=H.clamp(pxPerSec/1.3,14,140);renderTimeline();};

/* ---------- Day 18.6: timeline layout ----------
   Minimise to a mini strip (stage/inspector take the room), height
   presets, and a drag handle for a custom height. Persisted per
   device; T toggles from anywhere in the editor. */
let tlLayout=H.normalizeTimelineLayout(null);
try{tlLayout=H.normalizeTimelineLayout(
 JSON.parse(localStorage.getItem('cutlab-timeline-layout')||'null'));}catch(e){}
function saveTlLayout(){try{localStorage.setItem(
 'cutlab-timeline-layout',JSON.stringify(tlLayout));}catch(e){}}
function applyTlLayout(announce){
 tlLayout=H.normalizeTimelineLayout(tlLayout);
 const wrap=$('#timelineWrap');
 document.body.classList.toggle('tl-collapsed',tlLayout.collapsed);
 wrap.style.setProperty('--tl-main',Math.round(44*tlLayout.scale)+'px');
 wrap.style.setProperty('--tl-slim',Math.round(28*tlLayout.scale)+'px');
 wrap.style.setProperty('--tl-ruler',Math.round(20*Math.min(1.25,tlLayout.scale))+'px');
 const btn=$('#tlToggleBtn');
 btn.setAttribute('aria-expanded',String(!tlLayout.collapsed));
 btn.title=tlLayout.collapsed?'Show the full timeline (T)':
  'Minimise timeline for a bigger stage (T)';
 btn.innerHTML=I(tlLayout.collapsed?'chevronUp':'chevronDown',17)+
  '<span id="tlToggleLabel">'+(tlLayout.collapsed?'Show timeline':'Minimise')+'</span>';
 $('#miniTimeline').hidden=!tlLayout.collapsed;
 const selEl=$('#tlHeightSel');if(selEl)selEl.value=tlLayout.preset;
 const handle=$('#tlDragHandle');
 handle.setAttribute('aria-valuetext',
  (tlLayout.collapsed?'Timeline minimised. ':
   'Timeline height '+Math.round(tlLayout.scale*100)+' percent. ')+
  'Drag or arrow keys resize, Enter minimises or restores.');
 saveTlLayout();renderMiniTimeline();if(project)render(playhead);
 if(announce)toast(tlLayout.collapsed?
  'Timeline minimised — stage has the room. Press T to bring it back':
  'Timeline back','panelBottom');}
function setTlCollapsed(collapsed,announce){
 tlLayout.collapsed=!!collapsed;applyTlLayout(announce);}
function renderMiniTimeline(){
 const box=$('#miniSegments');if(!box||!project)return;
 const dur=total();
 box.innerHTML=project.clips.length?project.clips.map(c=>{
  const hue=c.hue!=null?c.hue:265;
  return '<span class="miniSeg" title="" style="flex-grow:'+
   Math.max(.08,H.clipDur(c))+';background:linear-gradient(135deg,hsl('+
   hue+',85%,55%),hsl('+((hue+70)%360)+',85%,35%))"></span>';}).join(''):
  '<span class="miniSeg empty"></span>';
 [...box.children].forEach((n,i)=>{if(project.clips[i])
  n.title=project.clips[i].name;});
 updateMiniPlayhead(playhead,dur);}
function updateMiniPlayhead(t,dur){
 if(!project)return;
 dur=dur==null?total():dur;
 const ph=$('#miniPlayhead'),label=$('#miniTime'),track=$('#miniTrack');
 if(ph)ph.style.left=(dur>0?H.clamp(t/dur,0,1)*100:0)+'%';
 if(label)label.textContent=H.fmtTime(t)+' / '+H.fmtTime(dur);
 if(track){track.setAttribute('aria-valuemax',dur.toFixed(1));
  track.setAttribute('aria-valuenow',t.toFixed(1));
  track.setAttribute('aria-valuetext',H.fmtTime(t)+' of '+H.fmtTime(dur));}}
$('#tlToggleBtn').onclick=()=>setTlCollapsed(!tlLayout.collapsed,true);
$('#tlHeightSel').onchange=e=>{
 if(e.target.value==='custom')return;
 tlLayout.preset=e.target.value;
 tlLayout.scale=H.timelineHeight(e.target.value).scale;
 tlLayout.collapsed=false;applyTlLayout(false);};
(function initTlDrag(){
 const handle=$('#tlDragHandle');let drag=null;
 handle.addEventListener('pointerdown',e=>{
  drag={y:e.clientY,scale:tlLayout.scale,collapsed:tlLayout.collapsed,moved:false};
  handle.classList.add('dragging');handle.setPointerCapture(e.pointerId);
  e.preventDefault();});
 handle.addEventListener('pointermove',e=>{
  if(!drag)return;const dy=e.clientY-drag.y;
  if(Math.abs(dy)>4)drag.moved=true;
  if(drag.collapsed&&dy<-24){tlLayout.collapsed=false;}
  if(!tlLayout.collapsed){
   tlLayout.scale=H.timelineScaleFromDrag(drag.scale,dy);
   /* Dragging well past the smallest height tucks it away. */
   if(dy>150&&tlLayout.scale<=.65)tlLayout.collapsed=true;}
  applyTlLayout(false);});
 const end=()=>{if(!drag)return;drag=null;
  handle.classList.remove('dragging');applyTlLayout(false);};
 handle.addEventListener('pointerup',end);
 handle.addEventListener('pointercancel',end);
 handle.addEventListener('dblclick',e=>{e.preventDefault();
  setTlCollapsed(!tlLayout.collapsed,true);});
 handle.addEventListener('keydown',e=>{
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){
   e.preventDefault();tlLayout.collapsed=false;
   tlLayout.scale=H.clamp(tlLayout.scale+(e.key==='ArrowUp'?.08:-.08),.62,1.65);
   applyTlLayout(false);}
  else if(e.key==='Enter'||e.key===' '){
   e.preventDefault();setTlCollapsed(!tlLayout.collapsed,true);}
  else if(e.key==='Home'){e.preventDefault();
   tlLayout.scale=1;tlLayout.collapsed=false;applyTlLayout(false);}});})();
(function initMiniSeek(){
 const track=$('#miniTrack');
 const seek=e=>{const r=track.getBoundingClientRect();
  pause();playhead=H.clamp((e.clientX-r.left)/Math.max(1,r.width),0,1)*total();
  render(playhead);syncMedia(playhead,false);};
 track.addEventListener('pointerdown',e=>{seek(e);
  const mv=ev=>seek(ev);
  const up=()=>{window.removeEventListener('pointermove',mv);
   window.removeEventListener('pointerup',up);};
  window.addEventListener('pointermove',mv);
  window.addEventListener('pointerup',up);});
 track.addEventListener('keydown',e=>{
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
  e.preventDefault();pause();
  playhead=H.clamp(playhead+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?5:1),0,total());
  render(playhead);syncMedia(playhead,false);});})();
applyTlLayout(false);

/* ---------- editing actions ---------- */
function selClip(){return project.clips.find(c=>c.id===sel.id);}
$('#splitBtn').onclick=async()=>{
 if(sel.kind==='overlay'){const ov=overlays().find(o=>o.id===sel.id);
  if(ov&&playhead>ov.start+.15&&playhead<ov.start+ov.dur-.15){
   snapshot();const cut=playhead-ov.start;
   const b=Object.assign({},ov,{id:H.uid(),start:playhead,dur:ov.dur-cut,
    trimStart:(ov.trimStart||0)+cut*(ov.speed||1)});
   if(ov.kf){const parts=H.kfSplit(ov,cut);ov.kf=parts[0];b.kf=parts[1];}
   ov.dur=cut;overlays().push(b);
   if(mediaEls[ov.id])mediaEls[b.id]=mediaEls[ov.id];
   const sb=await blobGet(ov.id);if(sb)await blobSet(b.id,sb);
   sel={kind:'overlay',id:b.id};refresh();save();toast('Overlay split','scissors');return;}
  return toast('Move playhead onto the overlay first','pip');}
 const at=H.clipAt(project.clips,playhead);if(!at)return toast('Move playhead onto a clip first');
 if(at.clip.boomerang)return toast('Turn boomerang off to split this clip','boomerang');
 const parts=H.splitClip(at.clip,at.local,H.uid());if(!parts)return toast('Too close to clip edge to split');
 snapshot();project.clips.splice(at.index,1,parts[0],parts[1]);
 if(mediaEls[at.clip.id])mediaEls[parts[1].id]=mediaEls[at.clip.id];
 const sb=await blobGet(at.clip.id);if(sb)await blobSet(parts[1].id,sb);
 sel={kind:'clip',id:parts[1].id};refresh();save();toast('Clip split','scissors');};
$('#dupBtn').onclick=async()=>{snapshot();
 if(sel.kind==='clip'&&selClip()){const c=JSON.parse(JSON.stringify(selClip()));c.id=H.uid();c.name+=' copy';
  project.clips.splice(project.clips.indexOf(selClip())+1,0,c);
  if(mediaEls[sel.id])mediaEls[c.id]=mediaEls[sel.id];
  const db=await blobGet(sel.id);if(db)await blobSet(c.id,db);sel.id=c.id;}
 else if(sel.kind==='text'){const t=project.texts.find(x=>x.id===sel.id);if(t){const n=Object.assign({},t,{id:H.uid(),start:t.start+.3,kf:t.kf?JSON.parse(JSON.stringify(t.kf)):null});project.texts.push(n);sel.id=n.id;}}
 else if(sel.kind==='overlay'){const o=overlays().find(x=>x.id===sel.id);
  if(o){const n=Object.assign({},o,{id:H.uid(),name:o.name+' copy',start:o.start+o.dur,kf:o.kf?JSON.parse(JSON.stringify(o.kf)):null});
   if(mediaEls[o.id])mediaEls[n.id]=mediaEls[o.id];
   const db=await blobGet(o.id);if(db)await blobSet(n.id,db);
   overlays().push(n);sel.id=n.id;}}
 else if(sel.kind==='audio'){const a=project.audios.find(x=>x.id===sel.id);if(a){const n=Object.assign({},a,{id:H.uid(),start:a.start+a.dur});blobGet(a.id).then(b=>b&&blobSet(n.id,b));project.audios.push(n);sel.id=n.id;}}
 refresh();save();};
$('#delBtn').onclick=()=>{snapshot();
 project.clips=project.clips.filter(c=>c.id!==sel.id);
 project.overlays=overlays().filter(c=>c.id!==sel.id);
 project.texts=project.texts.filter(c=>c.id!==sel.id);
 project.audios=project.audios.filter(c=>c.id!==sel.id);
 sel={kind:'clip',id:project.clips[0]&&project.clips[0].id};refresh();save();toast('Deleted','trash');};
$('#undoBtn').onclick=()=>{if(!undoStack.length)return;redoStack.push(JSON.stringify(project));project=JSON.parse(undoStack.pop());ensureMedia().then(refresh);save();};
$('#redoBtn').onclick=()=>{if(!redoStack.length)return;undoStack.push(JSON.stringify(project));project=JSON.parse(redoStack.pop());ensureMedia().then(refresh);save();};

/* ---------- import ---------- */
$('#addMediaBtn').onclick=()=>$('#mediaInput').click();
$('#mediaInput').onchange=async e=>{snapshot();
 for(const f of e.target.files){const id=H.uid();await blobSet(id,f);
  const isVideo=f.type.startsWith('video');
  const clip={id,type:isVideo?'video':'image',name:f.name.replace(/\.[^.]+$/,''),duration:isVideo?0:4,trimStart:0,trimEnd:isVideo?0:4,speed:1,preset:'none',adj:{},volume:1,transition:'crossfade',zoom:1,opacity:1};
  project.clips.push(clip);
  if(isVideo){const url=URL.createObjectURL(f);const v=document.createElement('video');v.src=url;v.preload='metadata';
   await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r;});
   clip.duration=v.duration||5;clip.trimEnd=clip.duration;}}
 await ensureMedia();sel={kind:'clip',id:project.clips[project.clips.length-1].id};
 refresh();save();toast('Media added','film');e.target.value='';};
$('#addOverlayBtn').onclick=()=>$('#overlayInput').click();
$('#overlayInput').onchange=async e=>{snapshot();
 for(const f of e.target.files){const id=H.uid();await blobSet(id,f);
  const isVideo=f.type.startsWith('video');
  const ov={id,type:isVideo?'video':'image',name:f.name.replace(/\.[^.]+$/,''),
   start:playhead,dur:isVideo?5:4,duration:isVideo?5:4,trimStart:0,speed:1,
   ratio:16/9,layout:'reaction-br',x:.76,y:.76,size:.42,hFrac:null,
   shape:'rounded',radius:.12,rotation:0,opacity:1,borderW:3,
   borderColor:'#ffffff',blend:'normal',anim:'pop',fit:'cover',
   shadow:true,flip:false,volume:0};
  const url=URL.createObjectURL(f);
  if(isVideo){const v=document.createElement('video');v.src=url;v.preload='metadata';
   await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r;});
   ov.duration=v.duration||5;ov.dur=Math.min(ov.duration,Math.max(1,total()-playhead)||ov.duration);
   if(v.videoWidth&&v.videoHeight)ov.ratio=v.videoWidth/v.videoHeight;}
  else{const img=new Image();img.src=url;await img.decode().catch(()=>{});
   if(img.naturalWidth&&img.naturalHeight)ov.ratio=img.naturalWidth/img.naturalHeight;}
  overlays().push(ov);
  sel={kind:'overlay',id:ov.id};}
 await ensureMedia();refresh();save();
 toast('Overlay added — drag it on the preview','pip');e.target.value='';};
/* Drag / resize the selected overlay right on the preview. */
canvas.addEventListener('pointerdown',e=>{
 if(exporting)return;
 if(bgPick){ /* Day 9: sample the key colour, raw frame is showing */
  const rect0=canvas.getBoundingClientRect();
  const px=Math.floor((e.clientX-rect0.left)/rect0.width*canvas.width);
  const py=Math.floor((e.clientY-rect0.top)/rect0.height*canvas.height);
  const d=ctx.getImageData(H.clamp(px,0,canvas.width-1),H.clamp(py,0,canvas.height-1),1,1).data;
  const item=bgPick.kind==='overlay'
   ?overlays().find(o=>o.id===bgPick.id)
   :project.clips.find(c=>c.id===bgPick.id);
  bgPick=null;
  if(item){snapshot();item.bg=Object.assign(bgOf(item),{key:H.rgbToHex(d[0],d[1],d[2])});
   toast('Key colour picked — tune tolerance if edges remain','eyedropper');}
  renderProps();render(playhead);save();e.preventDefault();return;}
 const rect=canvas.getBoundingClientRect();
 const fx=(e.clientX-rect.left)/rect.width,fy=(e.clientY-rect.top)/rect.height;
 if(trackUI.pick){ /* Day 15: tap the thing to follow */
  const pickItem=trackUI.pick.kind==='overlay'
   ?overlays().find(o=>o.id===trackUI.pick.id)
   :project.texts.find(x=>x.id===trackUI.pick.id);
  if(pickItem&&(playhead<pickItem.start||
   playhead>pickItem.start+pickItem.dur)){
   toast('Move the playhead inside this '+
    trackItemLabel(trackUI.pick.kind,pickItem)+
    ' first, then tap the target','timer');
   e.preventDefault();return;}
  trackUI.point={id:trackUI.pick.id,
   x:H.clamp(fx,0,1),y:H.clamp(fy,0,1),t:playhead};
  trackUI.pick=null;trackUI.error='';
  renderProps();render(playhead);
  toast('Target set — now Track & attach','track');
  e.preventDefault();return;}
 if(rfUI.pick){ /* Day 16: tap the subject, set the crop focus */
  const c=project.clips.find(x=>x.id===rfUI.pick);
  rfUI.pick=null;
  if(c){
   const dims=clipSourceDims(c)||{w:1280,h:720};
   const local=H.clamp(playhead-clipStartTime(c.id),0,H.clipDur(c));
   const state=H.reframeAt(reframeOf(c)||{x:.5,y:.5},local);
   const r=H.reframeRect(dims.w,dims.h,canvas.width,canvas.height,state);
   const zoom=c.zoom||1;
   const dx=canvas.width/2+(fx*canvas.width-canvas.width/2)/zoom;
   const dy=canvas.height/2+(fy*canvas.height-canvas.height/2)/zoom;
   snapshot();
   setManualFocus(c,(dx-r.x)/r.w,(dy-r.y)/r.h);
   toast('Focus set — the crop centres there','focus');}
  renderProps();render(playhead);save();
  e.preventDefault();return;}
 const ratio=canvas.width/canvas.height;
 const act=H.overlayAt(overlays(),playhead);
 let hit=null;
 for(let i=act.length-1;i>=0;i--)
  if(H.pointInOverlay(H.kfApplyOverlay(act[i],playhead-act[i].start),fx,fy,ratio)){hit=act[i];break;}
 if(!hit)return;
 sel={kind:'overlay',id:hit.id};renderTimeline();renderProps();render(playhead);
 const r=H.overlayRect(H.kfApplyOverlay(hit,playhead-hit.start),1,1/ratio);
 const nearCorner=Math.abs(fx-(r.x+r.w))<.07&&Math.abs(fy-(r.y+r.h)*ratio)<.05;
 const mode=nearCorner?'resize':'move';
 const startFx=fx,startFy=fy,orig=JSON.parse(JSON.stringify(hit));
 let snapped=false;
 try{if(canvas.setPointerCapture&&e.pointerId!=null)canvas.setPointerCapture(e.pointerId);}catch(err){}
 function mv(ev){
  const nx=(ev.clientX-rect.left)/rect.width,ny=(ev.clientY-rect.top)/rect.height;
  if(!snapped&&(Math.abs(nx-startFx)>.004||Math.abs(ny-startFy)>.004)){snapshot();snapped=true;}
  const local=H.clamp(playhead-orig.start,0,orig.dur);
  const eff=H.kfSample(orig,local);
  if(mode==='move'){
   let vx=eff.x+(nx-startFx),vy=eff.y+(ny-startFy);
   /* gentle snap to centre lines and safe margins */
   [0.5,0.24,0.76].forEach(v=>{if(Math.abs(vx-v)<.018)vx=v;});
   [0.5,0.2,0.76,0.87].forEach(v=>{if(Math.abs(vy-v)<.018)vy=v;});
   vx=H.clamp(vx,-.2,1.2);vy=H.clamp(vy,-.2,1.2);
   /* Day 8 auto-key: with position keyframes, dragging writes a
      keyframe at the playhead instead of moving the base. */
   if(H.kfHas(orig,'x')||H.kfHas(orig,'y')){
    H.kfUpsert(hit,'x',local,vx);H.kfUpsert(hit,'y',local,vy);
   }else{hit.x=vx;hit.y=vy;hit.layout=null;}
  }else{
   const baseSize=orig.size||.42;
   const newEff=baseSize*eff.scale+(nx-startFx)*2;
   if(H.kfHas(orig,'scale')){
    H.kfUpsert(hit,'scale',local,H.clamp(newEff/baseSize,.1,2.5));
   }else{hit.size=newEff;hit.layout=null;}
  }
  Object.assign(hit,H.clampOverlay(hit));
  render(playhead);}
 function up(){window.removeEventListener('pointermove',mv);
  window.removeEventListener('pointerup',up);refresh();save();}
 window.addEventListener('pointermove',mv);
 window.addEventListener('pointerup',up);
 e.preventDefault();});
$('#addAudioBtn').onclick=()=>$('#audioInput').click();
$('#audioInput').onchange=async e=>{snapshot();
 for(const f of e.target.files){const id=H.uid();await blobSet(id,f);
  const url=URL.createObjectURL(f);const a=document.createElement('audio');a.src=url;
  await new Promise(r=>{a.onloadedmetadata=r;a.onerror=r;});
  project.audios.push({id,name:f.name.replace(/\.[^.]+$/,''),start:playhead,dur:a.duration||10,duration:a.duration||10,volume:.9,fadeIn:0,fadeOut:0});}
 await ensureMedia();refresh();save();e.target.value='';};
$('#beatBtn').onclick=async()=>{snapshot();const id=H.uid();const blob=await makeBeatBlob(Math.max(6,Math.ceil(total())));
 await blobSet(id,blob);project.audios.push({id,name:'Generated beat',start:0,dur:Math.max(6,Math.ceil(total())),duration:Math.max(6,Math.ceil(total())),volume:.8,fadeIn:.2,fadeOut:1});
 await ensureMedia();refresh();save();toast('Beat loop added','audioLines');};
$('#sampleBtn').onclick=loadSample;


/* ---------- Day 11: audio polish ----------
   Auto-duck, voice EQ + noise gate + loudness normalise, generated
   sound effects. Duck/normalise/gate are heard in preview (element
   volume) and baked into both exports; EQ is a biquad chain heard in
   fast export — labelled plainly in the panel. */
function polishTarget(){
 if(sel.kind==='audio'){const a=project.audios.find(x=>x.id===sel.id&&x.kind!=='sfx');
  if(a)return{kind:'audio',item:a};}
 const c=selClip();if(c&&c.type==='video')return{kind:'clip',item:c};
 const v=project.clips.find(x=>x.type==='video');
 if(v)return{kind:'clip',item:v};
 const a=project.audios.find(x=>x.kind!=='sfx');
 return a?{kind:'audio',item:a}:null;}
function drawDuckLane(){
 const cv=$('#duckLane');if(!cv)return;
 const dk=audioFx().duck,dur=Math.max(total(),.1);
 const g=cv.getContext('2d'),W=cv.width,Hh=cv.height;
 g.clearRect(0,0,W,Hh);
 g.fillStyle='rgba(255,255,255,.05)';g.fillRect(0,0,W,Hh);
 dk.segments.forEach(seg=>{g.fillStyle='rgba(255,77,141,.35)';
  g.fillRect(seg.start/dur*W,0,Math.max(2,(seg.end-seg.start)/dur*W),Hh);});
 g.beginPath();const level=H.duckPreset(dk.preset).level;
 for(let x=0;x<=W;x+=3){const t=x/W*dur;
  const gain=dk.on?H.duckGainAt(dk.segments,t,{level,attack:dk.attack,release:dk.release}):1;
  const y=Hh-8-gain*(Hh-20);x===0?g.moveTo(x,y):g.lineTo(x,y);}
 g.strokeStyle='#ffb020';g.lineWidth=2.5;g.stroke();
 g.fillStyle='rgba(255,255,255,.65)';g.font='600 17px system-ui';
 g.fillText('music level',10,22);
 if(dk.segments.length)g.fillText('voice',Math.min(W-60,dk.segments[0].start/dur*W+6),22);}
function renderAudioPanel(){
 const box=$('#audioPolish');if(!box)return;
 const dk=audioFx().duck,tgt=polishTarget();
 const duckSecs=dk.segments.reduce((a,g)=>a+g.end-g.start,0);
 box.innerHTML=
  '<div class="toolCard" id="duckCard">'+
  '<div class="toolHead"><span class="toolTile duckTile">'+I('duck',22)+'</span>'+
  '<div><b>Auto-duck music</b><small>Music dips under the voice, rises in the gaps. No manual volume keyframes.</small></div></div>'+
  '<label class="checkRow"><input type="checkbox" id="duckOn" '+(dk.on?'checked':'')+'><span>Duck music under voice</span></label>'+
  '<div class="chiprow" id="duckPresets" role="group" aria-label="Duck amount">'+
  H.DUCK_PRESETS.map(p=>'<button data-duck="'+p.id+'" class="'+(dk.preset===p.id?'on':'')+'" title="'+p.desc+'">'+p.name+'</button>').join('')+'</div>'+
  '<div class="props"><div class="grid2">'+
  '<label><span class="sliderLabel"><span>Dip speed</span><b>'+Math.round(dk.attack*1000)+'ms</b></span>'+
  '<input type="range" id="duckAttack" min="0.02" max="0.8" step="0.01" value="'+dk.attack+'" aria-label="How fast music dips"></label>'+
  '<label><span class="sliderLabel"><span>Come-back speed</span><b>'+Math.round(dk.release*1000)+'ms</b></span>'+
  '<input type="range" id="duckRelease" min="0.05" max="1.6" step="0.01" value="'+dk.release+'" aria-label="How fast music comes back"></label>'+
  '</div></div>'+
  '<canvas id="duckLane" width="640" height="96" aria-label="Music level under voice"></canvas>'+
  '<p class="note" id="duckStatus">'+I('info',14)+'<span>'+
  (dk.segments.length
   ?'Voice found in '+dk.segments.length+' stretch'+(dk.segments.length>1?'es':'')+
    ' ('+duckSecs.toFixed(1)+'s) from '+esc(dk.source||'analysis')+
    '. Pink blocks are voice; the amber line is your music level. Sound effects are never ducked.'
   :'No voice map yet. Analyse reads your clips for speech — or your caption lines if the clips have no usable audio — and builds the dip map on this device.')+
  '</span></p>'+
  '<button class="big" id="duckAnalyse">'+I('waveform',18)+' Analyse voice &amp; duck</button>'+
  (dk.segments.length?'<button class="ghost" id="duckClear" style="width:100%">'+I('trash',16)+' Clear voice map</button>':'')+
  '</div>'+
  '<div class="toolCard" id="voiceCard">'+
  '<div class="toolHead"><span class="toolTile voiceTile">'+I('eq',22)+'</span>'+
  '<div><b>Voice polish</b><small>EQ, noise gate and loudness for one track at a time.</small></div></div>'+
  (tgt
   ?'<p class="note">'+I(tgt.kind==='audio'?'music':'film',14)+'<span>Polishing: <b>'+esc(tgt.item.name)+'</b>'+
     (sel.id===tgt.item.id?' (selected)':' — tap another clip or audio track to switch')+'</span></p>'+
    '<div class="propHead">'+I('eq',15)+'Tone (EQ)</div>'+
    '<div class="chiprow" id="eqPresets" role="group" aria-label="EQ preset">'+
    H.EQ_PRESETS.map(p=>'<button data-eq="'+p.id+'" class="'+(H.normalizeItemFx(tgt.item).eq===p.id?'on':'')+'" title="'+p.desc+'">'+p.name+'</button>').join('')+'</div>'+
    '<p class="note">'+I('info',14)+'<span>'+esc(H.eqPreset(H.normalizeItemFx(tgt.item).eq).desc)+
    '. EQ is baked into fast export; preview and realtime export play the original tone.</span></p>'+
    '<label class="checkRow"><input type="checkbox" id="gateOn" '+(H.normalizeItemFx(tgt.item).gateOn?'checked':'')+'>'+
    '<span>Noise gate — quiet room noise between words drops away</span></label>'+
    '<div class="props"><label><span class="sliderLabel"><span>Gate threshold</span><b>'+Math.round(H.normalizeItemFx(tgt.item).gateDb)+' dB</b></span>'+
    '<input type="range" id="gateDb" min="-60" max="-24" step="1" value="'+H.normalizeItemFx(tgt.item).gateDb+'" aria-label="Noise gate threshold in decibels"></label></div>'+
    '<div class="propHead">'+I('gauge',15)+'Loudness</div>'+
    '<div class="chiprow" id="loudTargets" role="group" aria-label="Loudness target">'+
    H.LOUDNESS_TARGETS.map(p=>'<button data-loud="'+p.id+'" class="'+(H.normalizeItemFx(tgt.item).loudness===p.id?'on':'')+'" title="'+p.desc+'">'+p.name+' '+p.db+' dB</button>').join('')+'</div>'+
    '<button class="big" id="normBtn">'+I('volume',18)+' Normalise loudness</button>'+
    (H.normalizeItemFx(tgt.item).normLabel
     ?'<p class="note">'+I('checkCircle',14)+'<span>'+esc(H.normalizeItemFx(tgt.item).normLabel)+
       '</span></p><button class="ghost" id="normReset" style="width:100%">'+I('rotate',16)+' Reset loudness</button>'
     :'<p class="note">'+I('info',14)+'<span>Measures this track and lifts or lowers it to a steady level, so viewers do not reach for the volume. RMS estimate, peaks protected.</span></p>')
   :'<p class="note">'+I('info',14)+'<span>Add a talking video or a voice/music track first, then polish it here.</span></p>')+
  '</div>';
 drawDuckLane();
 $('#duckOn').onchange=e=>{dk.on=e.target.checked;save();renderAudioPanel();};
 $$('#duckPresets [data-duck]').forEach(b=>b.onclick=()=>{dk.preset=b.dataset.duck;save();renderAudioPanel();});
 $('#duckAttack').oninput=e=>{dk.attack=+e.target.value;save();drawDuckLane();};
 $('#duckAttack').onchange=()=>renderAudioPanel();
 $('#duckRelease').oninput=e=>{dk.release=+e.target.value;save();drawDuckLane();};
 $('#duckRelease').onchange=()=>renderAudioPanel();
 $('#duckAnalyse').onclick=analyseDuck;
 const dc=$('#duckClear');if(dc)dc.onclick=()=>{snapshot();dk.segments=[];dk.source='';dk.on=false;save();renderAudioPanel();};
 if(!tgt)return;
 const fx=itemFx(tgt.item);
 $$('#eqPresets [data-eq]').forEach(b=>b.onclick=()=>{snapshot();fx.eq=b.dataset.eq;save();renderAudioPanel();
  toast('EQ: '+H.eqPreset(fx.eq).name+' — heard in fast export','eq');});
 $('#gateOn').onchange=async e=>{
  if(e.target.checked&&!fx.gateEnv){
   try{const dec=await decodeMono(tgt.item.id);
    fx.gateEnv=H.gateEnvelope(dec.samples,dec.sampleRate);}
   catch(err){toast('Could not read that audio for the gate','alert');
    e.target.checked=false;return;}}
  snapshot();fx.gateOn=e.target.checked;save();renderAudioPanel();
  toast(fx.gateOn?'Noise gate on — play to hear the gaps clean up':'Noise gate off','gate');};
 $('#gateDb').oninput=e=>{fx.gateDb=+e.target.value;save();};
 $('#gateDb').onchange=()=>renderAudioPanel();
 $$('#loudTargets [data-loud]').forEach(b=>b.onclick=()=>{fx.loudness=b.dataset.loud;save();renderAudioPanel();});
 $('#normBtn').onclick=()=>normalizeTarget(tgt);
 const nr=$('#normReset');if(nr)nr.onclick=()=>{snapshot();fx.normGain=1;fx.normLabel='';save();renderAudioPanel();};}
async function analyseDuck(){
 const btn=$('#duckAnalyse');if(btn){btn.disabled=true;btn.innerHTML=I('timer',18)+' Listening for voice…';}
 let segs=[],source='',acc=0;
 for(const c of project.clips){
  const cd=H.clipDur(c);
  if(c.type==='video'&&!c.freeze&&!c.boomerang&&(c.volume==null||c.volume>0)){
   try{const dec=await decodeMono(c.id);
    H.voiceSegmentsFromSamples(dec.samples,dec.sampleRate).forEach(g=>{
     const s=Math.max(g.start,c.trimStart),e=Math.min(g.end,c.trimEnd);
     if(e>s){const a0=acc+H.localForSource(c,s),a1=acc+H.localForSource(c,e);
      segs.push({start:Math.min(a0,a1),end:Math.max(a0,a1)});}});
   }catch(err){/* no readable audio in this clip */}}
  acc+=cd;}
 if(segs.length)source='clip voice';
 else if(project.captions&&project.captions.cues&&project.captions.cues.length){
  segs=H.voiceSegmentsFromCues(project.captions.cues);source='caption lines';}
 if(!segs.length){renderAudioPanel();
  toast('No voice found — add a talking clip or generate captions first','alert');return;}
 snapshot();const dk=audioFx().duck;
 dk.segments=H.mergeSegments(segs,.35);dk.source=source;dk.on=true;
 save();renderAudioPanel();
 toast('Music will dip under '+dk.segments.length+' voice stretch'+
  (dk.segments.length>1?'es':'')+' ('+source+')','duck');}
async function normalizeTarget(tgt){
 const btn=$('#normBtn');if(btn){btn.disabled=true;btn.innerHTML=I('timer',18)+' Measuring…';}
 try{
  const dec=await decodeMono(tgt.item.id);
  const sr=dec.sampleRate;
  const r0=tgt.kind==='clip'?tgt.item.trimStart:(tgt.item.offset||0);
  const r1=tgt.kind==='clip'?tgt.item.trimEnd:r0+tgt.item.dur;
  const slice=dec.samples.subarray(Math.max(0,Math.floor(r0*sr)),
   Math.min(dec.samples.length,Math.ceil(r1*sr)));
  if(slice.length<sr*.1)throw new Error('too short');
  const stats=H.audioStats(slice,sr),fx=itemFx(tgt.item);
  const target=H.loudnessTarget(fx.loudness);
  const gain=H.normalizeGain(stats,target.db);
  snapshot();fx.normGain=gain;
  const dbChange=20*Math.log10(gain);
  fx.normLabel='Was about '+Math.round(stats.rmsDb)+' dB, '+
   (Math.abs(dbChange)<.5?'already at target — left as is':
    (dbChange>0?'lifted +':'lowered ')+dbChange.toFixed(1)+' dB')+
   ' toward '+target.name+' '+target.db+' dB. Peaks protected'+
   (gain>1?'; preview boost caps at full volume, export applies it all.':'.');
  save();renderAudioPanel();
  toast('Loudness normalised: '+(dbChange>=0?'+':'')+dbChange.toFixed(1)+' dB','volume');
 }catch(e){renderAudioPanel();toast('Could not measure that audio','alert');}}
/* Generated sound effects — synthesised, no downloads, no copyright. */
async function makeSfxBlob(id){
 const def=H.sfxById(id);if(!def)throw new Error('unknown sfx');
 const sr=44100,oc=new OfflineAudioContext(2,Math.ceil(sr*def.dur),sr);
 const master=oc.createGain();master.gain.value=.9;master.connect(oc.destination);
 const noise=(t,dur,filterType,f0,f1,peak)=>{
  const len=Math.ceil(sr*dur),buf=oc.createBuffer(1,len,sr),d=buf.getChannelData(0);
  for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
  const src=oc.createBufferSource();src.buffer=buf;
  const f=oc.createBiquadFilter();f.type=filterType;f.Q.value=1.1;
  f.frequency.setValueAtTime(f0,t);
  if(f1)f.frequency.exponentialRampToValueAtTime(f1,t+dur);
  const g=oc.createGain();g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(peak,t+dur*.35);
  g.gain.exponentialRampToValueAtTime(.001,t+dur);
  src.connect(f).connect(g).connect(master);src.start(t);src.stop(t+dur+.05);};
 const tone=(t,dur,type,f0,f1,peak)=>{
  const o=oc.createOscillator();o.type=type;
  o.frequency.setValueAtTime(f0,t);
  if(f1)o.frequency.exponentialRampToValueAtTime(f1,t+dur);
  const g=oc.createGain();g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(peak,t+.012);
  g.gain.exponentialRampToValueAtTime(.001,t+dur);
  o.connect(g).connect(master);o.start(t);o.stop(t+dur+.05);};
 if(id==='whoosh')noise(0,.7,'bandpass',350,2600,.8);
 else if(id==='swipe')noise(0,.35,'bandpass',1800,500,.55);
 else if(id==='pop')tone(0,.25,'sine',420,90,.85);
 else if(id==='click'){noise(0,.06,'highpass',2500,null,.7);tone(0,.12,'square',1400,900,.18);}
 else if(id==='ding'){tone(0,.9,'sine',1568,null,.55);tone(0,.7,'sine',3136,null,.18);}
 else if(id==='chime'){tone(0,.55,'sine',880,null,.5);tone(.16,.95,'sine',1318,null,.5);}
 else if(id==='riser'){tone(0,1.4,'sawtooth',110,880,.16);noise(0,1.4,'bandpass',400,3200,.3);}
 else if(id==='boom'){tone(0,1.2,'sine',130,34,.95);noise(0,.5,'lowpass',500,90,.5);}
 else if(id==='shutter'){noise(0,.05,'highpass',1800,null,.8);noise(.11,.07,'highpass',1400,null,.7);}
 else if(id==='sparkle'){[1568,2093,2637,3136].forEach((f,i)=>tone(i*.13,.55,'sine',f,null,.32));}
 else if(id==='buzz'){tone(0,.5,'square',185,null,.3);tone(0,.5,'square',196,null,.3);}
 else if(id==='drum'){tone(0,.6,'sine',160,42,.95);noise(0,.09,'highpass',1200,null,.35);}
 return wavBlob(await oc.startRendering());}
const sfxPreviewUrls={};
async function previewSfx(id){
 if(!sfxPreviewUrls[id])sfxPreviewUrls[id]=URL.createObjectURL(await makeSfxBlob(id));
 const a=new Audio(sfxPreviewUrls[id]);a.play().catch(()=>{});}
async function addSfx(id){
 const def=H.sfxById(id);if(!def)return;
 snapshot();const aid=H.uid();
 await blobSet(aid,await makeSfxBlob(id));
 project.audios.push({id:aid,kind:'sfx',sfx:id,name:def.name+' (SFX)',
  start:Math.min(playhead,Math.max(0,total()-.1)),dur:def.dur,duration:def.dur,
  volume:.9,fadeIn:0,fadeOut:.04});
 await ensureMedia();sel={kind:'audio',id:aid};refresh();save();
 toast(def.name+' added at the playhead — drag it where it belongs','pop');}
function renderSfxPanel(){
 const box=$('#sfxPanel');if(!box)return;
 box.innerHTML='<div class="toolCard" id="sfxCard">'+
  '<div class="toolHead"><span class="toolTile sfxTile">'+I('pop',22)+'</span>'+
  '<div><b>Sound effects</b><small>Generated on your device — no downloads, no copyright worries. Tap to hear, plus to place at the playhead.</small></div></div>'+
  '<div id="sfxGrid">'+H.SFX.map(fx=>
   '<div class="sfxItem"><button class="sfxPlay" data-sfxplay="'+fx.id+'" title="Hear '+fx.name+' — '+fx.desc+'">'+
   I(fx.icon,20)+'<span>'+fx.name+'</span><small>'+fx.dur.toFixed(fx.dur<1?2:1)+'s</small></button>'+
   '<button class="sfxAdd" data-sfxadd="'+fx.id+'" title="Add '+fx.name+' at playhead" aria-label="Add '+fx.name+' at playhead">'+
   I('plus',17)+'</button></div>').join('')+'</div></div>';
 $$('#sfxGrid [data-sfxplay]').forEach(b=>b.onclick=()=>previewSfx(b.dataset.sfxplay));
 $$('#sfxGrid [data-sfxadd]').forEach(b=>b.onclick=()=>addSfx(b.dataset.sfxadd));}

/* ---------- text & stickers ---------- */
$('#addTextBtn').onclick=()=>{snapshot();
 let t={id:H.uid(),text:$('#textInput').value||'Text',start:playhead,dur:2.5,x:.5,y:.5,size:56,color:'#ffffff',bg:false,anim:'pop',kind:'text'};
 t=H.applyTextStyle(t,'bold-caption');
 project.texts.push(t);sel={kind:'text',id:t.id};refresh();save();toast('Text added — pick a style below','type');};
const STICKERS=['🔥','😂','❤️','👍','🎉','⭐','💯','😎','🙏','👑','⚽','🎵','✨','💥','🚀','🍊','🇳🇬','💰'];
$('#stickerGrid').innerHTML=STICKERS.map(s=>'<button data-s="'+s+'" title="Add sticker">'+s+'</button>').join('');
$$('#stickerGrid button').forEach(b=>b.onclick=()=>{snapshot();
 const t={id:H.uid(),text:b.dataset.s,start:playhead,dur:2,x:.5,y:.4,size:96,color:'#fff',bg:false,anim:'pop',kind:'sticker'};
 project.texts.push(t);sel={kind:'text',id:t.id};refresh();save();});
function shapeSvg(shape,color){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+shape.paths.map(d=>'<path d="'+d+'" fill="'+color+'" fill-rule="evenodd" stroke="rgba(255,255,255,.9)" stroke-width=".7" stroke-linejoin="round"/>').join('')+'</svg>';}
$('#shapeGrid').innerHTML=H.STICKER_SHAPES.map((s,i)=>'<button data-shape="'+s.id+'" title="'+s.name+' sticker">'+shapeSvg(s,H.STICKER_COLORS[i%H.STICKER_COLORS.length])+'</button>').join('');
$$('#shapeGrid button').forEach((b,i)=>b.onclick=()=>{snapshot();
 const t={id:H.uid(),text:'',shape:b.dataset.shape,start:playhead,dur:2,x:.5,y:.4,size:110,
  color:H.STICKER_COLORS[i%H.STICKER_COLORS.length],bg:false,anim:'pop',kind:'sticker'};
 project.texts.push(t);sel={kind:'text',id:t.id};refresh();save();toast('Sticker added','sticker');});
function renderStickerColors(){const tx=project.texts.find(x=>x.id===sel.id);
 $('#stickerColors').innerHTML='<span class="mini" style="display:flex;align-items:center;gap:5px">'+I('palette',15)+' Colour</span>'+
  H.STICKER_COLORS.map(c=>'<button class="swatch'+(tx&&tx.color===c?' on':'')+'" data-c="'+c+'" style="background:'+c+'" title="Sticker colour '+c+'" aria-label="Sticker colour"></button>').join('');
 $$('#stickerColors .swatch').forEach(b=>b.onclick=()=>{const t=project.texts.find(x=>x.id===sel.id);
  if(!t||!t.shape)return toast('Select a shape sticker first','info');
  t.color=b.dataset.c;render(playhead);renderStickerColors();save();});}
$('#stickerTabShapes').onclick=()=>{$('#shapeGrid').hidden=false;$('#stickerGrid').hidden=true;
 $('#stickerTabShapes').classList.add('on');$('#stickerTabEmoji').classList.remove('on');};
$('#stickerTabEmoji').onclick=()=>{$('#shapeGrid').hidden=true;$('#stickerGrid').hidden=false;
 $('#stickerTabEmoji').classList.add('on');$('#stickerTabShapes').classList.remove('on');};

/* ---------- tabs & props ---------- */
$$('#tabs button').forEach(b=>b.onclick=()=>{$$('#tabs button').forEach(x=>x.classList.toggle('on',x===b));
 $$('.tabpage').forEach(p=>p.classList.toggle('on',p.id==='tab-'+b.dataset.tab));renderProps();});
const PRESET_NAMES=[['none','Original'],['vivid','Vivid'],['mono','Mono'],['warm','Warm'],['cool','Cool'],['vintage','Vintage'],['noir','Noir'],['pastel','Pastel'],['sunset','Sunset'],['ocean','Ocean']];
function emptyState(iconName,msg){return '<div class="emptyState">'+I(iconName,34)+'<span>'+msg+'</span></div>';}
function stylePreviewCss(st){let css='font-family:'+H.fontStack(st.font)+';font-weight:'+st.weight+';';
 if(st.gradient&&!st.bg)css+='background:linear-gradient(180deg,'+st.gradient[0]+','+st.gradient[1]+');-webkit-background-clip:text;background-clip:text;color:transparent;';
 else if(st.gradient&&st.bg)css+='color:'+st.gradient[0]+';';
 else if(st.fill==='transparent')css+='color:transparent;-webkit-text-stroke:1.2px '+(st.stroke||'#fff')+';';
 else css+='color:'+(st.fill||'#fff')+';';
 if(st.bg)css+='background:'+(st.bgColor||'#7c5cff')+';padding:2px 12px;border-radius:'+((st.bgRadius||.4)*40)+'px;';
 if(st.shadow&&!st.bg)css+='text-shadow:'+(st.shadow.dx*19)+'px '+(st.shadow.dy*19)+'px '+(st.shadow.blur*19)+'px '+st.shadow.color+';';
 if(st.spacing)css+='letter-spacing:'+(st.spacing*19)+'px;';
 if(st.uppercase)css+='text-transform:uppercase;';
 if(st.italic)css+='font-style:italic;';
 if(st.rotate)css+='transform:rotate('+st.rotate+'rad);display:inline-block;';
 return css;}


/* ---------- Day 8: keyframes ---------- */
const kfUI={group:'pos',overlay:{itemId:null,t:null},text:{itemId:null,t:null}};
function kfDiamonds(item){
 return H.kfTimes(item).filter(t=>t<=item.dur+.01).slice(0,40).map(t=>
  '<span class="kfDiamond" style="left:'+(item.dur?t/item.dur*100:0)+'%"></span>').join('');}
function kfFmt(prop,v){
 const f=(H.kfProp(prop)||{}).fmt;
 if(f==='pct')return Math.round(v*100)+'%';
 if(f==='deg')return Math.round(v)+'°';
 return v.toFixed(2)+'×';}
function kfPanelHtml(item,kind){
 const st=kfUI[kind];
 if(st.itemId!==item.id){st.itemId=item.id;st.t=null;}
 const group=H.kfGroup(kfUI.group);
 const local=playhead-item.start;
 const inside=local>=-.001&&local<=item.dur+.001;
 const times=H.kfTimes(item),count=H.kfTotal(item);
 let selT=null;
 if(st.t!=null&&times.some(t=>Math.abs(t-st.t)<=.03))selT=st.t;
 else{const near=times.find(t=>Math.abs(t-local)<=.06);if(near!=null)selT=near;}
 const base=H.kfBase(item);
 const colors={x:'#ff4d8d',y:'#22d3ee',scale:'#ff4d8d',rot:'#fbbf24',opacity:'#34d399'};
 /* graph-lite: sampled curve per property in the group */
 const series=group.props.map(prop=>({prop:prop,pts:H.kfGraph(item,prop,41)}));
 let lo=Infinity,hi=-Infinity;
 series.forEach(sr=>{sr.pts.forEach(pt=>{lo=Math.min(lo,pt.v);hi=Math.max(hi,pt.v);});
  lo=Math.min(lo,base[sr.prop]);hi=Math.max(hi,base[sr.prop]);});
 if(hi-lo<.02){hi+=.01;lo-=.01;}
 const pad=(hi-lo)*.12;hi+=pad;lo-=pad;
 const gx=t=>item.dur?H.clamp(t/item.dur,0,1)*100:0;
 const gy=v=>34-((v-lo)/(hi-lo))*30;
 const lines=series.map(sr=>'<polyline points="'+
  sr.pts.map(pt=>gx(pt.t).toFixed(1)+','+gy(pt.v).toFixed(1)).join(' ')+
  '" fill="none" stroke="'+colors[sr.prop]+'" stroke-width="1.6" stroke-linejoin="round"/>').join('');
 const dots=group.props.map(prop=>H.kfList(item,prop)
  .filter(k=>k.t<=item.dur+.01).map(k=>{
   const cx=gx(k.t),cy=gy(k.v);
   return '<path d="M'+cx.toFixed(1)+' '+(cy-2.4).toFixed(1)+'L'+(cx+1.7).toFixed(1)+' '+
    cy.toFixed(1)+'L'+cx.toFixed(1)+' '+(cy+2.4).toFixed(1)+'L'+(cx-1.7).toFixed(1)+' '+
    cy.toFixed(1)+'Z" fill="'+colors[prop]+'" stroke="#0d0d16" stroke-width=".5"/>';}).join('')).join('');
 const playX=gx(H.clamp(local,0,item.dur));
 const groupKfAtSel=selT==null?null:
  group.props.map(prop=>H.kfAt(item,prop,selT)).find(Boolean);
 const curEase=groupKfAtSel?groupKfAtSel.e:'smooth';
 let html='<div class="kfPanel" data-kind="'+kind+'" data-start="'+item.start+
  '" data-dur="'+item.dur+'">'+
  '<div class="propHead">'+I('keyframe',15)+'Keyframes'+
  (count?'<span class="kfCount">'+times.length+' diamond'+(times.length===1?'':'s')+'</span>':'')+
  '</div>'+
  '<p class="note">'+I('info',14)+'<span>One-tap animation below, or build your own: move the playhead, add a diamond, move the playhead again and change the value — CutLab tweens between diamonds. '+
  (kind==='overlay'?'Dragging on the preview auto-keys position.':'Position and size sliders auto-key.')+
  '</span></p>'+
  '<div class="kfPresets">'+H.KF_PRESETS.map(pr=>
   '<button data-kfpreset="'+pr.id+'" title="'+pr.name+' — '+pr.note+'">'+
   '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+pr.path+
   '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'+
   '<span>'+pr.name+'</span></button>').join('')+'</div>'+
  '<div class="chiprow kfGroups">'+H.KF_GROUPS.map(g=>
   '<button data-kfgroup="'+g.id+'" class="'+(group.id===g.id?'on':'')+'">'+
   I(g.icon,14)+g.name+'</button>').join('')+'</div>'+
  '<div class="kfStrip" title="Keyframe strip — tap to seek">'+
  '<span class="kfStripPlay" style="left:'+playX+'%"></span>'+
  times.filter(t=>t<=item.dur+.01).map(t=>
   '<button class="kfMark'+(selT!=null&&Math.abs(t-selT)<=.03?' on':'')+
   '" data-kftime="'+t+'" style="left:'+gx(t)+'%" title="Keyframe at '+
   H.fmtTime(item.start+t)+'" aria-label="Keyframe at '+H.fmtTime(item.start+t)+'"></button>').join('')+
  '</div>'+
  '<div class="kfGraphWrap">'+I('curve',14)+
  '<svg class="kfGraph" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">'+
  '<line class="kfGraphPlay" x1="'+playX+'" y1="0" x2="'+playX+'" y2="36" stroke="rgba(255,255,255,.55)" stroke-width=".7"/>'+
  lines+dots+'</svg>'+
  '<span class="kfRange">'+group.props.map(prop=>
   '<i style="color:'+colors[prop]+'">'+H.kfProp(prop).name+'</i>').join(' ')+
  ' · '+kfFmt(group.props[0],lo+pad)+' to '+kfFmt(group.props[0],hi-pad)+'</span></div>'+
  '<div class="row kfActions">'+
  '<button data-kfnav="-1" title="Previous keyframe" aria-label="Previous keyframe">'+I('chevronLeft',16)+'</button>'+
  '<button data-kfadd class="kfAdd" '+(inside?'':'disabled')+' title="Add a '+group.name+' keyframe at the playhead">'+
  I('keyframe',15)+'Add '+group.name.toLowerCase()+' diamond'+
  (inside?' at '+H.fmtTime(playhead):'')+'</button>'+
  '<button data-kfnav="1" title="Next keyframe" aria-label="Next keyframe">'+I('chevronRight',16)+'</button>'+
  '</div>';
 if(!inside)html+='<p class="note">'+I('alert',14)+'<span>Playhead is outside this '+
  (kind==='overlay'?'overlay':'text')+' ('+H.fmtTime(item.start)+'–'+
  H.fmtTime(item.start+item.dur)+'). Move it inside to add diamonds.</span></p>';
 if(selT!=null){
  html+='<div class="kfSel"><div class="propHead">'+I('keyframe',14)+
   'Diamond at '+H.fmtTime(item.start+selT)+'</div>';
  if(groupKfAtSel){
   html+=group.props.map(prop=>{
     const meta=H.kfProp(prop);
     const v=H.kfValueAt(H.kfList(item,prop),selT,base[prop]);
     return '<label><span class="sliderLabel"><span>'+meta.name+'</span><b data-kfval="'+
      prop+'">'+kfFmt(prop,v)+'</b></span><input type="range" data-kfslider="'+prop+
      '" data-kft="'+selT+'" min="'+meta.min+'" max="'+meta.max+'" step="'+meta.step+
      '" value="'+v+'"></label>';}).join('')+
    '<div class="propHead">'+I('curve',14)+'Curve to next diamond</div>'+
    '<div class="chiprow">'+H.EASINGS.map(e=>
     '<button data-kfease="'+e.id+'" data-kft="'+selT+'" class="'+
     (curEase===e.id?'on':'')+'" title="'+e.name+' — '+e.note+'">'+e.name+'</button>').join('')+
    '</div><p class="note">'+I('info',14)+'<span>'+H.easing(curEase).note+
    '. The curve shapes how the value travels to the next diamond.</span></p>'+
    '<button data-kfdel data-kft="'+selT+'" class="kfDanger">'+I('trash',15)+
    'Delete this '+group.name.toLowerCase()+' diamond</button>';
  }else{
   html+='<p class="note">'+I('info',14)+'<span>No '+group.name.toLowerCase()+
    ' diamond here yet — Add puts one at the playhead.</span></p>';
  }
  html+='</div>';
 }
 if(count)html+='<button data-kfclear class="kfDanger">'+I('eraser',15)+
  'Clear all keyframes ('+times.length+' diamond'+(times.length===1?'':'s')+')</button>';
 html+='</div>';
 return html;
}
function bindKfPanel(box,item,kind){
 const panel=box.querySelector('.kfPanel[data-kind="'+kind+'"]');
 if(!panel)return;
 const st=kfUI[kind],group=H.kfGroup(kfUI.group);
 const seekTo=tLocal=>{pause();playhead=H.clamp(item.start+tLocal,0,total());
  st.t=Math.round(tLocal*1000)/1000;
  render(playhead);syncMedia(playhead,false);renderProps();};
 panel.querySelectorAll('[data-kfgroup]').forEach(b=>b.onclick=()=>{
  kfUI.group=b.dataset.kfgroup;renderProps();});
 panel.querySelectorAll('[data-kfpreset]').forEach(b=>b.onclick=()=>{
  snapshot();const pr=H.kfPreset(b.dataset.kfpreset);
  H.kfApplyPreset(item,b.dataset.kfpreset);
  item.anim='none'; /* preset replaces the entrance animation */
  st.t=0;pause();playhead=item.start;
  renderTimeline();renderProps();render(playhead);syncMedia(playhead,false);save();
  toast((pr?pr.name:'Animation')+' applied — the diamonds are yours to tweak','keyframe');});
 panel.querySelectorAll('[data-kftime]').forEach(b=>b.onclick=e=>{
  e.stopPropagation();seekTo(parseFloat(b.dataset.kftime));});
 const strip=panel.querySelector('.kfStrip');
 if(strip)strip.onclick=e=>{
  const r=strip.getBoundingClientRect();
  seekTo(H.clamp((e.clientX-r.left)/r.width,0,1)*item.dur);};
 const add=panel.querySelector('[data-kfadd]');
 if(add)add.onclick=()=>{
  const local=H.clamp(playhead-item.start,0,item.dur);
  snapshot();const eff=H.kfSample(item,local);
  group.props.forEach(prop=>H.kfUpsert(item,prop,local,eff[prop]));
  st.t=Math.round(local*1000)/1000;
  renderTimeline();renderProps();render(playhead);save();
  toast('Diamond added — move the playhead and change the value','keyframe');};
 panel.querySelectorAll('[data-kfnav]').forEach(b=>b.onclick=()=>{
  const dir=+b.dataset.kfnav,local=playhead-item.start,times=H.kfTimes(item);
  const target=dir<0?times.filter(t=>t<local-.03).pop()
   :times.find(t=>t>local+.03);
  if(target==null)return toast(dir<0?'No earlier diamond':'No later diamond','keyframe');
  seekTo(target);});
 panel.querySelectorAll('[data-kfslider]').forEach(inp=>{
  inp.oninput=e=>{
   const prop=inp.dataset.kfslider,t=parseFloat(inp.dataset.kft);
   H.kfUpsert(item,prop,t,parseFloat(e.target.value));
   const lab=panel.querySelector('[data-kfval="'+prop+'"]');
   if(lab)lab.textContent=kfFmt(prop,parseFloat(e.target.value));
   render(playhead);save();};
  inp.onchange=()=>{renderTimeline();renderProps();};});
 panel.querySelectorAll('[data-kfease]').forEach(b=>b.onclick=()=>{
  snapshot();const t=parseFloat(b.dataset.kft);
  group.props.forEach(prop=>{const k=H.kfAt(item,prop,t);if(k)k.e=b.dataset.kfease;});
  renderProps();render(playhead);save();});
 const del=panel.querySelector('[data-kfdel]');
 if(del)del.onclick=()=>{
  snapshot();const t=parseFloat(del.dataset.kft);
  group.props.forEach(prop=>H.kfRemoveAt(item,prop,t));
  st.t=null;renderTimeline();renderProps();render(playhead);save();
  toast('Diamond deleted','trash');};
 const clear=panel.querySelector('[data-kfclear]');
 if(clear)clear.onclick=()=>{
  snapshot();item.kf=null;st.t=null;
  renderTimeline();renderProps();render(playhead);save();
  toast('Keyframes cleared — undo restores','eraser');};
}
/* Slider auto-key: with keyframes on a property and the playhead
   inside the item, the slider writes a diamond at the playhead. */
function kfSetProp(item,prop,v){
 const local=playhead-item.start;
 if(H.kfHas(item,prop)&&local>=-.001&&local<=item.dur+.001){
  H.kfUpsert(item,prop,H.clamp(local,0,item.dur),v);return true;}
 if(prop==='rot')item.rotation=v;else item[prop]=v;
 return false;}
function updateKfPlayhead(){
 document.querySelectorAll('.kfPanel').forEach(panel=>{
  const start=parseFloat(panel.dataset.start),dur=parseFloat(panel.dataset.dur)||1;
  const frac=H.clamp((playhead-start)/dur,0,1);
  const sp=panel.querySelector('.kfStripPlay');
  if(sp)sp.style.left=(frac*100)+'%';
  const gp=panel.querySelector('.kfGraphPlay');
  if(gp){gp.setAttribute('x1',frac*100);gp.setAttribute('x2',frac*100);}});}


/* ---------- Day 15: motion tracking ----------
   Attach this text/sticker/overlay to a face, a person, or any
   tapped object. The scan walks the item's window frame by frame
   (seeking the real clip), collects anchor points, and writes them
   as position (+ optional scale) keyframes — preview, cover and
   both exports then follow for free, diamonds tweakable above.
   Tap-object tracking is on-device patch matching, no download.
   Face/person use MediaPipe, loaded ONLY after the download tap
   (face model ~230 KB, pose lite ~5.5 MB, runtime a few MB shared
   with Day 9 person cutout, all cached afterwards). */
const trackUI={mode:'tap',anchor:'chest',placement:'above',smooth:.5,
 offsetX:0,offsetY:0,followScale:false,patchR:14,busy:false,
 cancel:false,progress:0,pick:null,point:null,error:''};
const trackModels={face:{status:'idle',obj:null,error:''},
 person:{status:'idle',obj:null,error:''}};
let visionPromise=null;
function loadVision(){
 if(!visionPromise)visionPromise=(async()=>{
  const vision=await import(
   'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
  const fileset=await vision.FilesetResolver.forVisionTasks(
   'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
  return{vision,fileset};})().catch(e=>{visionPromise=null;throw e;});
 return visionPromise;}
async function loadTrackModel(mode){
 const slot=trackModels[mode];
 if(slot.obj)return slot.obj;
 if(slot.status==='loading')throw new Error('loading');
 slot.status='loading';slot.error='';renderProps();
 try{
  const{vision,fileset}=await loadVision();
  const make=delegate=>mode==='face'
   ?vision.FaceDetector.createFromOptions(fileset,{
     baseOptions:{delegate:delegate,
      modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'},
     runningMode:'IMAGE',minDetectionConfidence:.5})
   :vision.PoseLandmarker.createFromOptions(fileset,{
     baseOptions:{delegate:delegate,
      modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},
     runningMode:'IMAGE',numPoses:2,
     minPoseDetectionConfidence:.5,minPosePresenceConfidence:.5});
  try{slot.obj=await make('GPU');}
  catch(e){slot.obj=await make('CPU');}
  slot.status='ready';
 }catch(e){slot.status='error';
  slot.error=(e&&e.message)||'download failed';}
 renderProps();
 if(slot.status!=='ready')throw new Error(slot.error||'model failed');
 return slot.obj;}
function trackItemLabel(kind,item){
 return kind==='overlay'?'overlay':(item.shape?'sticker':'text');}
function trackPanelHtml(item,kind){
 const ui=trackUI,meta=H.normalizeTrackMeta(item.track);
 const label=trackItemLabel(kind,item);
 const model=ui.mode==='tap'?null:trackModels[ui.mode];
 const pointHere=ui.point&&ui.point.id===item.id?ui.point:null;
 const picking=ui.pick&&ui.pick.id===item.id;
 let html='<div class="trackPanel" data-kind="'+kind+'">'+
  '<div class="propHead">'+I('track',15)+'Motion tracking'+
  (meta?'<span class="trackCount">'+I('check',12)+' '+
   H.trackMode(meta.mode).name+' · '+meta.points+' diamonds</span>':'')+
  '</div>'+
  '<p class="note">'+I('info',14)+'<span>Make this '+label+
  ' follow something in the video. CutLab scans the clip and writes the path as keyframe diamonds — tweak them above, undo removes the lot.</span></p>'+
  '<div class="chiprow">'+H.TRACK_MODES.map(m=>
   '<button data-trackmode="'+m.id+'" class="'+
   (ui.mode===m.id?'on':'')+'" title="'+m.note+'">'+
   I(m.icon,15)+m.name+'</button>').join('')+'</div>'+
  '<p class="note">'+I(ui.mode==='tap'?'cursor':ui.mode==='face'?'face':'person',14)+
  '<span>'+H.trackMode(ui.mode).note+'</span></p>';
 if(ui.mode==='tap'){
  html+='<button data-trackpick class="'+(picking?'on':'')+'">'+
   I('cursor',15)+(picking
    ?'Now tap the target on the preview…'
    :pointHere?'Target set — tap again to move it'
    :'Tap target on preview')+'</button>';
  if(pointHere)html+='<p class="note">'+I('track',14)+
   '<span>Target at '+H.fmtTime(pointHere.t)+' ('+
   Math.round(pointHere.x*100)+'%, '+Math.round(pointHere.y*100)+
   '%). Pick a detailed spot — an eye, logo or edge. A blank wall has nothing to hold on to.</span></p>';
  html+='<label><span class="sliderLabel"><span>Target size</span><b>'+
   (ui.patchR<=10?'Small':ui.patchR>=19?'Large':'Medium')+
   '</b></span><input type="range" data-trackrange="patchR" '+
   'min="8" max="24" step="1" value="'+ui.patchR+
   '" aria-label="Tracked target size"></label>'+
   '<p class="note">'+I('info',14)+'<span>Small for a logo or eye, large for a whole product or shirt pattern. If the spot you tapped is too plain, CutLab widens the target on its own. Works best when the target stays visible and does not spin or change size a lot.</span></p>';
 }else if(model.status==='ready'){
  html+='<p class="note">'+I('checkCircle',14)+'<span>'+
   (ui.mode==='face'?'Face finder':'Person tracker')+
   ' ready on this device. One clear '+(ui.mode==='face'?'face':'person')+
   ' works best; with two in frame it stays with the one it started on.</span></p>';
 }else if(model.status==='loading'){
  html+='<p class="note">'+I('timer',14)+'<span>Downloading… keep this tab open.</span></p>';
 }else{
  html+='<p class="note">'+I('download',14)+'<span>First use downloads the '+
   (ui.mode==='face'
    ?'face finder once (a few MB runtime + a small 230 KB model)'
    :'person tracker once (a few MB runtime + a 5.5 MB model)')+
   ', then it is cached. Your video never leaves this device. Tap object tracking needs no download at all.</span></p>'+
   '<button class="big" data-trackload>'+I('download',17)+
   ' Download '+(ui.mode==='face'?'face finder':'person tracker')+
   '</button>'+
   (model.status==='error'
    ?'<p class="note">'+I('alert',14)+'<span>Download failed ('+
     esc(model.error)+'). Check your connection and try again.</span></p>'
    :'');
 }
 if(ui.mode==='person')
  html+='<div class="propHead">'+I('anchor',15)+'Follow which point?</div>'+
   '<div class="chiprow">'+H.TRACK_BODY_ANCHORS.map(a=>
    '<button data-trackanchor="'+a.id+'" class="'+
    (ui.anchor===a.id?'on':'')+'">'+a.name+'</button>').join('')+
   '</div>';
 html+='<div class="propHead">'+I('move',15)+'Sit where?</div>'+
  '<div class="chiprow">'+H.TRACK_PLACEMENTS.map(p=>
   '<button data-trackplace="'+p.id+'" class="'+
   (ui.placement===p.id?'on':'')+'">'+p.name+'</button>').join('')+
  '</div>'+
  '<label><span class="sliderLabel"><span>Smoothness</span><b>'+
  Math.round(ui.smooth*100)+'%</b></span>'+
  '<input type="range" data-trackrange="smooth" min="0" max="1" '+
  'step="0.05" value="'+ui.smooth+'" aria-label="Tracking smoothness"></label>'+
  '<div class="grid2">'+
  '<label><span class="sliderLabel"><span>Nudge X</span><b>'+
  Math.round(ui.offsetX*100)+'%</b></span>'+
  '<input type="range" data-trackrange="offsetX" min="-0.3" max="0.3" '+
  'step="0.01" value="'+ui.offsetX+'" aria-label="Tracking offset X"></label>'+
  '<label><span class="sliderLabel"><span>Nudge Y</span><b>'+
  Math.round(ui.offsetY*100)+'%</b></span>'+
  '<input type="range" data-trackrange="offsetY" min="-0.3" max="0.3" '+
  'step="0.01" value="'+ui.offsetY+'" aria-label="Tracking offset Y"></label>'+
  '</div>';
 if(ui.mode!=='tap')
  html+='<label class="checkRow"><input type="checkbox" '+
   'data-trackscale '+(ui.followScale?'checked':'')+
   '><span>Grow and shrink with distance (scale keyframes too)</span></label>';
 if(ui.busy)
  html+='<div class="trackProg" role="progressbar" aria-valuenow="'+
   Math.round(ui.progress*100)+'" aria-valuemin="0" aria-valuemax="100">'+
   '<span class="trackProgLabel">Scanning the clip… '+
   Math.round(ui.progress*100)+'%</span>'+
   '<span class="trackProgBar"><i style="width:'+
   Math.round(ui.progress*100)+'%"></i></span></div>'+
   '<button data-trackcancel>'+I('x',15)+' Cancel scan</button>';
 else
  html+='<button class="big trackRun" data-trackrun>'+
   I('track',17)+' Track &amp; attach</button>';
 if(ui.error)
  html+='<p class="note">'+I('alert',14)+'<span>'+esc(ui.error)+
   '</span></p>';
 if(meta&&!ui.busy)
  html+='<p class="note">'+I('checkCircle',14)+'<span>Attached to '+
   (meta.mode==='person'
    ?'the '+H.trackBodyAnchor(meta.anchor).name.toLowerCase()
    :meta.mode==='face'?'a face':'your tapped target')+
   ', seen in '+meta.foundPct+'% of the scan. Re-track after trimming the clip, or clear it below.</span></p>'+
   '<button data-trackclear class="kfDanger">'+I('eraser',15)+
   'Clear tracking</button>';
 html+='</div>';
 return html;}
function bindTrackPanel(box,item,kind){
 const panel=box.querySelector('.trackPanel[data-kind="'+kind+'"]');
 if(!panel)return;
 const ui=trackUI;
 panel.querySelectorAll('[data-trackmode]').forEach(b=>b.onclick=()=>{
  ui.mode=b.dataset.trackmode;ui.error='';renderProps();});
 panel.querySelectorAll('[data-trackanchor]').forEach(b=>b.onclick=()=>{
  ui.anchor=b.dataset.trackanchor;renderProps();});
 panel.querySelectorAll('[data-trackplace]').forEach(b=>b.onclick=()=>{
  ui.placement=b.dataset.trackplace;renderProps();});
 panel.querySelectorAll('[data-trackrange]').forEach(inp=>{
  inp.oninput=e=>{
   ui[inp.dataset.trackrange]=parseFloat(e.target.value);
   const lab=inp.closest('label').querySelector('b');
   if(lab)lab.textContent=inp.dataset.trackrange==='patchR'
    ?(ui.patchR<=10?'Small':ui.patchR>=19?'Large':'Medium')
    :Math.round(parseFloat(e.target.value)*100)+'%';};});
 const sc=panel.querySelector('[data-trackscale]');
 if(sc)sc.onchange=e=>{ui.followScale=e.target.checked;};
 const pick=panel.querySelector('[data-trackpick]');
 if(pick)pick.onclick=()=>{
  if(ui.pick&&ui.pick.id===item.id){ui.pick=null;renderProps();return;}
  ui.pick={kind:kind,id:item.id};ui.error='';
  if(playhead<item.start||playhead>item.start+item.dur){
   playhead=H.clamp(item.start+Math.min(.1,item.dur/2),0,total());
   syncMedia(playhead,false);}
  renderProps();render(playhead);
  toast('Tap the thing to follow, right on the preview','track');};
 const load=panel.querySelector('[data-trackload]');
 if(load)load.onclick=async()=>{
  try{await loadTrackModel(ui.mode);
   toast((ui.mode==='face'?'Face finder':'Person tracker')+
    ' ready — tap Track & attach','track');}
  catch(e){toast('Download failed — tap object tracking needs no download','alert');}};
 const run=panel.querySelector('[data-trackrun]');
 if(run)run.onclick=()=>runTracking(item,kind);
 const cancel=panel.querySelector('[data-trackcancel]');
 if(cancel)cancel.onclick=()=>{ui.cancel=true;};
 const clear=panel.querySelector('[data-trackclear]');
 if(clear)clear.onclick=()=>{
  snapshot();
  const meta=H.normalizeTrackMeta(item.track);
  if(item.kf){delete item.kf.x;delete item.kf.y;
   if(meta&&meta.followScale)delete item.kf.scale;
   if(!Object.keys(item.kf).length)item.kf=null;}
  item.track=null;ui.error='';
  renderTimeline();renderProps();render(playhead);save();
  toast('Tracking cleared — undo restores','eraser');};}
/* Preview-only anchor marker (never in export: render(skipDom)
   paths and the export compositor do not draw it). */
function drawTrackMarkerAt(x,y){
 const w=canvas.width,h=canvas.height,cx=x*w,cy=y*h,r=w*.045;
 ctx.save();
 ctx.strokeStyle='#ff4d8d';ctx.lineWidth=Math.max(2,w/180);
 ctx.beginPath();ctx.arc(cx,cy,r,0,7);ctx.stroke();
 ctx.strokeStyle='rgba(255,255,255,.95)';
 ctx.lineWidth=Math.max(1.5,w/260);
 ctx.beginPath();
 ctx.moveTo(cx-r*1.5,cy);ctx.lineTo(cx-r*.45,cy);
 ctx.moveTo(cx+r*.45,cy);ctx.lineTo(cx+r*1.5,cy);
 ctx.moveTo(cx,cy-r*1.5);ctx.lineTo(cx,cy-r*.45);
 ctx.moveTo(cx,cy+r*.45);ctx.lineTo(cx,cy+r*1.5);
 ctx.stroke();
 ctx.fillStyle='#ff4d8d';
 ctx.beginPath();ctx.arc(cx,cy,Math.max(2.5,w/140),0,7);ctx.fill();
 ctx.restore();}
const trackCanvas=document.createElement('canvas');
/* Paint the main-clip frame at timeline t into the scan canvas,
   cover-cropped and zoomed exactly as the preview shows it, so
   anchor fractions land where the user sees them. Clip effects
   (shake/drift) are not applied — the note in the panel covers
   re-tracking; a baked effect would fight the follower anyway. */
async function captureTrackFrame(t){
 const at=H.clipAt(project.clips,t);
 if(!at)return null;
 const clip=at.clip;
 if(clip.type!=='sample'&&!mediaEls[clip.id])return null;
 const srcT=H.sourceTime(clip,at.local);
 const m=mediaEls[clip.id];
 if(clip.type==='video'&&m&&m.el){
  m.el.pause();await seekElement(m.el,srcT);}
 const size=H.aspectSize(project.aspect,720);
 const tw=288,th=Math.max(2,Math.round(tw*size.h/size.w));
 if(trackCanvas.width!==tw||trackCanvas.height!==th){
  trackCanvas.width=tw;trackCanvas.height=th;}
 const g=trackCanvas.getContext('2d',{willReadFrequently:true});
 g.fillStyle='#000';g.fillRect(0,0,tw,th);
 const zoom=clip.zoom||1;
 g.save();
 g.translate(tw/2,th/2);g.scale(zoom,zoom);g.translate(-tw/2,-th/2);
 paintRaw(g,clip,'clip',srcT,tw,th,at.local);
 g.restore();
 return{canvas:trackCanvas,tw:tw,th:th,clip:clip};}
function trackProgressUi(done,totalSteps){
 trackUI.progress=totalSteps?done/totalSteps:0;
 const bar=document.querySelector('.trackPanel .trackProgBar i');
 const lab=document.querySelector('.trackPanel .trackProgLabel');
 const pct=Math.round(trackUI.progress*100);
 if(bar)bar.style.width=pct+'%';
 if(lab)lab.textContent='Scanning the clip… '+pct+'%';}
/* Back to the item's first frame after a scan: seeking is async,
   so wait for the exact frame before painting the preview. */
function restoreTrackPreview(item){
 playhead=item.start;refresh();syncMedia(playhead,false);
 seekFrameSources(playhead).then(()=>render(playhead));}
async function runTracking(item,kind){
 const ui=trackUI;
 if(ui.busy)return;
 const label=trackItemLabel(kind,item);
 const clipTotal=H.totalDur(project.clips);
 if(!project.clips.length||item.start>=clipTotal){
  ui.error='Move this '+label+' so it sits over a video clip first — there is nothing to follow where it is now.';
  renderProps();return toast(ui.error,'alert');}
 if(ui.mode==='tap'&&!(ui.point&&ui.point.id===item.id)){
  ui.error='Tap the target on the preview first, then Track & attach.';
  renderProps();return toast(ui.error,'cursor');}
 if(ui.mode!=='tap'&&trackModels[ui.mode].status!=='ready'){
  ui.error='Download the '+(ui.mode==='face'?'face finder':'person tracker')+
   ' first — or use Tap object, which needs no download.';
  renderProps();return toast(ui.error,'download');}
 pause();ui.busy=true;ui.cancel=false;ui.error='';ui.progress=0;
 ui.pick=null;renderProps();
 const times=H.trackSampleTimes(item.start,item.dur);
 const points=new Array(times.length);
 let done=0;
 const stepDone=(t,point)=>{
  done++;trackProgressUi(done,times.length);
  playhead=t;render(t);
  if(point&&point.found)drawTrackMarkerAt(point.x,point.y);};
 try{
  if(ui.mode==='tap'){
   const pt=ui.point;
   const first=await captureTrackFrame(pt.t);
   if(!first)throw new Error('no-frame');
   const fg=first.canvas.getContext('2d',{willReadFrequently:true});
   const gray0=H.grayFromRgba(
    fg.getImageData(0,0,first.tw,first.th).data,first.tw,first.th);
   /* Tapping the middle of a solid object gives a flat patch, so
      widen the target automatically until it holds some texture. */
   const mkPatch=()=>{
    for(const r of[ui.patchR,ui.patchR+8,ui.patchR+16]){
     const p=H.extractPatch(gray0,first.tw,first.th,
      pt.x*first.tw,pt.y*first.th,r);
     if(p)return p;}
    return null;};
   const basePatch=mkPatch();
   if(!basePatch){
    ui.busy=false;
    ui.error='That spot is too plain to follow (or too close to the edge). Tap a detailed spot — an eye, logo, pattern or edge — and try again.';
    renderProps();render(playhead);
    return toast('Too plain to track — tap a detailed spot','alert');}
   let pickIdx=0,bestGap=Infinity;
   times.forEach((t,i)=>{
    const gap=Math.abs(t-pt.t);
    if(gap<bestGap){bestGap=gap;pickIdx=i;}});
   const size=(basePatch.r*2)/first.tw;
   const passes=[
    {from:pickIdx,to:times.length-1,dir:1},
    {from:pickIdx-1,to:0,dir:-1}];
   for(const pass of passes){
    if(ui.cancel)break;
    const tracker=H.createPatchTracker(mkPatch(),{});
    for(let i=pass.from;pass.dir>0?i<=pass.to:i>=pass.to;i+=pass.dir){
     if(ui.cancel)break;
     const t=times[i],frame=await captureTrackFrame(t);
     let point;
     if(!frame)point={t:t,x:pt.x,y:pt.y,size:size,found:false,score:0};
     else{
      const g=frame.canvas.getContext('2d',{willReadFrequently:true});
      const gray=H.grayFromRgba(
       g.getImageData(0,0,frame.tw,frame.th).data,frame.tw,frame.th);
      const hit=tracker.step(gray,frame.tw,frame.th);
      point={t:t,x:hit.x/frame.tw,y:hit.y/frame.th,size:size,
       found:hit.found,score:hit.score};}
     points[i]=point;stepDone(t,point);
     if(done%4===0)await new Promise(r=>setTimeout(r,0));}}
  }else{
   const model=trackModels[ui.mode].obj;
   let prev=null;
   for(let i=0;i<times.length;i++){
    if(ui.cancel)break;
    const t=times[i],frame=await captureTrackFrame(t);
    let anchor=null;
    if(frame){
     try{
      if(ui.mode==='face'){
       const res=model.detect(frame.canvas);
       const cands=(res.detections||[]).map(d=>{
        const b=d.boundingBox;
        return H.faceAnchor({x:b.originX/frame.tw,
         y:b.originY/frame.th,w:b.width/frame.tw,
         h:b.height/frame.th});}).filter(Boolean);
       anchor=H.pickDetection(cands,prev);
      }else{
       const res=model.detect(frame.canvas);
       const cands=(res.landmarks||[]).map(lm=>
        H.poseAnchor(lm,ui.anchor)).filter(Boolean);
       anchor=H.pickDetection(cands,prev);}
     }catch(e){anchor=null;}}
    const point=anchor
     ?{t:t,x:anchor.x,y:anchor.y,size:anchor.size,found:true,score:1}
     :{t:t,x:prev?prev.x:.5,y:prev?prev.y:.5,
       size:prev?prev.size:.2,found:false,score:0};
    if(anchor)prev=anchor;
    points[i]=point;stepDone(t,point);
    if(done%3===0)await new Promise(r=>setTimeout(r,0));}}
 }catch(e){
  ui.busy=false;
  ui.error='The scan hit a problem ('+((e&&e.message)||'unknown')+
   '). Nothing was changed — try again, or use Tap object tracking.';
  renderProps();render(playhead);
  return toast('Tracking scan failed — nothing changed','alert');}
 ui.busy=false;
 if(ui.cancel){
  ui.error='Scan cancelled — nothing was changed.';
  restoreTrackPreview(item);
  return toast('Scan cancelled','x');}
 const filled=points.filter(Boolean);
 const stats=H.trackStats(filled);
 if(stats.found<3||stats.foundPct<25){
  ui.error='Could not follow '+(ui.mode==='face'?'a face'
   :ui.mode==='person'?'a person':'that target')+
   ' here — seen in only '+stats.foundPct+'% of the scan. '+
   (ui.mode==='tap'
    ?'Try a bigger target size, a more detailed spot, or a shorter '+label+'.'
    :'Try a clearer, closer shot, or Tap object tracking on a detailed spot.')+
   ' Nothing was changed.';
  restoreTrackPreview(item);
  return toast('Tracking lost it — nothing changed','alert');}
 const size=H.aspectSize(project.aspect,720);
 const followScale=ui.followScale&&ui.mode!=='tap';
 const kf=H.trackToKf(filled,{start:item.start,dur:item.dur,
  placement:ui.placement,offsetX:ui.offsetX,offsetY:ui.offsetY,
  aspect:size.w/size.h,smooth:ui.smooth,followScale:followScale,
  baseScale:1});
 snapshot();
 item.kf=Object.assign({},item.kf,kf);
 item.anim='none';
 item.track={mode:ui.mode,
  anchor:ui.mode==='person'?ui.anchor:null,
  placement:ui.placement,points:kf.x.length,
  foundPct:stats.foundPct,followScale:followScale,at:Date.now()};
 restoreTrackPreview(item);save();
 toast('Attached — '+kf.x.length+' diamonds, seen in '+
  stats.foundPct+'% of the scan. Press play','track');}


/* ---------- Day 16: auto-reframe ----------
   The crop follows the subject instead of sitting centre-frame.
   Scan points are SOURCE-frame fractions, so one scan serves every
   aspect; switching 9:16 <-> 16:9 just re-tightens the same keys.
   Smart focus is on-device saliency+motion (no download); Face and
   Person reuse the Day 15 MediaPipe models behind the same consent
   download. Manual focus (sliders / tap on preview) overrides: with
   keys present it writes a key at the playhead, Day 8 auto-key style. */
const rfUI={engine:'smart',scope:'clip',smooth:.55,headroom:.06,
 busy:false,cancel:false,progress:0,pick:null,error:''};
function reframeOf(c){return H.normalizeReframe(c&&c.reframe);}
function ensureReframe(c){
 if(!c.reframe)c.reframe={mode:'fill',x:.5,y:.5,zoom:1,keys:[]};
 return c.reframe;}
function clipSourceDims(c){
 if(!c)return null;
 if(c.type==='sample')return{w:1280,h:720,sample:true};
 const m=mediaEls[c.id];
 if(m&&m.el&&(m.el.videoWidth||m.el.naturalWidth))
  return{w:m.el.videoWidth||m.el.naturalWidth,
   h:m.el.videoHeight||m.el.naturalHeight};
 return null;}
function setManualFocus(c,x,y){
 const rf=ensureReframe(c);
 rf.x=H.clamp(x,0,1);rf.y=H.clamp(y,0,1);
 const local=playhead-clipStartTime(c.id),dur=H.clipDur(c);
 if(rf.keys&&rf.keys.length&&local>=-.001&&local<=dur+.001){
  const t=H.clamp(Math.round(local*1000)/1000,0,dur);
  const near=rf.keys.find(k=>Math.abs(k.t-t)<.15);
  if(near){near.x=rf.x;near.y=rf.y;}
  else{rf.keys.push({t:t,x:rf.x,y:rf.y});
   rf.keys.sort((a,b)=>a.t-b.t);}}}
function reframePanelHtml(c){
 const ui=rfUI,rf=reframeOf(c);
 const dims=clipSourceDims(c);
 const local=H.clamp(playhead-clipStartTime(c.id),0,H.clipDur(c));
 const here=rf?H.reframeAt(rf,local):{x:.5,y:.5,zoom:1,mode:'fill'};
 const model=ui.engine==='smart'?null:trackModels[ui.engine];
 const loss=dims?Math.round(H.cropLoss(dims.w,dims.h,project.aspect)*100):null;
 let html='<div class="rfPanel">'+
  '<div class="propHead">'+I('reframe',15)+'Auto-reframe'+
  (rf&&rf.keys.length?'<span class="rfBadge">'+I('check',12)+' '+
   (rf.engine?H.reframeEngine(rf.engine).name+' · ':'')+
   rf.keys.length+' crop keys'+
   (rf.foundPct!=null?' · seen '+rf.foundPct+'%':'')+'</span>':'')+
  '</div>'+
  '<p class="note">'+I('info',14)+'<span>One video, every format: '+
  'the crop follows the subject instead of chopping heads off centre-frame. '+
  'Pick a format, pick how to follow, scan once — the same keys work in every aspect.</span></p>'+
  '<div class="rfAspects" role="group" aria-label="Preview format">'+
  H.REFRAME_ASPECTS.map(a=>{
   const l=dims?Math.round(H.cropLoss(dims.w,dims.h,a.id)*100):null;
   return '<button data-rfaspect="'+a.id+'" class="rfAspect'+
    (project.aspect===a.id?' on':'')+'" title="'+a.use+'">'+
    '<span class="rfShape" style="aspect-ratio:'+
    a.id.replace(':','/')+'"><i></i></span>'+
    '<b>'+a.name+'</b><small>'+a.use+'</small>'+
    (l!=null?'<small class="rfLoss">'+(l===0?'no crop':'crop −'+l+'%')+
     '</small>':'')+'</button>';}).join('')+'</div>'+
  '<div class="propHead">'+I('crop',15)+'How to fit</div>'+
  '<div class="chiprow">'+H.REFRAME_MODES.map(m=>
   '<button data-rfmode="'+m.id+'" class="'+
   (here.mode===m.id?'on':'')+'" title="'+m.note+'">'+
   I(m.icon,15)+m.name+'</button>').join('')+'</div>'+
  '<p class="note">'+I('info',14)+'<span>'+
  H.reframeMode(here.mode).note+
  (dims&&loss!=null?(here.mode==='fill'
   ?' This clip is '+dims.w+'×'+dims.h+(dims.sample?' (sample)':'')+
    '; filling '+project.aspect+' keeps about '+(100-loss)+
    '% of the picture.'
   :' Nothing is cropped in this mode — the whole '+
    dims.w+'×'+dims.h+' frame stays visible.'):'')+
  '</span></p>'+
  '<div class="propHead">'+I('focus',15)+'Follow what?</div>'+
  '<div class="chiprow">'+H.REFRAME_ENGINES.map(e=>
   '<button data-rfengine="'+e.id+'" class="'+
   (ui.engine===e.id?'on':'')+'" title="'+e.note+'">'+
   I(e.icon,15)+e.name+'</button>').join('')+'</div>'+
  '<p class="note">'+I(H.reframeEngine(ui.engine).icon,14)+'<span>'+
  H.reframeEngine(ui.engine).note+'</span></p>';
 if(model&&model.status!=='ready'){
  if(model.status==='loading')
   html+='<p class="note">'+I('timer',14)+'<span>Downloading… keep this tab open.</span></p>';
  else
   html+='<p class="note">'+I('download',14)+'<span>First use downloads the '+
    (ui.engine==='face'
     ?'face finder once (a few MB runtime + a small 230 KB model)'
     :'person tracker once (a few MB runtime + a 5.5 MB model)')+
    ', then it is cached. Your video never leaves this device. Smart focus needs no download at all.</span></p>'+
    '<button class="big" data-rfload>'+I('download',17)+
    ' Download '+(ui.engine==='face'?'face finder':'person tracker')+
    '</button>'+
    (model.status==='error'
     ?'<p class="note">'+I('alert',14)+'<span>Download failed ('+
      esc(model.error)+'). Check your connection and try again.</span></p>'
     :'');}
 html+='<div class="propHead">'+I('layers',15)+'Scan</div>'+
  '<div class="chiprow">'+
  '<button data-rfscope="clip" class="'+(ui.scope==='clip'?'on':'')+
  '">'+I('film',15)+'This clip</button>'+
  '<button data-rfscope="all" class="'+(ui.scope==='all'?'on':'')+
  '">'+I('layers',15)+'All '+project.clips.length+' clips</button></div>'+
  '<label><span class="sliderLabel"><span>Crop smoothness</span><b>'+
  Math.round(ui.smooth*100)+'%</b></span>'+
  '<input type="range" data-rfrange="smooth" min="0" max="1" step="0.05" value="'+
  ui.smooth+'" aria-label="Reframe smoothness"></label>';
 if(ui.engine!=='smart')
  html+='<label><span class="sliderLabel"><span>Headroom above subject</span><b>'+
   Math.round(ui.headroom*100)+'%</b></span>'+
   '<input type="range" data-rfrange="headroom" min="0" max="0.2" step="0.01" value="'+
   ui.headroom+'" aria-label="Reframe headroom"></label>';
 if(ui.busy)
  html+='<div class="trackProg" role="progressbar" aria-valuenow="'+
   Math.round(ui.progress*100)+'" aria-valuemin="0" aria-valuemax="100">'+
   '<span class="trackProgLabel">Scanning for the subject… '+
   Math.round(ui.progress*100)+'%</span>'+
   '<span class="trackProgBar"><i style="width:'+
   Math.round(ui.progress*100)+'%"></i></span></div>'+
   '<button data-rfcancel>'+I('x',15)+' Cancel scan</button>';
 else
  html+='<button class="big rfRun" data-rfrun>'+I('reframe',17)+
   ' Auto-reframe '+(ui.scope==='all'?'all clips':'this clip')+
   ' for '+project.aspect+'</button>';
 if(ui.error)
  html+='<p class="note">'+I('alert',14)+'<span>'+esc(ui.error)+
   '</span></p>';
 html+='<div class="propHead">'+I('move',15)+'Manual override</div>'+
  '<div class="grid2">'+
  '<label><span class="sliderLabel"><span>Focus X</span><b>'+
  Math.round(here.x*100)+'%</b></span>'+
  '<input type="range" data-rffocus="x" min="0" max="1" step="0.01" value="'+
  here.x+'" aria-label="Focus X"></label>'+
  '<label><span class="sliderLabel"><span>Focus Y</span><b>'+
  Math.round(here.y*100)+'%</b></span>'+
  '<input type="range" data-rffocus="y" min="0" max="1" step="0.01" value="'+
  here.y+'" aria-label="Focus Y"></label></div>'+
  '<label><span class="sliderLabel"><span>Extra zoom</span><b>'+
  here.zoom.toFixed(2)+'×</b></span>'+
  '<input type="range" data-rfzoom min="1" max="2.5" step="0.05" value="'+
  here.zoom+'" aria-label="Reframe extra zoom"></label>'+
  '<button data-rfpick class="'+(ui.pick===c.id?'on':'')+'">'+
  I('cursor',15)+(ui.pick===c.id
   ?'Now tap the subject on the preview…'
   :'Tap subject on preview')+'</button>'+
  '<p class="note">'+I('info',14)+'<span>'+
  (rf&&rf.keys.length
   ?'Focus sliders and tapping write a crop key at the playhead — nudge one moment without re-scanning.'
   :'Set the focus by hand for a still crop, or scan above to follow movement.')+
  ' Text and captions keep their positions in every format; check them after switching.</span></p>';
 if(rf)
  html+='<button data-rfclear class="kfDanger">'+I('eraser',15)+
   'Clear reframe (back to centre crop)</button>';
 html+='</div>';
 return html;}
function bindReframePanel(box,c){
 const panel=box.querySelector('.rfPanel');
 if(!panel)return;
 const ui=rfUI;
 panel.querySelectorAll('[data-rfaspect]').forEach(b=>b.onclick=()=>{
  if(project.aspect===b.dataset.rfaspect)return;
  snapshot();project.aspect=b.dataset.rfaspect;
  applyAspect();refresh();save();
  toast('Previewing '+project.aspect+
   ' — the crop keys follow in every format','reframe');});
 panel.querySelectorAll('[data-rfmode]').forEach(b=>b.onclick=()=>{
  snapshot();ensureReframe(c).mode=b.dataset.rfmode;
  renderProps();render(playhead);save();});
 panel.querySelectorAll('[data-rfengine]').forEach(b=>b.onclick=()=>{
  ui.engine=b.dataset.rfengine;ui.error='';renderProps();});
 panel.querySelectorAll('[data-rfscope]').forEach(b=>b.onclick=()=>{
  ui.scope=b.dataset.rfscope;renderProps();});
 panel.querySelectorAll('[data-rfrange]').forEach(inp=>{
  inp.oninput=e=>{
   ui[inp.dataset.rfrange]=parseFloat(e.target.value);
   const lab=inp.closest('label').querySelector('b');
   if(lab)lab.textContent=Math.round(
    parseFloat(e.target.value)*100)+'%';};});
 const load=panel.querySelector('[data-rfload]');
 if(load)load.onclick=async()=>{
  try{await loadTrackModel(ui.engine);
   toast((ui.engine==='face'?'Face finder':'Person tracker')+
    ' ready — tap Auto-reframe','reframe');}
  catch(e){toast('Download failed — Smart focus needs no download','alert');}};
 const run=panel.querySelector('[data-rfrun]');
 if(run)run.onclick=()=>runReframe(c);
 const cancel=panel.querySelector('[data-rfcancel]');
 if(cancel)cancel.onclick=()=>{ui.cancel=true;};
 panel.querySelectorAll('[data-rffocus]').forEach(inp=>{
  inp.oninput=e=>{
   const here=H.reframeAt(reframeOf(c)||{x:.5,y:.5},
    H.clamp(playhead-clipStartTime(c.id),0,H.clipDur(c)));
   if(inp.dataset.rffocus==='x')
    setManualFocus(c,parseFloat(e.target.value),here.y);
   else setManualFocus(c,here.x,parseFloat(e.target.value));
   const lab=inp.closest('label').querySelector('b');
   if(lab)lab.textContent=Math.round(
    parseFloat(e.target.value)*100)+'%';
   render(playhead);save();};});
 const zoom=panel.querySelector('[data-rfzoom]');
 if(zoom)zoom.oninput=e=>{
  ensureReframe(c).zoom=parseFloat(e.target.value);
  const lab=zoom.closest('label').querySelector('b');
  if(lab)lab.textContent=parseFloat(e.target.value).toFixed(2)+'×';
  render(playhead);save();};
 const pick=panel.querySelector('[data-rfpick]');
 if(pick)pick.onclick=()=>{
  if(ui.pick===c.id){ui.pick=null;renderProps();return;}
  ui.pick=c.id;ui.error='';
  const start=clipStartTime(c.id),dur=H.clipDur(c);
  if(playhead<start||playhead>start+dur){
   playhead=H.clamp(start+Math.min(.1,dur/2),0,total());
   syncMedia(playhead,false);}
  renderProps();render(playhead);
  toast('Tap the subject, right on the preview','focus');};
 const clear=panel.querySelector('[data-rfclear]');
 if(clear)clear.onclick=()=>{
  snapshot();c.reframe=null;ui.error='';ui.pick=null;
  renderProps();render(playhead);save();
  toast('Reframe cleared — centre crop, undo restores','eraser');};}
const rfCanvas=document.createElement('canvas');
/* Full SOURCE frame at clip-local t (no crop), so focus fractions
   are aspect-independent. Max dimension 360 for phone scans. */
async function captureSourceFrame(c,local){
 const srcT=H.sourceTime(c,local);
 const dims=clipSourceDims(c);
 if(!dims)return null;
 const sc=Math.min(1,360/Math.max(dims.w,dims.h));
 const tw=Math.max(2,Math.round(dims.w*sc)),
  th=Math.max(2,Math.round(dims.h*sc));
 if(rfCanvas.width!==tw||rfCanvas.height!==th){
  rfCanvas.width=tw;rfCanvas.height=th;}
 const g=rfCanvas.getContext('2d',{willReadFrequently:true});
 g.fillStyle='#000';g.fillRect(0,0,tw,th);
 if(c.type==='sample'){
  g.save();g.scale(tw/1280,th/720);
  drawSample(c,srcT,1280,720,true,g);g.restore();
 }else{
  const m=mediaEls[c.id];
  if(!m||!m.el)return null;
  if(c.type==='video'){m.el.pause();await seekElement(m.el,srcT);}
  g.drawImage(m.el,0,0,tw,th);}
 return{canvas:rfCanvas,tw:tw,th:th};}
function rfProgressUi(done,totalSteps){
 rfUI.progress=totalSteps?done/totalSteps:0;
 const bar=document.querySelector('.rfPanel .trackProgBar i');
 const lab=document.querySelector('.rfPanel .trackProgLabel');
 const pct=Math.round(rfUI.progress*100);
 if(bar)bar.style.width=pct+'%';
 if(lab)lab.textContent='Scanning for the subject… '+pct+'%';}
async function scanReframeClip(c,onStep){
 const ui=rfUI,dur=H.clipDur(c);
 const times=H.trackSampleTimes(0,dur);
 const points=new Array(times.length);
 let prev=null,prevGray=null;
 for(let i=0;i<times.length;i++){
  if(ui.cancel)break;
  const t=times[i],frame=await captureSourceFrame(c,t);
  let point;
  if(!frame)point={t:t,x:.5,y:.5,size:.3,found:false,score:0};
  else if(ui.engine==='smart'){
   const g=frame.canvas.getContext('2d',{willReadFrequently:true});
   const gray=H.grayFromRgba(
    g.getImageData(0,0,frame.tw,frame.th).data,frame.tw,frame.th);
   const f=H.saliencyFocus(gray,frame.tw,frame.th,prevGray);
   prevGray=gray;
   point={t:t,x:f.x,y:f.y,size:.3,found:f.found,score:f.score};
  }else{
   const model=trackModels[ui.engine].obj;
   let anchor=null;
   try{
    if(ui.engine==='face'){
     const res=model.detect(frame.canvas);
     const cands=(res.detections||[]).map(d=>{
      const b=d.boundingBox;
      return H.faceAnchor({x:b.originX/frame.tw,
       y:b.originY/frame.th,w:b.width/frame.tw,
       h:b.height/frame.th});}).filter(Boolean);
     anchor=H.pickDetection(cands,prev);
    }else{
     const res=model.detect(frame.canvas);
     const cands=(res.landmarks||[]).map(lm=>
      H.poseAnchor(lm,'head')).filter(Boolean);
     anchor=H.pickDetection(cands,prev);}
   }catch(e){anchor=null;}
   if(anchor)prev=anchor;
   point=anchor
    ?{t:t,x:anchor.x,y:anchor.y,size:anchor.size,found:true,score:1}
    :{t:t,x:prev?prev.x:.5,y:prev?prev.y:.5,
      size:prev?prev.size:.3,found:false,score:0};}
  points[i]=point;
  if(onStep)onStep(point);
  if(i%3===0)await new Promise(r=>setTimeout(r,0));}
 return points.filter(Boolean);}
async function runReframe(selected){
 const ui=rfUI;
 if(ui.busy)return;
 if(ui.engine!=='smart'&&trackModels[ui.engine].status!=='ready'){
  ui.error='Download the '+(ui.engine==='face'
   ?'face finder':'person tracker')+
   ' first — or use Smart focus, which needs no download.';
  renderProps();return toast(ui.error,'download');}
 const targets=ui.scope==='all'?project.clips.slice():[selected];
 pause();ui.busy=true;ui.cancel=false;ui.error='';ui.progress=0;
 ui.pick=null;renderProps();
 const totalSteps=targets.reduce((a,c)=>
  a+H.trackSampleTimes(0,H.clipDur(c)).length,0);
 let done=0;
 const results=[];
 try{
  for(const c of targets){
   if(ui.cancel)break;
   const points=await scanReframeClip(c,()=>{
    done++;rfProgressUi(done,totalSteps);});
   results.push({clip:c,points:points,
    stats:H.trackStats(points)});}
 }catch(e){
  ui.busy=false;
  ui.error='The scan hit a problem ('+((e&&e.message)||'unknown')+
   '). Nothing was changed — try again, or set the focus by hand below.';
  renderProps();render(playhead);
  return toast('Reframe scan failed — nothing changed','alert');}
 ui.busy=false;
 if(ui.cancel){
  ui.error='Scan cancelled — nothing was changed.';
  renderProps();render(playhead);
  return toast('Scan cancelled','x');}
 const usable=results.filter(r=>
  r.stats.found>=3&&r.stats.foundPct>=25);
 if(!usable.length){
  const pct=results.length?results[0].stats.foundPct:0;
  ui.error='Could not follow '+(ui.engine==='face'?'a face'
   :ui.engine==='person'?'a person':'the action')+
   ' here — seen in only '+pct+'% of the scan. '+
   (ui.engine==='smart'
    ?'Try Face or Person, or set the focus by hand below.'
    :'Try a clearer, closer shot, Smart focus, or set the focus by hand below.')+
   ' Nothing was changed.';
  renderProps();render(playhead);
  return toast('Subject lost — nothing changed','alert');}
 snapshot();
 for(const r of usable){
  const prevRf=reframeOf(r.clip);
  const keys=H.reframeKeysFromPoints(r.points,{
   dur:H.clipDur(r.clip),smooth:ui.smooth,
   headroom:ui.engine==='smart'?0:ui.headroom});
  r.clip.reframe={mode:prevRf?prevRf.mode:'fill',
   x:keys.length?keys[0].x:.5,y:keys.length?keys[0].y:.5,
   zoom:prevRf?prevRf.zoom:1,keys:keys,engine:ui.engine,
   foundPct:r.stats.foundPct,aspect:project.aspect,at:Date.now()};}
 const skipped=results.length-usable.length;
 playhead=clipStartTime(selected.id);
 refresh();syncMedia(playhead,false);
 seekFrameSources(playhead).then(()=>render(playhead));
 save();
 toast('Reframed '+usable.length+' clip'+
  (usable.length>1?'s':'')+' for '+project.aspect+
  (skipped?' ('+skipped+' skipped — subject not found)':'')+
  '. Press play','reframe');}


/* ---------- Day 9: background panel (clip + overlay) ---------- */
function refreshBgPanels(){if(project)renderProps();}
function bgPanelHtml(item,kind){
 const bg=bgOf(item);
 let html='<div class="bgPanel">'+
  '<div class="propHead">'+I('cutout',15)+'Background removal</div>'+
  '<div class="chiprow">'+H.BG_MODES.map(m=>
   '<button data-bgmode="'+m.id+'" class="'+(bg.mode===m.id?'on':'')+
   '" title="'+m.note+'">'+I(m.icon,15)+m.name+'</button>').join('')+'</div>';
 if(bg.mode==='none'){
  html+='<p class="note">'+I('info',14)+'<span>Person cutout drops the room behind you (CapCut-style, on this device). Chroma key drops one colour — a green screen, blue screen or plain wall — with no download.</span></p></div>';
  return html;}
 html+='<div class="propHead">'+I('layers',15)+'Replace with</div><div class="chiprow">'+
  H.BG_REPLACES.map(r=>'<button data-bgreplace="'+r.id+'" class="'+
   (bg.replace===r.id?'on':'')+'" title="'+r.note+'">'+r.name+'</button>').join('')+'</div>';
 if(bg.replace==='gradient')
  html+='<div class="bgGradients">'+H.BG_GRADIENTS.map(gr=>
   '<button data-bggradient="'+gr.id+'" class="bgGradient'+(bg.gradient===gr.id?' on':'')+
   '" style="background:linear-gradient(160deg,'+gr.stops[0]+','+gr.stops[1]+')" title="'+
   gr.name+' backdrop" aria-label="'+gr.name+' backdrop"><span>'+gr.name+'</span></button>').join('')+'</div>';
 if(bg.replace==='color')
  html+='<div class="ovSwatches">'+H.BG_COLORS.map(c=>
   '<button class="swatch'+(bg.color===c?' on':'')+'" data-bgcolor="'+c+
   '" style="background:'+c+'" title="Backdrop '+c+'" aria-label="Backdrop colour"></button>').join('')+
   '<input type="color" data-bgcolorinput value="'+bg.color+'" title="Custom backdrop colour"></div>';
 if(bg.replace==='blur')
  html+='<label><span class="sliderLabel"><span>Blur strength</span><b>'+Math.round(bg.blur)+'</b></span>'+
   '<input type="range" data-bgrange="blur" min="2" max="60" step="1" value="'+bg.blur+'"></label>';
 if(bg.mode==='chroma'){
  html+='<div class="propHead">'+I('eyedropper',15)+'Key colour</div><div class="chiprow">'+
   H.CHROMA_PRESETS.map(p=>'<button data-bgkeypreset="'+p.key+'" class="'+
    (bg.key.toLowerCase()===p.key?'on':'')+'"><span class="bgKeyDot" style="background:'+
    p.key+'"></span>'+p.name+'</button>').join('')+'</div>'+
   '<div class="ovSwatches"><input type="color" data-bgkeyinput value="'+bg.key+
   '" title="Exact key colour">'+
   '<button data-bgpick class="'+(bgPick&&bgPick.id===item.id?'on':'')+'">'+
   I('eyedropper',15)+(bgPick&&bgPick.id===item.id?'Tap the background on the preview…':'Pick from preview')+'</button></div>'+
   '<label><span class="sliderLabel"><span>Tolerance</span><b>'+Math.round(bg.tol*100)+'%</b></span>'+
   '<input type="range" data-bgrange="tol" min="0.02" max="0.6" step="0.01" value="'+bg.tol+'"></label>'+
   '<label><span class="sliderLabel"><span>Edge softness</span><b>'+Math.round(bg.soft*100)+'%</b></span>'+
   '<input type="range" data-bgrange="soft" min="0.01" max="0.5" step="0.01" value="'+bg.soft+'"></label>'+
   '<label><span class="sliderLabel"><span>Spill cleanup</span><b>'+Math.round(bg.spill*100)+'%</b></span>'+
   '<input type="range" data-bgrange="spill" min="0" max="1" step="0.05" value="'+bg.spill+'"></label>'+
   '<p class="note">'+I('info',14)+'<span>Raise tolerance until the screen disappears, then softness until edges stop looking cut with scissors. Spill cleanup removes the colour fringe on hair and shoulders. Avoid wearing the key colour.</span></p>';
 }else{ /* person */
  if(item.type==='sample')
   html+='<p class="note">'+I('alert',14)+'<span>This is a sample graphic, not a person — person cutout works on your own video or photo. Chroma key works here.</span></p>';
  else if(seg.status==='ready')
   html+='<p class="note">'+I('checkCircle',14)+'<span>Person finder ready on this device. One clear person works best; busy backgrounds and fast movement soften the edges.</span></p>';
  else if(seg.status==='loading')
   html+='<p class="note">'+I('timer',14)+'<span>Downloading the person finder… keep this tab open.</span></p>';
  else
   html+='<p class="note">'+I('download',14)+'<span>First use downloads the person finder once (a few MB runtime + a small 244 KB model), then it is cached. Your video never leaves this device.</span></p>'+
    '<button class="big" data-bgload>'+I('download',17)+' Download person finder</button>'+
    (seg.status==='error'?'<p class="note">'+I('alert',14)+'<span>Download failed ('+seg.error+'). Check your connection and try again — chroma key needs no download.</span></p>':'');
  html+='<label><span class="sliderLabel"><span>Edge tightness</span><b>'+Math.round(bg.edge*100)+'%</b></span>'+
   '<input type="range" data-bgrange="edge" min="0.1" max="0.9" step="0.01" value="'+bg.edge+'"></label>'+
   '<label><span class="sliderLabel"><span>Edge feather</span><b>'+Math.round(bg.feather*100)+'%</b></span>'+
   '<input type="range" data-bgrange="feather" min="0.02" max="0.9" step="0.01" value="'+bg.feather+'"></label>'+
   '<label class="checkRow"><input type="checkbox" data-bginvert '+(bg.invert?'checked':'')+
   '><span>Keep the background instead (drop the person)</span></label>';
 }
 if(kind==='overlay'&&bg.replace==='transparent')
  html+='<p class="note">'+I('info',14)+'<span>See-through overlays drop the rectangle, border and shape — only the cutout floats. Drag it on the preview like any overlay.</span></p>';
 html+='</div>';
 return html;}
function bindBgPanel(box,item,kind){
 if(!box||!item)return;
 const set=(patch,snap)=>{if(snap)snapshot();
  item.bg=Object.assign(bgOf(item),patch);
  renderProps();render(playhead);save();
  if(item.bg.mode==='person')segmentItem(item,true);};
 box.querySelectorAll('[data-bgmode]').forEach(b=>b.onclick=()=>{
  const mode=b.dataset.bgmode;
  set({mode:mode},true);
  if(mode==='person'&&seg.status!=='ready'&&item.type!=='sample')
   toast('Tap Download person finder when you are ready — nothing downloads yet','cutout');
  else if(mode!=='none')toast(mode==='chroma'?'Chroma key on — tune tolerance until the screen goes':'Person cutout on','cutout');});
 box.querySelectorAll('[data-bgreplace]').forEach(b=>b.onclick=()=>set({replace:b.dataset.bgreplace},true));
 box.querySelectorAll('[data-bggradient]').forEach(b=>b.onclick=()=>set({gradient:b.dataset.bggradient},true));
 box.querySelectorAll('[data-bgcolor]').forEach(b=>b.onclick=()=>set({color:b.dataset.bgcolor},true));
 box.querySelectorAll('[data-bgkeypreset]').forEach(b=>b.onclick=()=>set({key:b.dataset.bgkeypreset},true));
 const ci=box.querySelector('[data-bgcolorinput]');
 if(ci)ci.oninput=e=>{item.bg=Object.assign(bgOf(item),{color:e.target.value});render(playhead);save();};
 const ki=box.querySelector('[data-bgkeyinput]');
 if(ki)ki.oninput=e=>{item.bg=Object.assign(bgOf(item),{key:e.target.value});render(playhead);save();};
 const pick=box.querySelector('[data-bgpick]');
 if(pick)pick.onclick=()=>{
  if(bgPick&&bgPick.id===item.id){bgPick=null;renderProps();render(playhead);return;}
  bgPick={kind:kind,id:item.id};renderProps();render(playhead);
  toast('Now tap the background colour on the preview','eyedropper');};
 const load=box.querySelector('[data-bgload]');
 if(load)load.onclick=async()=>{
  try{await loadSegmenter();toast('Person finder ready — cutout is live','cutout');
   segmentItem(item,true);render(playhead);}
  catch(e){toast('Person finder download failed — chroma key still works','alert');}};
 box.querySelectorAll('[data-bgrange]').forEach(inp=>inp.oninput=e=>{
  const patch={};patch[inp.dataset.bgrange]=parseFloat(e.target.value);
  item.bg=Object.assign(bgOf(item),patch);
  const label=inp.closest('label').querySelector('b');
  if(label)label.textContent=inp.dataset.bgrange==='blur'
   ?Math.round(patch.blur):Math.round(patch[inp.dataset.bgrange]*100)+'%';
  render(playhead);save();});
 const inv=box.querySelector('[data-bginvert]');
 if(inv)inv.onchange=e=>set({invert:e.target.checked},true);
}

/* ---------- Day 7: overlay props ---------- */
function renderOverlayProps(){
 const box=$('#overlayProps');if(!box)return;
 const ov=overlays().find(o=>o.id===sel.id);
 if(!ov){
  box.innerHTML=overlays().length?
   '<div class="propHead">'+I('pip',15)+'Your overlays — tap to edit</div><div class="chiprow">'+
   overlays().map(o=>'<button data-ovsel="'+o.id+'">'+I(o.type==='image'?'image':'video',15)+'<span></span></button>').join('')+'</div>'
   :emptyState('pip','No overlay yet. Add a second video or photo above and it floats over the main clip — reaction, duet, split screen, logo.');
  $$('#overlayProps [data-ovsel]').forEach((b,i)=>{
   b.querySelector('span').textContent=overlays()[i].name;
   b.onclick=()=>{sel={kind:'overlay',id:b.dataset.ovsel};
    playhead=H.clamp(overlays()[i].start+.05,0,total());
    refresh();syncMedia(playhead,false);};});
  return;
 }
 const ovLocal=H.clamp(playhead-ov.start,0,ov.dur);
 const ovEff=H.kfSample(ov,ovLocal); /* Day 8: sliders show the playhead value */
 const diagram=l=>{
  const hh=l.shape==='circle'?l.size*68:(l.hFrac?l.hFrac*100:Math.min(88,l.size*44));
  const ww=l.size*100;
  return '<span class="ovDiagram"><i style="left:'+((l.x*100)-ww/2)+'%;top:'+((l.y*100)-hh/2)+
   '%;width:'+ww+'%;height:'+hh+'%;border-radius:'+(l.shape==='circle'?'50%':(l.radius*40)+'px')+'"></i></span>';};
 box.innerHTML=
  '<div class="propHead">'+I('pip',15)+'<span id="ovName"></span></div>'+
  '<div class="propHead">'+I('layers',15)+'Layout</div><div class="ovLayouts">'+
  H.OVERLAY_LAYOUTS.map(l=>'<button class="ovLayout'+(ov.layout===l.id?' on':'')+'" data-ovlayout="'+l.id+'" title="'+l.name+' layout">'+diagram(l)+l.name+'</button>').join('')+'</div>'+
  '<div class="propHead">'+I('crop',15)+'Shape</div><div class="chiprow">'+
  H.OVERLAY_SHAPES.map(sh=>'<button data-ovshape="'+sh.id+'" class="'+((ov.shape||'rounded')===sh.id?'on':'')+'">'+sh.name+'</button>').join('')+'</div>'+
  '<div class="props">'+
  '<label><span class="sliderLabel"><span>Size</span><b>'+Math.round((ov.size||.42)*ovEff.scale*100)+'% of width</b></span><input type="range" id="ovSize" min="0.08" max="1.2" step="0.01" value="'+((ov.size||.42)*ovEff.scale)+'"></label>'+
  '<div class="grid2"><label>Position X <input type="range" id="ovX" min="-0.1" max="1.1" step="0.01" value="'+ovEff.x+'"></label>'+
  '<label>Position Y <input type="range" id="ovY" min="-0.1" max="1.1" step="0.01" value="'+ovEff.y+'"></label></div>'+
  '<div class="grid2"><label>Corner roundness <input type="range" id="ovRadius" min="0" max="0.5" step="0.01" value="'+(ov.radius==null?.12:ov.radius)+'"></label>'+
  '<label>Rotation <input type="range" id="ovRot" min="-180" max="180" step="1" value="'+ovEff.rot+'"></label></div>'+
  '<div class="grid2"><label>Opacity <input type="range" id="ovOp" min="0" max="1" step="0.05" value="'+ovEff.opacity+'"></label>'+
  '<label>Border width <input type="range" id="ovBorderW" min="0" max="16" step="1" value="'+(ov.borderW==null?3:ov.borderW)+'"></label></div>'+
  '<label>Border colour</label><div class="ovSwatches">'+
  ['#ffffff','#0b0b12','#ff4d8d','#7c5cff','#22d3ee','#ffd23f','#34d399'].map(c=>
   '<button class="swatch'+(ov.borderColor===c?' on':'')+'" data-ovborder="'+c+'" style="background:'+c+'" title="Border '+c+'" aria-label="Border colour"></button>').join('')+
  '<input type="color" id="ovBorderColor" value="'+(ov.borderColor||'#ffffff')+'" title="Custom border colour"></div>'+
  '</div>'+
  '<div class="propHead">'+I('blend',15)+'Blend mode</div><div class="chiprow">'+
  H.OVERLAY_BLENDS.map(b=>'<button data-ovblend="'+b.id+'" class="'+((ov.blend||'normal')===b.id?'on':'')+'" title="'+b.name+' blend">'+b.name+'</button>').join('')+'</div>'+
  '<p class="note">'+I('info',14)+'<span>Screen drops dark backgrounds (glow overlays), Multiply drops light ones. Normal is the everyday PiP.</span></p>'+
  ovLookHtml(ov)+
  bgPanelHtml(ov,'overlay')+
  '<div class="propHead">'+I('sparkles',15)+'Entrance</div><div class="chiprow">'+
  H.OVERLAY_ANIMS.map(a=>'<button data-ovanim="'+a+'" class="'+((ov.anim||'none')===a?'on':'')+'">'+a.replace('-',' ')+'</button>').join('')+'</div>'+
  kfPanelHtml(ov,'overlay')+
  trackPanelHtml(ov,'overlay')+
  '<div class="props">'+
  '<div class="grid2"><label>Starts at (s) <input type="range" id="ovStart" min="0" max="'+Math.max(1,total())+'" step="0.1" value="'+ov.start+'"></label>'+
  '<label>Length (s) <input type="range" id="ovDur" min="0.3" max="'+Math.max(1,ov.type==='video'?((ov.duration||ov.dur)-(ov.trimStart||0)):30)+'" step="0.1" value="'+ov.dur+'"></label></div>'+
  (ov.type==='video'?'<label><span class="sliderLabel"><span>Overlay volume</span><b>'+Math.round((ov.volume||0)*100)+'%</b></span><input type="range" id="ovVol" min="0" max="1" step="0.05" value="'+(ov.volume||0)+'"></label>':'')+
  '<label class="checkRow"><input type="checkbox" id="ovShadow" '+(ov.shadow?'checked':'')+'><span>Drop shadow</span></label>'+
  '<label class="checkRow"><input type="checkbox" id="ovFlip" '+(ov.flip?'checked':'')+'><span>Flip horizontally (mirror)</span></label>'+
  '<label class="checkRow"><input type="checkbox" id="ovFit" '+(ov.fit==='contain'?'checked':'')+'><span>Fit whole frame (no crop)</span></label>'+
  '</div>'+
  '<p class="note">'+I('move',14)+'<span>Drag on the preview to move (it snaps to centre and corners), drag the pink corner to resize. Split, Duplicate and Delete in the timeline bar work on the overlay too.</span></p>';
 box.querySelector('#ovName').textContent=ov.name+' · '+H.fmtTime(ov.dur)+' overlay';
 const upd=()=>{Object.assign(ov,H.clampOverlay(ov));render(playhead);save();};
 $$('#overlayProps [data-ovlayout]').forEach(b=>b.onclick=()=>{snapshot();
  Object.assign(ov,H.applyOverlayLayout(ov,b.dataset.ovlayout));
  renderProps();render(playhead);save();
  if(H.kfHas(ov,'x')||H.kfHas(ov,'y')||H.kfHas(ov,'scale'))
   toast('Layout set — keyframes still drive position and scale','keyframe');});
 $$('#overlayProps [data-ovshape]').forEach(b=>b.onclick=()=>{snapshot();
  ov.shape=b.dataset.ovshape;ov.layout=null;
  if(ov.shape==='circle')ov.radius=.5;renderProps();render(playhead);save();});
 $$('#overlayProps [data-ovblend]').forEach(b=>b.onclick=()=>{snapshot();
  ov.blend=b.dataset.ovblend;renderProps();render(playhead);save();});
 $$('#overlayProps [data-ovanim]').forEach(b=>b.onclick=()=>{ov.anim=b.dataset.ovanim;
  renderProps();playhead=ov.start;render(playhead);syncMedia(playhead,false);save();});
 $$('#overlayProps [data-ovborder]').forEach(b=>b.onclick=()=>{ov.borderColor=b.dataset.ovborder;
  renderProps();render(playhead);save();});
 const bind=(id,fn)=>{const n=$(id);if(n)n.oninput=e=>{fn(parseFloat(e.target.value));upd();};};
 bind('#ovSize',v=>{
  const local=playhead-ov.start;
  if(H.kfHas(ov,'scale')&&local>=-.001&&local<=ov.dur+.001)
   H.kfUpsert(ov,'scale',H.clamp(local,0,ov.dur),H.clamp(v/(ov.size||.42),.1,2.5));
  else{ov.size=v;ov.layout=null;}});
 bind('#ovX',v=>{if(!kfSetProp(ov,'x',v))ov.layout=null;});
 bind('#ovY',v=>{if(!kfSetProp(ov,'y',v))ov.layout=null;});
 bind('#ovRadius',v=>ov.radius=v);
 bind('#ovRot',v=>kfSetProp(ov,'rot',v));
 bind('#ovOp',v=>kfSetProp(ov,'opacity',v));
 bind('#ovBorderW',v=>ov.borderW=v);
 bind('#ovVol',v=>ov.volume=v);
 const bc=$('#ovBorderColor');if(bc)bc.oninput=e=>{ov.borderColor=e.target.value;render(playhead);save();};
 const st=$('#ovStart');if(st)st.oninput=e=>{ov.start=parseFloat(e.target.value);renderTimeline();render(playhead);save();};
 const du=$('#ovDur');if(du)du.oninput=e=>{ov.dur=parseFloat(e.target.value);renderTimeline();render(playhead);save();};
 const sh=$('#ovShadow');if(sh)sh.onchange=e=>{ov.shadow=e.target.checked;render(playhead);save();};
 const fl=$('#ovFlip');if(fl)fl.onchange=e=>{ov.flip=e.target.checked;render(playhead);save();};
 const ft=$('#ovFit');if(ft)ft.onchange=e=>{ov.fit=e.target.checked?'contain':'cover';render(playhead);save();};
 bindKfPanel(box,ov,'overlay');
 bindTrackPanel(box,ov,'overlay');
 bindOvLook(box,ov);
 bindBgPanel(box,ov,'overlay');
}

/* ---------- Day 13: speed studio (ramp + reverse + freeze +
   boomerang) ---------- */
function rampY(s,top,height){
 const f=Math.log(H.clamp(s,H.SPEED_MIN,H.SPEED_MAX)/H.SPEED_MIN)/
  Math.log(H.SPEED_MAX/H.SPEED_MIN);
 return top+(1-f)*height;}
function rampMiniSvg(points){
 const pts=points.map(q=>(4+q.p*92).toFixed(1)+','+
  rampY(q.s,4,36).toFixed(1)).join(' ');
 const y1=rampY(1,4,36).toFixed(1);
 return '<svg viewBox="0 0 100 44" aria-hidden="true">'+
  '<line x1="4" y1="'+y1+'" x2="96" y2="'+y1+'" class="rampOneLine"/>'+
  '<polyline points="'+pts+'" class="rampLine"/></svg>';}
function rampGraphSvg(c,points){
 const W=320,Hh=124,L=32,R=12,T=12,B=20;
 const x=p=>L+p*(W-L-R),y=s=>rampY(s,T,Hh-T-B);
 let grid='';
 [0.25,0.5,1,2,4].forEach(s=>{
  grid+='<line x1="'+L+'" y1="'+y(s).toFixed(1)+'" x2="'+(W-R)+
   '" y2="'+y(s).toFixed(1)+'" class="'+(s===1?'rampOneLine':'rampGridLine')+'"/>'+
   '<text x="'+(L-5)+'" y="'+(y(s)+3.5).toFixed(1)+'" class="rampAxis">'+s+'×</text>';});
 const start=clipStartTime(c.id),local=playhead-start,dur=H.clipDur(c);
 let marker='';
 if(local>=0&&local<=dur&&!c.freeze){
  let passLocal=local;const D=H.passDur(c);
  if(c.boomerang&&passLocal>D)passLocal=2*D-passLocal;
  const p=H.passOffsetAt(c,passLocal)/H.clipLen(c);
  marker='<line id="rampPlay" x1="'+x(p).toFixed(1)+'" y1="'+T+
   '" x2="'+x(p).toFixed(1)+'" y2="'+(Hh-B)+'" class="rampPlayLine"/>';}
 const line=points.map(q=>x(q.p).toFixed(1)+','+y(q.s).toFixed(1)).join(' ');
 const dots=points.map((q,i)=>'<circle class="rampDot" data-pt="'+i+
  '" cx="'+x(q.p).toFixed(1)+'" cy="'+y(q.s).toFixed(1)+'" r="10">'+
  '<title>Drag to shape the ramp</title></circle>').join('');
 return '<svg id="rampGraph" viewBox="0 0 '+W+' '+Hh+'" role="img" '+
  'aria-label="Speed ramp graph. Drag the dots, or use the point sliders below.">'+
  grid+marker+'<polyline id="rampLine" points="'+line+'" class="rampLine big"/>'+
  dots+'<text x="'+L+'" y="'+(Hh-5)+'" class="rampAxis">clip start</text>'+
  '<text x="'+(W-R)+'" y="'+(Hh-5)+'" class="rampAxis end">clip end</text></svg>';}
function fmtSpeed(s){return (Math.round(s*100)/100).toString()+'×';}
function speedPanelHtml(c){
 const pts=H.rampPoints(c),len=H.clipLen(c),dur=H.clipDur(c);
 const avg=c.freeze?'held':fmtSpeed(len*(c.boomerang?2:1)/dur);
 const start=clipStartTime(c.id),local=playhead-start;
 const inClip=local>=0&&local<=dur;
 const nowTxt=inClip?(c.freeze?'holding one frame':
  fmtSpeed(Math.abs(H.instantSpeed(c,local)))+
  (H.instantSpeed(c,local)<0?' backwards':' forwards')):'—';
 let html='<div class="speedCard">'+
  '<div class="propHead">'+I('gauge',15)+'Speed &amp; time'+
  (H.timeFxActive(c)?'<span class="gradeBadge">'+
   H.clipTimeBadge(c).label+'</span>':'')+'</div>'+
  '<div class="silStatGrid">'+
  '<div class="silStat"><b id="spSrc">'+H.fmtTime(len)+'</b><span>Source</span></div>'+
  '<div class="silStat hot"><b id="spTl">'+H.fmtTime(dur)+'</b><span>On timeline</span></div>'+
  '<div class="silStat"><b id="spAvg">'+avg+'</b><span>Average</span></div></div>'+
  '<p class="note">'+I('timer',14)+'<span>Speed at playhead: <b id="spNow">'+
  nowTxt+'</b>'+(inClip?'':' (move the playhead onto this clip)')+'</span></p>'+
  '<div class="propHead">'+I('gauge',15)+'Constant speed</div>'+
  '<div class="chiprow">'+[0.25,0.5,0.75,1,1.5,2,3].map(s=>
   '<button data-constspeed="'+s+'" class="'+(!pts&&!c.freeze&&(c.speed||1)===s?'on':'')+'">'+
   fmtSpeed(s)+(s===0.5?' slow-mo':'')+'</button>').join('')+'</div>'+
  '<label><span class="sliderLabel"><span>Fine speed</span><b id="spConstVal">'+
  fmtSpeed(c.speed||1)+'</b></span>'+
  '<input type="range" id="spConst" min="0.1" max="4" step="0.05" value="'+
  (c.speed||1)+'" aria-label="Constant speed"></label>'+
  (pts?'<p class="note">'+I('curve',14)+'<span>A ramp is driving this clip. '+
   'Tap a constant speed above to replace the ramp.</span></p>':'')+
  '<div class="propHead">'+I('curve',15)+'Speed ramp</div>'+
  '<div class="rampGrid">'+H.RAMP_PRESETS.map(pr=>{
   const test=Object.assign({},c,{freeze:false,
    ramp:{preset:pr.id,points:pr.points}});
   const on=pts&&c.ramp&&c.ramp.preset===pr.id;
   return '<button class="rampCard'+(on?' on':'')+'" data-ramp="'+pr.id+
    '" title="'+pr.note+'">'+rampMiniSvg(pr.points)+'<b>'+pr.name+'</b>'+
    '<small>'+H.fmtTime(len)+' → '+H.fmtTime(H.clipDur(test))+'</small></button>';
  }).join('')+'</div>';
 if(pts){
  html+='<div class="rampGraphWrap">'+rampGraphSvg(c,pts)+'</div>'+
   '<p class="note">'+I('move',14)+'<span>Drag the dots to shape your own '+
   'curve'+(c.ramp.preset==='custom'?' (custom ramp)':'')+
   '. Higher = faster. The white line is the playhead.</span></p>'+
   pts.map((q,i)=>{
    const name=i===0?'Start':i===pts.length-1?'End':'Point '+(i+1);
    return '<div class="ptRow"><span class="ptName">'+name+'</span>'+
     '<label class="ptSlider"><span class="sliderLabel"><span>Speed</span>'+
     '<b data-pt-speed-val="'+i+'">'+fmtSpeed(q.s)+'</b></span>'+
     '<input type="range" data-pt-speed="'+i+'" min="0.1" max="4" step="0.05" '+
     'value="'+q.s+'" aria-label="'+name+' speed"></label>'+
     (i>0&&i<pts.length-1?
      '<label class="ptSlider"><span class="sliderLabel"><span>Position</span>'+
      '<b data-pt-pos-val="'+i+'">'+Math.round(q.p*100)+'%</b></span>'+
      '<input type="range" data-pt-pos="'+i+'" min="0.02" max="0.98" step="0.01" '+
      'value="'+q.p+'" aria-label="'+name+' position"></label>'+
      '<button class="ptDel" data-pt-del="'+i+'" title="Remove this point" '+
      'aria-label="Remove '+name+'">'+I('trash',15)+'</button>'
      :'<span class="ptFixed">'+(i===0?'0%':'100%')+'</span>')+'</div>';
   }).join('')+
   '<div class="row"><button id="spAddPt" '+(pts.length>=8?'disabled':'')+'>'+
   I('plus',16)+' Add point'+(inClip?' at playhead':'')+'</button>'+
   '<button id="spClearRamp">'+I('x',16)+' Back to constant</button></div>'+
   '<p class="note">'+I('info',14)+'<span>Slow sections hold each source '+
   'frame longer — no frames are invented, so deep slow-mo looks smoothest '+
   'from 60fps or 120fps phone footage.</span></p>';
 }
 html+='<div class="propHead">'+I('boomerang',15)+'Time effects</div>'+
  '<div class="timeFxGrid">'+
  '<button class="timeFxCard'+(c.reverse?' on':'')+'" data-timefx="reverse">'+
  I('rewind',20)+'<b>Reverse</b><small>Play this clip backwards</small></button>'+
  '<button class="timeFxCard'+(c.boomerang?' on':'')+'" data-timefx="boomerang">'+
  I('boomerang',20)+'<b>Boomerang</b><small>Forward, then back again</small></button>'+
  '<button class="timeFxCard'+(c.freeze?' on':'')+'" data-timefx="freeze">'+
  I('snowflake',20)+'<b>Freeze frame</b><small>Hold one frame</small></button>'+
  '</div>';
 if(c.freeze){
  html+='<label><span class="sliderLabel"><span>Hold for</span><b id="spFreezeVal">'+
   H.fmtTime(dur)+'</b></span>'+
   '<input type="range" id="spFreezeDur" min="0.5" max="10" step="0.1" value="'+
   dur+'" aria-label="Freeze hold duration"></label>'+
   '<div class="chiprow">'+[1,2,3,5].map(s=>
    '<button data-freezedur="'+s+'" class="'+(Math.abs(dur-s)<0.01?'on':'')+'">'+
    s+'s hold</button>').join('')+'</div>'+
   '<p class="note">'+I('snowflake',14)+'<span>Holding the frame at '+
   H.fmtTime(H.sourceTime(c,0))+' of the source. To hold a different frame, '+
   'turn freeze off, scrub to it, and turn freeze back on. Clip sound is '+
   'silent while frozen; music and text keep playing. Speed, ramp, reverse '+
   'and boomerang are stored but ignored until freeze is off.</span></p>';
 }
 if((c.reverse||c.boomerang)&&!c.freeze){
  html+='<p class="note">'+I('info',14)+'<span>Preview steps backwards '+
   'frame by frame with clip sound muted — browsers cannot play video in '+
   'reverse. Fast export renders it smooth with the sound reversed too; '+
   'realtime export steps like the preview.</span></p>';
 }
 if(c.type==='image'){
  html+='<p class="note">'+I('image',14)+'<span>This is a photo, so it holds '+
   'still either way — speed only changes how long it stays on screen.</span></p>';
 }
 html+='<div class="row">'+
  (project.clips.length>1?'<button id="spApplyAll">'+I('copy',16)+
   ' Copy setup to all clips</button>':'')+
  (H.timeFxActive(c)||(c.speed||1)!==1?
   '<button id="spReset">'+I('rotate',16)+' Reset time</button>':'')+
  '</div></div>';
 return html;}
function updateSpeedReadout(c){
 const len=H.clipLen(c),dur=H.clipDur(c);
 const set=(id,v)=>{const n=$(id);if(n)n.textContent=v;};
 set('#spSrc',H.fmtTime(len));set('#spTl',H.fmtTime(dur));
 set('#spAvg',c.freeze?'held':fmtSpeed(len*(c.boomerang?2:1)/dur));
 const local=playhead-clipStartTime(c.id);
 set('#spNow',(local>=0&&local<=dur)?
  (c.freeze?'holding one frame':
   fmtSpeed(Math.abs(H.instantSpeed(c,local)))+
   (H.instantSpeed(c,local)<0?' backwards':' forwards')):'—');}
function redrawRampGraph(c){
 const pts=H.rampPoints(c),svg=$('#rampGraph');
 if(!pts||!svg)return;
 const W=320,Hh=124,L=32,R=12,T=12,B=20;
 const x=p=>L+p*(W-L-R),y=s=>rampY(s,T,Hh-T-B);
 const line=$('#rampLine');
 if(line)line.setAttribute('points',
  pts.map(q=>x(q.p).toFixed(1)+','+y(q.s).toFixed(1)).join(' '));
 svg.querySelectorAll('.rampDot').forEach((dot,i)=>{
  if(!pts[i])return;
  dot.setAttribute('cx',x(pts[i].p).toFixed(1));
  dot.setAttribute('cy',y(pts[i].s).toFixed(1));});}
function bindSpeedPanel(c){
 const box=$('#clipProps');if(!box)return;
 $$('#clipProps [data-constspeed]').forEach(b=>b.onclick=()=>{
  snapshot();c.speed=parseFloat(b.dataset.constspeed);c.ramp=null;
  refresh();render(playhead);syncMedia(playhead,false);save();});
 const constSlider=$('#spConst');
 if(constSlider)constSlider.oninput=e=>{
  c.speed=parseFloat(e.target.value);c.ramp=null;
  const v=$('#spConstVal');if(v)v.textContent=fmtSpeed(c.speed);
  renderTimeline();updateSpeedReadout(c);render(playhead);save();};
 if(constSlider)constSlider.onchange=()=>{refresh();save();};
 $$('#clipProps [data-ramp]').forEach(b=>b.onclick=()=>{
  const pr=H.rampPreset(b.dataset.ramp);if(!pr)return;
  snapshot();
  c.ramp={preset:pr.id,points:pr.points.map(q=>({p:q.p,s:q.s}))};
  refresh();render(playhead);syncMedia(playhead,false);save();
  toast(pr.name+' ramp on — press play, or drag the dots','curve');});
 $$('#clipProps [data-timefx]').forEach(b=>b.onclick=()=>{
  const kind=b.dataset.timefx;snapshot();
  if(kind==='freeze'&&!c.freeze){
   const local=playhead-clipStartTime(c.id),dur=H.clipDur(c);
   c.freezeAt=(local>=0&&local<=dur)?H.sourceTime(c,local)
    :(c.reverse?c.trimEnd:c.trimStart);
   if(!c.freezeDur)c.freezeDur=2;
   c.freeze=true;
  }else c[kind]=!c[kind];
  refresh();render(playhead);syncMedia(playhead,false);save();});
 $$('#clipProps [data-freezedur]').forEach(b=>b.onclick=()=>{
  snapshot();c.freezeDur=parseFloat(b.dataset.freezedur);
  refresh();save();});
 const fd=$('#spFreezeDur');
 if(fd)fd.oninput=e=>{c.freezeDur=parseFloat(e.target.value);
  const v=$('#spFreezeVal');if(v)v.textContent=H.fmtTime(c.freezeDur);
  renderTimeline();updateSpeedReadout(c);save();};
 if(fd)fd.onchange=()=>{refresh();save();};
 /* ramp point sliders */
 $$('#clipProps [data-pt-speed]').forEach(inp=>{
  inp.oninput=e=>{const i=+e.target.dataset.ptSpeed,pts=H.rampPoints(c);
   if(!pts||!pts[i])return;
   pts[i].s=parseFloat(e.target.value);
   c.ramp={preset:'custom',points:pts};
   const v=box.querySelector('[data-pt-speed-val="'+i+'"]');
   if(v)v.textContent=fmtSpeed(pts[i].s);
   redrawRampGraph(c);renderTimeline();updateSpeedReadout(c);save();};
  inp.onchange=()=>{refresh();save();};});
 $$('#clipProps [data-pt-pos]').forEach(inp=>{
  inp.oninput=e=>{const i=+e.target.dataset.ptPos,pts=H.rampPoints(c);
   if(!pts||!pts[i])return;
   pts[i].p=H.clamp(parseFloat(e.target.value),
    pts[i-1].p+0.03,pts[i+1].p-0.03);
   c.ramp={preset:'custom',points:pts};
   const v=box.querySelector('[data-pt-pos-val="'+i+'"]');
   if(v)v.textContent=Math.round(pts[i].p*100)+'%';
   redrawRampGraph(c);renderTimeline();updateSpeedReadout(c);save();};
  inp.onchange=()=>{refresh();save();};});
 $$('#clipProps [data-pt-del]').forEach(b=>b.onclick=()=>{
  const pts=H.rampPoints(c);if(!pts||pts.length<=2)return;
  snapshot();pts.splice(+b.dataset.ptDel,1);
  c.ramp={preset:'custom',points:pts};refresh();save();});
 const addPt=$('#spAddPt');
 if(addPt)addPt.onclick=()=>{
  const pts=H.rampPoints(c);if(!pts||pts.length>=8)return;
  const local=playhead-clipStartTime(c.id),dur=H.clipDur(c);
  let p;
  if(local>=0&&local<=dur&&!c.freeze){
   let passLocal=local;const D=H.passDur(c);
   if(c.boomerang&&passLocal>D)passLocal=2*D-passLocal;
   p=H.passOffsetAt(c,passLocal)/H.clipLen(c);
  }else{let best=0,gap=0;
   for(let i=0;i<pts.length-1;i++)
    if(pts[i+1].p-pts[i].p>gap){gap=pts[i+1].p-pts[i].p;best=i;}
   p=(pts[best].p+pts[best+1].p)/2;}
  p=H.clamp(p,0.03,0.97);
  if(pts.some(q=>Math.abs(q.p-p)<0.03))
   return toast('There is already a point there','curve');
  snapshot();
  pts.push({p:p,s:H.speedAtP(pts,p)});
  pts.sort((a,b)=>a.p-b.p);
  c.ramp={preset:'custom',points:pts};refresh();save();};
 const clearRamp=$('#spClearRamp');
 if(clearRamp)clearRamp.onclick=()=>{
  snapshot();
  c.speed=H.clamp(Math.round(H.clipLen(c)/H.passDur(c)*20)/20,
   H.SPEED_MIN,H.SPEED_MAX);
  c.ramp=null;refresh();render(playhead);save();
  toast('Constant '+fmtSpeed(c.speed)+' — the ramp average','gauge');};
 /* drag the graph dots */
 const svg=$('#rampGraph');
 if(svg)svg.querySelectorAll('.rampDot').forEach(dot=>{
  dot.addEventListener('pointerdown',e=>{
   e.preventDefault();
   const i=+dot.dataset.pt;let snapped=false;
   const move=ev=>{
    const pts=H.rampPoints(c);if(!pts||!pts[i])return;
    if(!snapped){snapshot();snapped=true;}
    const r=svg.getBoundingClientRect();
    const gx=(ev.clientX-r.left)/r.width*320;
    const gy=(ev.clientY-r.top)/r.height*124;
    const f=H.clamp(1-(gy-12)/(124-12-20),0,1);
    pts[i].s=H.clamp(Math.round(
     H.SPEED_MIN*Math.pow(H.SPEED_MAX/H.SPEED_MIN,f)*20)/20,
     H.SPEED_MIN,H.SPEED_MAX);
    if(i>0&&i<pts.length-1)
     pts[i].p=H.clamp((gx-32)/(320-32-12),
      pts[i-1].p+0.03,pts[i+1].p-0.03);
    c.ramp={preset:'custom',points:pts};
    redrawRampGraph(c);renderTimeline();updateSpeedReadout(c);save();};
   const up=()=>{window.removeEventListener('pointermove',move);
    window.removeEventListener('pointerup',up);
    if(snapped){refresh();save();}};
   window.addEventListener('pointermove',move);
   window.addEventListener('pointerup',up);});});
 const applyAll=$('#spApplyAll');
 if(applyAll)applyAll.onclick=()=>{
  snapshot();
  project.clips.forEach(o=>{if(o.id===c.id)return;
   o.speed=c.speed;
   o.ramp=c.ramp?JSON.parse(JSON.stringify(c.ramp)):null;
   o.reverse=!!c.reverse;o.boomerang=!!c.boomerang;});
  refresh();render(playhead);save();
  toast('Speed setup copied to '+project.clips.length+' clips '+
   '(freeze frames stay per-clip)','copy');};
 const reset=$('#spReset');
 if(reset)reset.onclick=()=>{
  snapshot();c.speed=1;c.ramp=null;c.reverse=false;
  c.boomerang=false;c.freeze=false;
  refresh();render(playhead);syncMedia(playhead,false);save();};
}



/* Day 18.5: dashboard context — stage bar + inspector head always say
   where you are and what is selected, on desktop and mobile alike. */
const TAB_META={media:['Media','Templates, clips and overlays'],
 text:['Text','Styles, fonts and animation'],
 sticker:['Stickers','Shapes, emoji and colour'],
 audio:['Audio','Music, beats and sound effects'],
 filter:['Filters','Presets and colour grade'],
 clip:['Clip','Speed, transitions and effects'],
 tools:['Tools','Captions, silence, beats and safety']};
function selectionLabel(){
 if(!project||!sel.id)return 'Nothing selected';
 const pools={clip:project.clips,overlay:overlays(),text:project.texts,audio:project.audios};
 const item=(pools[sel.kind]||[]).find(x=>x.id===sel.id);
 if(!item)return 'Nothing selected';
 const name=item.name||item.text||((H.stickerShape(item.shape)||{}).name+' sticker')||'Untitled';
 return sel.kind[0].toUpperCase()+sel.kind.slice(1)+' · '+name;}
function renderContext(){
 if(!project)return;
 const active=document.querySelector('#tabs button.on');
 const meta=TAB_META[active?active.dataset.tab:'media']||TAB_META.media;
 const title=$('#inspectorTitle'),sub=$('#inspectorSub');
 if(title)title.textContent=meta[0];
 if(sub)sub.textContent=meta[1]+' — '+selectionLabel();
 const cp=$('#ctxProject'),cs=$('#ctxSelection');
 if(cp)cp.textContent=project.name+' · '+project.aspect+' · '+H.fmtTime(total());
 if(cs)cs.textContent=selectionLabel();}
function renderProps(){
 renderContext();
 const c=selClip()||project.clips[0];
 const thumbBg=c?(c.type==='sample'?'linear-gradient(135deg,hsl('+c.hue+',85%,55%),hsl('+((c.hue+70)%360)+',85%,35%))'
   :(mediaEls[c.id]&&mediaEls[c.id].thumb?'url('+mediaEls[c.id].thumb+')':'linear-gradient(135deg,#ff9a5c,#c44dff 55%,#4d7cff)'))
  :'linear-gradient(135deg,#ff9a5c,#c44dff 55%,#4d7cff)';
 $('#presetGrid').innerHTML=PRESET_NAMES.map(([k,n])=>'<button class="preset'+(c&&c.preset===k?' on':'')+'" data-p="'+k+'" title="'+n+' filter"><span class="presetBg" style="background:'+thumbBg+';filter:'+H.filterString({preset:k,adj:{}})+'"></span><span>'+n+'</span></button>').join('');
 $$('#presetGrid .preset').forEach(p=>p.onclick=()=>{if(!c)return toast('Select a clip first','info');snapshot();c.preset=p.dataset.p;renderProps();render(playhead);save();});
 const adj=(c&&c.adj)||{};
 $('#adjSliders').innerHTML=[['b','Brightness','sun',.4,1.8,.01],['c','Contrast','contrast',.4,1.8,.01],['s','Saturation','droplet',0,2.2,.01],['blur','Blur','wind',0,8,.5],['vignette','Vignette','vignette',0,.9,.05]]
  .map(([k,n,ic,mn,mx,st])=>'<label><span class="adjLabel">'+I(ic,16)+n+'</span><input type="range" data-adj="'+k+'" min="'+mn+'" max="'+mx+'" step="'+st+'" value="'+(adj[k]==null?(k==='blur'||k==='vignette'?0:1):adj[k])+'"></label>').join('');
 $$('#adjSliders input').forEach(i=>i.oninput=()=>{if(!c)return;c.adj=c.adj||{};c.adj[i.dataset.adj]=parseFloat(i.value);render(playhead);save();});
 renderColourPanel(c); /* Day 12 */
 /* clip props */
 const EFFECT_NAMES=[['none','None'],['kenburns','Ken Burns zoom'],['shake','Shake'],['pulse','Pulse'],['drift','Drift pan']];
 $('#clipProps').innerHTML=c?
  (c.slot?'<div class="slotBanner"><b>'+I('swap',16)+esc(c.slot.label)+
   (c.slot.filled?' — filled':' — placeholder slot')+'</b><small>'+esc(c.slot.hint||'')+
   '</small><button class="big" id="cpReplace">'+I('swap',17)+
   (c.slot.filled?' Swap different media':' Replace with my video / photo')+'</button></div>':'')+
  speedPanelHtml(c)+
  '<div class="propHead">'+I('transition',15)+'Transition to next</div><div class="chiprow">'+H.TRANSITIONS.map(t=>'<button data-tr="'+t+'" class="'+(c.transition===t?'on':'')+'">'+t+'</button>').join('')+'</div>'+
  '<div class="propHead">'+I('wand',15)+'Clip effect</div><div class="chiprow">'+EFFECT_NAMES.map(([k,n])=>'<button data-fx="'+k+'" class="'+((c.effect||'none')===k?'on':'')+'">'+n+'</button>').join('')+'</div>'+
  '<label>Zoom <input type="range" id="cpZoom" min="1" max="2.5" step="0.05" value="'+(c.zoom||1)+'"></label>'+
  '<label>Opacity <input type="range" id="cpOp" min="0.15" max="1" step="0.05" value="'+(c.opacity==null?1:c.opacity)+'"></label>'+
  '<label>Clip volume <input type="range" id="cpVol" min="0" max="1" step="0.05" value="'+(c.volume==null?1:c.volume)+'"></label>'+
  reframePanelHtml(c)+
  bgPanelHtml(c,'clip')+
  '<p class="note">'+I('trim',14)+'<span>'+c.name+' · '+H.fmtTime(H.clipDur(c))+' on timeline. Drag clip edges to trim, drag clip to reorder.</span></p>'
  :emptyState('film','Select a clip on the timeline to edit its speed, transition and effects.');
 if(c){bindSpeedPanel(c);
  $$('#clipProps [data-tr]').forEach(b=>b.onclick=()=>{snapshot();c.transition=b.dataset.tr;renderProps();render(playhead);save();});
  $$('#clipProps [data-fx]').forEach(b=>b.onclick=()=>{snapshot();c.effect=b.dataset.fx;renderProps();render(playhead);save();});
  $('#cpZoom').oninput=e=>{c.zoom=parseFloat(e.target.value);render(playhead);save();};
  $('#cpOp').oninput=e=>{c.opacity=parseFloat(e.target.value);render(playhead);save();};
  $('#cpVol').oninput=e=>{c.volume=parseFloat(e.target.value);save();};
  bindReframePanel($('#clipProps'),c);
  bindBgPanel($('#clipProps'),c,'clip');
  const rp=$('#cpReplace');if(rp)rp.onclick=()=>openSlotPicker(c.id);}
 /* text props */
 const tx=project.texts.find(x=>x.id===sel.id);
 const txEff=tx?H.kfSample(tx,H.clamp(playhead-tx.start,0,tx.dur)):null;
 if(tx&&tx.shape){
  $('#textProps').innerHTML=
   '<div class="propHead">'+I('sticker',15)+((H.stickerShape(tx.shape)||{}).name||'Shape')+' sticker</div>'+
   '<label>Size <input type="range" id="tpSize" min="30" max="220" value="'+(tx.size*txEff.scale)+'"></label>'+
   '<div class="grid2"><label>Position X <input type="range" id="tpX" min="0.05" max="0.95" step="0.01" value="'+txEff.x+'"></label>'+
   '<label>Position Y <input type="range" id="tpY" min="0.05" max="0.95" step="0.01" value="'+txEff.y+'"></label></div>'+
   '<div class="propHead">'+I('sparkles',15)+'Animation</div><div class="chiprow">'+['none','fade','pop','slide','bounce'].map(a=>'<button data-anim="'+a+'" class="'+(tx.anim===a?'on':'')+'">'+a+'</button>').join('')+'</div>'+
   '<label>Duration (s) <input type="range" id="tpDur" min="0.5" max="10" step="0.1" value="'+tx.dur+'"></label>'+
   kfPanelHtml(tx,'text')+
   trackPanelHtml(tx,'text')+
   '<p class="note">'+I('palette',14)+'<span>Recolour it in the Stickers tab.</span></p>';
 }else{
  $('#textProps').innerHTML=tx?
   '<div class="propHead">'+I('wand',15)+'Text styles</div><div id="styleGrid">'+
   H.TEXT_STYLES.map(st=>'<button class="styleCard'+(tx.style===st.id?' on':'')+'" data-style="'+st.id+'" title="'+st.name+'"><span class="preview" style="'+stylePreviewCss(st)+'">Ag Style</span><span class="sname">'+st.name+'</span></button>').join('')+'</div>'+
   '<div class="propHead">'+I('type',15)+'Font</div><div id="fontRow">'+
   H.FONTS.map(f=>'<button data-font="'+f.id+'" class="'+((tx.font||'inter')===f.id?'on':'')+'" style="font-family:'+f.stack+'" title="'+f.name+'">'+f.name+'</button>').join('')+'</div>'+
   '<label>Text <input id="tpText" value="'+tx.text.replace(/"/g,'&quot;')+'"></label>'+
   '<div class="grid2"><label>Size <input type="range" id="tpSize" min="20" max="130" value="'+(tx.size*txEff.scale)+'"></label>'+
   '<label>Colour <input type="color" id="tpColor" value="'+(tx.color&&tx.color[0]==='#'?tx.color:'#ffffff')+'"></label></div>'+
   '<div class="grid2"><label>Position X <input type="range" id="tpX" min="0.05" max="0.95" step="0.01" value="'+txEff.x+'"></label>'+
   '<label>Position Y <input type="range" id="tpY" min="0.05" max="0.95" step="0.01" value="'+txEff.y+'"></label></div>'+
   '<div class="propHead">'+I('sparkles',15)+'Animation</div><div class="chiprow">'+['none','fade','pop','slide','typewriter','bounce'].map(a=>'<button data-anim="'+a+'" class="'+(tx.anim===a?'on':'')+'">'+a+'</button>').join('')+'</div>'+
   '<label class="row"><input type="checkbox" id="tpBg" '+(tx.bg?'checked':'')+' style="min-height:auto"> Background pill</label>'+
   '<label>Duration (s) <input type="range" id="tpDur" min="0.5" max="10" step="0.1" value="'+tx.dur+'"></label>'+
   kfPanelHtml(tx,'text')+
   trackPanelHtml(tx,'text')
   :emptyState('type','Add text above, then tap it on the timeline to open the style library.');
 }
 if(tx){
  $$('#textProps [data-style]').forEach(b=>b.onclick=()=>{snapshot();
   const n=H.applyTextStyle(tx,b.dataset.style);Object.assign(tx,n);
   if(document.fonts&&document.fonts.load)document.fonts.load('800 40px '+H.fontStack(tx.font)).catch(()=>{});
   renderProps();render(playhead);save();});
  $$('#textProps [data-font]').forEach(b=>b.onclick=()=>{tx.font=b.dataset.font;
   if(document.fonts&&document.fonts.load)document.fonts.load('700 40px '+H.fontStack(tx.font)).then(()=>render(playhead)).catch(()=>{});
   renderProps();render(playhead);save();});
  if($('#tpText'))$('#tpText').oninput=e=>{tx.text=e.target.value;renderTimeline();save();};
  $('#tpSize').oninput=e=>{
   const local=playhead-tx.start,v=+e.target.value;
   if(H.kfHas(tx,'scale')&&local>=-.001&&local<=tx.dur+.001)
    H.kfUpsert(tx,'scale',H.clamp(local,0,tx.dur),H.clamp(v/tx.size,.1,2.5));
   else tx.size=v;
   render(playhead);save();};
  if($('#tpColor'))$('#tpColor').oninput=e=>{tx.color=e.target.value;tx.colorCustom=true;render(playhead);save();};
  $('#tpX').oninput=e=>{kfSetProp(tx,'x',+e.target.value);render(playhead);save();};
  $('#tpY').oninput=e=>{kfSetProp(tx,'y',+e.target.value);render(playhead);save();};
  if($('#tpBg'))$('#tpBg').onchange=e=>{tx.bg=e.target.checked;render(playhead);save();};
  $('#tpDur').oninput=e=>{tx.dur=+e.target.value;renderTimeline();save();};
  $$('#textProps [data-anim]').forEach(b=>b.onclick=()=>{tx.anim=b.dataset.anim;renderProps();render(playhead);save();});
  bindKfPanel($('#textProps'),tx,'text');
  bindTrackPanel($('#textProps'),tx,'text');}
 renderStickerColors();
 renderOverlayProps();
 /* audio props */
 const au=project.audios.find(x=>x.id===sel.id);
 $('#audioProps').innerHTML=au?
  '<div class="propHead">'+I('music',15)+au.name+'</div>'+
  '<label>Volume <input type="range" id="apVol" min="0" max="1" step="0.05" value="'+au.volume+'"></label>'+
  '<div class="grid2"><label>Fade in (s) <input type="range" id="apFi" min="0" max="4" step="0.1" value="'+au.fadeIn+'"></label>'+
  '<label>Fade out (s) <input type="range" id="apFo" min="0" max="4" step="0.1" value="'+au.fadeOut+'"></label></div>'+
  '<label>Length (s) <input type="range" id="apDur" min="1" max="'+Math.max(2,au.duration)+'" step="0.1" value="'+au.dur+'"></label>'
  :emptyState('music','Tap an audio clip on the timeline to adjust volume and fades.');
 if(au){$('#apVol').oninput=e=>{au.volume=+e.target.value;save();};
  $('#apFi').oninput=e=>{au.fadeIn=+e.target.value;save();};
  $('#apFo').oninput=e=>{au.fadeOut=+e.target.value;save();};
  $('#apDur').oninput=e=>{au.dur=+e.target.value;renderTimeline();save();};}
 renderSlotPanel();
 renderAudioPanel();
 renderSfxPanel();
 renderCaptionPanel();
 renderTranscriptPanel();
 renderSilencePanel();
 renderBeatPanel();
 renderHealth();
}
$('#aspectSel').onchange=e=>{snapshot();project.aspect=e.target.value;applyAspect();refresh();save();};
let previewQualityId='full';
try{previewQualityId=H.previewQuality(localStorage.getItem('cutlab-preview-quality')).id;}catch(e){}
function applyAspect(){const s=H.previewSize(project.aspect,previewQualityId);canvas.width=s.w;canvas.height=s.h;$('#aspectSel').value=project.aspect;document.documentElement.style.setProperty('--preview-ar',s.w/s.h);}
function setPreviewQuality(id){previewQualityId=H.previewQuality(id).id;
 try{localStorage.setItem('cutlab-preview-quality',previewQualityId);}catch(e){}
 applyAspect();render(playhead);renderHealth(true);}
function refresh(){applyAspect();renderTimeline();renderProps();renderFirstEdit();}

/* ---------- Day 1: silence remover ---------- */
const sil={scope:'selected',preset:'balanced',thr:-40,min:.5,pad:.12,ripple:true,analysis:null,busy:false};
const audioCache={},audioCacheOrder=[];
async function decodeMono(id){
 if(audioCache[id])return audioCache[id];
 const blob=await blobGet(id);if(!blob)throw new Error('no-audio');
 const ab=await blob.arrayBuffer();let buf=null;
 try{const oc=new OfflineAudioContext(1,1,16000);buf=await oc.decodeAudioData(ab.slice(0));}
 catch(e){const ac=new (window.AudioContext||window.webkitAudioContext)();
  buf=await ac.decodeAudioData(ab.slice(0));ac.close().catch(()=>{});}
 const n=buf.length,ch=buf.numberOfChannels;let samples;
 if(ch===1)samples=buf.getChannelData(0);
 else{samples=new Float32Array(n);
  for(let c=0;c<ch;c++){const d=buf.getChannelData(c);for(let i=0;i<n;i++)samples[i]+=d[i]/ch;}}
 const out={samples:samples,sampleRate:buf.sampleRate,duration:buf.duration};
 audioCache[id]=out;audioCacheOrder.push(id);
 while(audioCacheOrder.length>4)delete audioCache[audioCacheOrder.shift()];
 return out;}
function clipStartTime(id){let acc=0;for(const c of project.clips){if(c.id===id)return acc;acc+=H.clipDur(c);}return 0;}
function silenceTargets(){
 const targets=[],skipped=[];
 const mkClip=c=>({kind:'clip',item:c,id:c.id,name:c.name,rangeStart:c.trimStart,rangeEnd:c.trimEnd,
  tlStart:clipStartTime(c.id),speed:c.speed||1});
 /* Freeze/boomerang clips cannot be silence-cut (no source-range
    sub-clip form); reverse and ramp clips map through the time map. */
 const usable=c=>c.type==='video'&&!c.freeze&&!c.boomerang;
 if(sil.scope==='all')project.clips.forEach(c=>usable(c)?targets.push(mkClip(c)):skipped.push(c));
 else if(sel.kind==='audio'){const a=project.audios.find(x=>x.id===sel.id);
  if(a)targets.push({kind:'audio',item:a,id:a.id,name:a.name,rangeStart:a.offset||0,
   rangeEnd:(a.offset||0)+a.dur,tlStart:a.start,speed:1});}
 else{const c=selClip()||project.clips[0];
  if(c){if(usable(c))targets.push(mkClip(c));else skipped.push(c);}}
 return{targets:targets,skipped:skipped};}
function silKey(){const t=silenceTargets().targets;
 return sil.scope+'|'+t.map(x=>x.id+':'+x.rangeStart.toFixed(3)+'-'+x.rangeEnd.toFixed(3)+
  ':'+(x.item?JSON.stringify([x.item.speed||1,x.item.ramp||null,!!x.item.reverse]):'')).join(',');}
async function analyseSilence(){
 const found=silenceTargets();
 if(!found.targets.length){toast('Select a video clip or audio first','info');return;}
 sil.busy=true;renderSilencePanel();
 try{
  for(const t of found.targets)t.decoded=await decodeMono(t.id);
  sil.analysis={key:silKey(),targets:found.targets,skipped:found.skipped.length};
  computeSilence();
  toast(sil.analysis.totalCuts?('Found '+sil.analysis.totalCuts+' silence'+(sil.analysis.totalCuts>1?'s':'')+' — preview below'):'No silences found at these settings','waveform');
 }catch(e){sil.analysis=null;toast('Could not read audio from that clip','alert');}
 sil.busy=false;renderSilencePanel();}
function computeSilence(){
 const a=sil.analysis;if(!a)return;
 a.totalCuts=0;a.totalRemoved=0;a.cuts=[];a.analysedDur=0;
 for(const t of a.targets){
  t.det=H.detectSilences(t.decoded.samples,t.decoded.sampleRate,
   {start:t.rangeStart,end:t.rangeEnd,thresholdDb:sil.thr,minSilence:sil.min,keepGap:sil.pad});
  a.totalCuts+=t.det.silences.length;
  const tlOf=src=>t.kind==='clip'
   ?t.tlStart+H.localForSource(t.item,src)
   :t.tlStart+(src-t.rangeStart)/t.speed;
  a.analysedDur+=t.kind==='clip'?H.clipDur(t.item)
   :(t.rangeEnd-t.rangeStart)/t.speed;
  t.det.silences.forEach(s=>{
   const a0=tlOf(s.start),a1=tlOf(s.end);
   a.totalRemoved+=Math.abs(a1-a0);
   a.cuts.push({name:t.name,
    tlStart:Math.min(a0,a1),tlEnd:Math.max(a0,a1)});});
 }
 a.cuts.sort((x,y)=>x.tlStart-y.tlStart);}
function drawSilWave(t){
 const cv=$('#silWave'),label=$('#silWaveLabel');
 if(!t||!t.det){cv.hidden=true;label.hidden=true;return;}
 cv.hidden=false;label.hidden=false;
 label.textContent='Waveform: '+t.name+' — pink parts will be cut. Tap to seek.';
 const c=cv.getContext('2d'),W=cv.width,Hh=cv.height;
 c.clearRect(0,0,W,Hh);
 const s=t.decoded.samples,sr=t.decoded.sampleRate;
 const a0=Math.floor(t.rangeStart*sr),a1=Math.min(s.length,Math.ceil(t.rangeEnd*sr));
 const cols=220,bw=W/cols;
 c.fillStyle='rgba(255,77,141,.30)';
 t.det.silences.forEach(si=>{
  const x=(si.start-t.rangeStart)/(t.rangeEnd-t.rangeStart)*W;
  const w=(si.end-si.start)/(t.rangeEnd-t.rangeStart)*W;
  c.fillRect(x,0,Math.max(2,w),Hh);});
 for(let i=0;i<cols;i++){
  const from=a0+Math.floor((a1-a0)*i/cols),to=a0+Math.floor((a1-a0)*(i+1)/cols);
  let mx=0;const step=Math.max(1,Math.floor((to-from)/60));
  for(let j=from;j<to;j+=step)mx=Math.max(mx,Math.abs(s[j]||0));
  const inSilence=t.det.silences.some(si=>{
   const mid=t.rangeStart+(t.rangeEnd-t.rangeStart)*(i+.5)/cols;
   return mid>=si.start&&mid<=si.end;});
  c.fillStyle=inSilence?'#ff8db8':'#b79cff';
  const h=Math.max(3,mx*(Hh-14));
  c.fillRect(i*bw+0.5,(Hh-h)/2,Math.max(1,bw-1),h);}
 const srcNow=t.kind==='clip'?H.sourceTime(t.item,playhead-t.tlStart)
  :t.rangeStart+(playhead-t.tlStart)*t.speed;
 if(srcNow>=t.rangeStart&&srcNow<=t.rangeEnd){
  const x=(srcNow-t.rangeStart)/(t.rangeEnd-t.rangeStart)*W;
  c.fillStyle='#fff';c.fillRect(x-1,0,2,Hh);}}
function renderSilencePanel(){
 const card=$('#silenceCard');if(!card||!project)return;
 $('#silScopeSel').classList.toggle('on',sil.scope==='selected');
 $('#silScopeAll').classList.toggle('on',sil.scope==='all');
 $('#silPresets').innerHTML=H.SILENCE_PRESETS.map(p=>
  '<button data-preset="'+p.id+'" class="'+(sil.preset===p.id?'on':'')+'" title="'+p.name+' sensitivity">'+p.name+'</button>').join('');
 $$('#silPresets [data-preset]').forEach(b=>b.onclick=()=>{
  const p=H.SILENCE_PRESETS.find(x=>x.id===b.dataset.preset);if(!p)return;
  sil.preset=p.id;sil.thr=p.thresholdDb;sil.min=p.minSilence;sil.pad=p.keepGap;
  $('#silThr').value=sil.thr;$('#silMin').value=sil.min;$('#silPad').value=sil.pad;
  computeSilence();renderSilencePanel();});
 $('#silThrVal').textContent=sil.thr+' dB';
 $('#silMinVal').textContent=sil.min.toFixed(1)+'s';
 $('#silPadVal').textContent=sil.pad.toFixed(2)+'s';
 const found=silenceTargets(),stale=sil.analysis&&sil.analysis.key!==silKey();
 const a=stale?null:sil.analysis;
 const targetEl=$('#silTarget');
 if(!found.targets.length){
  targetEl.innerHTML=I('info',14)+'<span>'+(sil.scope==='all'
   ?'No video clips with audio yet. Add a talking video, then analyse.'
   :'This selection has no voice track to analyse. Select a video clip'+(project.audios.length?', or tap an audio clip on the timeline':'')+'.')+'</span>';
 }else if(sil.scope==='all'){
  targetEl.innerHTML=I('film',14)+'<span>'+found.targets.length+' video clip'+(found.targets.length>1?'s':'')+' will be analysed'+
   (found.skipped.length?' ('+found.skipped.length+' photo/sample/freeze/boomerang skipped)':'')+'.</span>';
 }else{
  const t=found.targets[0];
  targetEl.innerHTML=I(t.kind==='audio'?'music':'film',14)+'<span>Selected '+(t.kind==='audio'?'audio':'clip')+': <b></b> · '+
   H.fmtTime(t.kind==='clip'?H.clipDur(t.item):(t.rangeEnd-t.rangeStart)/t.speed)+'</span>';
  targetEl.querySelector('b').textContent=t.name;
 }
 const analyseBtn=$('#silAnalyse'),applyBtn=$('#silApply');
 analyseBtn.disabled=sil.busy||!found.targets.length;
 analyseBtn.innerHTML=I('waveform',18)+(sil.busy?' Analysing…':(a?' Analyse again':' Analyse audio'));
 if(a&&a.totalCuts>0){
  const pct=a.analysedDur?Math.round(a.totalRemoved/a.analysedDur*100):0;
  $('#silStats').innerHTML='<div class="silStatGrid">'+
   '<div class="silStat"><b>'+a.totalCuts+'</b><span>Silences</span></div>'+
   '<div class="silStat hot"><b>'+a.totalRemoved.toFixed(1)+'s</b><span>Time saved</span></div>'+
   '<div class="silStat"><b>'+pct+'%</b><span>Shorter</span></div></div>';
  const shown=a.cuts.slice(0,50);
  $('#silCuts').innerHTML=shown.map((cut,i)=>
   '<button class="cutRow" data-seek="'+cut.tlStart+'" title="Jump to this cut">'+I('scissors',15)+
   '<span class="when">'+H.fmtTime(cut.tlStart)+' – '+H.fmtTime(cut.tlEnd)+'</span>'+
   '<span class="len">−'+(cut.tlEnd-cut.tlStart).toFixed(1)+'s</span></button>').join('')+
   (a.cuts.length>shown.length?'<p class="note">…and '+(a.cuts.length-shown.length)+' more cuts.</p>':'');
  $$('#silCuts [data-seek]').forEach(b=>b.onclick=()=>{
   pause();playhead=H.clamp(parseFloat(b.dataset.seek),0,total());
   render(playhead);syncMedia(playhead,false);renderSilencePanel();});
  applyBtn.hidden=false;applyBtn.disabled=false;
  applyBtn.innerHTML=I('scissors',18)+' Remove '+a.totalCuts+' silence'+(a.totalCuts>1?'s':'')+' · save '+a.totalRemoved.toFixed(1)+'s';
  drawSilWave(a.targets.find(t=>t.det.silences.length)||a.targets[0]);
 }else{
  $('#silStats').innerHTML=a?'<p class="note">'+I('checkCircle',14)+'<span>No pauses longer than '+sil.min.toFixed(1)+
   's under '+sil.thr+' dB. Try the Tight preset or lower the shortest pause.</span></p>'
   :(stale?'<p class="note">'+I('info',14)+'<span>Selection changed — analyse again to preview cuts.</span></p>':'');
  $('#silCuts').innerHTML='';
  applyBtn.hidden=true;
  drawSilWave(a?a.targets[0]:null);
 }
 $('#silRippleRow').style.display=(found.targets.length&&found.targets[0].kind==='audio')?'none':'flex';}
async function applySilence(){
 const a=sil.analysis;
 if(!a||!a.totalCuts||a.key!==silKey())return;
 const saved=a.totalRemoved,count=a.totalCuts;
 if(a.targets.length===1&&a.targets[0].kind==='audio'){
  const t=a.targets[0],au=t.item,idx=project.audios.indexOf(au);
  if(idx<0||!t.det.keeps.length)return toast('That would remove the whole audio','alert');
  snapshot();
  let acc=au.start;
  const pieces=t.det.keeps.map((k,i)=>{
   const piece=Object.assign({},au,{id:i?H.uid():au.id,offset:k.start,dur:k.end-k.start,start:acc,
    fadeIn:i?0:au.fadeIn,fadeOut:i===t.det.keeps.length-1?au.fadeOut:0});
   acc+=piece.dur;return piece;});
  for(const p of pieces)if(p.id!==au.id){
   if(mediaEls[au.id])mediaEls[p.id]=mediaEls[au.id];
   const b=await blobGet(au.id);if(b)await blobSet(p.id,b);}
  project.audios.splice(idx,1,...pieces);
  sel={kind:'audio',id:pieces[0].id};
 }else{
  const keepsById={};
  a.targets.forEach(t=>keepsById[t.id]=t.det.keeps);
  const res=H.applySilenceToClips(project.clips,keepsById,H.uid);
  if(!res.clips.length)return toast('That would remove every clip — loosen the settings','alert');
  snapshot();
  for(const p of res.pieces)if(p.id!==p.fromId){
   if(mediaEls[p.fromId])mediaEls[p.id]=mediaEls[p.fromId];
   const b=await blobGet(p.fromId);if(b)await blobSet(p.id,b);}
  project.clips=res.clips;
  if(sil.ripple){
   project.texts=project.texts.map(tx=>{
    const r=H.remapRange(res.segments,tx.start,tx.dur);
    return r?Object.assign({},tx,{start:r.start,dur:Math.max(.2,r.dur),
     kf:tx.kf?H.kfRemap(tx.kf,r.trimHead,Math.max(.2,r.dur),H.kfBase(tx)):null}):null;}).filter(Boolean);
   project.audios=project.audios.map(au=>{
    const r=H.remapRange(res.segments,au.start,au.dur);
    return r?Object.assign({},au,{start:r.start,dur:r.dur,offset:(au.offset||0)+r.trimHead}):null;}).filter(Boolean);
   project.overlays=overlays().map(ov=>{
    const r=H.remapRange(res.segments,ov.start,ov.dur);
    return r?Object.assign({},ov,{start:r.start,dur:Math.max(.2,r.dur),
     trimStart:(ov.trimStart||0)+r.trimHead*(ov.speed||1),
     kf:ov.kf?H.kfRemap(ov.kf,r.trimHead,Math.max(.2,r.dur),H.kfBase(ov)):null}):null;}).filter(Boolean);
  }
  playhead=H.clamp(H.mapTimelineTime(res.segments,playhead),0,total());
  sel={kind:'clip',id:project.clips[0]&&project.clips[0].id};
 }
 sil.analysis=null;pause();refresh();save();
 toast('Removed '+count+' silence'+(count>1?'s':'')+' — saved '+saved.toFixed(1)+'s. Undo restores.','scissors');}
$('#silScopeSel').onclick=()=>{sil.scope='selected';sil.analysis=null;renderSilencePanel();};
$('#silScopeAll').onclick=()=>{sil.scope='all';sil.analysis=null;renderSilencePanel();};
[['#silThr','thr'],['#silMin','min'],['#silPad','pad']].forEach(([id,key])=>{
 $(id).addEventListener('input',e=>{sil[key]=parseFloat(e.target.value);sil.preset=null;
  computeSilence();renderSilencePanel();});});
$('#silRipple').onchange=e=>{sil.ripple=e.target.checked;};
$('#silAnalyse').onclick=analyseSilence;
$('#silApply').onclick=applySilence;
$('#silWave').addEventListener('pointerdown',e=>{
 const a=sil.analysis;if(!a)return;
 const t=a.targets.find(x=>x.det.silences.length)||a.targets[0];if(!t)return;
 const rect=e.currentTarget.getBoundingClientRect();
 const frac=H.clamp((e.clientX-rect.left)/rect.width,0,1);
 const src=t.rangeStart+frac*(t.rangeEnd-t.rangeStart);
 pause();playhead=H.clamp(t.kind==='clip'
  ?t.tlStart+H.localForSource(t.item,src)
  :t.tlStart+(src-t.rangeStart)/t.speed,0,total());
 render(playhead);syncMedia(playhead,false);renderSilencePanel();});

/* ---------- Day 2: beat markers + snap + auto-cut ---------- */
const beatUI={busy:false,scope:'all',minPiece:.5,keepTr:false,taps:[],decoded:null,decodedId:null};
function beatAudio(){
 if(project.beats){const a=project.audios.find(x=>x.id===project.beats.audioId);if(a)return a;}
 if(sel.kind==='audio'){const a=project.audios.find(x=>x.id===sel.id);if(a)return a;}
 return project.audios[0]||null;}
/* Timeline beat times: stored source beats follow their audio clip. */
function activeBeatTimes(){
 const b=project&&project.beats;if(!b||!b.beats||!b.beats.length)return[];
 const a=project.audios.find(x=>x.id===b.audioId);if(!a)return[];
 const off=a.offset||0;
 return H.selectBeatTimes(b.beats,b.division||1,(b.nudgeMs||0)/1000)
  .map(m=>({t:a.start+(m.t-off),down:m.down,index:m.index}))
  .filter(m=>m.t>=a.start-0.001&&m.t<=a.start+a.dur+0.001&&m.t>=0);}
function beatTimeList(){return activeBeatTimes().map(m=>m.t);}
function beatSnapOn(){return !!(project&&project.beats&&project.beats.snap!==false&&activeBeatTimes().length);}
async function analyseBeats(){
 const a=beatAudio();
 if(!a){toast('Add music first — Audio tab, or the generated beat loop','info');return;}
 beatUI.busy=true;renderBeatPanel();
 try{
  const dec=await decodeMono(a.id);
  beatUI.decoded=dec;beatUI.decodedId=a.id;
  const off=a.offset||0;
  const det=H.detectBeats(dec.samples,dec.sampleRate,{start:off,end:off+a.dur});
  if(!det.beats.length||det.bpm<40){
   toast('No steady beat found in that track — try tap tempo after adding markers manually','alert');
   beatUI.busy=false;renderBeatPanel();return;}
  snapshot();
  project.beats={audioId:a.id,beats:det.beats,bpm:det.bpm,confidence:det.confidence,
   detectedBeats:det.beats,detectedBpm:det.bpm,division:1,nudgeMs:0,show:true,snap:true,manual:false};
  beatUI.taps=[];
  toast('Beat found: '+Math.round(det.bpm)+' BPM, '+det.beats.length+' markers on the timeline','metronome');
  refresh();save();
 }catch(e){toast('Could not read audio from that track','alert');}
 beatUI.busy=false;renderBeatPanel();}
function setBeatBpm(bpm,manual){
 const b=project.beats,a=beatAudio();if(!b||!a)return;
 bpm=H.clamp(bpm,40,220);
 const off=a.offset||0,anchor=b.beats.length?b.beats[0]:off;
 b.beats=H.gridBeats(anchor,60/bpm,off,off+a.dur);
 b.bpm=bpm;b.manual=!!manual;
 renderTimeline();renderBeatPanel();save();}
function drawBeatWave(){
 const cv=$('#beatWave'),label=$('#beatWaveLabel'),b=project.beats,a=beatAudio();
 if(!b||!a||!beatUI.decoded||beatUI.decodedId!==a.id){cv.hidden=true;label.hidden=true;return;}
 cv.hidden=false;label.hidden=false;
 label.textContent='Waveform: '+a.name+' — amber ticks are beats, tall ticks are bar starts. Tap to seek.';
 const c=cv.getContext('2d'),W=cv.width,Hh=cv.height;
 c.clearRect(0,0,W,Hh);
 const s=beatUI.decoded.samples,sr=beatUI.decoded.sampleRate;
 const off=a.offset||0,a0=Math.floor(off*sr),a1=Math.min(s.length,Math.ceil((off+a.dur)*sr));
 const cols=220,bw=W/cols;
 for(let i=0;i<cols;i++){
  const from=a0+Math.floor((a1-a0)*i/cols),to=a0+Math.floor((a1-a0)*(i+1)/cols);
  let mx=0;const step=Math.max(1,Math.floor((to-from)/60));
  for(let j=from;j<to;j+=step)mx=Math.max(mx,Math.abs(s[j]||0));
  c.fillStyle='#8fd8b2';const h=Math.max(3,mx*(Hh-14));
  c.fillRect(i*bw+0.5,(Hh-h)/2,Math.max(1,bw-1),h);}
 H.selectBeatTimes(b.beats,b.division||1,(b.nudgeMs||0)/1000).forEach(m=>{
  const x=(m.t-off)/a.dur*W;if(x<0||x>W)return;
  c.fillStyle=m.down?'#fbbf24':'rgba(251,191,36,.55)';
  c.fillRect(x-(m.down?1.5:0.75),0,m.down?3:1.5,m.down?Hh:Hh*0.55);});
 const srcNow=off+(playhead-a.start);
 if(srcNow>=off&&srcNow<=off+a.dur){
  c.fillStyle='#fff';c.fillRect((srcNow-off)/a.dur*W-1,0,2,Hh);}}
function renderBeatPanel(){
 const card=$('#beatCard');if(!card||!project)return;
 const a=beatAudio(),b=project.beats;
 const hasBeats=!!(b&&b.beats&&b.beats.length&&project.audios.some(x=>x.id===b.audioId));
 const targetEl=$('#beatTarget');
 if(!a)targetEl.innerHTML=I('info',14)+'<span>No music yet. Add a track in the Audio tab — or tap “Add generated beat loop” there — then find its beat.</span>';
 else{
  targetEl.innerHTML=I('music',14)+'<span>Music: <b></b> · '+H.fmtTime(a.dur)+
   (sel.kind==='audio'&&sel.id===a.id?' (selected)':'')+'</span>';
  targetEl.querySelector('b').textContent=a.name;}
 const analyseBtn=$('#beatAnalyse');
 analyseBtn.disabled=beatUI.busy||!a;
 analyseBtn.innerHTML=I('metronome',18)+(beatUI.busy?' Listening…':(hasBeats?' Find beat again':' Find the beat'));
 $('#beatControls').hidden=!hasBeats;
 if(!hasBeats){$('#beatStats').innerHTML='';drawBeatWave();return;}
 const marks=activeBeatTimes();
 const conf=b.manual?'Manual tempo':(b.confidence>=0.55?'Strong beat':b.confidence>=0.3?'Likely beat':'Weak beat — check it');
 $('#beatStats').innerHTML='<div class="silStatGrid">'+
  '<div class="silStat hot"><b>'+Math.round(b.bpm)+'</b><span>BPM</span></div>'+
  '<div class="silStat"><b>'+marks.length+'</b><span>Markers</span></div>'+
  '<div class="silStat"><b style="font-size:13px;padding-top:4px">'+conf+'</b><span>Confidence</span></div></div>';
 $$('#beatDivision [data-div]').forEach(btn=>{
  btn.classList.toggle('on',+(btn.dataset.div)===(b.division||1));
  btn.onclick=()=>{b.division=+btn.dataset.div;renderTimeline();renderBeatPanel();save();};});
 const bpmSlider=$('#beatBpm');
 if(document.activeElement!==bpmSlider)bpmSlider.value=Math.round(H.clamp(b.bpm,60,180));
 $('#beatBpmVal').textContent=Math.round(b.bpm)+' BPM'+(b.manual?' (manual)':'');
 const nudge=$('#beatNudge');
 if(document.activeElement!==nudge)nudge.value=b.nudgeMs||0;
 $('#beatNudgeVal').textContent=((b.nudgeMs||0)>0?'+':'')+(b.nudgeMs||0)+' ms';
 $('#beatShow').checked=b.show!==false;
 $('#beatSnap').checked=b.snap!==false;
 $('#beatScopeAll').classList.toggle('on',beatUI.scope==='all');
 $('#beatScopeSel').classList.toggle('on',beatUI.scope==='selected');
 $$('#beatMinPiece [data-min]').forEach(btn=>{
  btn.classList.toggle('on',parseFloat(btn.dataset.min)===beatUI.minPiece);
  btn.onclick=()=>{beatUI.minPiece=parseFloat(btn.dataset.min);renderBeatPanel();};});
 $('#beatKeepTr').checked=beatUI.keepTr;
 const dry=H.splitClipsAtTimes(project.clips,beatTimeList(),H.uid,
  {minPiece:beatUI.minPiece,onlyId:beatUI.scope==='selected'?(selClip()||{}).id:null,
   keepTransition:beatUI.keepTr});
 const cutBtn=$('#beatAutoCut');
 cutBtn.disabled=!dry.cuts;
 cutBtn.innerHTML=I('scissors',18)+(dry.cuts
  ?' Auto-cut: '+dry.cuts+' cut'+(dry.cuts>1?'s':'')+' on the beat'
  :' No beats fall inside '+(beatUI.scope==='selected'?'the selected clip':'your clips'));
 drawBeatWave();}
async function applyAutoCut(){
 const times=beatTimeList();if(!times.length)return;
 const res=H.splitClipsAtTimes(project.clips,times,H.uid,
  {minPiece:beatUI.minPiece,onlyId:beatUI.scope==='selected'?(selClip()||{}).id:null,
   keepTransition:beatUI.keepTr});
 if(!res.cuts){toast(res.skipped?'Boomerang clips cannot be auto-cut — turn boomerang off first'
   :'No beats fall inside the clips at this spacing','info');return;}
 snapshot();
 for(const p of res.pieces)if(p.id!==p.fromId){
  if(mediaEls[p.fromId])mediaEls[p.id]=mediaEls[p.fromId];
  const blob=await blobGet(p.fromId);if(blob)await blobSet(p.id,blob);}
 project.clips=res.clips;
 sel={kind:'clip',id:project.clips[0]&&project.clips[0].id};
 refresh();save();
 toast('Auto-cut done: '+res.cuts+' cut'+(res.cuts>1?'s':'')+' on the beat'+
  (res.skipped?' ('+res.skipped+' boomerang clip skipped)':'')+'. Undo restores.','scissors');}
$('#beatAnalyse').onclick=analyseBeats;
$('#beatBpm').addEventListener('input',e=>setBeatBpm(parseFloat(e.target.value),true));
$('#beatNudge').addEventListener('input',e=>{
 if(!project.beats)return;project.beats.nudgeMs=parseFloat(e.target.value);
 renderTimeline();renderBeatPanel();save();});
$('#beatTap').onclick=()=>{
 const now=performance.now();
 if(beatUI.taps.length&&now-beatUI.taps[beatUI.taps.length-1]>2200)beatUI.taps=[];
 beatUI.taps.push(now);if(beatUI.taps.length>9)beatUI.taps.shift();
 const bpm=H.tapTempoBpm(beatUI.taps);
 if(bpm){setBeatBpm(bpm,true);
  $('#beatTap').innerHTML=I('timer',16)+' Tap tempo · '+Math.round(bpm)+' BPM ('+beatUI.taps.length+' taps)';}
 else $('#beatTap').innerHTML=I('timer',16)+' Keep tapping… ('+beatUI.taps.length+')';};
$('#beatReset').onclick=()=>{
 const b=project.beats;if(!b||!b.detectedBeats)return;
 b.beats=b.detectedBeats;b.bpm=b.detectedBpm;b.manual=false;b.nudgeMs=0;beatUI.taps=[];
 $('#beatTap').innerHTML=I('timer',16)+' Tap tempo';
 renderTimeline();renderBeatPanel();save();toast('Back to the detected beat','metronome');};
$('#beatShow').onchange=e=>{if(project.beats){project.beats.show=e.target.checked;renderTimeline();save();}};
$('#beatSnap').onchange=e=>{if(project.beats){project.beats.snap=e.target.checked;save();
 toast(e.target.checked?'Snap to beats on':'Snap to beats off','magnet');}};
$('#beatScopeAll').onclick=()=>{beatUI.scope='all';renderBeatPanel();};
$('#beatScopeSel').onclick=()=>{beatUI.scope='selected';renderBeatPanel();};
$('#beatKeepTr').onchange=e=>{beatUI.keepTr=e.target.checked;renderBeatPanel();};
$('#beatAutoCut').onclick=applyAutoCut;
$('#beatClear').onclick=()=>{if(!project.beats)return;snapshot();delete project.beats;
 beatUI.taps=[];refresh();save();toast('Beat markers removed','trash');};
$('#beatWave').addEventListener('pointerdown',e=>{
 const a=beatAudio();if(!a)return;
 const rect=e.currentTarget.getBoundingClientRect();
 const frac=H.clamp((e.clientX-rect.left)/rect.width,0,1);
 pause();playhead=H.clamp(a.start+frac*a.dur,0,total());
 render(playhead);syncMedia(playhead,false);renderBeatPanel();});

/* ---------- Day 5: auto-captions ---------- */
const capUI={scope:'all',model:'tiny',busy:false,worker:null,cached:{},status:''};
function defaultCaptions(){return{cues:[],style:'bold-caption',position:'bottom',
 size:44,karaoke:true,background:true,show:true,maxWords:6,wordTimed:false,source:''};}
function captions(){if(!project.captions)project.captions=defaultCaptions();return project.captions;}
function captionTargets(){
 const targets=[];
 const mkClip=c=>({kind:'clip',item:c,id:c.id,name:c.name,rangeStart:c.trimStart,
  rangeEnd:c.trimEnd,tlStart:clipStartTime(c.id),speed:c.speed||1,
  dur:H.clipDur(c)});
 /* Reversed/boomerang speech is backwards and a freeze has no
    speech to hear, so those clips are left out of transcription.
    Ramp clips transcribe through the time map. */
 const usable=c=>c.type==='video'&&!c.reverse&&!c.boomerang&&!c.freeze;
 if(capUI.scope==='all')project.clips.forEach(c=>{if(usable(c))targets.push(mkClip(c));});
 else if(capUI.scope==='audio'){const a=(sel.kind==='audio'&&project.audios.find(x=>x.id===sel.id))||project.audios[0];
  if(a)targets.push({kind:'audio',item:a,id:a.id,name:a.name,rangeStart:a.offset||0,
   rangeEnd:(a.offset||0)+a.dur,tlStart:a.start,speed:1});}
 else{const c=selClip()||project.clips.find(x=>x.type==='video');
  if(c&&usable(c))targets.push(mkClip(c));}
 return targets;}
function captionSkipped(){
 return project.clips.filter(c=>c.type==='video'&&
  (c.reverse||c.boomerang||c.freeze)).length;}
/* Assemble one 16kHz mono timeline buffer from the targets so
   transcript times land directly on the timeline (speed-aware). */
async function buildCaptionAudio(targets){
 const sr=16000;
 let end=0;targets.forEach(t=>{end=Math.max(end,t.tlStart+
  (t.kind==='clip'?t.dur:(t.rangeEnd-t.rangeStart)/t.speed));});
 if(end>900)throw new Error('That is over 15 minutes of audio — caption it in shorter pieces so the phone does not choke.');
 const buf=new Float32Array(Math.ceil(end*sr));
 for(const t of targets){
  const dec=await decodeMono(t.id);
  const off=Math.floor(t.tlStart*sr);
  if(t.kind==='clip'){
   /* Sample through the time map so ramped speech lands at the
      right timeline moment (linear interpolation, mono). */
   const n=Math.floor(t.dur*sr),ds=dec.samples,dsr=dec.sampleRate;
   for(let i=0;i<n&&off+i<buf.length;i++){
    const pos=H.sourceTime(t.item,i/sr)*dsr;
    const i0=Math.floor(pos),f=pos-i0;
    const v0=ds[i0]||0,v1=ds[i0+1]||0;
    buf[off+i]+=v0+(v1-v0)*f;}
  }else{
   const a=Math.floor(t.rangeStart*dec.sampleRate),b=Math.min(dec.samples.length,Math.ceil(t.rangeEnd*dec.sampleRate));
   const slice=dec.samples.subarray(Math.max(0,a),Math.max(a,b));
   const rs=H.resampleLinear(slice,dec.sampleRate/t.speed,sr);
   for(let i=0;i<rs.length&&off+i<buf.length;i++)buf[off+i]+=rs[i];
  }
 }
 /* gentle peak normalise: quiet phone recordings transcribe better */
 let peak=0;for(let i=0;i<buf.length;i++)peak=Math.max(peak,Math.abs(buf[i]));
 if(peak>0.01&&peak<0.9){const g=Math.min(4,0.9/peak);
  for(let i=0;i<buf.length;i++)buf[i]*=g;}
 return{audio:buf,duration:end};}
async function checkModelCached(model){
 if(capUI.cached[model.id]!=null)return capUI.cached[model.id];
 let found=false;
 try{const cache=await caches.open('transformers-cache');
  const keys=await cache.keys();
  found=keys.some(r=>r.url.includes(model.modelId));}catch(e){}
 capUI.cached[model.id]=found;return found;}
function applyTranscript(result,duration,sourceLabel){
 const norm=H.normalizeTranscript(result,{duration:duration});
 if(!norm.words.length)return 0;
 const cap=captions();
 snapshot();
 cap.cues=H.groupCaptionWords(norm.words,{maxWords:cap.maxWords||6})
  .map(c=>Object.assign({id:H.uid()},c));
 cap.wordTimed=!!norm.wordTimed;cap.show=true;cap.source=sourceLabel||'';
 playhead=cap.cues.length?cap.cues[0].start:playhead;
 refresh();save();
 return cap.cues.length;}
function transcribeInWorker(audio,model){
 return new Promise((resolve,reject)=>{
  if(!capUI.worker){
   try{capUI.worker=new Worker('captions-worker.js',{type:'module'});}
   catch(e){reject(new Error('This browser could not start the caption worker.'));return;}}
  const worker=capUI.worker;
  const onMsg=e=>{
   const m=e.data||{};
   if(m.type==='progress'){
    const pct=m.total?Math.round(m.loaded/m.total*100):0;
    $('#capBar').value=pct;
    setCapStatus('Downloading '+model.name+' model… '+pct+'% ('+
     H.formatBytes(m.loaded)+' of '+H.formatBytes(m.total)+'). One time only.');
   }else if(m.type==='status'){setCapStatus(m.text||'Working…');}
   else if(m.type==='result'){cleanup();resolve(m);}
   else if(m.type==='error'){cleanup();reject(new Error(m.message||'Transcription failed'));}
  };
  const onErr=err=>{cleanup();capUI.worker=null;
   reject(new Error('Caption worker stopped: '+((err&&err.message)||'unknown error')));};
  const cleanup=()=>{worker.removeEventListener('message',onMsg);
   worker.removeEventListener('error',onErr);};
  worker.addEventListener('message',onMsg);
  worker.addEventListener('error',onErr);
  const copy=Float32Array.from(audio);
  worker.postMessage({type:'transcribe',modelId:model.modelId,audio:copy.buffer},[copy.buffer]);
 });}
function setCapStatus(text){capUI.status=text;
 const el=$('#capStatus');if(el)el.textContent=text;
 const wrap=$('#capProgress');if(wrap)wrap.hidden=!capUI.busy;}
async function generateCaptions(){
 const targets=captionTargets();
 if(!targets.length){toast(capUI.scope==='audio'?'Add an audio track first':'Select a video clip with speech first','info');return;}
 const model=H.captionModel(capUI.model);
 capUI.busy=true;renderCaptionPanel();
 try{
  setCapStatus('Preparing audio…');$('#capBar').value=0;
  const built=await buildCaptionAudio(targets);
  const cached=await checkModelCached(model);
  setCapStatus(cached?'Model ready on this device. Listening…':
   'First run downloads the '+model.name+' model (~'+model.sizeMB+' MB). Stay on Wi-Fi if data is tight.');
  const result=await transcribeInWorker(built.audio,model);
  capUI.cached[model.id]=true;
  const n=applyTranscript(result,built.duration,model.name+' model');
  if(n)toast(n+' caption'+(n>1?'s':'')+' added — tap any line to fix a word','captions');
  else toast('No speech heard in that audio. Try the Base model, or check the clip volume.','alert');
 }catch(e){
  toast('Captions failed: '+(e.message||e)+' You can still import an SRT/VTT file.','alert');
 }
 capUI.busy=false;renderCaptionPanel();}
function downloadTextFile(name,text,type){
 const blob=new Blob([text],{type:type||'text/plain'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download=name;
 document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),4000);
 return{name:name,size:blob.size};}
function importSubtitleText(text){
 const cues=H.parseSubtitles(text);
 if(!cues.length)return 0;
 const cap=captions();snapshot();
 cap.cues=cues.map(c=>Object.assign({id:H.uid()},c));
 cap.wordTimed=false;cap.show=true;cap.source='Imported subtitles';
 playhead=cues[0].start;refresh();save();
 return cues.length;}
function drawCaptions(t,w,h){
 const cap=project.captions;
 if(!cap||cap.show===false||!cap.cues||!cap.cues.length)return;
 const hit=H.captionAt(cap.cues,t);if(!hit)return;
 const cue=hit.cue,st=H.textStyle(cap.style)||H.textStyle('bold-caption');
 const size=(cap.size||44)*(w/405)*((st&&st.sizeBoost)||1);
 const pos=H.captionPosition(cap.position);
 ctx.save();
 ctx.textAlign='left';ctx.textBaseline='middle';
 const fontId=(st&&st.font)||'montserrat';
 ctx.font=((st&&st.italic)?'italic ':'')+((st&&st.weight)||800)+' '+size+'px '+H.fontStack(fontId);
 try{ctx.letterSpacing=((st&&st.spacing)||0)*size+'px';}catch(e){}
 const words=(cue.words&&cue.words.length?cue.words:
  cue.text.split(/\s+/).filter(Boolean).map(x=>({w:x,start:cue.start,end:cue.end})))
  .map(x=>({w:st&&st.uppercase?x.w.toUpperCase():x.w,start:x.start,end:x.end}));
 const spaceW=ctx.measureText(' ').width;
 /* wrap into lines that fit 88% of frame width */
 const maxW=w*0.88,lines=[];let line=[],lineW=0;
 words.forEach(word=>{
  const ww=ctx.measureText(word.w).width;
  if(line.length&&(lineW+spaceW+ww)>maxW){lines.push({words:line,width:lineW});line=[];lineW=0;}
  lineW+= (line.length?spaceW:0)+ww;
  line.push(Object.assign({},word,{ww:ww}));
 });
 if(line.length)lines.push({words:line,width:lineW});
 const lineH=size*1.28,totalH=lineH*lines.length;
 let y=pos.y*h-totalH/2+lineH/2;
 y=H.clamp(y,lineH/2+6,h-lineH/2-6);
 const sh=st?st.shadow:{color:'rgba(0,0,0,.5)',blur:.14,dx:0,dy:.04};
 lines.forEach(L=>{
  let x=(w-L.width)/2;
  if(cap.background!==false){
   ctx.save();ctx.shadowBlur=0;
   ctx.fillStyle=(st&&st.bg&&st.bgColor)||'rgba(8,8,16,.58)';
   const padX=size*.36,padY=size*.16;
   roundRect(x-padX,y-lineH/2+padY*.4,L.width+padX*2,lineH-padY*.8,size*.32);
   ctx.fill();ctx.restore();}
  L.words.forEach(word=>{
   const active=cap.karaoke&&t>=word.start&&t<=word.end;
   const spoken=cap.karaoke&&t>word.end;
   let fill=(st&&st.fill&&st.fill!=='transparent')?st.fill:'#ffffff';
   if(active)fill='#ffe14d';
   else if(cap.karaoke&&!spoken)fill='rgba(255,255,255,.82)';
   if(sh){ctx.shadowColor=sh.color;ctx.shadowBlur=sh.blur*size;
    ctx.shadowOffsetX=sh.dx*size;ctx.shadowOffsetY=sh.dy*size;}
   const strokeW=st?st.strokeW:.1,strokeC=st?st.stroke:'rgba(0,0,0,.7)';
   if(strokeC&&strokeW>0){ctx.lineWidth=Math.max(1.5,size*strokeW);
    ctx.strokeStyle=strokeC;ctx.lineJoin='round';ctx.strokeText(word.w,x,y);}
   ctx.fillStyle=fill;ctx.fillText(word.w,x,y);
   x+=word.ww+spaceW;
  });
  y+=lineH;
 });
 try{ctx.letterSpacing='0px';}catch(e){}
 ctx.restore();}
function renderCaptionPanel(){
 const card=$('#captionCard');if(!card||!project)return;
 const cap=captions();
 $('#capScopeAll').classList.toggle('on',capUI.scope==='all');
 $('#capScopeSel').classList.toggle('on',capUI.scope==='selected');
 $('#capScopeAudio').classList.toggle('on',capUI.scope==='audio');
 const targets=captionTargets();
 const targetEl=$('#capTarget');
 if(!targets.length){
  targetEl.innerHTML=I('info',14)+'<span>'+(capUI.scope==='audio'
   ?'No audio track yet. Add voice audio, or transcribe the video clips instead.'
   :'No video clip with speech selected. Add a talking video first.')+'</span>';
 }else{
  const dur=targets.reduce((a,t)=>a+(t.kind==='clip'?t.dur:(t.rangeEnd-t.rangeStart)/t.speed),0);
  const skipped=capUI.scope==='audio'?0:captionSkipped();
  targetEl.innerHTML=I('captions',14)+'<span>'+targets.length+' source'+(targets.length>1?'s':'')+
   ' · '+H.fmtTime(dur)+' of audio will be transcribed on this device.'+
   (skipped?' '+skipped+' reverse/boomerang/freeze clip'+(skipped>1?'s are':' is')+
    ' skipped — backwards speech cannot be transcribed.':'')+'</span>';
 }
 const model=H.captionModel(capUI.model);
 $('#capModels').innerHTML=H.CAPTION_MODELS.map(m=>
  '<button data-model="'+m.id+'" class="'+(capUI.model===m.id?'on':'')+'" title="'+m.note+'">'+
  m.name+' · ~'+m.sizeMB+' MB</button>').join('');
 $$('#capModels [data-model]').forEach(b=>b.onclick=()=>{
  capUI.model=b.dataset.model;renderCaptionPanel();});
 const cached=capUI.cached[model.id];
 $('#capModelNote').innerHTML=I(cached?'checkCircle':'download',14)+'<span>'+
  model.note+' '+(cached?'Already downloaded on this device — no data needed.'
   :'First use downloads ~'+model.sizeMB+' MB once, then it is cached for offline use.')+'</span>';
 if(cached==null)checkModelCached(model).then(()=>{if(!capUI.busy)renderCaptionPanel();});
 const gen=$('#capGenerate');
 gen.disabled=capUI.busy||!targets.length;
 gen.innerHTML=I('captions',18)+(capUI.busy?' Working…':
  (cap.cues.length?' Generate again':' Generate captions'));
 $('#capProgress').hidden=!capUI.busy;
 if(capUI.busy&&capUI.status)$('#capStatus').textContent=capUI.status;
 const ed=$('#capEditor');
 if(!cap.cues.length){ed.innerHTML='';return;}
 const hit=H.captionAt(cap.cues,playhead);
 ed.innerHTML=
  '<div class="silStatGrid">'+
  '<div class="silStat"><b>'+cap.cues.length+'</b><span>Captions</span></div>'+
  '<div class="silStat hot"><b>'+cap.cues.reduce((a,c)=>a+c.text.split(/\s+/).length,0)+'</b><span>Words</span></div>'+
  '<div class="silStat"><b>'+(cap.wordTimed?'Word':'Approx')+'</b><span>Timing</span></div></div>'+
  (cap.source?'<p class="note">'+I('info',14)+'<span>Source: '+cap.source+
   (cap.wordTimed?'. Karaoke follows real word timings.':'. Word timings are estimated inside each line.')+'</span></p>':'')+
  '<label class="checkRow"><input type="checkbox" id="capShow" '+(cap.show!==false?'checked':'')+'><span>Show captions on video</span></label>'+
  '<div class="propHead">'+I('wand',15)+'Caption style</div>'+
  '<div id="capStyles">'+H.TEXT_STYLES.map(st=>
   '<button class="styleCard'+(cap.style===st.id?' on':'')+'" data-capstyle="'+st.id+'" title="'+st.name+'">'+
   '<span class="preview" style="'+stylePreviewCss(st)+'">Ag Style</span>'+
   '<span class="sname">'+st.name+'</span></button>').join('')+'</div>'+
  '<div class="propHead">'+I('move',15)+'Position</div>'+
  '<div class="chiprow" id="capPos">'+H.CAPTION_POSITIONS.map(p=>
   '<button data-pos="'+p.id+'" class="'+(cap.position===p.id?'on':'')+'">'+p.name+'</button>').join('')+'</div>'+
  '<div class="props">'+
  '<label><span class="sliderLabel"><span>Caption size</span><b>'+cap.size+'</b></span>'+
  '<input type="range" id="capSize" min="26" max="76" step="2" value="'+cap.size+'" aria-label="Caption size"></label>'+
  '<label><span class="sliderLabel"><span>Words per caption</span><b>'+cap.maxWords+'</b></span>'+
  '<input type="range" id="capWords" min="2" max="10" step="1" value="'+cap.maxWords+'" aria-label="Words per caption"></label></div>'+
  '<label class="checkRow"><input type="checkbox" id="capKaraoke" '+(cap.karaoke?'checked':'')+'><span>Karaoke word highlight</span></label>'+
  '<label class="checkRow"><input type="checkbox" id="capBg" '+(cap.background!==false?'checked':'')+'><span>Readable background pill</span></label>'+
  '<div class="propHead">'+I('list',15)+'Fix the words</div>'+
  '<div id="capCues">'+cap.cues.map((c,i)=>
   '<div class="cueRow'+(hit&&hit.index===i?' active':'')+'" data-cue="'+i+'">'+
   '<button class="cueTime" data-seek="'+c.start+'" title="Jump to this caption">'+H.fmtTime(c.start)+'</button>'+
   '<input data-cuetext="'+i+'" value="'+c.text.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'" aria-label="Caption '+(i+1)+' text">'+
   '<button class="cueDel" data-cuedel="'+i+'" title="Delete this caption" aria-label="Delete caption '+(i+1)+'">'+I('trash',16)+'</button></div>').join('')+'</div>'+
  '<div class="row">'+
  '<button class="ghost" id="capShiftBack" style="flex:1" title="Move all captions 0.1 seconds earlier">'+I('chevronLeft',16)+' 0.1s</button>'+
  '<button class="ghost" id="capShiftFwd" style="flex:1" title="Move all captions 0.1 seconds later">0.1s '+I('chevronRight',16)+'</button></div>'+
  '<div class="row">'+
  '<button class="ghost" id="capSrt" style="flex:1">'+I('fileText',16)+' SRT</button>'+
  '<button class="ghost" id="capVtt" style="flex:1">'+I('fileText',16)+' VTT</button>'+
  '<button class="ghost" id="capClear" style="flex:1">'+I('trash',16)+' Clear</button></div>';
 $('#capShow').onchange=e=>{cap.show=e.target.checked;render(playhead);save();};
 $$('#capStyles [data-capstyle]').forEach(b=>b.onclick=()=>{
  cap.style=b.dataset.capstyle;renderCaptionPanel();render(playhead);save();});
 $$('#capPos [data-pos]').forEach(b=>b.onclick=()=>{
  cap.position=b.dataset.pos;renderCaptionPanel();render(playhead);save();});
 $('#capSize').oninput=e=>{cap.size=+e.target.value;render(playhead);save();
  const lbl=e.target.closest('label').querySelector('b');if(lbl)lbl.textContent=cap.size;};
 $('#capWords').onchange=e=>{cap.maxWords=+e.target.value;snapshot();
  cap.cues=H.regroupCues(cap.cues,{maxWords:cap.maxWords})
   .map(c=>Object.assign({id:H.uid()},c));
  refresh();save();};
 $('#capKaraoke').onchange=e=>{cap.karaoke=e.target.checked;render(playhead);save();};
 $('#capBg').onchange=e=>{cap.background=e.target.checked;render(playhead);save();};
 $$('#capCues [data-seek]').forEach(b=>b.onclick=()=>{
  pause();playhead=H.clamp(parseFloat(b.dataset.seek)+0.01,0,total());
  render(playhead);syncMedia(playhead,false);renderCaptionPanel();});
 $$('#capCues [data-cuetext]').forEach(inp=>inp.onchange=()=>{
  const c=cap.cues[+inp.dataset.cuetext];if(!c)return;
  const text=inp.value.trim();
  if(!text)return;
  c.text=text;c.words=H.spreadWords(text,c.start,c.end);
  renderTimeline();render(playhead);save();});
 $$('#capCues [data-cuedel]').forEach(b=>b.onclick=()=>{
  snapshot();cap.cues.splice(+b.dataset.cuedel,1);refresh();save();});
 $('#capShiftBack').onclick=()=>{snapshot();cap.cues=H.shiftCues(cap.cues,-0.1);refresh();save();};
 $('#capShiftFwd').onclick=()=>{snapshot();cap.cues=H.shiftCues(cap.cues,0.1);refresh();save();};
 $('#capSrt').onclick=()=>{downloadTextFile(H.slugifyName(project.name)+'-captions.srt',
  H.cuesToSrt(cap.cues),'text/plain');toast('SRT captions downloaded','fileText');};
 $('#capVtt').onclick=()=>{downloadTextFile(H.slugifyName(project.name)+'-captions.vtt',
  H.cuesToVtt(cap.cues),'text/vtt');toast('VTT captions downloaded','fileText');};
 $('#capClear').onclick=()=>{snapshot();cap.cues=[];cap.source='';refresh();save();
  toast('Captions cleared. Undo restores them.','trash');};}
$('#capScopeAll').onclick=()=>{capUI.scope='all';renderCaptionPanel();};
$('#capScopeSel').onclick=()=>{capUI.scope='selected';renderCaptionPanel();};
$('#capScopeAudio').onclick=()=>{capUI.scope='audio';renderCaptionPanel();};
$('#capGenerate').onclick=generateCaptions;
$('#capImportBtn').onclick=()=>$('#capImport').click();
$('#capImport').addEventListener('change',async e=>{
 const f=e.target.files[0];e.target.value='';
 if(!f)return;
 const n=importSubtitleText(await f.text());
 toast(n?n+' captions imported from '+f.name:'No captions found in that file — SRT or VTT expected',
  n?'captions':'alert');});

/* ---------- Day 6: transcript editing ---------- */
const txUI={sel:new Set(),anchor:null,pending:false,
 groups:{hesitation:true,discourse:false,pidgin:false},repeats:false,
 tightness:'balanced',ripple:true,query:'',key:'',wordEls:[],activeIdx:-1};
function escHtml(s){return String(s==null?'':s)
 .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
 .replace(/"/g,'&quot;');}
function transcriptWords(){
 const cap=project&&project.captions;
 return H.flattenCueWords((cap&&cap.cues)||[]);}
function enabledFillerGroups(){
 return H.FILLER_GROUPS.filter(g=>txUI.groups[g.id]).map(g=>g.id);}
function currentFillers(words){
 return H.findFillerWords(words,enabledFillerGroups(),{repeats:txUI.repeats});}
function selectionPlan(words){
 const ranges=[...txUI.sel].sort((a,b)=>a-b)
  .filter(i=>words[i]).map(i=>({start:words[i].start,end:words[i].end}));
 const merged=H.mergeCutRanges(ranges,
  {keepPad:H.cutTightness(txUI.tightness).keepPad,min:0,
   max:H.totalDur(project.clips)});
 return H.planTranscriptCuts(project.clips,merged);}
function selectFillers(){
 const words=transcriptWords();
 txUI.sel=new Set();
 currentFillers(words).forEach(m=>{
  for(let i=m.index;i<m.index+m.count;i++)txUI.sel.add(i);});
 txUI.anchor=null;txUI.pending=false;
 renderTranscriptPanel();
 return txUI.sel.size;}
function updateTranscriptActive(t){
 if(!txUI.wordEls.length)return;
 let idx=-1;
 for(const rec of txUI.wordEls){
  if(t>=rec.start&&t<rec.end){idx=rec.index;break;}
  if(rec.start>t)break;}
 if(idx===txUI.activeIdx)return;
 txUI.activeIdx=idx;
 txUI.wordEls.forEach(rec=>rec.el.classList.toggle('active',rec.index===idx));}
function renderTranscriptPanel(){
 const body=$('#txBody');if(!body||!project)return;
 const cap=project.captions,cues=(cap&&cap.cues)||[];
 const scrollEl=$('#txWords'),scrollTop=scrollEl?scrollEl.scrollTop:0;
 if(!cues.length){
  txUI.sel.clear();txUI.anchor=null;txUI.wordEls=[];txUI.activeIdx=-1;
  body.innerHTML='<p class="note">'+I('transcript',14)+
   '<span>No transcript yet. Generate captions above (or import an SRT/VTT), '+
   'then delete words here to cut the video.</span></p>'+
   '<button class="ghost" id="txGoCap">'+I('captions',16)+' Go to auto-captions</button>';
  $('#txGoCap').onclick=()=>$('#captionCard').scrollIntoView({behavior:'smooth'});
  return;}
 const words=transcriptWords();
 const key=project.id+'|'+cues.length+'|'+words.length+'|'+
  (words.length?words[0].start.toFixed(2)+':'+words[words.length-1].end.toFixed(2):'')+
  '|'+cues.reduce((a,c)=>a+c.text.length,0);
 if(key!==txUI.key){txUI.key=key;txUI.sel.clear();txUI.anchor=null;txUI.pending=false;}
 const fillers=currentFillers(words);
 const fillerIdx=new Set(),fillerCount={};
 fillers.forEach(m=>{fillerCount[m.group]=(fillerCount[m.group]||0)+1;
  for(let i=m.index;i<m.index+m.count;i++)fillerIdx.add(i);});
 const found=H.searchTranscript(words,txUI.query);
 const foundIdx=new Set();
 found.forEach(m=>{for(let i=m.index;i<m.index+m.count;i++)foundIdx.add(i);});
 const plan=selectionPlan(words);
 const selCount=txUI.sel.size;
 const byCue={};words.forEach(w=>{(byCue[w.cue]=byCue[w.cue]||[]).push(w);});
 const wordsHtml=cues.map((c,ci)=>{
  const ws=byCue[ci]||[];
  return '<button class="txCueTime" data-txseek="'+c.start+'" title="Jump to '+
   H.fmtTime(c.start)+'">'+H.fmtTime(c.start)+'</button>'+
   ws.map(w=>'<button class="txWord'+(fillerIdx.has(w.index)?' filler':'')+
    (foundIdx.has(w.index)?' found':'')+(txUI.sel.has(w.index)?' sel':'')+
    '" data-txword="'+w.index+'" title="'+H.fmtTime(w.start)+' – '+
    H.fmtTime(w.end)+(fillerIdx.has(w.index)?' · filler':'')+
    '">'+escHtml(w.w)+'</button>').join(' ');
 }).join(' ');
 body.innerHTML=
  '<div class="silStatGrid">'+
  '<div class="silStat"><b>'+words.length+'</b><span>Words</span></div>'+
  '<div class="silStat"><b>'+fillers.length+'</b><span>Fillers found</span></div>'+
  '<div class="silStat hot"><b>'+selCount+'</b><span>Selected</span></div></div>'+
  '<div class="propHead">'+I('eraser',15)+'Filler finder</div>'+
  '<div class="chiprow" id="txGroups" role="group" aria-label="Filler groups">'+
  H.FILLER_GROUPS.map(g=>'<button data-txgroup="'+g.id+'" class="'+
   (txUI.groups[g.id]?'on':'')+'" title="'+escHtml(g.note)+'">'+g.name+
   (txUI.groups[g.id]?' · '+(fillerCount[g.id]||0):'')+'</button>').join('')+
  '<button data-txrepeats="1" class="'+(txUI.repeats?'on':'')+
   '" title="Flag the first of an immediately repeated word, like the the">Repeated words'+
   (txUI.repeats?' · '+(fillerCount.repeat||0):'')+'</button></div>'+
  '<div class="row">'+
  '<button class="ghost" id="txSelFillers" style="flex:1" '+(fillers.length?'':'disabled')+'>'+
   I('wand',16)+' Select fillers</button>'+
  '<button class="ghost" id="txClear" style="flex:1" '+(selCount?'':'disabled')+'>'+
   I('x',16)+' Clear selection</button></div>'+
  '<div class="txSearchRow">'+
  '<input id="txQuery" placeholder="Find a word or phrase…" value="'+escHtml(txUI.query)+
   '" aria-label="Find in transcript">'+
  '<button class="ghost" id="txFind">'+I('search',16)+' Find</button></div>'+
  (txUI.query?'<div class="row"><p class="note" style="flex:1">'+I('search',14)+
   '<span>'+found.length+' match'+(found.length===1?'':'es')+' for “'+
   escHtml(txUI.query)+'”.</span></p>'+
   '<button class="ghost" id="txSelFound" '+(found.length?'':'disabled')+'>Select matches</button></div>':'')+
  '<div id="txWords" aria-label="Transcript words">'+wordsHtml+'</div>'+
  '<div class="propHead">'+I('scissors',15)+'Cut tightness</div>'+
  '<div class="chiprow" id="txTight" role="group" aria-label="Cut tightness">'+
  H.CUT_TIGHTNESS.map(t=>'<button data-txtight="'+t.id+'" class="'+
   (txUI.tightness===t.id?'on':'')+'" title="'+escHtml(t.note)+'">'+t.name+'</button>').join('')+
  '</div>'+
  (selCount?'<p class="note">'+I('info',14)+'<span>Cutting '+selCount+' word'+
   (selCount===1?'':'s')+' removes '+plan.removed.toFixed(1)+'s in '+plan.cutCount+
   ' cut'+(plan.cutCount===1?'':'s')+'. Video '+H.fmtTime(plan.total)+' → '+
   H.fmtTime(plan.newDuration)+'.'+
   (plan.skipped>0.05?' '+plan.skipped.toFixed(1)+
    's of the selection sits outside the video clips and will not be cut.':'')+
   (plan.blocked>0.05?' '+plan.blocked.toFixed(1)+
    's sits on freeze/boomerang clips, which stay whole — turn those off to cut there.':'')+
   '</span></p>':'')+
  (cap.wordTimed?'':'<p class="note">'+I('alert',14)+
   '<span>Word timings are estimated inside each caption line, so cuts land '+
   'approximately. Gentle tightness is safer here.</span></p>')+
  '<label class="checkRow"><input type="checkbox" id="txRipple" '+
   (txUI.ripple?'checked':'')+'><span>Move text &amp; music to match the cuts</span></label>'+
  '<button class="big" id="txCut" '+(selCount&&plan.removed>=0.04?'':'disabled')+'>'+
   I('scissors',18)+(selCount?' Cut '+selCount+' word'+(selCount===1?'':'s')+
   ' · save '+plan.removed.toFixed(1)+'s':' Select words to cut')+'</button>';
 const box=$('#txWords');if(box)box.scrollTop=scrollTop;
 txUI.wordEls=$$('#txWords [data-txword]').map(el=>{
  const w=words[+el.dataset.txword];
  return{el:el,index:w.index,start:w.start,end:w.end};});
 txUI.activeIdx=-2;updateTranscriptActive(playhead);
 $$('#txGroups [data-txgroup]').forEach(b=>b.onclick=()=>{
  txUI.groups[b.dataset.txgroup]=!txUI.groups[b.dataset.txgroup];
  renderTranscriptPanel();});
 const repBtn=$('#txGroups [data-txrepeats]');
 if(repBtn)repBtn.onclick=()=>{txUI.repeats=!txUI.repeats;renderTranscriptPanel();};
 $('#txSelFillers').onclick=()=>selectFillers();
 $('#txClear').onclick=()=>{txUI.sel.clear();txUI.anchor=null;txUI.pending=false;
  renderTranscriptPanel();};
 const runSearch=()=>{txUI.query=$('#txQuery').value.trim();renderTranscriptPanel();};
 $('#txFind').onclick=runSearch;
 $('#txQuery').addEventListener('keydown',e=>{if(e.key==='Enter')runSearch();});
 const selFound=$('#txSelFound');
 if(selFound)selFound.onclick=()=>{
  txUI.sel=new Set(foundIdx);txUI.anchor=null;txUI.pending=false;
  renderTranscriptPanel();};
 $$('#txTight [data-txtight]').forEach(b=>b.onclick=()=>{
  txUI.tightness=b.dataset.txtight;renderTranscriptPanel();});
 $('#txRipple').onchange=e=>{txUI.ripple=e.target.checked;};
 $$('#txWords [data-txseek]').forEach(b=>b.onclick=()=>{
  pause();playhead=H.clamp(parseFloat(b.dataset.txseek)+0.01,0,total());
  render(playhead);syncMedia(playhead,false);});
 $$('#txWords [data-txword]').forEach(b=>b.onclick=e=>{
  const i=+b.dataset.txword,w=words[i];
  pause();playhead=H.clamp(w.start+0.01,0,total());
  render(playhead);syncMedia(playhead,false);
  if(e.ctrlKey||e.metaKey){
   txUI.sel.has(i)?txUI.sel.delete(i):txUI.sel.add(i);
   txUI.anchor=i;txUI.pending=false;
  }else if(e.shiftKey&&txUI.anchor!=null){
   const a=Math.min(txUI.anchor,i),z=Math.max(txUI.anchor,i);
   txUI.sel=new Set();for(let k=a;k<=z;k++)txUI.sel.add(k);
   txUI.pending=false;
  }else if(txUI.pending&&txUI.anchor!=null&&i!==txUI.anchor){
   const a=Math.min(txUI.anchor,i),z=Math.max(txUI.anchor,i);
   txUI.sel=new Set();for(let k=a;k<=z;k++)txUI.sel.add(k);
   txUI.pending=false;
  }else if(txUI.sel.size===1&&txUI.sel.has(i)&&!txUI.pending){
   txUI.sel.clear();txUI.anchor=null;
  }else{
   txUI.sel=new Set([i]);txUI.anchor=i;txUI.pending=true;
  }
  renderTranscriptPanel();});
 $('#txCut').onclick=applyTranscriptCut;}
async function applyTranscriptCut(){
 const words=transcriptWords();
 if(!txUI.sel.size)return null;
 const plan=selectionPlan(words);
 if(plan.removed<0.04){
  toast('Those words sit outside the video clips — nothing to cut','alert');
  return null;}
 if(plan.newDuration<0.2){
  toast('That would remove the whole video — select fewer words','alert');
  return null;}
 const cutWords=txUI.sel.size,deleted=[...txUI.sel];
 const oldBeats=project.beats?JSON.parse(JSON.stringify(project.beats)):null;
 const oldBeatAudio=oldBeats&&project.audios.find(a=>a.id===oldBeats.audioId);
 const res=H.applySilenceToClips(project.clips,plan.keepsById,H.uid);
 if(!res.clips.length){
  toast('That would remove every clip — select fewer words','alert');
  return null;}
 snapshot();
 for(const p of res.pieces)if(p.id!==p.fromId){
  if(mediaEls[p.fromId])mediaEls[p.id]=mediaEls[p.fromId];
  const b=await blobGet(p.fromId);if(b)await blobSet(p.id,b);}
 project.clips=res.clips;
 if(project.captions)
  project.captions.cues=H.remapCues(project.captions.cues,res.segments,deleted);
 if(txUI.ripple){
  project.texts=project.texts.map(tx=>{
   const r=H.remapRange(res.segments,tx.start,tx.dur);
   return r?Object.assign({},tx,{start:r.start,dur:Math.max(.2,r.dur),
    kf:tx.kf?H.kfRemap(tx.kf,r.trimHead,Math.max(.2,r.dur),H.kfBase(tx)):null}):null;
  }).filter(Boolean);
  project.audios=project.audios.map(au=>{
   const r=H.remapRange(res.segments,au.start,au.dur);
   return r?Object.assign({},au,{start:r.start,dur:r.dur,
    offset:(au.offset||0)+r.trimHead}):null;
  }).filter(Boolean);
  project.overlays=overlays().map(ov=>{
   const r=H.remapRange(res.segments,ov.start,ov.dur);
   return r?Object.assign({},ov,{start:r.start,dur:Math.max(.2,r.dur),
    trimStart:(ov.trimStart||0)+r.trimHead*(ov.speed||1),
    kf:ov.kf?H.kfRemap(ov.kf,r.trimHead,Math.max(.2,r.dur),H.kfBase(ov)):null}):null;
  }).filter(Boolean);
  if(oldBeats&&oldBeatAudio){
   const na=project.audios.find(a=>a.id===oldBeats.audioId);
   if(!na)project.beats=null;
   else{
    const beats=oldBeats.beats.map(bt=>{
     const oldT=oldBeatAudio.start+(bt-(oldBeatAudio.offset||0));
     const newT=H.mapTimelineTime(res.segments,oldT);
     return (na.offset||0)+(newT-na.start);
    }).filter(bt=>bt>=(na.offset||0)-0.01&&bt<=(na.offset||0)+na.dur+0.01);
    project.beats=beats.length?Object.assign({},oldBeats,{beats:beats}):null;
   }
  }
 }
 playhead=H.clamp(H.mapTimelineTime(res.segments,playhead),0,total());
 sel={kind:'clip',id:project.clips[0]&&project.clips[0].id};
 txUI.sel.clear();txUI.anchor=null;txUI.pending=false;txUI.key='';
 pause();refresh();save();
 toast('Cut '+cutWords+' word'+(cutWords===1?'':'s')+' — saved '+
  plan.removed.toFixed(1)+'s. Undo restores.','scissors');
 return{words:cutWords,removed:plan.removed,cutCount:plan.cutCount};}

/* ---------- export presets + cover picker (Day 3) ---------- */
function pickMime(){const cands=['video/mp4;codecs=avc1,mp4a','video/mp4','video/webm;codecs=vp9,opus','video/webm'];
 for(const m of cands)if(window.MediaRecorder&&MediaRecorder.isTypeSupported(m))return m;return '';}
const expUI={preset:'tiktok',quality:'balanced',fps:30,engine:'auto',coverTime:0.5,titleOn:false,titlePos:'bottom',showSafe:true,title:''};
let fastProbe=null,fastProbeKey='',lastExport=null;
try{Object.assign(expUI,JSON.parse(localStorage.getItem('cutlab-export')||'{}'));}catch(e){}
let exportCancel=false,coverToken=0,stripToken=0,coverQueue=Promise.resolve(),coverPreviewUrl=null;
function saveExpUI(){try{localStorage.setItem('cutlab-export',JSON.stringify(
 {preset:expUI.preset,quality:expUI.quality,fps:expUI.fps,engine:expUI.engine,titleOn:expUI.titleOn,titlePos:expUI.titlePos,showSafe:expUI.showSafe,title:expUI.title}));}catch(e){}}
function resolvedPreset(){return H.resolveExportPreset(H.exportPreset(expUI.preset),project.aspect);}
function exportEstimate(){return H.estimateExportBytes(resolvedPreset(),total(),expUI.quality,expUI.fps);}
function enqueueCover(fn){coverQueue=coverQueue.then(fn,fn);return coverQueue;}

$('#exportBtn').onclick=()=>{
 pause();
 if(!project.clips.length){toast('Add a clip first, then export','film');return;}
 expUI.coverTime=H.clamp(playhead>0.05?playhead:Math.min(0.5,total()/2),0,Math.max(0,total()-0.05));
 const mime=pickMime();
 const cards=H.EXPORT_PRESETS.map(p0=>{
  const p=H.resolveExportPreset(p0,project.aspect);
  return '<button class="expPreset" data-preset="'+p.id+'" title="'+p.note+'">'+
   '<span class="expPresetIcon">'+I(p.icon,20)+'</span>'+
   '<span class="expPresetName">'+p.name+'</span>'+
   '<span class="expPresetMeta">'+p.w+'×'+p.h+' · '+p.aspect+'</span>'+
   '<span class="expPresetEst" data-est="'+p.id+'"></span></button>';}).join('');
 const quality=H.QUALITY_LEVELS.map(q=>'<button data-quality="'+q.id+'" title="'+q.note+'">'+q.name+'</button>').join('');
 openModal('Export video',
  '<div class="props">'+
  '<div class="propHead">'+I('share',15)+' Where is it going?</div>'+
  '<div class="expGrid" id="expPresets">'+cards+'</div>'+
  '<div class="grid2"><div><label>Quality</label><div class="chiprow" id="expQuality">'+quality+'</div></div>'+
  '<div><label>Frame rate</label><div class="chiprow" id="expFps">'+
  '<button data-fps="24">24 fps</button><button data-fps="30">30 fps</button><button data-fps="60">60 fps</button></div></div></div>'+
  '<div><label>Export engine</label><div class="chiprow" id="expEngine">'+H.EXPORT_ENGINES.map(e=>'<button data-engine="'+e.id+'" title="'+e.note+'">'+I(e.icon,15)+' '+e.name+'</button>').join('')+'</div></div>'+
  '<div id="expEngineNote"></div>'+
  '<div id="expSummary"></div><div id="expCrop"></div>'+
  '<div class="propHead">'+I('camera',15)+' Cover frame</div>'+
  '<div class="coverWrap" id="coverWrap"><img id="coverImg" alt="Cover frame preview">'+
  '<div id="safeOverlay" hidden><span>'+I('safeFrame',14)+' Safe frame</span></div></div>'+
  '<label><span class="sliderLabel"><span>Cover moment</span><b id="coverTimeVal"></b></span>'+
  '<input type="range" id="coverTime" min="0" step="0.05" aria-label="Cover frame time"></label>'+
  '<div class="coverStrip" id="coverStrip" aria-label="Cover frame choices"></div>'+
  '<label class="checkRow"><input type="checkbox" id="coverTitleOn"><span>Add a title on the cover</span></label>'+
  '<div id="coverTitleRow" hidden><div class="row"><input id="coverTitle" placeholder="Cover title" maxlength="60" style="flex:1;min-width:0"></div>'+
  '<div class="chiprow" id="coverTitlePos" style="margin-top:8px">'+
  '<button data-pos="top">Top</button><button data-pos="center">Centre</button><button data-pos="bottom">Bottom</button></div></div>'+
  '<label class="checkRow" id="safeRow"><input type="checkbox" id="coverSafe"><span><span class="safeIcon">'+I('safeFrame',15)+'</span> Show platform safe frame (guide only, not in the file)</span></label>'+
  '<button class="ghost" id="downloadCover" style="width:100%">'+I('image',17)+' Download cover JPG</button>'+
  '<p class="note" id="expNote"></p>'+
  '<button class="big" id="startExport">'+I('download',18)+' Start export</button>'+
  '<progress id="expProg" value="0" max="100" hidden></progress>'+
  '<div class="row" id="expProgRow" hidden><span class="note" id="expProgLabel" style="flex:1"></span>'+
  '<button class="ghost" id="cancelExport">'+I('x',15)+' Cancel</button></div>'+
  '<div id="expOut"></div></div>','wide');
 const slider=$('#coverTime');slider.max=Math.max(0.1,total()-0.05);slider.value=expUI.coverTime;
 $('#coverTitle').value=expUI.title||(/^Sample/.test(project.name)?'':project.name);
 $('#coverTitle').placeholder=project.name||'Cover title';
 $('#coverTitleOn').checked=expUI.titleOn;$('#coverSafe').checked=expUI.showSafe;
 $$('#expPresets .expPreset').forEach(b=>b.onclick=()=>{expUI.preset=b.dataset.preset;saveExpUI();updateExportUI();buildCoverStrip();refreshCoverPreview();probeFastExport();});
 $$('#expQuality button').forEach(b=>b.onclick=()=>{expUI.quality=b.dataset.quality;saveExpUI();updateExportUI();});
 $$('#expFps button').forEach(b=>b.onclick=()=>{expUI.fps=+b.dataset.fps;saveExpUI();updateExportUI();probeFastExport();});
 $$('#expEngine button').forEach(b=>b.onclick=()=>{expUI.engine=b.dataset.engine;saveExpUI();updateExportUI();});
 let coverDebounce=null;
 slider.oninput=e=>{expUI.coverTime=+e.target.value;$('#coverTimeVal').textContent=H.fmtTime(expUI.coverTime);
  markCoverStrip();clearTimeout(coverDebounce);coverDebounce=setTimeout(refreshCoverPreview,180);};
 $('#coverTitleOn').onchange=e=>{expUI.titleOn=e.target.checked;saveExpUI();updateExportUI();refreshCoverPreview();};
 $('#coverTitle').oninput=e=>{expUI.title=e.target.value;saveExpUI();clearTimeout(coverDebounce);coverDebounce=setTimeout(refreshCoverPreview,250);};
 $$('#coverTitlePos button').forEach(b=>b.onclick=()=>{expUI.titlePos=b.dataset.pos;saveExpUI();updateExportUI();refreshCoverPreview();});
 $('#coverSafe').onchange=e=>{expUI.showSafe=e.target.checked;saveExpUI();updateExportUI();};
 $('#downloadCover').onclick=()=>downloadCover();
 $('#startExport').onclick=()=>runExport(mime);
 $('#cancelExport').onclick=()=>{exportCancel=true;};
 updateExportUI();buildCoverStrip();refreshCoverPreview();probeFastExport();};

function updateExportUI(){
 const p=resolvedPreset(),est=exportEstimate(),mime=pickMime();
 $$('#expPresets .expPreset').forEach(b=>b.classList.toggle('on',b.dataset.preset===expUI.preset));
 $$('#expPresets [data-est]').forEach(el=>{
  const rp=H.resolveExportPreset(H.exportPreset(el.dataset.est),project.aspect);
  el.textContent='≈ '+H.formatBytes(H.estimateExportBytes(rp,total(),expUI.quality,expUI.fps));});
 $$('#expQuality button').forEach(b=>b.classList.toggle('on',b.dataset.quality===expUI.quality));
 $$('#expFps button').forEach(b=>b.classList.toggle('on',+b.dataset.fps===expUI.fps));
 $$('#expEngine button').forEach(b=>b.classList.toggle('on',b.dataset.engine===expUI.engine));
 $$('#coverTitlePos button').forEach(b=>b.classList.toggle('on',b.dataset.pos===expUI.titlePos));
 $('#coverTitleRow').hidden=!expUI.titleOn;
 $('#coverTimeVal').textContent=H.fmtTime(expUI.coverTime);
 const bits=H.effectiveBitrates(p,expUI.quality,expUI.fps);
 $('#expSummary').innerHTML='<div class="silStatGrid expStats">'+
  '<div class="silStat"><b>'+p.w+'×'+p.h+'</b><span>'+p.aspect+' · '+expUI.fps+' fps</span></div>'+
  '<div class="silStat hot"><b>≈ '+H.formatBytes(est)+'</b><span>Estimated file</span></div>'+
  '<div class="silStat"><b>'+exportFormatLabel(mime)+'</b><span>'+(bits.videoBps/1e6).toFixed(1)+' Mbps target</span></div></div>'+
  '<p class="note">'+I('info',14)+'<span>'+p.note+
  (expUI.fps>=60?' 60 fps only helps if your source was shot at 60 fps, and it works the phone harder.':'')+
  (p.id==='whatsapp'&&est>16*1048576?' This is over about 16 MB, so WhatsApp may still compress or trim it — try Smaller file.':'')+
  '</span></p>';
 const crop=$('#expCrop');
 if(p.aspect!==project.aspect){
  crop.innerHTML='<div class="expWarn">'+I('alert',17)+'<span>Your project is <b>'+project.aspect+
   '</b>; '+p.name+' is <b>'+p.aspect+'</b>. Export will centre-crop to fill the frame — check the cover preview. '+
   'To adjust text and framing first, match the preview:</span>'+
   '<button class="ghost" id="matchAspect">'+I('aspect',15)+' Edit in '+p.aspect+'</button></div>';
  $('#matchAspect').onclick=()=>{snapshot();project.aspect=p.aspect;applyAspect();refresh();save();
   toast('Preview is now '+p.aspect+' — adjust, then export','aspect');updateExportUI();buildCoverStrip();refreshCoverPreview();};
 }else crop.innerHTML='';
 const wrap=$('#coverWrap');wrap.style.aspectRatio=p.w+' / '+p.h;
 wrap.classList.toggle('landscape',p.w>p.h);
 const safe=$('#safeOverlay');
 if(p.safe&&expUI.showSafe){safe.hidden=false;
  safe.style.top=(p.safe.top*100)+'%';safe.style.right=(p.safe.right*100)+'%';
  safe.style.bottom=(p.safe.bottom*100)+'%';safe.style.left=(p.safe.left*100)+'%';
 }else safe.hidden=true;
 $('#safeRow').style.display=p.safe?'flex':'none';
 const en=$('#expEngineNote'),note=$('#expNote');
 if(en){const pick=fastProbe&&fastProbe.pick;
  if(expUI.engine==='realtime')en.innerHTML='<p class="note">'+I('timer',14)+'<span>Realtime mode plays the video through once while recording — a '+H.fmtTime(total())+' video takes about that long. Works on almost every browser.</span></p>';
  else if(!fastProbe)en.innerHTML='<p class="note">'+I('cpu',14)+'<span>Checking whether this device can fast-export…</span></p>';
  else if(pick)en.innerHTML='<p class="note">'+I('zap',14)+'<span><b>Fast export ready:</b> '+pick.label+' via WebCodecs — renders frame by frame, usually much faster than realtime, with exact frame timing. First use loads the encoder engine (about 200 KB, then cached).</span></p>';
  else en.innerHTML='<p class="note">'+I('alert',14)+'<span>This device/browser cannot fast-export '+(fastProbe.hasAudio?'with sound ':'')+'at '+p.w+'×'+p.h+' (no usable WebCodecs encoder), so export will use realtime mode. Nothing is lost — it just takes as long as the video.</span></p>';}
 if(note)note.innerHTML=I('info',14)+'<span>File size is an estimate; bitrate varies with motion. Keep this tab open while exporting. Sound is mixed from your music and clip audio; anything that cannot be decoded is reported, never silently dropped.</span>';}

/* Cover capture reuses the compositor on the main canvas (behind the
   modal), then restores the editing preview. Serialised via a queue
   so strip thumbnails, preview and download never fight over it. */
function waitForSeek(t){
 const at=H.clipAt(project.clips,t);
 if(!at||at.clip.type!=='video')return Promise.resolve();
 const m=mediaEls[at.clip.id];if(!m)return Promise.resolve();
 const want=H.sourceTime(at.clip,at.local);
 if(Math.abs(m.el.currentTime-want)<0.06&&m.el.readyState>=2)return Promise.resolve();
 return new Promise(res=>{const done=()=>{clearTimeout(h);res();};
  const h=setTimeout(done,700);
  m.el.addEventListener('seeked',done,{once:true});});}
function canvasBlob(type,quality){
 /* toBlob callbacks can stall in some WebViews; never let the cover
    queue hang on one — fall back to a data URL after 1.5s. */
 return new Promise(res=>{
  let done=false;
  const finish=b=>{if(!done){done=true;res(b);}};
  const h=setTimeout(async()=>{
   try{const r=await fetch(canvas.toDataURL(type,quality));finish(await r.blob());}
   catch(e){finish(null);}},1500);
  try{canvas.toBlob(b=>{clearTimeout(h);finish(b);},type,quality);}
  catch(e){clearTimeout(h);finish(null);}});}
async function captureFrameBlob(t,w,h,withTitle){
 canvas.width=w;canvas.height=h;
 syncMedia(t,false);await waitForSeek(t);render(t,true);
 if(withTitle&&expUI.titleOn)drawCoverTitle(w,h);
 return canvasBlob('image/jpeg',0.92);}
function restorePreview(){applyAspect();render(playhead);syncMedia(playhead,false);}
function drawCoverTitle(w,h){
 const input=$('#coverTitle');
 const text=(input&&input.value.trim())||project.name||'';
 if(!text)return;
 const size=Math.round(w*0.085);
 const lines=H.wrapLines(text,Math.max(8,Math.floor(w/(size*0.52))),3);
 if(!lines.length)return;
 const lineH=size*1.16,blockH=lines.length*lineH;
 const cy=expUI.titlePos==='top'?h*0.15:expUI.titlePos==='center'?h*0.5:h*0.79;
 ctx.save();
 const bandTop=Math.max(0,cy-blockH/2-size*0.9),bandH=Math.min(h-bandTop,blockH+size*1.8);
 const g=ctx.createLinearGradient(0,bandTop,0,bandTop+bandH);
 g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(0.5,'rgba(0,0,0,.55)');g.addColorStop(1,'rgba(0,0,0,0)');
 ctx.fillStyle=g;ctx.fillRect(0,bandTop,w,bandH);
 ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font='800 '+size+'px '+H.fontStack('montserrat');
 ctx.lineJoin='round';ctx.lineWidth=Math.max(2,size*0.09);ctx.strokeStyle='rgba(8,8,18,.85)';
 ctx.fillStyle='#ffffff';
 lines.forEach((line,i)=>{const y=cy-blockH/2+lineH*(i+0.5);
  ctx.strokeText(line,w/2,y);ctx.fillText(line,w/2,y);});
 ctx.restore();}
function refreshCoverPreview(){
 if(exporting)return Promise.resolve();
 const token=++coverToken;
 return enqueueCover(async()=>{
  const p=resolvedPreset();
  const w=p.w>p.h?560:420,h=Math.round(w*p.h/p.w/2)*2;
  const blob=await captureFrameBlob(expUI.coverTime,w,h,true);
  restorePreview();
  const img=$('#coverImg');if(!img||token!==coverToken||!blob)return;
  if(coverPreviewUrl)URL.revokeObjectURL(coverPreviewUrl);
  coverPreviewUrl=URL.createObjectURL(blob);img.src=coverPreviewUrl;});}
function markCoverStrip(){
 $$('#coverStrip .coverThumb').forEach(b=>
  b.classList.toggle('on',Math.abs(+b.dataset.t-expUI.coverTime)<0.3));}
function buildCoverStrip(){
 const strip=$('#coverStrip');if(!strip||exporting)return;
 const times=H.coverTimes(total(),6),token=++stripToken;
 strip.innerHTML=times.map(t=>'<button class="coverThumb" data-t="'+t.toFixed(2)+'" title="Use frame at '+H.fmtTime(t)+'">'+
  '<span>'+H.fmtTime(t)+'</span></button>').join('');
 $$('#coverStrip .coverThumb').forEach(b=>b.onclick=()=>{
  expUI.coverTime=+b.dataset.t;$('#coverTime').value=expUI.coverTime;
  $('#coverTimeVal').textContent=H.fmtTime(expUI.coverTime);markCoverStrip();refreshCoverPreview();});
 markCoverStrip();
 enqueueCover(async()=>{
  const p=resolvedPreset(),w=180,h=Math.round(w*p.h/p.w/2)*2;
  for(const t of times){
   if(token!==stripToken){restorePreview();return;}
   const blob=await captureFrameBlob(t,w,h,false);
   if(token!==stripToken){restorePreview();return;}
   const btn=strip.querySelector('[data-t="'+t.toFixed(2)+'"]');
   if(btn&&blob&&!btn.querySelector('img')){const img=document.createElement('img');img.alt='';
    img.src=URL.createObjectURL(blob);btn.prepend(img);}}
  restorePreview();});}
async function downloadCover(){
 if(exporting){toast('Wait for the export to finish first','timer');return null;}
 const p=resolvedPreset();
 const blob=await enqueueCover(async()=>{
  const b=await captureFrameBlob(expUI.coverTime,p.w,p.h,true);restorePreview();return b;});
 if(!blob){toast('Cover capture failed on this device','alert');return null;}
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;
 a.download=H.exportFileName(project.name,'cover','jpg');a.click();
 setTimeout(()=>URL.revokeObjectURL(url),4000);
 toast('Cover JPG saved — '+p.w+'×'+p.h,'camera');
 return{size:blob.size,type:blob.type,w:p.w,h:p.h};}

/* ---------- fast export: WebCodecs + Mediabunny (Day 4) ----------
   Frame-stepped render: seek each source to the exact frame, draw the
   compositor, hand the canvas to a hardware encoder, mux to MP4/WebM.
   Audio is mixed offline (music fades + clip audio) and encoded once.
   Any failure falls back to realtime recording with a plain note —
   except cancel, which always means cancel. */
function projectHasAudio(){return project.audios.length>0||project.clips.some(c=>c.type==='video'&&!c.freeze&&(c.volume==null||c.volume>0))||overlays().some(o=>o.type==='video'&&o.volume>0);}
function exportFormatLabel(mime){
 const pick=fastProbe&&fastProbe.pick;
 if(expUI.engine!=='realtime'&&pick)return pick.ext.toUpperCase();
 return mime.includes('mp4')?'MP4':'WebM';}
async function probeConfig(kind,codec,extra){
 try{
  const api=kind==='video'?window.VideoEncoder:window.AudioEncoder;
  if(!api||!api.isConfigSupported)return false;
  const r=await api.isConfigSupported(Object.assign({codec:codec},extra));
  return !!(r&&r.supported);
 }catch(e){return false;}}
async function probeFastExport(){
 const p=resolvedPreset(),bits=H.effectiveBitrates(p,expUI.quality,expUI.fps);
 const hasAudio=projectHasAudio();
 const key=[p.w,p.h,expUI.fps,bits.videoBps,hasAudio].join('x');
 if(key===fastProbeKey&&fastProbe)return fastProbe;
 fastProbeKey=key;
 const vBase={width:p.w,height:p.h,bitrate:bits.videoBps,framerate:expUI.fps};
 const aBase={sampleRate:48000,numberOfChannels:2,bitrate:bits.audioBps};
 const avcStrings=['avc1.64002a','avc1.4d402a','avc1.42002a','avc1.640033'];
 let avc=false;
 for(const c of avcStrings){if(await probeConfig('video',c,vBase)){avc=true;break;}}
 const probe={avc:avc,
  aac:await probeConfig('audio','mp4a.40.2',aBase),
  vp9:await probeConfig('video','vp09.00.10.08',vBase),
  vp8:await probeConfig('video','vp8',vBase),
  opus:await probeConfig('audio','opus',aBase)};
 fastProbe={probe:probe,hasAudio:hasAudio,pick:H.pickFastCodec(probe,hasAudio)};
 if($('#expEngineNote'))updateExportUI();
 return fastProbe;}
let mediabunnyPromise=null;
function loadMediabunny(){
 if(!mediabunnyPromise)mediabunnyPromise=import('./mediabunny.mjs');
 return mediabunnyPromise;}
async function decodeBlobAudio(oc,id){
 const blob=await blobGet(id);if(!blob)return null;
 return oc.decodeAudioData(await blob.arrayBuffer());}
/* Day 11: EQ biquad chain for one source (fast export). Returns the
   node to feed the source into; output lands on dest. */
function connectEq(oc,src,item,dest){
 const filters=H.eqPreset(H.normalizeItemFx(item).eq).filters;
 if(!filters.length){src.connect(dest);return;}
 let node=src;
 filters.forEach(f=>{const b=oc.createBiquadFilter();b.type=f.type;
  b.frequency.value=f.freq;if(f.q)b.Q.value=f.q;if(f.gain)b.gain.value=f.gain;
  node.connect(b);node=b;});
 node.connect(dest);}
/* Sampled gain curve (50ms steps) so fades, ducking, normalise and
   the noise gate all ride one automation lane, exactly as previewed. */
function setGainCurve(g,t0,dur,fn){
 const n=Math.max(2,Math.ceil(dur/.05)+1),curve=new Float32Array(n);
 for(let i=0;i<n;i++)curve[i]=Math.max(0,fn(i/(n-1)*dur));
 g.gain.setValueCurveAtTime(curve,t0,Math.max(dur,.01));}
function duckGainTimeline(t,item){
 const dk=audioFx().duck;
 if(!dk.on||(item&&item.kind==='sfx'))return 1;
 return H.duckGainAt(dk.segments,t,{level:H.duckPreset(dk.preset).level,
  attack:dk.attack,release:dk.release});}
/* Offline mix: music tracks (offset, fades, volume, duck, EQ, gate,
   normalise) + video clip audio (trim, speed, volume, EQ, gate,
   normalise) rendered to one stereo buffer. Sources that fail to
   decode are counted and reported, never silently dropped. */
/* Copy of a buffer segment played backwards (Day 13 reverse audio
   for fast export; preview/realtime stay muted while backwards). */
function reversedSegmentBuffer(oc,buf,startSec,endSec){
 const sr=buf.sampleRate;
 const a=Math.max(0,Math.floor(startSec*sr));
 const b=Math.min(buf.length,Math.ceil(endSec*sr));
 const len=Math.max(1,b-a);
 const out=oc.createBuffer(buf.numberOfChannels,len,sr);
 for(let ch=0;ch<buf.numberOfChannels;ch++){
  const d=buf.getChannelData(ch),o=out.getChannelData(ch);
  for(let i=0;i<len;i++)o[i]=d[b-1-i]||0;}
 return out;}
async function buildAudioMix(dur){
 const sr=48000;
 if(dur>900)throw new Error('Video is over 15 minutes — fast export audio mix would need too much memory');
 const oc=new OfflineAudioContext(2,Math.max(1,Math.ceil(dur*sr)),sr);
 let sources=0,skipped=0;
 for(const a of project.audios){
  try{const buf=await decodeBlobAudio(oc,a.id);if(!buf){skipped++;continue;}
   const src=oc.createBufferSource();src.buffer=buf;
   const g=oc.createGain();const vol=H.clamp(a.volume==null?1:a.volume,0,1);
   const t0=Math.max(0,a.start),afx=H.normalizeItemFx(a);
   setGainCurve(g,t0,a.dur,local=>vol*H.fadeGain(local,a.dur,a.fadeIn,a.fadeOut)*
    afx.normGain*duckGainTimeline(t0+local,a)*
    (afx.gateOn?H.gateGainAt(afx.gateEnv,(a.offset||0)+local,afx.gateDb):1));
   connectEq(oc,src,a,g);g.connect(oc.destination);
   src.start(t0,a.offset||0,a.dur);sources++;
  }catch(e){skipped++;}}
 let acc=0;
 for(const c of project.clips){
  const cd=H.clipDur(c),start=acc;acc+=cd;
  if(c.type!=='video'||c.freeze||(c.volume!=null&&c.volume<=0))continue;
  try{const buf=await decodeBlobAudio(oc,c.id);
   if(!buf||!buf.length){continue;} /* video with no audio track: normal, not a skip */
   const g=oc.createGain();const cvol=H.clamp(c.volume==null?1:c.volume,0,1);
   const cfx=H.normalizeItemFx(c);
   setGainCurve(g,start,cd,local=>cvol*cfx.normGain*
    (cfx.gateOn?H.gateGainAt(cfx.gateEnv,H.sourceTime(c,local),cfx.gateDb):1));
   g.connect(oc.destination);
   if(!H.timeFxActive(c)){
    const src=oc.createBufferSource();src.buffer=buf;
    src.playbackRate.value=c.speed||1;
    connectEq(oc,src,c,g);
    src.start(start,c.trimStart,cd*(c.speed||1));sources++;
   }else{
    /* Ramp/reverse/boomerang: one source per pass, rate curve from
       the time map, reversed segment buffer when playing backwards. */
    const D=H.passDur(c),passes=c.boomerang?[0,1]:[0];
    for(const pass of passes){
     const backwards=!!c.reverse!==(pass===1);
     const src=oc.createBufferSource();
     src.buffer=backwards
      ?reversedSegmentBuffer(oc,buf,c.trimStart,c.trimEnd):buf;
     const n=Math.max(2,Math.ceil(D/.05)+1),curve=new Float32Array(n);
     for(let i=0;i<n;i++)
      curve[i]=Math.abs(H.instantSpeed(c,pass*D+i/(n-1)*D))||0.1;
     src.playbackRate.setValueCurveAtTime(curve,start+pass*D,Math.max(D,.01));
     connectEq(oc,src,c,g);
     src.start(start+pass*D,backwards?0:c.trimStart);
     src.stop(start+(pass+1)*D);sources++;
    }
   }
  }catch(e){/* undecodable clip audio (often: no audio track) — realtime keeps it if present */
   skipped++;}}
 for(const ov of overlays()){
  if(ov.type!=='video'||!(ov.volume>0))continue;
  try{const buf=await decodeBlobAudio(oc,ov.id);
   if(!buf||!buf.length)continue;
   const src=oc.createBufferSource();src.buffer=buf;src.playbackRate.value=ov.speed||1;
   const g=oc.createGain();const ovol=H.clamp(ov.volume,0,1);
   const ofx=H.normalizeItemFx(ov);
   setGainCurve(g,ov.start,ov.dur,local=>ovol*ofx.normGain*
    (ofx.gateOn?H.gateGainAt(ofx.gateEnv,(ov.trimStart||0)+local*(ov.speed||1),ofx.gateDb):1));
   connectEq(oc,src,ov,g);g.connect(oc.destination);
   src.start(ov.start,ov.trimStart||0,ov.dur*(ov.speed||1));sources++;
  }catch(e){skipped++;}}
 if(!sources)return{buffer:null,sources:0,skipped:skipped};
 return{buffer:await oc.startRendering(),sources:sources,skipped:skipped};}
function seekElement(el,want){
 if(Math.abs(el.currentTime-want)<0.002&&el.readyState>=2)return Promise.resolve();
 return new Promise(res=>{
  const done=()=>{clearTimeout(h);el.removeEventListener('seeked',done);res();};
  const h=setTimeout(done,1200);
  el.addEventListener('seeked',done);
  try{el.currentTime=want;}catch(e){done();}});}
/* Position every video element the compositor will draw at time t
   (current clip + transition partner) on its exact source frame. */
async function seekFrameSources(t){
 const at=H.clipAt(project.clips,t);if(!at)return;
 const jobs=[];
 const m=mediaEls[at.clip.id];
 if(at.clip.type==='video'&&m){m.el.pause();jobs.push(seekElement(m.el,H.sourceTime(at.clip,at.local)));}
 const mix=H.transitionMix(at.local,at.dur,at.clip.transition);
 const nx=mix&&project.clips[at.index+1];
 if(nx&&nx.type==='video'){const nm=mediaEls[nx.id];
  if(nm){nm.el.pause();jobs.push(seekElement(nm.el,H.sourceTime(nx,0)));}}
 for(const ov of H.overlayAt(overlays(),t)){
  if(ov.type!=='video')continue;
  const om=mediaEls[ov.id];
  if(om){om.el.pause();jobs.push(seekElement(om.el,H.overlaySourceTime(ov,t)));}}
 await Promise.all(jobs);}
async function runExportFast(p,bits,prog,progLabel){
 const timings={};let mark=performance.now();
 const MB=await loadMediabunny();timings.load=(performance.now()-mark)/1000;mark=performance.now();
 const dur=total(),fps=expUI.fps,frames=H.frameCount(dur,fps);
 progLabel.textContent='Mixing audio…';
 const mix=await buildAudioMix(dur);timings.mix=(performance.now()-mark)/1000;mark=performance.now();
 const hasAudio=!!mix.buffer;
 /* exact probe through the library that will encode */
 const probe={
  avc:await MB.canEncodeVideo('avc',{width:p.w,height:p.h,quality:new MB.Quality({bitrate:bits.videoBps}),frameRate:fps}).catch(()=>false),
  aac:await MB.canEncodeAudio('aac',{numberOfChannels:2,sampleRate:48000,quality:new MB.Quality({bitrate:bits.audioBps})}).catch(()=>false),
  vp9:await MB.canEncodeVideo('vp9',{width:p.w,height:p.h,quality:new MB.Quality({bitrate:bits.videoBps}),frameRate:fps}).catch(()=>false),
  vp8:await MB.canEncodeVideo('vp8',{width:p.w,height:p.h,quality:new MB.Quality({bitrate:bits.videoBps}),frameRate:fps}).catch(()=>false),
  opus:await MB.canEncodeAudio('opus',{numberOfChannels:2,sampleRate:48000,quality:new MB.Quality({bitrate:bits.audioBps})}).catch(()=>false)};
 const pick=H.pickFastCodec(probe,hasAudio);timings.probe=(performance.now()-mark)/1000;mark=performance.now();
 if(!pick)throw new Error('No WebCodecs encoder for '+(hasAudio?'video+sound':'video')+' at '+p.w+'×'+p.h+' on this device');
 canvas.width=p.w;canvas.height=p.h;
 /* Day 14: stream fast export to OPFS device storage when available
    so long exports never hold the whole file in RAM. Any failure
    opening it falls back to the in-memory target, plainly labelled. */
 let opfsFile=null,target=null;
 try{
  if(navigator.storage&&navigator.storage.getDirectory){
   const root=await navigator.storage.getDirectory();
   opfsFile=await root.getFileHandle(
    'cutlab-export-tmp.'+pick.ext,{create:true});
   const writable=await opfsFile.createWritable();
   target=new MB.StreamTarget(writable,{chunked:true});}
 }catch(e){opfsFile=null;target=null;}
 if(!target)target=new MB.BufferTarget();
 const output=new MB.Output({
  format:pick.container==='mp4'?new MB.Mp4OutputFormat(
   {fastStart:opfsFile?false:'in-memory'}):new MB.WebMOutputFormat(),
  target:target});
 const videoSource=new MB.CanvasSource(canvas,{
  codec:pick.video,quality:new MB.Quality({bitrate:bits.videoBps}),keyFrameInterval:2});
 output.addVideoTrack(videoSource,{frameRate:fps});
 let audioSource=null;
 if(hasAudio){audioSource=new MB.AudioBufferSource({
   codec:pick.audio,quality:new MB.Quality({bitrate:bits.audioBps})});
  output.addAudioTrack(audioSource);}
 output.setMetadataTags({title:project.name,artist:'Bangees',comment:'Made with CutLab'});
 await output.start();timings.start=(performance.now()-mark)/1000;mark=performance.now();
 const starts=H.clipStartTimes(project.clips);
 const t0=performance.now();
 try{
  /* Audio add runs concurrently with the frame loop: awaiting it first
     stalls on muxer interleaving backpressure (measured 17s vs 1s). */
  const audioDone=audioSource?audioSource.add(mix.buffer):Promise.resolve();
  audioDone.catch(()=>{}); /* surfaced after the loop */
  for(let i=0;i<frames;i++){
   if(exportCancel){await output.cancel().catch(()=>{});const e=new Error('cancelled');e.cancelled=true;throw e;}
   const t=Math.min(H.frameTime(i,fps),Math.max(0,dur-0.001));
   await seekFrameSources(t);
   await segmentFrameItems(t); /* Day 9: exact person mask per frame */
   playhead=t;render(t,true);
   await videoSource.add(H.frameTime(i,fps),1/fps,
    H.isKeyframeFrame(i,fps,starts)?{keyFrame:true}:undefined);
   if(i%5===0||i===frames-1){
    const done=(i+1)/frames,elapsed=(performance.now()-t0)/1000;
    prog.value=Math.round(done*100);
    const speed=elapsed>0.2?H.formatSpeed(dur*done,elapsed):'';
    const eta=done>0.02?Math.max(0,Math.ceil(elapsed/done-elapsed)):null;
    progLabel.textContent='Fast rendering frame '+(i+1)+' of '+frames+
     (speed?' · '+speed:'')+(eta!=null?' · about '+eta+'s left':'');}
  }
  await audioDone;
  await output.finalize();
 }catch(e){
  if(!e.cancelled)await output.cancel().catch(()=>{});
  throw e;}
 let blob=null;
 if(opfsFile){blob=await opfsFile.getFile();
  if(!blob||!blob.size)throw new Error('Encoder produced an empty file');
  blob=new Blob([blob],{type:pick.mime});}
 else{const buffer=output.target.buffer;
  if(!buffer||!buffer.byteLength)throw new Error('Encoder produced an empty file');
  blob=new Blob([buffer],{type:pick.mime});}
 timings.encode=(performance.now()-mark)/1000;
 return{blob:blob,ext:pick.ext,timings:timings,streamed:!!opfsFile,
  engine:'fast',label:'Fast · '+pick.label+
   (opfsFile?' · streamed to device storage (OPFS), low memory':''),
  skippedAudio:mix.skipped};}
async function runExportRealtime(mime,p,bits,prog,progLabel){
 canvas.width=p.w;canvas.height=p.h;
 const stream=canvas.captureStream(expUI.fps);
 let ac=null,dest=null;
 try{ac=new (window.AudioContext||window.webkitAudioContext)();dest=ac.createMediaStreamDestination();
  const connect=el=>{if(!el._srcNode){el._srcNode=ac.createMediaElementSource(el);}el._srcNode.connect(dest);el._srcNode.connect(ac.destination);};
  project.audios.forEach(a=>{const m=mediaEls[a.id];if(m)connect(m.el);});
  project.clips.forEach(c=>{const m=mediaEls[c.id];if(m&&c.type==='video')connect(m.el);});
  overlays().forEach(o=>{const m=mediaEls[o.id];if(m&&o.type==='video')connect(m.el);});
  dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));}catch(e){/* video-only export */}
 const rec=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:bits.videoBps,audioBitsPerSecond:bits.audioBps}:undefined);
 const chunks=[];rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
 const done=new Promise(r=>rec.onstop=r);
 const dur=total();playhead=0;render(0);syncMedia(0,true);rec.start(250);
 const t0=performance.now();
 await new Promise(resolve=>{function frame(now){const t=(now-t0)/1000;
   if(exportCancel||t>=dur){resolve();return;}
   playhead=t;render(t,true);syncMedia(t,true);
   prog.value=Math.round(t/dur*100);
   progLabel.textContent='Realtime rendering '+H.fmtTime(t)+' of '+H.fmtTime(dur)+' — about '+Math.max(0,Math.ceil(dur-t))+'s left';
   requestAnimationFrame(frame);}requestAnimationFrame(frame);});
 syncMedia(dur,false);if(rec.state!=='inactive')rec.stop();await done;
 if(ac)ac.close().catch(()=>{});
 if(exportCancel){const e=new Error('cancelled');e.cancelled=true;throw e;}
 const type=mime.includes('mp4')?'video/mp4':'video/webm';
 return{blob:new Blob(chunks,{type}),ext:type.includes('mp4')?'mp4':'webm',
  engine:'realtime',label:'Realtime · '+(type.includes('mp4')?'MP4':'WebM'),skippedAudio:0};}
async function runExport(mime){
 if(exporting)return;exporting=true;exportCancel=false;pause();
 const p=resolvedPreset(),bits=H.effectiveBitrates(p,expUI.quality,expUI.fps);
 const est=exportEstimate(),dur=total();
 const btn=$('#startExport'),prog=$('#expProg'),out=$('#expOut'),
  progRow=$('#expProgRow'),progLabel=$('#expProgLabel');
 btn.disabled=true;btn.innerHTML=I('timer',18)+' Rendering…';
 prog.hidden=false;prog.value=0;progRow.hidden=false;out.innerHTML='';
 $('#modalClose').disabled=true;
 progLabel.textContent='Preparing…';
 await enqueueCover(async()=>{}); /* drain cover captures: they resize the canvas */
 if(exportCancel)progLabel.textContent='Cancelling…';
 const t0=performance.now();
 let result=null,fallbackNote='';
 try{
  if(expUI.engine!=='realtime'){
   progLabel.textContent='Checking fast export on this device…';
   const probed=await probeFastExport();
   if(probed.pick){
    try{result=await runExportFast(p,bits,prog,progLabel);}
    catch(e){
     if(e.cancelled)throw e;
     fallbackNote='Fast export hit a snag ('+(e.message||e)+'), so this export used realtime mode instead.';
     prog.value=0;}}
   else fallbackNote='Fast export is not available on this device at '+p.w+'×'+p.h+', so this export used realtime mode.';
  }
  if(!result)result=await runExportRealtime(mime,p,bits,prog,progLabel);
  const elapsed=(performance.now()-t0)/1000;
  lastExport={engine:result.engine,ext:result.ext,size:result.blob.size,
   streamed:!!result.streamed,
   elapsed:elapsed,duration:dur,speed:H.exportSpeed(dur,elapsed),
   skippedAudio:result.skippedAudio||0,fallback:!!fallbackNote,timings:result.timings||null};
  const url=URL.createObjectURL(result.blob);
  out.innerHTML='<p style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'+I('checkCircle',20)+
   ' Done — '+H.formatBytes(result.blob.size)+' '+result.ext.toUpperCase()+' for '+p.name+
   ' <span class="note">(estimated ≈ '+H.formatBytes(est)+')</span></p>'+
   '<p class="note">'+I(result.engine==='fast'?'zap':'timer',14)+'<span>'+result.label+
   ' · rendered in '+elapsed.toFixed(1)+'s for a '+H.fmtTime(dur)+' video'+
   (H.formatSpeed(dur,elapsed)?' — '+H.formatSpeed(dur,elapsed):'')+'.</span></p>'+
   (fallbackNote?'<p class="note">'+I('info',14)+'<span>'+fallbackNote+'</span></p>':'')+
   (result.engine==='fast'&&elapsed>dur?'<p class="note">'+I('info',14)+'<span>Fast mode was slower than realtime here — heavy filters/text on this device. Realtime mode may be quicker for this project.</span></p>':'')+
   (result.skippedAudio?'<p class="note">'+I('alert',14)+'<span>'+result.skippedAudio+' audio source(s) could not be decoded for the fast mix and are not in this file. Realtime mode keeps them if the browser can play them.</span></p>':'')+
   '<a href="'+url+'" download="'+H.exportFileName(project.name,p.id,result.ext)+'" style="text-decoration:none">'+
   '<button class="big">'+I('download',18)+' Download video</button></a>'+
   '<button class="ghost" id="expCoverBtn" style="width:100%;margin-top:8px">'+I('camera',17)+' Download cover JPG too</button>'+
   '<video src="'+url+'" controls style="width:100%;margin-top:12px;border-radius:12px"></video>';
  const cb=$('#expCoverBtn');if(cb)cb.onclick=()=>downloadCover();
 }catch(e){
  if(e.cancelled){
   lastExport={engine:'cancelled',duration:dur};
   out.innerHTML='<p class="note">'+I('info',14)+'<span>Export cancelled — nothing was saved. Your project is untouched.</span></p>';
  }else{
   out.innerHTML='<p class="note">'+I('alert',14)+'<span>Export failed: '+(e.message||e)+'. Try Realtime mode, or a smaller preset.</span></p>';
  }}
 progRow.hidden=true;$('#modalClose').disabled=false;
 btn.disabled=false;btn.innerHTML=I('rotate',18)+' Export again';exporting=false;
 applyAspect();playhead=0;render(0);syncMedia(0,false);}


/* ---------- Day 14: project safety & performance ---------- */
const healthState={storage:null,storageAt:0,mediaBytes:null,
 mediaSig:'',recovery:null,lastSig:'',busy:false};
async function refreshStorageEstimate(){
 if(Date.now()-healthState.storageAt<30000)return;
 healthState.storageAt=Date.now();
 try{if(navigator.storage&&navigator.storage.estimate){
  const est=await navigator.storage.estimate();
  healthState.storage={usage:est.usage||0,quota:est.quota||0};
  renderHealth(true);}}catch(e){}}
async function refreshMediaBytes(){
 if(!project)return;
 const ids=H.projectMediaIds(project);
 const sig=ids.join(',');
 if(sig===healthState.mediaSig)return;
 healthState.mediaSig=sig;
 let totalBytes=0;
 for(const id of ids){const b=await blobGet(id);
  if(b)totalBytes+=b.size||0;}
 healthState.mediaBytes=totalBytes;renderHealth(true);}
function healthSignals(){
 return{fps:perfState.frames>20?perfState.fps:0,
  deviceMemory:navigator.deviceMemory||null,
  cores:navigator.hardwareConcurrency||null,
  usage:healthState.storage?healthState.storage.usage:0,
  quota:healthState.storage?healthState.storage.quota:0,
  clipCount:project?project.clips.length:0,
  mediaBytes:healthState.mediaBytes||0};}
function renderHealth(force){
 const box=$('#healthBody');if(!box||!project)return;
 const sig=healthSignals();
 const key=[previewQualityId,project.aspect,sig.clipCount,
  Math.round((sig.fps||0)/5),sig.usage,sig.quota,
  sig.mediaBytes,healthState.recovery?'rec':''].join('|');
 if(!force&&key===healthState.lastSig)return;
 healthState.lastSig=key;
 refreshStorageEstimate();refreshMediaBytes();
 const size=H.previewSize(project.aspect,previewQualityId);
 const suggestion=H.suggestPreviewQuality(sig);
 const rows=H.perfBudget(sig);
 const rec=healthState.recovery;
 box.innerHTML=
  '<div class="propHead">'+I('gauge',15)+' Preview quality (proxy)</div>'+
  '<div class="pqGrid" role="group" aria-label="Preview quality">'+
  H.PREVIEW_QUALITIES.map(q=>{const s=H.previewSize(project.aspect,q.id);
   return '<button class="pqCard'+(q.id===previewQualityId?' on':'')+
    '" data-pq="'+q.id+'" title="'+esc(q.note)+'" aria-pressed="'+
    (q.id===previewQualityId)+'">'+I(q.icon,20)+'<b>'+q.name+'</b><small>'+
    s.w+'×'+s.h+'</small></button>';}).join('')+'</div>'+
  '<p class="note">'+I('info',14)+'<span>Preview is rendering at '+
   size.w+'×'+size.h+'. Lower quality only makes editing smoother — '+
   'exports and cover images always render at full preset size.</span></p>'+
  (suggestion.id!==previewQualityId?
   '<p class="note">'+I('sparkles',14)+'<span>'+esc(suggestion.reason)+
   '</span></p><button class="ghost" id="pqSuggest" style="width:100%">'+
   I('gauge',16)+' Use '+H.previewQuality(suggestion.id).name+
   ' preview</button>':
   '<p class="note">'+I('checkCircle',14)+'<span>'+esc(suggestion.reason)+
   '</span></p>')+
  '<div class="propHead">'+I('activity',15)+' This device</div>'+
  '<div class="perfRows">'+rows.map(r=>
   '<div class="perfRow '+r.level+'"><span class="perfDot"></span><div>'+
   '<b>'+esc(r.label)+'</b> <span class="perfVal">'+esc(r.value)+
   '</span><small>'+esc(r.note)+'</small></div></div>').join('')+'</div>'+
  '<div class="propHead">'+I('archive',15)+' Project backup file</div>'+
  '<p class="note">'+I('info',14)+'<span>Download this whole edit — '+
   'timeline plus media — as one backup file. Keep it safe, move it to '+
   'another device, or import it back later. The file is about a third '+
   'bigger than your media, so big videos make big backups.</span></p>'+
  '<div class="row"><button class="ghost" id="projExport" style="flex:1">'+
   I('download',16)+' Download backup</button>'+
   '<button class="ghost" id="projImportBtn" style="flex:1">'+
   I('upload',16)+' Import backup</button></div>'+
  '<input type="file" id="projImport" accept=".json,.cutlab.json,application/json" hidden>'+
  '<div class="propHead">'+I('history',15)+' Crash recovery</div>'+
  '<p class="note">'+I('shield',14)+'<span>'+(rec?
   'A recovery copy from '+new Date(rec.savedAt).toLocaleString()+
   ' is kept on this device. If CutLab ever closes unexpectedly, '+
   'you will be offered it on the next visit.':
   'A second autosave copy is kept on this device as you edit. '+
   'If CutLab ever closes unexpectedly, you will be offered it '+
   'on the next visit.')+'</span></p>'+
  (rec?'<button class="ghost" id="recRestore" style="width:100%">'+
   I('history',16)+' Restore recovery copy</button>':'')+
  '<div class="propHead">'+I('compass',15)+' Guided tour</div>'+
  '<button class="ghost" id="tourStart" style="width:100%">'+
   I('compass',16)+' Take the one-minute tour</button>';
 $$('#healthBody [data-pq]').forEach(b=>b.onclick=()=>{
  setPreviewQuality(b.dataset.pq);
  toast(H.previewQuality(b.dataset.pq).name+' preview — exports stay full quality','gauge');});
 const sug=$('#pqSuggest');
 if(sug)sug.onclick=()=>{setPreviewQuality(suggestion.id);
  toast(H.previewQuality(suggestion.id).name+' preview on','gauge');};
 $('#projExport').onclick=()=>exportProjectFile();
 const imp=$('#projImport');
 $('#projImportBtn').onclick=()=>imp.click();
 imp.onchange=()=>{const f=imp.files[0];imp.value='';
  if(f)importProjectFile(f);};
 const rr=$('#recRestore');
 if(rr)rr.onclick=()=>restoreRecovery();
 $('#tourStart').onclick=()=>startTour();}
async function blobToBase64(blob){
 const buf=new Uint8Array(await blob.arrayBuffer());
 let bin='';
 for(let i=0;i<buf.length;i+=32768)
  bin+=String.fromCharCode.apply(null,buf.subarray(i,i+32768));
 return btoa(bin);}
function base64ToBlob(data,type){
 const bin=atob(data);const buf=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);
 return new Blob([buf],{type:type||'application/octet-stream'});}
async function buildProjectBackup(){
 const byId={};
 [...project.clips,...overlays(),...project.audios].forEach(it=>{
  if(it&&it.id&&it.type!=='sample')byId[it.id]=it;});
 const media=[];let missing=0;
 for(const id of H.projectMediaIds(project)){
  const blob=await blobGet(id);
  if(!blob){missing++;continue;}
  media.push({id:id,name:byId[id]?byId[id].name:'',
   type:blob.type||'',data:await blobToBase64(blob)});}
 return{file:H.buildProjectFile(project,media),missing:missing};}
async function exportProjectFile(){
 if(healthState.busy)return;healthState.busy=true;
 try{
  toast('Packing your project backup…','archive');
  const built=await buildProjectBackup();
  const blob=new Blob([JSON.stringify(built.file)],
   {type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=H.projectFileName(project.name);
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
  toast('Backup downloaded ('+H.formatBytes(blob.size)+')'+
   (built.missing?(' — warning: '+built.missing+
    ' media file(s) were missing on this device and are not inside'):''),
   built.missing?'alert':'checkCircle');
 }catch(e){toast('Backup failed: '+(e.message||e),'alert');}
 healthState.busy=false;}
async function importProjectBackup(obj){
 const check=H.validateProjectFile(obj);
 if(!check.ok)throw new Error(check.errors.join(' '));
 const remapped=H.remapProjectIds(check.project);
 for(const m of check.media){
  const newId=remapped.idMap[m.id];
  if(newId)await blobSet(newId,base64ToBlob(m.data,m.type));}
 snapshot();
 project=remapped.project;
 if(!project.overlays)project.overlays=[];
 if(!project.texts)project.texts=[];
 if(!project.audios)project.audios=[];
 mediaEls={};playhead=0;
 sel={kind:'clip',id:project.clips[0]?project.clips[0].id:null};
 await ensureMedia();refresh();save();
 return check;}
async function importProjectFile(file){
 if(healthState.busy)return;healthState.busy=true;
 try{
  toast('Reading backup…','archive');
  const obj=JSON.parse(await file.text());
  const check=await importProjectBackup(obj);
  toast('Imported "'+project.name+'" ('+
   H.formatBytes(check.mediaBytes)+' of media)'+
   (check.missing.length?(' — '+check.missing.length+
    ' media file(s) were not in the backup'):''),
   check.missing.length?'alert':'checkCircle');
 }catch(e){
  toast('Import failed: '+(e.message||e),'alert');}
 healthState.busy=false;}
async function restoreRecovery(){
 const rec=healthState.recovery||await kvGet('recovery');
 if(!rec||!rec.project){toast('No recovery copy found','info');return;}
 snapshot();project=rec.project;
 if(!project.overlays)project.overlays=[];
 mediaEls={};playhead=0;
 sel={kind:'clip',id:project.clips[0]?project.clips[0].id:null};
 await ensureMedia();refresh();save();
 $('#recoveryBanner').hidden=true;
 toast('Recovery copy restored — undo brings back what you had','history');}
async function checkRecovery(sessionClean){
 const rec=await kvGet('recovery');
 healthState.recovery=rec&&rec.project?rec:null;
 const decision=H.recoveryDecision(
  {sessionClean:sessionClean,recovery:rec,current:project});
 if(!decision.show)return decision;
 const banner=$('#recoveryBanner');
 banner.innerHTML=I('history',20)+'<span><b>Welcome back.</b> '+
  (decision.reason==='unclean-shutdown'?
   'CutLab did not close cleanly last time. ':'')+
  'A recovery copy of "'+esc(rec.project.name||'your project')+
  '" from '+new Date(decision.savedAt).toLocaleString()+
  ' is saved on this device.</span>'+
  '<button class="primary" id="recBannerRestore">'+I('history',16)+
  ' Restore it</button><button class="ghost" id="recBannerDismiss">'+
  I('x',16)+' Keep current</button>';
 banner.hidden=false;
 $('#recBannerRestore').onclick=()=>restoreRecovery();
 $('#recBannerDismiss').onclick=()=>{banner.hidden=true;};
 return decision;}
/* ---- guided tour ---- */
const tourState={step:-1};
function renderTourPrompt(){
 const box=$('#tourPrompt');if(!box)return;
 let done=false;
 try{done=!!localStorage.getItem('cutlab-tour-done');}catch(e){}
 if(done){box.hidden=true;return;}
 box.innerHTML=I('compass',26)+'<div style="flex:1;min-width:0">'+
  '<b>New to CutLab?</b><small>One minute, seven stops — media, '+
  'timeline, magic tools, export, and keeping your work safe.</small></div>'+
  '<div class="row"><button class="primary" id="tourPromptStart">'+
  I('play',15)+' Tour</button><button class="ghost" id="tourPromptSkip" '+
  'aria-label="Dismiss tour prompt">'+I('x',15)+'</button></div>';
 box.hidden=false;
 $('#tourPromptStart').onclick=()=>startTour();
 $('#tourPromptSkip').onclick=()=>{
  try{localStorage.setItem('cutlab-tour-done','dismissed');}catch(e){}
  box.hidden=true;};}
function startTour(){tourState.step=0;showTourStep();}
function endTour(finished){
 tourState.step=-1;$('#tourOverlay').hidden=true;
 try{localStorage.setItem('cutlab-tour-done',
  finished?'finished':'skipped');}catch(e){}
 renderTourPrompt();
 if(finished)toast('Tour done — the sample project is yours to play with','compass');}
function showTourStep(){
 const steps=H.TOUR_STEPS,step=steps[tourState.step];
 if(!step){endTour(true);return;}
 if(step.tab){const btn=document.querySelector(
  '#tabs button[data-tab="'+step.tab+'"]');
  if(btn&&!btn.classList.contains('on'))btn.click();}
 const overlay=$('#tourOverlay');
 overlay.innerHTML='<div class="tourSpot" id="tourSpot"></div>'+
  '<div class="tourCard" role="dialog" aria-label="CutLab tour">'+
  '<div class="tourIcon">'+I(step.icon,24)+'</div>'+
  '<h3>'+esc(step.title)+'</h3><p>'+esc(step.body)+'</p>'+
  '<div class="tourDots">'+steps.map((s,i)=>
   '<i class="'+(i===tourState.step?'on':'')+'"></i>').join('')+'</div>'+
  '<div class="tourBtns"><button class="ghost" id="tourSkip">'+
  'Skip tour</button><div class="spacer"></div>'+
  (tourState.step>0?'<button class="ghost" id="tourBack">'+
   I('chevronLeft',16)+' Back</button>':'')+
  '<button class="primary" id="tourNext">'+
  (tourState.step===steps.length-1?'Finish':
   'Next '+I('chevronRight',16))+'</button></div></div>';
 overlay.hidden=false;
 const place=()=>{
  const target=step.target&&document.querySelector(step.target);
  const spot=$('#tourSpot');
  if(!target||!spot){if(spot)spot.hidden=true;return;}
  target.scrollIntoView({block:'nearest'});
  const r=target.getBoundingClientRect();
  spot.style.left=Math.max(4,r.left-5)+'px';
  spot.style.top=Math.max(4,r.top-5)+'px';
  spot.style.width=Math.min(innerWidth-8,r.width+10)+'px';
  spot.style.height=Math.min(innerHeight-8,r.height+10)+'px';};
 requestAnimationFrame(place);
 $('#tourSkip').onclick=()=>endTour(false);
 const back=$('#tourBack');
 if(back)back.onclick=()=>{tourState.step--;showTourStep();};
 $('#tourNext').onclick=()=>{
  if(tourState.step>=steps.length-1)endTour(true);
  else{tourState.step++;showTourStep();}};
 $('#tourNext').focus();}


/* ---------- projects modal ---------- */
function openModal(title,html,cls){$('#modalTitle').textContent=title;$('#modalBody').innerHTML=html;
 document.querySelector('#modal .sheet').className='sheet'+(cls?' '+cls:'');$('#modal').hidden=false;}
$('#modalClose').onclick=()=>$('#modal').hidden=true;
$('#projectsBtn').onclick=async()=>{const list=(await kvGet('projects'))||[];
 openModal('Projects','<button class="big" id="newProj">'+I('filePlus',18)+' New project</button><div style="height:12px"></div>'+
  (list.length?list.map(p=>'<div class="proj"><div><b>'+p.name+'</b><div class="note">'+new Date(p.updated).toLocaleString()+'</div></div>'+
   '<div class="row"><button data-open="'+p.id+'">'+I('folder',16)+' Open</button><button data-del="'+p.id+'" title="Delete project" aria-label="Delete project">'+I('trash',16)+'</button></div></div>').join('')
   :emptyState('folder','No saved projects yet. Your work autosaves here as you edit.')));
 $('#newProj').onclick=async()=>{snapshot();project=blankProject();mediaEls={};playhead=0;sel={kind:'clip',id:null};refresh();save();$('#modal').hidden=true;};
 $$('#modalBody [data-open]').forEach(b=>b.onclick=async()=>{const p=await kvGet('project:'+b.dataset.open);
  if(p){project=p;mediaEls={};playhead=0;await ensureMedia();refresh();}$('#modal').hidden=true;});
 $$('#modalBody [data-del]').forEach(b=>b.onclick=async()=>{let l=(await kvGet('projects'))||[];
  l=l.filter(p=>p.id!==b.dataset.del);await kvSet('projects',l);$('#projectsBtn').click();});};

/* ---------- keyboard shortcuts ---------- */
$('#keysBtn').onclick=()=>openModal('Keyboard shortcuts',
 '<div class="kbdTable">'+
 '<span><kbd>Space</kbd></span><span>Play / pause</span>'+
 '<span><kbd>S</kbd></span><span>Split clip at playhead</span>'+
 '<span><kbd>D</kbd></span><span>Duplicate selection</span>'+
 '<span><kbd>T</kbd></span><span>Minimise / show timeline</span>'+
 '<span><kbd>Delete</kbd></span><span>Delete selection</span>'+
 '<span><kbd>←</kbd> <kbd>→</kbd></span><span>Seek 1s (Shift = 5s)</span>'+
 '<span><kbd>Ctrl+Z</kbd></span><span>Undo</span>'+
 '<span><kbd>Ctrl+Y</kbd></span><span>Redo</span></div>');
document.addEventListener('keydown',e=>{
 const tag=(e.target&&e.target.tagName)||'';
 if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||e.target.isContentEditable)return;
 if(e.code==='Space'){e.preventDefault();playing?pause():play();}
 else if(e.key==='s'||e.key==='S')$('#splitBtn').click();
 else if(e.key==='d'||e.key==='D')$('#dupBtn').click();
 else if((e.key==='t'||e.key==='T')&&!e.ctrlKey&&!e.metaKey&&!e.altKey)
  setTlCollapsed(!tlLayout.collapsed,true);
 else if(e.key==='Delete'||e.key==='Backspace')$('#delBtn').click();
 else if(e.key==='ArrowLeft'){pause();playhead=H.clamp(playhead-(e.shiftKey?5:1),0,total());render(playhead);syncMedia(playhead,false);}
 else if(e.key==='ArrowRight'){pause();playhead=H.clamp(playhead+(e.shiftKey?5:1),0,total());render(playhead);syncMedia(playhead,false);}
 else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?$('#redoBtn').click():$('#undoBtn').click();}
 else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();$('#redoBtn').click();}
 else if(e.key==='Escape'){$('#modal').hidden=true;
  if(tourState.step>=0)endTour(false);}});

/* ---------- init ---------- */
(async function init(){
 await loadLuts(); /* Day 12: imported .cube library */
 const last=await kvGet('lastProject');
 const saved=last&&await kvGet('project:'+last);
 if(saved&&saved.clips&&saved.clips.length){project=saved;await ensureMedia();
  sel={kind:'clip',id:project.clips[0].id};refresh();}
 else await loadSample();
 renderTemplates();renderMyTemplates();
 /* Day 14: tour prompt + crash-recovery check. The session flag
    is set to open now and back to clean on pagehide; a crash or
    killed tab leaves it open, which is the recovery signal. */
 renderTourPrompt();renderHealth(true);
 let prevSession=null;
 try{prevSession=localStorage.getItem('cutlab-session');
  localStorage.setItem('cutlab-session','open');}catch(e){}
 addEventListener('pagehide',()=>{
  try{localStorage.setItem('cutlab-session','clean');}catch(e){}});
 checkRecovery(prevSession==='open'?false:
  prevSession==='clean'?true:null).catch(()=>{});
 if('serviceWorker' in navigator)navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (r) { r.update().catch(function () {}); }).catch(()=>{});
 window.__cutlab={get project(){return project;},render,total,loadSample,
  setPlayhead:t=>{playhead=t;render(t);},get playhead(){return playhead;},
  get playing(){return playing;},helpers:H,
  silence:{analyse:analyseSilence,apply:applySilence,state:()=>sil},
  beats:{analyse:analyseBeats,autoCut:applyAutoCut,times:beatTimeList,state:()=>beatUI},
  exports:{state:()=>expUI,estimate:exportEstimate,preset:resolvedPreset,downloadCover,probe:probeFastExport,last:()=>lastExport},
  captions:{applyTranscript,importText:importSubtitleText,state:()=>capUI,
   srt:()=>H.cuesToSrt(captions().cues),vtt:()=>H.cuesToVtt(captions().cues)},
  overlays:{list:overlays,renderProps:renderOverlayProps},
  keyframes:{ui:kfUI,panel:kfPanelHtml},
  reframe:{ui:rfUI,panel:reframePanelHtml,run:runReframe,
   scan:scanReframeClip,capture:captureSourceFrame,
   dims:clipSourceDims,setFocus:setManualFocus},
  tracking:{ui:trackUI,models:trackModels,panel:trackPanelHtml,
   run:runTracking,loadModel:loadTrackModel,
   capture:captureTrackFrame},
 background:{seg:()=>seg,panel:bgPanelHtml,loadSegmenter,segmentItem,bgOf},
  templates:{load:loadTemplate,render:renderTemplates,preview:openTemplatePreview,
   slots:()=>H.templateSlots(project),state:()=>({category:tplCategory,query:tplQuery,
   sort:tplSort,favourites:[...tplFavourites],brand:{...brandKit},
   preview:tplPreviewState?{id:tplPreviewState.id,scene:tplPreviewState.scene,
   playing:tplPreviewState.playing}:null})},
  firstEdit:{state:()=>H.firstEditState(project),render:renderFirstEdit},
  timelineLayout:{state:()=>({...tlLayout}),
   setCollapsed:setTlCollapsed,apply:applyTlLayout},
  audio:{analyseDuck,addSfx,previewSfx,makeSfxBlob,normalizeTarget,polishTarget,fx:audioFx},
  speed:{panel:speedPanelHtml,bind:bindSpeedPanel,buildMix:buildAudioMix,setBlob:blobSet},
 colour:{render:renderColourPanel,bakedFor:bakedFor,
   luts:()=>lutLib,importLutText:importLutText,
   autoEnhance:autoEnhanceClip,match:matchClipColour,
   state:()=>colourUI,glOk:()=>!!initGl(),gradeOf:gradeOf},
 transcript:{state:()=>txUI,cut:applyTranscriptCut,selectFillers,
   render:renderTranscriptPanel,words:transcriptWords},
  health:{state:()=>healthState,render:()=>renderHealth(true),
   signals:healthSignals,setQuality:setPreviewQuality,
   quality:()=>previewQualityId,perf:()=>perfState,
   buildBackup:buildProjectBackup,importBackup:importProjectBackup,
   checkRecovery:checkRecovery,restoreRecovery:restoreRecovery,
   startTour:startTour,endTour:endTour,tourState:()=>tourState}};
 const boot=$('#bootLoader');boot.classList.add('done');setTimeout(()=>boot.remove(),450);
})();

/* SW update: reload once when a new version takes over. */
if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
  var __hadSW = !!navigator.serviceWorker.controller, __relSW = false;
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (__hadSW && !__relSW) { __relSW = true; location.reload(); }
  });
}
