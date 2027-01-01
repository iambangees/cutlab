const H=require('./site/helpers.js');let pass=0,fail=0;
function ok(n,c){c?pass++:fail++;console.log((c?'PASS':'FAIL')+' — '+n);}
ok('fmtTime',H.fmtTime(65.25)==='1:05.2'&&H.fmtTime(0)==='0:00.0');
const clips=[{id:'a',trimStart:0,trimEnd:4,speed:1},{id:'b',trimStart:2,trimEnd:8,speed:2}];
ok('clipDur speed',H.clipDur(clips[1])===3);
ok('totalDur',H.totalDur(clips)===7);
const at=H.clipAt(clips,5);ok('clipAt',at.clip.id==='b'&&at.local===1);
ok('sourceTime',H.sourceTime(clips[1],1)===4);
const sp=H.splitClip(clips[0],1.5,'x');ok('split',sp&&sp[0].trimEnd===1.5&&sp[1].trimStart===1.5&&sp[1].id==='x');
ok('split edge null',H.splitClip(clips[0],0.01,'x')===null);
const tr=H.trimClip({trimStart:1,trimEnd:5,duration:6,speed:1},'right',2);ok('trim clamp duration',tr.trimEnd===6);
const tr2=H.trimClip({trimStart:1,trimEnd:5,duration:6,speed:2},'left',0.5);ok('trim speed-aware',tr2.trimStart===2);
ok('filter vivid',H.filterString({preset:'vivid',adj:{}}).includes('saturate(1.500)'));
ok('filter mono+blur',H.filterString({preset:'mono',adj:{blur:3}}).includes('saturate(0.000)')&&H.filterString({preset:'mono',adj:{blur:3}}).includes('blur(3px)'));
ok('transition null early',H.transitionMix(1,3,'crossfade')===null);
const mix=H.transitionMix(2.75,3,'crossfade');ok('transition p',mix&&Math.abs(mix.p-.5)<.01);
ok('textAnim pop',H.textAnim('pop',.2,2).scale>0.6);
ok('textAnim typewriter',H.textAnim('typewriter',.6,3).chars===.5);
ok('aspect 9:16',JSON.stringify(H.aspectSize('9:16',720))==='{"w":406,"h":720}');
ok('aspect 16:9',H.aspectSize('16:9',1080).w===1080);
const r=H.coverRect(100,100,200,100,1);ok('coverRect',r.w===200&&r.h===200&&r.y===-50);
ok('fadeGain',H.fadeGain(.5,4,1,1)===.5&&H.fadeGain(2,4,1,1)===1&&H.fadeGain(3.5,4,1,1)===.5);
ok('snap',H.snapTime(1.05,[0,1,2],.15)===1&&H.snapTime(1.4,[0,1,2],.15)===1.4);
/* v2: icon system */
const iconNames=Object.keys(H.ICONS);
ok('icon registry >=44 icons',iconNames.length>=44);
const REQUIRED=['play','pause','scissors','trash','copy','undo','redo','upload','download','type','sticker','music','sliders','gauge','volume','volumeX','aspect','zoomIn','zoomOut','maximize','check','x','plus','layers','wand','transition','palette','save','folder','chevronDown','film','sparkles','keyboard','trim','audioLines'];
ok('all required UI icons present',REQUIRED.every(n=>H.ICONS[n]));
ok('icon() renders svg 24 grid currentColor',(()=>{const s=H.icon('play',24);return s.includes('<svg')&&s.includes('viewBox="0 0 24 24"')&&s.includes('stroke="currentColor"')&&s.includes('stroke-width="1.8"')&&s.includes('width="24"');})());
ok('icon fallback for unknown name',H.icon('nope').includes('<svg'));
const EMOJI=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
ok('no emoji inside icon markup',iconNames.every(n=>!EMOJI.test(H.ICONS[n])));
/* v2: text styles + fonts */
ok('text styles >=12',H.TEXT_STYLES.length>=12);
ok('text style ids unique',new Set(H.TEXT_STYLES.map(s=>s.id)).size===H.TEXT_STYLES.length);
ok('fonts >=6 stacks',H.FONTS.length>=6&&H.FONTS.every(f=>f.stack.includes(',')));
ok('every style font exists',H.TEXT_STYLES.every(s=>H.FONTS.some(f=>f.id===s.font)));
ok('gradient styles have 2 stops',H.TEXT_STYLES.filter(s=>s.gradient).every(s=>s.gradient.length===2&&s.gradient.every(c=>c[0]==='#')));
const tx0={id:'t',text:'Hello',start:1,dur:2,x:.5,y:.5,size:56,color:'#fff',bg:false,anim:'fade',kind:'text'};
const txN=H.applyTextStyle(tx0,'neon-glow');
ok('applyTextStyle neon',txN.style==='neon-glow'&&txN.font==='grotesk'&&txN.anim==='fade'&&txN.color==='#a5f3fc'&&txN.text==='Hello'&&txN.start===1);
const txP=H.applyTextStyle(tx0,'pill-label');
ok('applyTextStyle pill sets bg',txP.bg===true&&H.textStyle('pill-label').bgColor==='#7c5cff');
const txG=H.applyTextStyle(tx0,'gradient');
ok('applyTextStyle gradient keeps stops',H.textStyle(txG.style).gradient[0]==='#ff4d8d'&&txG.colorCustom===false);
ok('applyTextStyle unknown id is no-op copy',H.applyTextStyle(tx0,'nope').text==='Hello');
ok('outline style transparent fill',H.textStyle('outline').fill==='transparent');
/* v2: sticker shapes */
ok('sticker shapes >=12',H.STICKER_SHAPES.length>=12);
ok('sticker paths are path data',H.STICKER_SHAPES.every(s=>s.paths.length>=1&&s.paths.every(d=>/^M[\d.]/.test(d))));
ok('sticker colours >=6 hex',H.STICKER_COLORS.length>=6&&H.STICKER_COLORS.every(c=>/^#[0-9a-f]{6}$/i.test(c)));
ok('burstPath closed',H.burstPath(12,11,7.6).endsWith('Z'));
/* v2: transitions/effects/filters */
ok('transitions expanded',H.TRANSITIONS.length>=9&&['wipe','circle','blur','glitch','flash'].every(t=>H.TRANSITIONS.includes(t)));
ok('transitionMix glitch p',Math.abs(H.transitionMix(2.75,3,'glitch').p-.5)<.01);
ok('clip effects listed',H.CLIP_EFFECTS.includes('kenburns')&&H.CLIP_EFFECTS.includes('shake'));
ok('filter presets = 10',Object.keys(H.PRESETS).length===10);
ok('filter noir mono high contrast',H.filterString({preset:'noir',adj:{}}).includes('saturate(0.000)')&&H.filterString({preset:'noir',adj:{}}).includes('contrast(1.450)'));
ok('textAnim bounce',H.textAnim('bounce',.2,2).dy<=0);
/* Day 1: silence detection */
function synth(parts,sr){sr=sr||16000;const total=parts.reduce((a,p)=>a+p[0],0);
 const buf=new Float32Array(Math.round(total*sr));let t=0;
 for(const[dur,amp]of parts){const n=Math.round(dur*sr);
  for(let i=0;i<n;i++)buf[Math.round(t*sr)+i]=amp*Math.sin(2*Math.PI*220*(t+i/sr));
  t+=dur;}
 return buf;}
/* 2s voice, 1.5s silence, 2s voice, 1s silence, 0.5s voice = 7s */
const voice=synth([[2,.5],[1.5,0],[2,.5],[1,0],[.5,.5]]);
const det=H.detectSilences(voice,16000,{thresholdDb:-40,minSilence:.5,keepGap:.12});
ok('detect finds 2 silences',det.silences.length===2,JSON.stringify(det.silences));
ok('silence 1 bounds shrunk by keepGap',Math.abs(det.silences[0].start-2.12)<.04&&Math.abs(det.silences[0].end-3.38)<.04);
ok('silence 2 bounds',Math.abs(det.silences[1].start-5.62)<.04&&Math.abs(det.silences[1].end-6.38)<.04);
ok('removed total ~2.02s',Math.abs(det.removed-2.02)<.08,'removed='+det.removed);
ok('keeps complement = 3 pieces',det.keeps.length===3&&Math.abs(det.keeps.reduce((a,k)=>a+k.end-k.start,0)-(7-det.removed))<.01);
ok('minSilence filters short pause',H.detectSilences(synth([[1,.5],[.3,0],[1,.5]]),16000,{minSilence:.5}).silences.length===0);
ok('minSilence .2 catches short pause',H.detectSilences(synth([[1,.5],[.3,0],[1,.5]]),16000,{minSilence:.2,keepGap:.05}).silences.length===1);
ok('edge silence trims fully (no leading pad)',(()=>{const d=H.detectSilences(synth([[1,0],[2,.5],[1,0]]),16000,{keepGap:.12});
 return d.silences.length===2&&d.silences[0].start===0&&Math.abs(d.silences[1].end-4)<.04;})());
ok('quiet room tone below threshold counts silent',H.detectSilences(synth([[1,.5],[1,.002],[1,.5]]),16000,{thresholdDb:-40,minSilence:.5}).silences.length===1);
ok('louder threshold treats quiet speech as silence',H.detectSilences(synth([[1,.5],[1,.02],[1,.5]]),16000,{thresholdDb:-30,minSilence:.5}).silences.length===1);
ok('gentle threshold keeps quiet speech',H.detectSilences(synth([[1,.5],[1,.02],[1,.5]]),16000,{thresholdDb:-48,minSilence:.5}).silences.length===0);
ok('all silence -> no keeps',(()=>{const d=H.detectSilences(synth([[3,0]]),16000,{});return d.keeps.length===0&&Math.abs(d.removed-3)<.05;})());
ok('no silence -> one keep',(()=>{const d=H.detectSilences(synth([[3,.5]]),16000,{});return d.silences.length===0&&d.keeps.length===1;})());
ok('range start/end respected',(()=>{const d=H.detectSilences(voice,16000,{start:1,end:6,keepGap:0,minSilence:.5});
 return d.silences.length===2&&Math.abs(d.duration-5)<.01;})());
ok('rmsDb',Math.abs(H.rmsDb(1))<.001&&Math.abs(H.rmsDb(.1)+20)<.01&&H.rmsDb(0)<-100);
ok('silence presets = 3 ordered tightness',H.SILENCE_PRESETS.length===3&&H.SILENCE_PRESETS[0].thresholdDb<H.SILENCE_PRESETS[2].thresholdDb);
/* apply to clips + ripple maths */
let uidN=0;const uidFn=()=>'new'+(++uidN);
const mainClips=[{id:'v1',type:'video',name:'Talk',duration:7,trimStart:0,trimEnd:7,speed:1,transition:'crossfade'},
 {id:'v2',type:'sample',name:'Outro',duration:3,trimStart:0,trimEnd:3,speed:1,transition:'none'}];
const applied=H.applySilenceToClips(mainClips,{v1:det.keeps},uidFn);
ok('apply splits clip into pieces + outro',applied.clips.length===4);
ok('first piece keeps original id',applied.clips[0].id==='v1'&&applied.clips[1].id!== 'v1');
ok('intermediate pieces transition none, last keeps original',
 applied.clips[0].transition==='none'&&applied.clips[1].transition==='none'&&applied.clips[2].transition==='crossfade');
ok('applied removed matches detection',Math.abs(applied.removed-det.removed)<.01);
ok('new total duration',Math.abs(H.totalDur(applied.clips)-(10-det.removed))<.02);
ok('pieces provenance for blob copy',applied.pieces.length===3&&applied.pieces.every(p=>p.fromId==='v1'));
ok('mapTime inside keep',Math.abs(H.mapTimelineTime(applied.segments,1)-1)<.01);
ok('mapTime inside cut jumps to next keep',Math.abs(H.mapTimelineTime(applied.segments,2.8)-2.12)<.04);
ok('mapTime after cuts shifted',Math.abs(H.mapTimelineTime(applied.segments,8)-(8-det.removed))<.04);
const rr=H.remapRange(applied.segments,6,2); /* text 6-8 spans second cut end + outro */
ok('remapRange spans cut compresses',rr&&Math.abs(rr.dur-(2-(6.38-6)))<.06&&Math.abs(rr.trimHead-(6.38-6))<.06,JSON.stringify(rr));
const rr2=H.remapRange(applied.segments,2.5,2); /* starts inside first silence */
ok('remapRange head trim reported',rr2&&Math.abs(rr2.trimHead-(3.38-2.5))<.06&&Math.abs(rr2.start-2.12)<.04);
ok('remapRange fully cut -> null',H.remapRange(applied.segments,2.4,.8)===null);
ok('speed-aware apply',(()=>{const c=[{id:'s',type:'video',duration:7,trimStart:0,trimEnd:7,speed:2,transition:'none'}];
 const a=H.applySilenceToClips(c,{s:det.keeps},uidFn);
 return Math.abs(H.totalDur(a.clips)-(7-det.removed)/2)<.02&&Math.abs(a.removed-det.removed/2)<.02;})());
/* Day 2: beat detection */
function kickTrack(bpm,secs,hats,off){const sr=16000,buf=new Float32Array(secs*sr),beat=60/bpm;
 for(let t=off||0;t<secs;t+=beat){
  for(let i=0;i<sr*0.15;i++){const x=i/sr,idx=Math.floor(t*sr)+i;
   if(idx<buf.length)buf[idx]+=Math.sin(2*Math.PI*(150-700*x)*x)*Math.exp(-x*28)*0.9;}
  if(hats){const ht=t+beat/2;
   for(let i=0;i<sr*0.04;i++){const x=i/sr,idx=Math.floor(ht*sr)+i;
    if(idx<buf.length)buf[idx]+=(Math.random()*2-1)*Math.exp(-x*90)*0.25;}}}
 return buf;}
const bd112=H.detectBeats(kickTrack(112,12,true,0),16000,{});
ok('beat 112bpm with hats detected',Math.abs(bd112.bpm-112)<2,'bpm='+bd112.bpm);
ok('beat at 0 found, count 23',bd112.beats.length===23&&Math.abs(bd112.beats[0])<0.02,'n='+bd112.beats.length+' first='+bd112.beats[0]);
ok('beat spacing ~0.536',Math.abs((bd112.beats[5]-bd112.beats[4])-60/112)<0.02);
ok('beat confidence high on kicks',bd112.confidence>0.5,'conf='+bd112.confidence);
const bd120=H.detectBeats(kickTrack(120,12,false,0.23),16000,{});
ok('beat 120bpm offset phase',Math.abs(bd120.bpm-120)<2&&Math.abs(bd120.beats[0]-0.23)<0.02);
const bd90=H.detectBeats(kickTrack(90,12,true,0.1),16000,{});
ok('beat 90bpm not doubled by hats',Math.abs(bd90.bpm-90)<3,'bpm='+bd90.bpm);
const bd140=H.detectBeats(kickTrack(140,12,true,0),16000,{});
ok('beat 140bpm detected',Math.abs(bd140.bpm-140)<3,'bpm='+bd140.bpm);
ok('silence has no beat',H.detectBeats(new Float32Array(16000*5),16000,{}).beats.length===0);
ok('too-short audio has no beat',H.detectBeats(kickTrack(120,1,false,0),16000,{}).beats.length===0);
ok('beat range start/end respected',(()=>{const d=H.detectBeats(kickTrack(120,12,false,0),16000,{start:2,end:6});
 return d.beats.length>=7&&d.beats.every(b=>b>=2&&b<=6);})());
ok('selectBeatTimes division + downbeat + nudge',(()=>{
 const s=H.selectBeatTimes([0,.5,1,1.5,2,2.5,3,3.5],2,0.01);
 return s.length===4&&Math.abs(s[1].t-1.01)<1e-9&&s[0].down&&s[2].down&&!s[1].down;})());
ok('gridBeats manual tempo anchored',(()=>{
 const g=H.gridBeats(0.23,0.5,0,3);return g.length===6&&Math.abs(g[0]-0.23)<1e-9;})());
ok('tapTempo median bpm',Math.abs(H.tapTempoBpm([0,500,1010,1490,2000])-120)<3);
ok('tapTempo needs 3 taps',H.tapTempoBpm([0,500])===0);
/* auto-cut maths */
let uidB=0;const uidBFn=()=>'cut'+(++uidB);
const acClips=[{id:'c1',type:'sample',duration:3,trimStart:0,trimEnd:3,speed:1,transition:'crossfade'},
 {id:'c2',type:'sample',duration:3,trimStart:0,trimEnd:3,speed:1,transition:'none'}];
const ac=H.splitClipsAtTimes(acClips,[0,0.536,1.071,1.607,2.143,2.679,3.214,3.75,4.286,4.821,5.357,5.893],uidBFn,{minPiece:.4});
ok('auto-cut cuts inside clips only',ac.cuts===8,'cuts='+ac.cuts); /* 4 per clip: edge beats leave <0.4s pieces */
ok('auto-cut piece count + total preserved',ac.clips.length===10&&Math.abs(H.totalDur(ac.clips)-6)<0.01);
ok('auto-cut first pieces keep ids',ac.clips[0].id==='c1'&&ac.clips.some(c=>c.id==='c2'));
ok('auto-cut hard cuts by default',ac.clips[0].transition==='none'&&ac.clips[4].transition==='crossfade');
const acKeep=H.splitClipsAtTimes(acClips,[1,2],uidBFn,{minPiece:.4,keepTransition:true});
ok('auto-cut keepTransition option',acKeep.clips[0].transition==='crossfade'&&acKeep.cuts===2);
const acMin=H.splitClipsAtTimes(acClips,[0.2,1,1.2,2.9],uidBFn,{minPiece:.5});
ok('auto-cut minPiece guards edges + spacing',acMin.cuts===1,'cuts='+acMin.cuts);
const acOnly=H.splitClipsAtTimes(acClips,[1,4],uidBFn,{minPiece:.4,onlyId:'c2'});
ok('auto-cut onlyId scope',acOnly.cuts===1&&acOnly.clips.length===3&&acOnly.clips[0].id==='c1');
const acSpeed=H.splitClipsAtTimes([{id:'s',duration:6,trimStart:1,trimEnd:7,speed:2,transition:'none'}],[1.5],uidBFn,{minPiece:.4});
ok('auto-cut speed-aware source trims',acSpeed.cuts===1&&Math.abs(acSpeed.clips[0].trimEnd-4)<1e-9&&Math.abs(acSpeed.clips[1].trimStart-4)<1e-9);
ok('metronome + magnet icons exist',!!H.ICONS.metronome&&!!H.ICONS.magnet);

/* Day 3: export presets + cover maths */
ok('export presets >=8 incl platforms',H.EXPORT_PRESETS.length>=8&&
 ['tiktok','reels','shorts','youtube','whatsapp','feed','square','custom'].every(id=>H.exportPreset(id).id===id));
ok('preset ids unique',new Set(H.EXPORT_PRESETS.map(p=>p.id)).size===H.EXPORT_PRESETS.length);
ok('fixed presets have even dims matching aspect',H.EXPORT_PRESETS.filter(p=>p.id!=='custom').every(p=>{
 const[a,b]=p.aspect.split(':').map(Number);
 return p.w%2===0&&p.h%2===0&&Math.abs(p.w/p.h-a/b)<0.01;}));
ok('tiktok/reels/shorts are 1080x1920',
 ['tiktok','reels','shorts'].every(id=>{const p=H.exportPreset(id);return p.w===1080&&p.h===1920;}));
ok('youtube 1920x1080, whatsapp 720x1280 smaller bitrate',
 H.exportPreset('youtube').w===1920&&H.exportPreset('whatsapp').w===720&&
 H.exportPreset('whatsapp').videoBps<H.exportPreset('tiktok').videoBps/3);
ok('safe zones are sane fractions',H.EXPORT_PRESETS.filter(p=>p.safe).every(p=>
 ['top','right','bottom','left'].every(k=>p.safe[k]>=0&&p.safe[k]<0.4)&&p.safe.bottom>p.safe.top));
ok('dimsForAspect all aspects',JSON.stringify(H.dimsForAspect('9:16',1920))==='{"w":1080,"h":1920}'&&
 JSON.stringify(H.dimsForAspect('16:9',1920))==='{"w":1920,"h":1080}'&&
 JSON.stringify(H.dimsForAspect('1:1',1080))==='{"w":1080,"h":1080}'&&
 JSON.stringify(H.dimsForAspect('4:5',1920))==='{"w":1536,"h":1920}');
ok('custom preset resolves to project aspect + bitrate',(()=>{const p=H.resolveExportPreset(H.exportPreset('custom'),'16:9');
 return p.aspect==='16:9'&&p.w===1920&&p.h===1080&&p.videoBps>8000000;})());
ok('resolve does not mutate registry',H.exportPreset('custom').w===0);
ok('quality levels ordered',H.QUALITY_LEVELS.length===3&&
 H.qualityLevel('small').mult<1&&H.qualityLevel('best').mult>1&&H.qualityLevel('nope').id==='balanced');
ok('estimate scales with duration + quality + fps',(()=>{
 const p=H.exportPreset('tiktok'),base=H.estimateExportBytes(p,30,'balanced',30);
 return Math.abs(H.estimateExportBytes(p,60,'balanced',30)-2*base)<1&&
  H.estimateExportBytes(p,30,'small',30)<base*0.6&&
  H.estimateExportBytes(p,30,'best',30)>base*1.4&&
  H.estimateExportBytes(p,30,'balanced',60)>base*1.25&&
  H.estimateExportBytes(p,30,'balanced',24)<base;})());
ok('estimate 30s tiktok ~45MB, whatsapp ~9MB',(()=>{
 const t=H.estimateExportBytes(H.exportPreset('tiktok'),30,'balanced',30)/1048576;
 const w=H.estimateExportBytes(H.exportPreset('whatsapp'),30,'balanced',30)/1048576;
 return t>40&&t<50&&w>8&&w<11;})());
ok('formatBytes',H.formatBytes(512)==='1 KB'&&H.formatBytes(1536)==='2 KB'&&
 H.formatBytes(5.25*1048576)==='5.3 MB'&&H.formatBytes(45*1048576)==='45 MB'&&
 H.formatBytes(1.5*1073741824)==='1.50 GB'&&H.formatBytes(0)==='0 KB');
ok('slug + export filename',H.slugifyName('Sample — Lagos vibes!')==='sample-lagos-vibes'&&
 H.exportFileName('My Video','tiktok','mp4')==='my-video-tiktok.mp4'&&
 H.exportFileName('','cover','.jpg')==='cutlab-cover.jpg');
ok('coverTimes spaced + inset',(()=>{const t=H.coverTimes(9,6);
 return t.length===6&&t[0]>0&&t[5]<9&&t.every((v,i)=>i===0||v>t[i-1]);})());
ok('coverTimes short/empty safe',H.coverTimes(0,6).length===1&&H.coverTimes(2,1)[0]===1);
ok('wrapLines wraps + truncates',JSON.stringify(H.wrapLines('one two three four',7,3))==='["one two","three","four"]'&&
 H.wrapLines('my very long video title here today',10,2).length===2&&
 H.wrapLines('',10,2).length===0);
ok('export icons exist',['phone','monitor','chat','camera','safeFrame','share','fileVideo'].every(n=>H.ICONS[n]));

/* Day 4: fast export maths */
ok('export engines = auto/fast/realtime',H.EXPORT_ENGINES.length===3&&
 ['auto','fast','realtime'].every(id=>H.exportEngine(id).id===id)&&H.exportEngine('nope').id==='auto');
ok('frameCount exact grid',H.frameCount(9,30)===270&&H.frameCount(2,24)===48&&
 H.frameCount(0.04,30)===2&&H.frameCount(0,30)===1&&H.frameCount(9.0,60)===540);
ok('frameTime',H.frameTime(90,30)===3&&H.frameTime(0,30)===0);
ok('pickFastCodec prefers MP4 avc+aac',(()=>{const p=H.pickFastCodec({avc:1,aac:1,vp9:1,opus:1},true);
 return p.container==='mp4'&&p.video==='avc'&&p.audio==='aac'&&p.ext==='mp4';})());
ok('pickFastCodec avc without aac + audio -> webm (never drop sound)',(()=>{const p=H.pickFastCodec({avc:1,aac:0,vp8:1,vp9:1,opus:1},true);
 return p.container==='webm'&&p.video==='vp8'&&p.audio==='opus';})());
ok('pickFastCodec avc video-only ok without aac',(()=>{const p=H.pickFastCodec({avc:1,aac:0},false);
 return p.container==='mp4'&&p.audio===null;})());
ok('pickFastCodec vp8 before vp9 (speed), vp9 fallback',H.pickFastCodec({vp8:1,vp9:1,opus:1},true).video==='vp8'&&H.pickFastCodec({vp9:1,opus:1},true).video==='vp9');
ok('pickFastCodec none -> null',H.pickFastCodec({},true)===null&&H.pickFastCodec({avc:1},true)===null&&
 H.pickFastCodec(null,false)===null);
ok('exportSpeed + formatSpeed',Math.abs(H.exportSpeed(9,3)-3)<1e-9&&
 H.formatSpeed(9,3)==='3.0x faster than realtime'&&H.formatSpeed(9,9)==='about realtime speed'&&
 /slower/.test(H.formatSpeed(9,18))&&H.formatSpeed(0,1)==='');
ok('clipStartTimes',JSON.stringify(H.clipStartTimes([{trimStart:0,trimEnd:3,speed:1},{trimStart:1,trimEnd:5,speed:2},{trimStart:0,trimEnd:2,speed:1}]))==='[0,3,5]');
ok('keyframe frames at cuts only',H.isKeyframeFrame(0,30,[0,3,6])&&H.isKeyframeFrame(90,30,[0,3,6])&&
 !H.isKeyframeFrame(45,30,[0,3,6])&&!H.isKeyframeFrame(91,30,[0,3,6]));
ok('cpu + zap icons exist',!!H.ICONS.cpu&&!!H.ICONS.zap);

/* Day 5: auto-captions maths */
ok('caption models tiny 41MB / base 77MB',H.CAPTION_MODELS.length===2&&
 H.captionModel('tiny').sizeMB===41&&H.captionModel('base').sizeMB===77&&
 H.captionModel('nope').id==='tiny'&&
 H.CAPTION_MODELS.every(m=>m.modelId.startsWith('onnx-community/whisper-')));
ok('caption positions sane',H.CAPTION_POSITIONS.length===4&&
 H.captionPosition('bottom').y>0.75&&H.captionPosition('top').y<0.25&&
 H.captionPosition('nope').id==='bottom');
const wordRes={text:'Hello brave new world',chunks:[
 {text:' Hello',timestamp:[0,0.4]},{text:' brave',timestamp:[0.4,0.8]},
 {text:' new',timestamp:[0.8,1.1]},{text:' world',timestamp:[1.1,1.6]}]};
const normW=H.normalizeTranscript(wordRes);
ok('normalize word chunks',normW.wordTimed===true&&normW.words.length===4&&
 normW.words[0].w==='Hello'&&normW.words[3].end===1.6);
const segRes={text:'one two three four five six',chunks:[
 {text:'one two three',timestamp:[0,1.5]},{text:'four five six',timestamp:[2,3.5]}]};
const normS=H.normalizeTranscript(segRes);
ok('normalize segment chunks spreads words',normS.wordTimed===false&&
 normS.words.length===6&&normS.words[0].start===0&&
 Math.abs(normS.words[2].end-1.5)<1e-9&&normS.words[5].end===3.5);
ok('normalize plain text fallback',(()=>{const n=H.normalizeTranscript({text:'just words here'},{duration:3});
 return n.words.length===3&&n.words[2].end===3&&!n.wordTimed;})());
ok('normalize empty safe',H.normalizeTranscript(null).words.length===0&&
 H.normalizeTranscript({text:'  '}).words.length===0);
ok('normalize punctuation merges + offset',(()=>{const n=H.normalizeTranscript(
 {chunks:[{text:'Wait',timestamp:[1,1.4]},{text:'...',timestamp:[1.4,1.6]},{text:'go',timestamp:[1.6,2]}]},
 {offset:10});
 return n.words.length===2&&n.words[0].w==='Wait...'&&n.words[0].start===11;})());
const manyWords=Array.from({length:14},(_,i)=>({w:'w'+i,start:i*0.4,end:i*0.4+0.35}));
const grouped=H.groupCaptionWords(manyWords,{maxWords:6});
ok('group by maxWords',grouped.length===3&&grouped[0].words.length===6&&
 grouped[0].text==='w0 w1 w2 w3 w4 w5');
ok('group breaks on pause + sentence',(()=>{const cues=H.groupCaptionWords([
 {w:'First.',start:0,end:0.5},{w:'Second',start:0.6,end:1},
 {w:'after',start:3,end:3.4},{w:'pause',start:3.4,end:3.8}],{maxWords:6});
 return cues.length===3&&cues[0].text==='First.'&&cues[2].text==='after pause';})());
ok('group extends flash cues',(()=>{const cues=H.groupCaptionWords([
 {w:'Hi',start:0,end:0.2},{w:'there',start:2,end:2.4}],{});
 return cues[0].end>=0.9&&cues[0].end<2;})());
ok('regroup changes density',H.regroupCues(grouped,{maxWords:3}).length===5&&
 H.regroupCues(grouped,{maxWords:10}).length===2);
ok('captionAt hit/miss',H.captionAt(grouped,0.5).index===0&&H.captionAt(grouped,99)===null&&
 H.captionAt(null,1)===null);
ok('shiftCues moves words too',(()=>{const sh=H.shiftCues(grouped,0.5);
 return sh[0].start===0.5&&sh[0].words[0].start===0.5&&grouped[0].start===0;})());
ok('srtTime formats',H.srtTime(0,',')==='00:00:00,000'&&
 H.srtTime(3661.5,',')==='01:01:01,500'&&H.srtTime(65.25,'.')==='00:01:05.250');
const srt=H.cuesToSrt([{start:0,end:1.5,text:'Hello'},{start:2,end:3,text:'World'}]);
ok('cuesToSrt',srt==='1\n00:00:00,000 --> 00:00:01,500\nHello\n\n2\n00:00:02,000 --> 00:00:03,000\nWorld\n');
const vtt=H.cuesToVtt([{start:0,end:1.5,text:'Hello'}]);
ok('cuesToVtt',vtt.startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHello'));
ok('parse SRT round-trip',(()=>{const cues=H.parseSubtitles(srt);
 return cues.length===2&&cues[1].text==='World'&&cues[1].start===2&&cues[0].words.length===1;})());
ok('parse VTT + strip tags',(()=>{const cues=H.parseSubtitles(
 'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\n<b>Hello</b> {\\an8}there\n\n00:00:03.000 --> 00:00:04.000\nSecond line');
 return cues.length===2&&cues[0].text==='Hello there'&&cues[0].end===2.5;})());
ok('parse garbage safe',H.parseSubtitles('not subtitles').length===0&&H.parseSubtitles('').length===0);
ok('resampleLinear halves + identity',(()=>{const src=new Float32Array([0,1,0,-1,0,1,0,-1]);
 const half=H.resampleLinear(src,16000,8000);
 return half.length===4&&H.resampleLinear(src,16000,16000).length===8&&
  H.resampleLinear(null,16000,8000).length===0;})());
ok('captions + languages + fileText icons exist',
 ['captions','languages','fileText'].every(n=>H.ICONS[n]));


/* Day 6: transcript editing */
const tCues=[
 {id:'c1',start:0.2,end:2.6,text:'Um welcome to my channel',words:[
  {w:'Um',start:0.2,end:0.6},{w:'welcome',start:0.6,end:1.2},
  {w:'to',start:1.2,end:1.5},{w:'my',start:1.5,end:1.8},
  {w:'channel',start:1.8,end:2.6}]},
 {id:'c2',start:3.0,end:6.4,text:'uh today sha we go cook',words:[
  {w:'uh',start:3.0,end:3.4},{w:'today',start:3.4,end:4.0},
  {w:'sha',start:4.0,end:4.4},{w:'we',start:4.4,end:4.8},
  {w:'go',start:4.8,end:5.4},{w:'cook',start:5.4,end:6.4}]}];
const tWords=H.flattenCueWords(tCues);
ok('flatten words with cue + index',tWords.length===11&&tWords[5].w==='uh'&&
 tWords[5].cue===1&&tWords[10].index===10);
ok('flatten spreads wordless cues',H.flattenCueWords(
 [{start:0,end:2,text:'two words'}]).length===2);
ok('matchWord strips punctuation/case',H.matchWord('Um,')==='um'&&
 H.matchWord('"Sha!"')==='sha'&&H.matchWord("don't")==='dont');
const hes=H.findFillerWords(tWords,['hesitation']);
ok('hesitation fillers found (um, uh)',hes.length===2&&
 hes[0].index===0&&hes[1].index===5);
ok('pidgin off by default in hesitation scan',
 !hes.some(m=>m.label==='sha'));
const pid=H.findFillerWords(tWords,['hesitation','pidgin']);
ok('pidgin group adds sha',pid.length===3&&pid.some(m=>m.group==='pidgin'));
const discWords=H.flattenCueWords([{start:0,end:5,text:'x',words:[
 {w:'like',start:0,end:.4},{w:'you',start:.4,end:.7},
 {w:'know',start:.7,end:1.1},{w:'it',start:1.1,end:1.4},
 {w:'is',start:1.4,end:1.7},{w:'basically',start:1.7,end:2.4},
 {w:'done',start:2.4,end:3}]}]);
const disc=H.findFillerWords(discWords,['discourse']);
ok('discourse phrase + singles, no double count',disc.length===3&&
 disc.some(m=>m.label==='you know'&&m.count===2)&&
 disc.some(m=>m.label==='like')&&disc.some(m=>m.label==='basically'));
const repWords=H.flattenCueWords([{start:0,end:3,text:'x',words:[
 {w:'the',start:0,end:.3},{w:'the',start:.3,end:.6},
 {w:'cat',start:.6,end:1},{w:'sat',start:1,end:1.5}]}]);
ok('repeats off unless asked',H.findFillerWords(repWords,['hesitation']).length===0);
const rep=H.findFillerWords(repWords,['hesitation'],{repeats:true});
ok('repeats flags first of pair',rep.length===1&&rep[0].index===0&&rep[0].group==='repeat');
ok('filler groups = 3 with notes',H.FILLER_GROUPS.length===3&&
 H.FILLER_GROUPS.every(g=>g.note&&g.words.length>=4));
const found=H.searchTranscript(tWords,'go cook');
ok('search phrase finds match',found.length===1&&found[0].index===9&&found[0].count===2);
ok('search is case/punct blind',H.searchTranscript(tWords,'COOK').length===1&&
 H.searchTranscript(tWords,'nope').length===0&&H.searchTranscript(tWords,'').length===0);
ok('tightness presets ordered',H.CUT_TIGHTNESS.length===3&&
 H.CUT_TIGHTNESS[0].keepPad>H.CUT_TIGHTNESS[1].keepPad&&
 H.CUT_TIGHTNESS[2].keepPad<0);
const merged=H.mergeCutRanges(
 [{start:1,end:1.5},{start:1.53,end:2},{start:4,end:4.4}],
 {keepPad:0.02,min:0,max:9});
ok('mergeCutRanges pads + merges sliver gap',merged.length===2&&
 Math.abs(merged[0].start-1.02)<1e-9&&Math.abs(merged[0].end-1.98)<1e-9);
ok('mergeCutRanges tight expands + clamps',
 H.mergeCutRanges([{start:0.01,end:0.5}],{keepPad:-0.03,min:0,max:9})[0].start===0);
ok('mergeCutRanges drops padded slivers',
 H.mergeCutRanges([{start:1,end:1.05}],{keepPad:0.06}).length===0);
/* plan against clips: 3s + 6s, cut um (0.2-0.6) and uh (3.0-3.4, on the seam) */
const tClips=[{id:'a',type:'video',duration:3,trimStart:0,trimEnd:3,speed:1,transition:'crossfade'},
 {id:'b',type:'video',duration:6,trimStart:10,trimEnd:16,speed:1,transition:'none'}];
const plan=H.planTranscriptCuts(tClips,
 H.mergeCutRanges([{start:0.2,end:0.6},{start:3.0,end:3.4}],{keepPad:0.02,max:9}));
ok('plan removed ~0.72s in 2 cuts',Math.abs(plan.removed-0.72)<0.02&&plan.cutCount===2,
 JSON.stringify(plan.removedIntervals));
ok('plan keeps source-mapped per clip',
 plan.keepsById.a.length===2&&plan.keepsById.b.length===1&&
 Math.abs(plan.keepsById.b[0].start-10.38)<0.02);
ok('plan new duration',Math.abs(plan.newDuration-(9-plan.removed))<0.02);
ok('plan skipped outside clips reported',(()=>{
 const p=H.planTranscriptCuts(tClips,[{start:8.5,end:10.5}]);
 return Math.abs(p.skipped-1.5)<0.02&&Math.abs(p.removed-0.5)<0.02;})());
ok('plan drops sliver keeps',(()=>{
 const p=H.planTranscriptCuts(tClips,[{start:0,end:2.95}]);
 return p.keepsById.a.length===0&&Math.abs(p.removed-3)<0.02;})());
ok('plan speed-aware source keeps',(()=>{
 const c=[{id:'s',type:'video',duration:8,trimStart:0,trimEnd:8,speed:2,transition:'none'}];
 const p=H.planTranscriptCuts(c,[{start:1,end:2}]); /* 1 timeline sec = 2 source sec */
 return Math.abs(p.removed-1)<0.02&&p.keepsById.s.length===2&&
  Math.abs(p.keepsById.s[1].start-4)<0.02;})());
ok('plan empty cuts is a no-op',(()=>{
 const p=H.planTranscriptCuts(tClips,[]);
 return p.removed===0&&Object.keys(p.keepsById).length===0&&p.newDuration===9;})());
/* full cut + caption remap: delete um + uh, captions follow */
const appliedT=H.applySilenceToClips(tClips,plan.keepsById,uidFn);
ok('transcript cut splits clips, duration shrinks',
 appliedT.clips.length===3&&
 Math.abs(H.totalDur(appliedT.clips)-plan.newDuration)<0.02);
const remapped=H.remapCues(tCues,appliedT.segments,[0,5]);
ok('remapCues drops cut words, keeps the rest',remapped.length===2&&
 remapped[0].text==='welcome to my channel'&&
 remapped[1].text==='today sha we go cook');
ok('remapCues shifts later words earlier',
 remapped[1].words[0].start<3.4&&
 Math.abs(remapped[1].words[4].end-(6.4-plan.removed))<0.03,
 JSON.stringify(remapped[1].words));
ok('remapCues removes fully-cut cues',(()=>{
 const cues=[{id:'x',start:0.2,end:0.6,text:'Um',words:[{w:'Um',start:0.2,end:0.6}]},
  tCues[1]];
 const r=H.remapCues(cues,appliedT.segments,[0]);
 return r.length===1&&r[0].id==='c2';})());
ok('transcript + search + eraser icons exist',
 ['transcript','search','eraser'].every(n=>H.ICONS[n]));

/* Day 7: overlay / PiP */
ok('overlay layouts >=8 with geometry',H.OVERLAY_LAYOUTS.length>=8&&
 H.OVERLAY_LAYOUTS.every(l=>l.x>=0&&l.x<=1&&l.y>=0&&l.y<=1&&l.size>0&&l.shape));
ok('overlay layout ids unique',new Set(H.OVERLAY_LAYOUTS.map(l=>l.id)).size===H.OVERLAY_LAYOUTS.length);
const ov0={id:'o',start:1,dur:4,trimStart:2,speed:2,ratio:16/9,x:.5,y:.5,size:.4};
const ovSplit=H.applyOverlayLayout(ov0,'split-right');
ok('apply split layout pins half + full height',ovSplit.x===.75&&ovSplit.size===.5&&
 ovSplit.hFrac===1&&ovSplit.shape==='rect'&&ovSplit.start===1&&ovSplit.trimStart===2);
ok('apply unknown layout is no-op copy',H.applyOverlayLayout(ov0,'nope').x===.5);
const rSplit=H.overlayRect(ovSplit,1080,1920);
ok('split rect = right half full height',rSplit.x===540&&rSplit.w===540&&rSplit.y===0&&rSplit.h===1920);
const rWide=H.overlayRect({x:.5,y:.5,size:.5,ratio:16/9},1000,1000);
ok('ratio rect height from source ratio',rWide.w===500&&Math.abs(rWide.h-281.25)<.01&&
 Math.abs(rWide.cy-500)<.01);
const rCircle=H.overlayRect({x:.77,y:.78,size:.38,shape:'circle',ratio:16/9},405,720);
ok('circle rect is square',Math.abs(rCircle.w-rCircle.h)<.01);
ok('overlayAt window',H.overlayAt([ov0],0.9).length===0&&
 H.overlayAt([ov0],1).length===1&&H.overlayAt([ov0],5).length===0);
ok('overlaySourceTime speed-aware',H.overlaySourceTime(ov0,3)===6);
const ovClamped=H.clampOverlay({x:2,y:-1,size:9,rotation:90,opacity:2,radius:2,borderW:99,volume:5});
ok('clampOverlay bounds everything',ovClamped.x===1.2&&ovClamped.y===-.2&&
 ovClamped.size===1.6&&ovClamped.rotation===45&&ovClamped.opacity===1&&
 ovClamped.radius===.5&&ovClamped.borderW===16&&ovClamped.volume===1);
ok('blend modes map to canvas ops',H.OVERLAY_BLENDS.length>=6&&
 H.overlayBlend('screen').css==='screen'&&H.overlayBlend('nope').css==='source-over');
ok('overlayAnim pop grows in',H.overlayAnim('pop',0).scale<.75&&
 Math.abs(H.overlayAnim('pop',1).scale-1)<.01&&H.overlayAnim('pop',0).opacity===0);
ok('overlayAnim slide offsets settle',H.overlayAnim('slide-left',0).dx<-.3&&
 H.overlayAnim('slide-left',1).dx===0&&H.overlayAnim('none',0).opacity===1);
ok('pointInOverlay centre + outside',H.pointInOverlay(
 {x:.76,y:.76,size:.42,ratio:4/3,shape:'rounded'},.76,.76,9/16)===true&&
 H.pointInOverlay({x:.76,y:.76,size:.42,ratio:4/3,shape:'rounded'},.1,.1,9/16)===false);
ok('pointInOverlay circle corner misses',H.pointInOverlay(
 {x:.5,y:.5,size:.4,shape:'circle'},.5,.5,1)===true&&
 H.pointInOverlay({x:.5,y:.5,size:.4,shape:'circle'},.69,.69,1)===false);
ok('pip + blend + flip icons exist',['pip','blend','flip'].every(n=>H.ICONS[n]));


/* Day 8: keyframes */
ok('easings >=6 with notes',H.EASINGS.length>=6&&H.EASINGS.every(e=>e.name&&e.note));
ok('ease endpoints pinned',H.EASINGS.every(e=>
 Math.abs(H.easeValue(e.id,0))<1e-9&&Math.abs(H.easeValue(e.id,1)-1)<1e-9));
ok('ease linear is identity',H.easeValue('linear',.37)===.37);
ok('ease smooth midpoint + symmetry',Math.abs(H.easeValue('smooth',.5)-.5)<1e-9&&
 Math.abs(H.easeValue('smooth',.25)+H.easeValue('smooth',.75)-1)<1e-9);
ok('ease in slower than linear early, out faster',
 H.easeValue('in',.5)<.5&&H.easeValue('out',.5)>.5);
ok('ease back overshoots past 1',H.easeValue('back',.7)>1.02);
ok('ease bounce lands + rebounds',H.easeValue('bounce',.5)>.7&&
 H.easeValue('bounce',.82)<H.easeValue('bounce',.75)+.2);
ok('unknown easing falls back to smooth',
 H.easeValue('nope',.3)===H.easeValue('smooth',.3));
const kfItem={id:'k',start:1,dur:4,x:.5,y:.6,size:.42,rotation:10,opacity:.9};
ok('kfSample base when no keyframes',(()=>{const v=H.kfSample(kfItem,2);
 return v.x===.5&&v.y===.6&&v.scale===1&&v.rot===10&&v.opacity===.9;})());
H.kfUpsert(kfItem,'x',0,0,'linear');
H.kfUpsert(kfItem,'x',2,1,'smooth');
H.kfUpsert(kfItem,'x',4,.5);
ok('kfUpsert sorts + counts',kfItem.kf.x.length===3&&H.kfTotal(kfItem)===3&&
 JSON.stringify(H.kfTimes(kfItem))==='[0,2,4]');
ok('kf linear segment midpoint',Math.abs(H.kfSample(kfItem,1).x-.5)<1e-9);
ok('kf smooth segment midpoint',Math.abs(H.kfSample(kfItem,3).x-.75)<1e-9);
ok('kf holds before first + after last',H.kfValueAt([{t:1,v:.3},{t:2,v:.8}],0,9)===.3&&
 H.kfValueAt([{t:1,v:.3},{t:2,v:.8}],5,9)===.8&&
 H.kfValueAt([],1,9)===9);
H.kfUpsert(kfItem,'x',2.01,.9); /* within 30ms: replaces */
ok('kfUpsert replaces near-duplicate',kfItem.kf.x.length===3&&
 Math.abs(H.kfAt(kfItem,'x',2).v-.9)<1e-9);
ok('kfRemoveAt removes + cleans empty',(()=>{const it={dur:2,kf:{y:[{t:0,v:1,e:'smooth'}]}};
 return H.kfRemoveAt(it,'y',0)===1&&it.kf===null;})());
ok('kfApplyOverlay scales size + pinned height',(()=>{const ov={x:.75,y:.5,size:.5,
 hFrac:1,rotation:0,opacity:1,dur:2,kf:{scale:[{t:0,v:1,e:'linear'},{t:2,v:2}]}};
 const e=H.kfApplyOverlay(ov,2);return e.size===1&&e.hFrac===2&&e.kfScale===2;})());
ok('kfGraph samples curve endpoints',(()=>{const g=H.kfGraph(
 {dur:2,x:0,kf:{x:[{t:0,v:0,e:'linear'},{t:2,v:1}]}},'x',41);
 return g.length===41&&g[0].v===0&&g[40].v===1&&Math.abs(g[20].v-.5)<1e-9;})());
ok('kf presets >=12 with diagrams + notes',H.KF_PRESETS.length>=12&&
 H.KF_PRESETS.every(pr=>pr.path&&pr.note&&pr.name));
ok('kf preset ids unique',new Set(H.KF_PRESETS.map(pr=>pr.id)).size===H.KF_PRESETS.length);
ok('every preset builds keyframes inside duration',H.KF_PRESETS.every(pr=>{
 const kf=H.kfPresetKf(pr.id,3,{x:.5,y:.5});
 return kf&&Object.values(kf).every(list=>list.length>=2&&
  list.every(k=>k.t>=0&&k.t<=3&&isFinite(k.v)));}));
ok('pop-in starts small + transparent, lands full',(()=>{const it={dur:2.5,x:.5,y:.5};
 H.kfApplyPreset(it,'pop-in');const a=H.kfSample(it,0),b=H.kfSample(it,1.5);
 return a.scale<.4&&a.opacity===0&&Math.abs(b.scale-1)<.01&&b.opacity===1;})());
ok('slide-left starts off to the left of base',(()=>{const it={dur:2,x:.6,y:.5};
 H.kfApplyPreset(it,'slide-left');
 return H.kfSample(it,0).x<.15&&Math.abs(H.kfSample(it,1.5).x-.6)<.01;})());
ok('fade-in-out ends transparent',(()=>{const it={dur:3,x:.5,y:.5};
 H.kfApplyPreset(it,'fade-in-out');
 return H.kfSample(it,0).opacity===0&&H.kfSample(it,1.5).opacity===1&&
 H.kfSample(it,3).opacity===0;})());
ok('pulse + float loop with many diamonds',(()=>{const a={dur:3.6,x:.5,y:.5};
 H.kfApplyPreset(a,'pulse');const b={dur:3.2,x:.5,y:.5};
 H.kfApplyPreset(b,'float');
 return a.kf.scale.length>=6&&b.kf.y.length>=4&&
 H.kfSample(a,.45).scale>1.1&&H.kfSample(b,.8).y<.5;})());
ok('spin-in rotates to rest',(()=>{const it={dur:2,x:.5,y:.5};
 H.kfApplyPreset(it,'spin-in');
 return H.kfSample(it,0).rot===-160&&Math.abs(H.kfSample(it,1.5).rot)<.01;})());
ok('preset on short item stays in bounds',H.KF_PRESETS.every(pr=>{
 const kf=H.kfPresetKf(pr.id,.5,{x:.5,y:.5});
 return Object.values(kf).every(list=>list.every(k=>k.t<=.5));}));
/* split + ripple continuity */
const splitItem={dur:4,x:0,y:.5,kf:{x:[{t:0,v:0,e:'linear'},{t:4,v:1,e:'linear'}]}};
const splitParts=H.kfSplit(splitItem,1.5);
ok('kfSplit boundary values continuous',
 Math.abs(H.kfValueAt(splitParts[0].x,1.5,9)-.375)<1e-9&&
 Math.abs(H.kfValueAt(splitParts[1].x,0,9)-.375)<1e-9&&
 Math.abs(H.kfValueAt(splitParts[1].x,2.5,9)-1)<1e-9);
const remappedKf=H.kfRemap(splitItem.kf,1,2,H.kfBase(splitItem));
ok('kfRemap trims head + tail with sampled boundaries',
 Math.abs(H.kfValueAt(remappedKf.x,0,9)-.25)<1e-9&&
 Math.abs(H.kfValueAt(remappedKf.x,2,9)-.75)<1e-9);
ok('kfSlice null-safe',H.kfSlice(null,0,1,{})===null&&H.kfRemap(null,0,1,{})===null);
ok('keyframe + curve + expand icons exist',
 ['keyframe','curve','expand'].every(n=>H.ICONS[n]));
ok('kf groups cover pos/scale/rot/opacity',
 H.KF_GROUPS.length===4&&H.kfGroup('pos').props.join()=== 'x,y');

/* Day 9: background removal + chroma key */
ok('bg modes/replaces/gradients depth',
 H.BG_MODES.length===3&&H.BG_REPLACES.length===4&&H.BG_GRADIENTS.length===6&&
 H.CHROMA_PRESETS.length===4&&H.BG_COLORS.length>=6);
ok('bg icons present', ['cutout','person','eyedropper'].every(n=>H.ICONS[n]));
ok('normalizeBg defaults + clamps',(()=>{const b=H.normalizeBg({mode:'bogus',tol:9,soft:0,key:'nope'});
 return b.mode==='none'&&b.tol===.6&&b.soft===.01&&b.key==='#00b140'&&b.replace==='transparent';})());
ok('normalizeBg keeps valid person/blur',(()=>{const b=H.normalizeBg({mode:'person',replace:'blur',blur:24,invert:true});
 return b.mode==='person'&&b.replace==='blur'&&b.blur===24&&b.invert===true;})());
ok('hex/rgb roundtrip',H.rgbToHex(0,177,64)==='#00b140'&&
 JSON.stringify(H.hexToRgb('#0047bb'))==='{"r":0,"g":71,"b":187}');
const greenKey=H.hexToRgb('#00b140');
ok('chroma: exact green keys out',H.chromaAlpha(0,177,64,greenKey)===0);
ok('chroma: shaded green still keys (brightness ignored)',
 H.chromaAlpha(0,90,32,greenKey)<.1);
ok('chroma: skin tone kept',H.chromaAlpha(220,160,130,greenKey)===1);
ok('chroma: red shirt kept',H.chromaAlpha(200,30,40,greenKey)===1);
ok('chroma: edge colour partial alpha',(()=>{const a=H.chromaAlpha(150,180,120,greenKey,.18,.3);
 return a>0&&a<1;})());
ok('chroma: higher tolerance keys more',H.chromaAlpha(150,180,120,greenKey,.4,.1)===0);
ok('chroma: blue screen keys blue not skin',
 H.chromaAlpha(0,71,187,H.hexToRgb('#0047bb'))===0&&
 H.chromaAlpha(220,160,130,H.hexToRgb('#0047bb'))===1);
ok('chroma: white wall keys white not dark hair',
 H.chromaAlpha(242,242,242,H.hexToRgb('#f2f2f2'))===0&&
 H.chromaAlpha(30,25,20,H.hexToRgb('#f2f2f2'))===1);
ok('despill pulls green fringe to neutral',(()=>{const d=H.despill(120,200,110,greenKey,1);
 return d[1]===120&&d[0]===120;})());
ok('despill amount 0 is identity',H.despill(120,200,110,greenKey,0)[1]===200);
ok('applyChromaKey alphas + fraction',(()=>{const data=new Uint8ClampedArray(
 [0,177,64,255, 220,160,130,255, 0,177,64,255, 200,30,40,255]);
 const frac=H.applyChromaKey(data,{mode:'chroma',key:'#00b140'});
 return frac===.5&&data[3]===0&&data[7]===255&&data[11]===0&&data[15]===255;})());
ok('maskAlpha person/background/invert',
 H.maskAlpha(.95,{})>.95&&H.maskAlpha(.05,{})<.05&&
 H.maskAlpha(.95,{invert:true})<.05);
ok('maskAlpha feather softens mid confidence',(()=>{const hard=H.maskAlpha(.62,{edge:.5,feather:.04});
 const soft=H.maskAlpha(.62,{edge:.5,feather:.8});return hard>.95&&soft<.8&&soft>.5;})());
ok('applyPersonMask scales mask to frame',(()=>{const data=new Uint8ClampedArray(4*4*4).fill(255);
 const mask=new Float32Array([1,0,1,0]); /* 2x2 checker */
 const kept=H.applyPersonMask(data,4,4,mask,2,2,{});
 return kept===.5&&data[3]===255&&data[7]===255&&data[(0*4+2)*4+3]===0;})());
ok('applyPersonMask missing mask keeps frame',
 H.applyPersonMask(new Uint8ClampedArray(16).fill(255),2,2,null,0,0,{})===1);


/* Day 10: templates */
ok('twelve templates incl roadmap set',H.TEMPLATES.length===12&&
 ['talking-head','product-ad','lyrics','photo-story','meme','business-promo','how-to','before-after','unboxing','testimonial','event-recap','announcement']
  .every(id=>H.templateById(id)));
ok('template themes + icons depth',H.TEMPLATE_THEMES.length===4&&
 ['layout','swap','briefcase','megaphone','tag','laugh'].every(n=>H.ICONS[n])&&
 H.TEMPLATES.every(t=>H.ICONS[t.icon]));
ok('every template builds valid project shape',H.TEMPLATES.every(t=>{
 let n=0;const p=H.buildTemplate(t.id,{uidFn:()=>'u'+(++n)});
 const ids=new Set([...p.clips,...p.texts].map(x=>x.id));
 return p.aspect===t.aspect&&p.clips.length===t.slots.length&&
  Math.abs(H.totalDur(p.clips)-H.templateDuration(t))<1e-9&&
  p.clips.every(c=>c.type==='sample'&&c.slot&&!c.slot.filled&&c.slot.hint)&&
  p.texts.every(tx=>tx.start>=0&&tx.start+tx.dur<=H.templateDuration(t)+.01)&&
  ids.size===p.clips.length+p.texts.length&&
  p.clips.every(c=>H.TRANSITIONS.includes(c.transition));}));
ok('template text styles all real',H.TEMPLATES.every(t=>
 (t.texts||[]).every(tx=>H.textStyle(tx.style))));
ok('talking head ships editable captions',(()=>{const p=H.buildTemplate('talking-head',{});
 return p.captions&&p.captions.cues.length===4&&
  p.captions.cues.every(c=>c.words.length&&c.end>c.start);})());
ok('theme shifts placeholder hues + accent',(()=>{const a=H.buildTemplate('product-ad',{});
 const b=H.buildTemplate('product-ad',{theme:'ocean'});
 return a.clips[0].hue!==b.clips[0].hue&&
  b.texts.some(tx=>tx.color==='#22d3ee')&&b.theme==='ocean';})());
ok('unknown template falls back to first',H.buildTemplate('nope',{}).templateId==='talking-head');
ok('slot progress counts filled',(()=>{const p=H.buildTemplate('meme',{});
 p.clips[0]=H.replaceSlotClip(p.clips[0],{id:'m1',type:'image',name:'a'});
 const prog=H.templateProgress(p);
 return prog.total===3&&prog.filled===1&&prog.remaining===2&&prog.pct===33;})());
ok('replace slot: long video trimmed to slot, recipe kept',(()=>{const p=H.buildTemplate('product-ad',{});
 const c=H.replaceSlotClip(p.clips[0],{id:'v1',type:'video',name:'hero',duration:30});
 return c.type==='video'&&c.duration===30&&Math.abs(H.clipDur(c)-2.5)<1e-9&&
  c.preset==='vivid'&&c.transition==='zoom'&&c.slot.filled&&c.hue===undefined;})());
ok('replace slot: short video shortens, photo holds slot',(()=>{const p=H.buildTemplate('meme',{});
 const v=H.replaceSlotClip(p.clips[0],{id:'v',type:'video',name:'x',duration:1.2});
 const im=H.replaceSlotClip(p.clips[1],{id:'i',type:'image',name:'y'});
 return Math.abs(H.clipDur(v)-1.2)<1e-9&&Math.abs(H.clipDur(im)-2.5)<1e-9;})());
ok('projectToTemplate placeholders + drops audio',(()=>{const rec=H.projectToTemplate(
 {name:'My edit',aspect:'9:16',clips:[{id:'a',type:'video',name:'clip',duration:9,trimStart:1,trimEnd:5,speed:1,preset:'warm',transition:'wipe'}],
  texts:[{id:'t',text:'hi',start:0,dur:2}],overlays:[],audios:[{id:'m'}],captions:null},'Weekly ad');
 return rec.name==='Weekly ad'&&rec.clips[0].type==='sample'&&
  Math.abs(H.clipDur(rec.clips[0])-4)<1e-9&&rec.clips[0].preset==='warm'&&
  !rec.audios&&rec.texts.length===1;})());
ok('instantiateTemplate fresh ids, slots reset',(()=>{const p=H.buildTemplate('lyrics',{});
 p.clips[0]=H.replaceSlotClip(p.clips[0],{id:'real',type:'image',name:'x'});
 const rec=H.projectToTemplate(p,'Song');
 const a=H.instantiateTemplate(rec),b=H.instantiateTemplate(rec);
 return a.clips.every(c=>!c.slot.filled)&&
  a.clips[0].id!==b.clips[0].id&&a.texts[0].id!==b.texts[0].id&&
  a.name==='Song — my edit';})());
ok('template durations are short-form sane',H.TEMPLATES.every(t=>{
 const d=H.templateDuration(t);return d>=8&&d<=20;}));
/* Day 18: categories/search/preview/brand kit */
ok('template categories cover library',H.TEMPLATE_CATEGORIES.length===7&&
 H.TEMPLATES.every(t=>H.templateCategory(t.category).id===t.category&&t.bestFor&&t.level)&&
 ['creator','sell','story','business','fun'].every(c=>
  H.filterTemplates(c,'').length>=1));
ok('template search + favourites + sort',H.filterTemplates('sell','').length===3&&
 H.filterTemplates('all','wedding').some(t=>t.id==='event-recap')&&
 H.filterTemplates('all','customer trust').some(t=>t.id==='testimonial')&&
 H.filterTemplates('favourites','',['meme','how-to']).length===2&&
 H.filterTemplates('all','','','shortest')[0].id==='meme'&&
 H.filterTemplates('all','zzzz').length===0);
ok('template preview model storyboard',(()=>{const m=
 H.templatePreviewModel(H.templateById('how-to'),'ocean');
 return m.scenes.length===5&&Math.abs(m.scenes.reduce((a,x)=>a+x.pct,0)-100)<.01&&
  m.scenes[1].words[0].includes('Step 1')&&m.captions.length===5&&
  m.category==='Creator'&&m.scenes.every(x=>x.hue>=0&&x.hue<360);})());
ok('brand kit normalises + initials',(()=>{const b=H.normalizeBrandKit(
 {enabled:1,name:' Bangees Labs ',handle:'@bangeeslabs',primary:'red',
  secondary:'#FF4D8D',style:'nope',position:'middle',watermark:false});
 return b.enabled&&b.name==='Bangees Labs'&&b.primary==='#7c5cff'&&
  b.secondary==='#ff4d8d'&&b.style==='pill-label'&&b.position==='top-right'&&
  b.watermark===false&&H.brandInitials('Bangees Labs')==='BL';})());
ok('brand kit fills placeholders + bug, no duplicates',(()=>{const brand=
 {enabled:true,name:'Bangees Labs',handle:'@bangeeslabs',
  tagline:'Ideas into products',cta:'DM Bangees to order',
  primary:'#123abc',secondary:'#ff4d8d',style:'pill-label',
  position:'bottom-left',watermark:true};
 const p=H.buildTemplate('business-promo',{brand});
 const bugs=p.texts.filter(t=>t.brand);
 H.applyBrandKit(p,brand);
 return p.texts.some(t=>t.text==='Bangees Labs')&&
  p.texts.some(t=>t.text.includes('@bangeeslabs'))&&
  bugs.length===1&&p.texts.filter(t=>t.brand).length===1&&
  bugs[0].bgColor==='#123abc'&&bugs[0].x<.5&&bugs[0].y>.9&&
  Math.abs(bugs[0].dur-H.totalDur(p.clips))<1e-9&&p.brand.name==='Bangees Labs';})());
ok('brand kit off leaves template untouched + saved recipe strips bug',(()=>{
 const p=H.buildTemplate('product-ad',{brand:{enabled:false,name:'Nope'}});
 const branded=H.buildTemplate('product-ad',{brand:{enabled:true,
  name:'Bangees Labs',handle:'@bangeeslabs'}});
 const rec=H.projectToTemplate(branded,'Branded ad');
 return !p.brand&&!p.texts.some(t=>t.brand)&&
  !rec.texts.some(t=>t.brand);})());



/* Day 11: audio polish */
ok('duck presets + icons depth',H.DUCK_PRESETS.length===3&&
 ['duck','eq','bell','pop','cursor','riser','boom','swipe','gate'].every(n=>H.ICONS[n])&&
 H.duckPreset('nope').id==='balanced');
ok('mergeSegments bridges gaps',(()=>{const m=H.mergeSegments(
 [{start:3,end:4},{start:0,end:1},{start:1.2,end:1.8}],.35);
 return m.length===2&&m[0].start===0&&m[0].end===1.8;})());
ok('voice segments from cues padded+merged',(()=>{const v=H.voiceSegmentsFromCues(
 [{start:1,end:2},{start:2.2,end:3},{start:6,end:7}]);
 return v.length===2&&Math.abs(v[0].start-.92)<1e-9&&Math.abs(v[0].end-3.08)<1e-9;})());
ok('voice segments from samples finds speech',(()=>{const v=H.voiceSegmentsFromSamples(
 synth([[1,0],[2,.5],[1,0],[1,.5]]),16000);
 return v.length===2&&Math.abs(v[0].start-1)<.08&&Math.abs(v[0].end-3)<.08;})());
ok('duck gain: full outside, level inside',(()=>{
 const seg=[{start:2,end:4}],o={level:.36,attack:.2,release:.5};
 return H.duckGainAt(seg,0,o)===1&&H.duckGainAt(seg,3,o)===.36&&
  H.duckGainAt(seg,9,o)===1;})());
ok('duck gain: smooth attack + release',(()=>{
 const seg=[{start:2,end:4}],o={level:.2,attack:.4,release:.8};
 const a=H.duckGainAt(seg,1.8,o),r=H.duckGainAt(seg,4.4,o);
 return a>.2&&a<1&&r>.2&&r<1&&Math.abs(a-.6)<.02&&Math.abs(r-.6)<.02;})());
ok('duck gain: overlapping segments take deepest',(()=>{
 const g=H.duckGainAt([{start:1,end:3},{start:2,end:5}],2.5,{level:.3});
 return g===.3;})());
ok('normalizeAudioFx sanitises junk',(()=>{const fx=H.normalizeAudioFx(
 {duck:{on:1,preset:'nope',attack:99,segments:[{start:2,end:1},{start:0,end:1},'x']}});
 return fx.duck.on===true&&fx.duck.preset==='balanced'&&fx.duck.attack===1&&
  fx.duck.segments.length===1;})());
ok('audioStats gated RMS ignores silence',(()=>{const st=H.audioStats(
 synth([[2,.25],[4,0]]),16000);
 return st.peak>.24&&st.rmsDb>-18&&st.rmsDb<-12&&st.activeWindows>0;})());
ok('normalizeGain lifts quiet, protects peaks',(()=>{
 const quiet=H.normalizeGain({peak:.1,rmsDb:-30},-16);
 const hot=H.normalizeGain({peak:.95,rmsDb:-20},-14);
 return quiet>3&&quiet<=4&&hot<=1.04&&hot>1;})());
ok('normalizeGain silence is no-op',H.normalizeGain({peak:0,rmsDb:-99},-16)===1);
ok('loudness targets social/balanced/gentle',H.LOUDNESS_TARGETS.length===3&&
 H.loudnessTarget('social').db===-14&&H.loudnessTarget('nope').id==='balanced');
ok('EQ presets: 7 with real biquad specs',H.EQ_PRESETS.length===7&&
 H.EQ_PRESETS.every(p=>p.filters.every(f=>
  ['highpass','lowpass','peaking','lowshelf','highshelf'].includes(f.type)&&f.freq>0))&&
 H.eqPreset('voice-clear').filters.length===4&&H.eqPreset('none').filters.length===0);
ok('gate envelope + gain opens on speech, closes on noise',(()=>{
 const env=H.gateEnvelope(synth([[1,.5],[1,.001],[1,.5]]),16000);
 return env.levels.length>=59&&H.gateGainAt(env,.5,-42)>.95&&
  H.gateGainAt(env,1.5,-42)<.2;})());
ok('gate soft knee is gradual',(()=>{const env={window:.05,levels:[-42,-42,-42]};
 const g=H.gateGainAt(env,.05,-42);return g>.4&&g<.65;})());
ok('item fx defaults + active detection',(()=>{
 const d=H.normalizeItemFx({});
 return d.eq==='none'&&d.normGain===1&&!H.itemFxActive({})&&
  H.itemFxActive({fx:{eq:'warm'}})&&H.itemFxActive({fx:{normGain:2}});})());
ok('SFX library: 12 generated effects with icons',H.SFX.length===12&&
 ['whoosh','pop','click','ding','riser','boom'].every(id=>H.sfxById(id))&&
 H.SFX.every(f=>H.ICONS[f.icon]&&f.dur>0&&f.dur<=1.5)&&
 new Set(H.SFX.map(f=>f.id)).size===12);



/* Day 12: colour grade */
ok('8 built-in looks with swatches + icons',H.LOOKS.length===8&&
 new Set(H.LOOKS.map(l=>l.id)).size===8&&
 H.LOOKS.every(l=>l.swatch.length===2&&l.desc.length>8)&&
 ['histogram','thermometer','cube','match','aperture'].every(n=>H.ICONS[n]));
ok('grade defaults inactive, junk normalised',!H.gradeActive({})&&
 H.bakeGradeLut(H.defaultGrade())===null&&
 H.normalizeGrade({grade:{look:'nope',temp:999,amount:5}}).temp===100&&
 H.normalizeGrade({grade:{look:'custom'}}).look==='none');
ok('silver mono desaturates',(()=>{const c=H.applyGradeRgb(.9,.2,.1,{look:'silver-mono'});
 return Math.abs(c[0]-c[1])<.03&&Math.abs(c[1]-c[2])<.03;})());
ok('look amount mixes toward original',(()=>{const full=H.applyGradeRgb(.2,.4,.8,{look:'golden',amount:1});
 const half=H.applyGradeRgb(.2,.4,.8,{look:'golden',amount:.5});
 return half[0]>.2&&half[0]<full[0];})());
ok('temperature warms (R up, B down)',(()=>{const c=H.applyGradeRgb(.5,.5,.5,{temp:80});
 return c[0]>.55&&c[2]<.45;})());
ok('exposure +100 doubles, shadows lift darks',(()=>{
 const e=H.applyGradeRgb(.25,.25,.25,{exposure:100});
 const sh=H.applyGradeRgb(.05,.05,.05,{shadows:100});
 const hi=H.applyGradeRgb(.95,.95,.95,{highlights:-100});
 return Math.abs(e[0]-.5)<.02&&sh[0]>.15&&hi[0]<.9;})());
ok('HSL blue hue shift moves blue toward purple, grey untouched',(()=>{
 const b=H.applyGradeRgb(0,0,1,{hsl:{blue:{h:100,s:0,l:0}}});
 const grey=H.applyGradeRgb(.5,.5,.5,{hsl:{red:{h:100,s:100,l:50}}});
 return b[0]>.25&&b[2]===1&&grey.every(v=>Math.abs(v-.5)<.01);})());
ok('HSL red saturation cut greys red only',(()=>{
 const r=H.applyGradeRgb(1,0,0,{hsl:{red:{h:0,s:-100,l:0}}});
 const g=H.applyGradeRgb(0,1,0,{hsl:{red:{h:0,s:-100,l:0}}});
 return r[0]<1&&r[1]>0&&g[1]===1&&g[0]===0;})());
ok('rgb/hsl roundtrip',(()=>{const hsl=H.rgbToHsl(.2,.6,.9);
 const rgb=H.hslToRgb(hsl[0],hsl[1],hsl[2]);
 return rgb.every((v,i)=>Math.abs(v-[.2,.6,.9][i])<.01);})());
ok('bake LUT 33^3 + sample matches direct grade',(()=>{
 const grade={look:'blockbuster',temp:15,contrast:10};
 const lut=H.bakeGradeLut(grade);
 const via=H.sampleLut(lut.data,lut.size,.3,.55,.8,255);
 const direct=H.applyGradeRgb(.3,.55,.8,grade);
 return lut.size===33&&lut.data.length===33*33*33*3&&
  via.every((v,i)=>Math.abs(v-direct[i])<.02);})());
ok('applyLutToPixels keeps alpha',(()=>{const px=new Uint8ClampedArray([200,40,40,77]);
 H.applyLutToPixels(px,H.bakeGradeLut({look:'silver-mono'}));
 return px[3]===77&&Math.abs(px[0]-px[1])<12;})());
const cubeText='TITLE "Test Warm"\n# comment\nLUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n'+
 '0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n';
ok('parseCube reads title/size/rows',(()=>{const p=H.parseCube(cubeText);
 return p.title==='Test Warm'&&p.size===2&&p.data.length===24&&p.data[3]===1;})());
ok('parseCube rejects 1D + incomplete + junk',(()=>{
 const throws=t=>{try{H.parseCube(t);return false;}catch(e){return e.message.length>5;}};
 return throws('LUT_1D_SIZE 4\n0 0 0')&&
  throws('LUT_3D_SIZE 3\n0 0 0\n1 1 1')&&throws('hello world')&&throws('');})());
ok('imported LUT applies through grade',(()=>{
 const p=H.parseCube(cubeText.replace('1 0 0','0.5 0 0'));
 const lut={data:H.lutFloatToBytes(p.data),size:p.size,scale:255};
 const c=H.applyGradeRgb(1,0,0,{look:'custom',lutId:'x',amount:1},lut);
 return Math.abs(c[0]-.5)<.03;})());
ok('resampleLut caps 64 to 33',(()=>{
 const big=new Uint8ClampedArray(64*64*64*3);
 for(let i=0;i<big.length;i++)big[i]=i%256;
 const small=H.resampleLut(big,64,33);
 return small.size===33&&small.data.length===33*33*33*3&&
  H.resampleLut(small.data,33,33).size===33;})());
function solidPx(r,g,b,n){const px=new Uint8ClampedArray((n||400)*4);
 for(let i=0;i<(n||400);i++)px.set([r,g,b,255],i*4);return px;}
ok('frameStats mean/std/clipping',(()=>{const st=H.frameStats(solidPx(255,0,0));
 const dark=H.frameStats(solidPx(2,2,2));
 return Math.abs(st.mean[0]-1)<.01&&st.std[0]<.01&&dark.clipShadow===1&&
  st.satMean>.99;})());
ok('histogramBins normalized peaks',(()=>{const h=H.histogramBins(solidPx(200,100,50),64);
 return h.bins===64&&Math.max(...h.r)===1&&h.count===400;})());
ok('autoEnhance brightens + warms dark blue frame',(()=>{
 const fix=H.autoEnhance(H.frameStats(solidPx(35,55,95,900)),.75);
 return fix.exposure>10&&fix.temp>5&&/brightened/.test(fix.label);})());
ok('autoEnhance strength scales moves',(()=>{
 const st=H.frameStats(solidPx(35,55,95,900));
 return Math.abs(H.autoEnhance(st,.45).exposure)<
  Math.abs(H.autoEnhance(st,1).exposure);})());
ok('autoEnhance protects blown highlights',(()=>{
 const px=solidPx(120,120,120,1000);
 for(let i=0;i<200;i++)px.set([255,255,255,255],i*4);
 return H.autoEnhance(H.frameStats(px),1).highlights<0;})());
ok('matchColour gain/offset move src mean to ref',(()=>{
 const src={mean:[.3,.35,.4],std:[.1,.1,.1]};
 const ref={mean:[.55,.5,.45],std:[.18,.15,.12]};
 const m=H.matchColour(src,ref);
 const moved=[0,1,2].map(i=>src.mean[i]*m.gain[i]+m.offset[i]);
 return moved.every((v,i)=>Math.abs(v-ref.mean[i])<.01)&&
  m.gain[0]>1.5;})());
ok('match in grade shifts colour toward reference',(()=>{
 const c=H.applyGradeRgb(.3,.35,.4,{match:{gain:[1.8,1.5,1.2],
  offset:[.01,-.02,-.03],amount:1}});
 return c[0]>.5&&c[2]<.47;})());


/* Day 13: speed ramp + reverse + freeze + boomerang */
const near=(a,b,e)=>Math.abs(a-b)<(e||0.01);
ok('ramp presets = 8 with notes',H.RAMP_PRESETS.length===8&&
 H.RAMP_PRESETS.every(p=>p.note&&p.points.length>=2&&
  p.points[0].p===0&&p.points[p.points.length-1].p===1));
ok('time icons present',['rewind','boomerang','snowflake']
 .every(n=>H.ICONS[n]));
const hero={id:'h',trimStart:0,trimEnd:4,speed:1,
 ramp:{preset:'hero',points:H.rampPreset('hero').points}};
ok('hero ramp stretches duration',H.clipDur(hero)>4.8&&H.clipDur(hero)<5.3);
ok('hero midpoint is source midpoint at 0.25x',
 near(H.sourceTime(hero,H.clipDur(hero)/2),2)&&
 near(H.instantSpeed(hero,H.clipDur(hero)/2),0.25));
ok('hero ends at trimEnd',near(H.sourceTime(hero,H.clipDur(hero)),4));
ok('ramp offset/local roundtrip',[0.3,1.7,3.9].every(t=>
 near(H.localAtPassOffset(hero,H.passOffsetAt(hero,t)),t,0.001)));
ok('speedAtP interpolates',near(H.speedAtP(
 [{p:0,s:1},{p:1,s:3}],0.5),2));
ok('normalizeRamp clamps + pins endpoints',(()=>{
 const r=H.normalizeRamp({points:[{p:.2,s:99},{p:.8,s:.01}]});
 return r.points[0].p===0&&r.points[0].s===4&&
  r.points[1].p===1&&r.points[1].s===0.1;})());
ok('normalizeRamp rejects junk',H.normalizeRamp(null)===null&&
 H.normalizeRamp({points:[{p:0,s:1}]})===null);
const rev={id:'r',trimStart:2,trimEnd:6,speed:2,reverse:true};
ok('reverse maps end to start',H.clipDur(rev)===2&&
 H.sourceTime(rev,0)===6&&H.sourceTime(rev,1)===4&&
 near(H.sourceTime(rev,2),2)&&H.instantSpeed(rev,1)===-2);
ok('reverse localForSource',H.localForSource(rev,4)===1);
const boom={id:'b',trimStart:0,trimEnd:3,speed:1,boomerang:true};
ok('boomerang doubles and retraces',H.clipDur(boom)===6&&
 [0,1.5,3,4.5,6].every((t,i)=>
  near(H.sourceTime(boom,t),[0,1.5,3,1.5,0][i]))&&
 H.instantSpeed(boom,4.5)===-1);
const boomRev=Object.assign({},boom,{reverse:true});
ok('boomerang+reverse starts at end',
 H.sourceTime(boomRev,0)===3&&near(H.sourceTime(boomRev,6),3));
const frz={id:'f',trimStart:1,trimEnd:5,speed:1,freeze:true,
 freezeAt:2.5,freezeDur:2};
ok('freeze holds frame + duration',H.clipDur(frz)===2&&
 H.sourceTime(frz,0)===2.5&&H.sourceTime(frz,1.9)===2.5&&
 H.instantSpeed(frz,1)===0&&H.localForSource(frz,2.5)===0&&
 H.localForSource(frz,3)===null);
ok('split ramp preserves total + curve',(()=>{
 const parts=H.splitClip(hero,H.clipDur(hero)/2,'x');
 return parts&&near(H.clipDur(parts[0])+H.clipDur(parts[1]),
  H.clipDur(hero),0.001)&&near(parts[0].trimEnd,2)&&
  near(parts[1].trimStart,2)&&H.rampPoints(parts[0])&&
  H.rampPoints(parts[1]);})());
ok('split reverse keeps direction + ranges',(()=>{
 const parts=H.splitClip(rev,1,'x');
 return parts&&parts[0].trimStart===4&&parts[0].trimEnd===6&&
  parts[1].trimStart===2&&parts[1].trimEnd===4&&
  parts.every(p=>p.reverse)&&
  H.sourceTime(parts[0],0)===6&&H.sourceTime(parts[1],0)===4;})());
ok('split freeze splits hold',(()=>{
 const parts=H.splitClip(frz,0.8,'x');
 return parts&&near(H.clipDur(parts[0]),0.8)&&
  near(H.clipDur(parts[1]),1.2)&&
  parts.every(p=>p.freeze&&p.freezeAt===2.5);})());
ok('split boomerang refused',H.splitClip(boom,2,'x')===null);
ok('trim reverse head cuts source end',(()=>{
 const n=H.trimClip(rev,'left',0.5);
 return n.trimStart===2&&n.trimEnd===5&&near(H.clipDur(n),1.5);})());
ok('trim reverse tail extends toward source start',(()=>{
 const n=H.trimClip(Object.assign({},rev,{duration:8}),'right',0.5);
 return n.trimStart===1&&n.trimEnd===6;})());
ok('trim freeze changes hold only',(()=>{
 const n=H.trimClip(frz,'right',1.5);
 return near(H.clipDur(n),3.5)&&n.trimStart===1&&n.trimEnd===5;})());
ok('trim ramp head keeps curve shape',(()=>{
 const n=H.trimClip(hero,'left',1);
 return H.rampPoints(n)&&H.clipDur(n)<H.clipDur(hero)&&
  near(H.clipDur(n),H.clipDur(hero)-1,0.02);})());
ok('silence apply on reverse orders keeps backwards',(()=>{
 const res=H.applySilenceToClips([rev],
  {r:[{start:2,end:3},{start:4,end:6}]},()=>'n1');
 return res.clips.length===2&&
  res.clips[0].trimStart===4&&res.clips[0].trimEnd===6&&
  res.clips[1].trimStart===2&&res.clips[1].trimEnd===3&&
  res.clips.every(c=>c.reverse)&&
  near(res.segments[0].oldStart,0)&&near(res.segments[0].oldEnd,1)&&
  near(res.segments[1].oldStart,1.5)&&near(res.segments[1].newStart,1);})());
ok('silence apply leaves freeze whole',(()=>{
 const res=H.applySilenceToClips([frz],
  {f:[{start:1,end:2}]},()=>'n1');
 return res.clips.length===1&&res.clips[0].freeze;})());
ok('beat auto-cut slices ramp + skips boomerang',(()=>{
 const res=H.splitClipsAtTimes([hero,boom],[2,7,8],(()=>{let i=0;
  return()=>'p'+(++i);})(),{minPiece:0.4});
 const heroPieces=res.clips.filter(c=>!c.boomerang);
 return res.skipped===1&&res.clips.some(c=>c.boomerang)&&
  near(heroPieces.reduce((a,c)=>a+H.clipDur(c),0),
   H.clipDur(hero),0.02);})());
ok('transcript plan maps ramp keeps + blocks freeze',(()=>{
 const plan=H.planTranscriptCuts([hero,frz],
  [{start:1,end:2},{start:H.clipDur(hero)+0.5,
    end:H.clipDur(hero)+1}]);
 return plan.keepsById.h&&plan.keepsById.h.length===2&&
  plan.blocked>0.4&&!plan.keepsById.f;})());
ok('transcript plan reverse keep source range',(()=>{
 const plan=H.planTranscriptCuts([rev],[{start:0,end:0.5}]);
 return plan.keepsById.r.length===1&&
  near(plan.keepsById.r[0].start,2)&&
  near(plan.keepsById.r[0].end,5);})());
ok('clipTimeBadge labels',H.clipTimeBadge(hero).label==='ramp'&&
 H.clipTimeBadge(rev).label==='reverse · 2×'&&
 H.clipTimeBadge(frz).label==='freeze'&&
 H.clipTimeBadge({trimStart:0,trimEnd:2,speed:1})===null&&
 H.clipTimeBadge({trimStart:0,trimEnd:2,speed:2}).label==='2×');
ok('sourceLenForDur fits slot under ramp',(()=>{
 const len=H.sourceLenForDur(hero,3);
 const fitted=Object.assign({},hero,{trimEnd:len});
 return near(H.clipDur(fitted),3,0.01);})());
ok('replaceSlotClip keeps pacing with ramp',(()=>{
 const slot=Object.assign({},hero,{id:'s',type:'sample',
  slot:{label:'Slot',hint:'',filled:false}});
 const n=H.replaceSlotClip(slot,{id:'m',type:'video',
  name:'Mine',duration:30});
 return near(H.clipDur(n),H.clipDur(hero),0.02)&&n.ramp;})());
ok('timeFxActive',H.timeFxActive(hero)&&H.timeFxActive(rev)&&
 !H.timeFxActive({trimStart:0,trimEnd:2,speed:2}));


/* Day 14: hardening + delight */
ok('preview qualities = 4 with descending res',
 H.PREVIEW_QUALITIES.length===4&&
 H.PREVIEW_QUALITIES.every((q,i,a)=>i===0||q.res<a[i-1].res));
ok('previewSize full 9:16 = 406x720',
 (()=>{const s=H.previewSize('9:16','full');
  return s.w===406&&s.h===720;})());
ok('previewSize smooth is quarter pixels',
 (()=>{const f=H.previewSize('9:16','full'),
   s=H.previewSize('9:16','smooth');
  return Math.abs((s.w*s.h)/(f.w*f.h)-0.25)<0.02;})());
ok('previewQuality falls back to full',
 H.previewQuality('nope').id==='full');
ok('suggest saver when fps low',
 H.suggestPreviewQuality({fps:12}).id==='saver');
ok('suggest smooth when fps mid',
 H.suggestPreviewQuality({fps:22}).id==='smooth');
ok('suggest smooth on 2GB device',
 H.suggestPreviewQuality({deviceMemory:2}).id==='smooth');
ok('suggest balanced long timeline 4GB',
 H.suggestPreviewQuality({deviceMemory:4,clipCount:20}).id==='balanced');
ok('suggest full when fps high',
 H.suggestPreviewQuality({fps:58}).id==='full');
ok('suggest reason always present',
 !!H.suggestPreviewQuality({}).reason);
ok('tour steps = 7 with icons+targets',
 H.TOUR_STEPS.length===7&&
 H.TOUR_STEPS.every(s=>s.title&&s.body&&H.ICONS[s.icon]&&s.target));
ok('projectMediaIds skips samples + dedupes',(()=>{
 const p={clips:[{id:'a',type:'video'},{id:'s',type:'sample'},
  {id:'a',type:'video'}],overlays:[{id:'o',type:'image'}],
  audios:[{id:'m',type:'audio'}]};
 return H.projectMediaIds(p).join(',')==='a,o,m';})());
const day14Proj={id:'p1',name:'My Edit',aspect:'9:16',
 clips:[{id:'a',type:'video',name:'clip'}],overlays:[],
 audios:[{id:'m',type:'audio',name:'song'}],texts:[],updated:1000};
const day14File=H.buildProjectFile(day14Proj,
 [{id:'a',name:'clip',type:'video/mp4',data:'QUJD'},
  {id:'m',name:'song',type:'audio/wav',data:'REVG'}],2000);
ok('buildProjectFile shape',
 day14File.app==='cutlab'&&day14File.kind==='project'&&
 day14File.version===1&&day14File.exportedAt===2000&&
 day14File.media.length===2);
ok('validate good backup',(()=>{
 const v=H.validateProjectFile(day14File);
 return v.ok&&v.mediaBytes===6&&v.missing.length===0;})());
ok('validate rejects foreign file',
 !H.validateProjectFile({app:'other'}).ok);
ok('validate rejects newer version',
 !H.validateProjectFile(Object.assign({},day14File,{version:99})).ok);
ok('validate reports missing media',(()=>{
 const v=H.validateProjectFile(H.buildProjectFile(day14Proj,
  [{id:'a',name:'c',type:'video/mp4',data:'QUJD'}]));
 return v.ok&&v.missing.join(',')==='m';})());
ok('validate rejects damaged media',
 !H.validateProjectFile(H.buildProjectFile(day14Proj,
  [{id:'a',name:'c',type:'x',data:'!!!not-base64!!!'}])).ok);
ok('base64ByteLength',H.base64ByteLength('QUJD')===3&&
 H.base64ByteLength('QUI=')===2&&H.base64ByteLength('QQ==')===1);
ok('remapProjectIds fresh ids + map',(()=>{
 let n=0;const r=H.remapProjectIds(day14Proj,()=>'new'+(++n));
 return r.project.id!=='p1'&&r.project.clips[0].id===r.idMap.a&&
  r.project.audios[0].id===r.idMap.m&&
  day14Proj.clips[0].id==='a';})());
ok('projectFileName',H.projectFileName('My Edit!')==='my-edit.cutlab.json');
const day14Rec={project:{id:'p1',name:'My Edit',
 clips:[{id:'a'}],updated:5000},savedAt:5000};
ok('recovery offered after unclean shutdown',
 H.recoveryDecision({sessionClean:false,recovery:day14Rec,
  current:{id:'p1',updated:5000}}).show===true);
ok('recovery offered when copy newer',
 H.recoveryDecision({sessionClean:true,recovery:day14Rec,
  current:{id:'p1',updated:1000}}).reason==='recovery-newer');
ok('recovery quiet when up to date',
 H.recoveryDecision({sessionClean:true,recovery:day14Rec,
  current:{id:'p1',updated:5000}}).show===false);
ok('recovery quiet with no copy',
 H.recoveryDecision({sessionClean:false,recovery:null,
  current:null}).show===false);
ok('perfBudget rows + levels',(()=>{
 const rows=H.perfBudget({fps:12,deviceMemory:2,cores:8,
  usage:95,quota:100,clipCount:80,mediaBytes:1048576});
 const by={};rows.forEach(r=>by[r.id]=r);
 return rows.length===5&&by.fps.level==='bad'&&
  by.memory.level==='warn'&&by.cores.level==='ok'&&
  by.storage.level==='bad'&&by.timeline.level==='bad';})());
ok('perfBudget unknown never invented',(()=>{
 const rows=H.perfBudget({});
 return rows.every(r=>r.level==='unknown'||r.id==='timeline')&&
  /press play/.test(rows[0].value);})());
ok('day14 icons exist',
 ['shield','compass','archive','history','activity','hardDrive']
  .every(n=>!!H.ICONS[n]));

/* Day 15: motion tracking */
ok('track modes = tap/face/person with icons',
 H.TRACK_MODES.length===3&&
 H.TRACK_MODES.every(m=>H.ICONS[m.icon]&&m.note));
ok('track placements = 5',H.TRACK_PLACEMENTS.length===5&&
 H.trackPlacement('above').dy<0&&H.trackPlacement('nope').id==='on');
ok('body anchors cover head/chest/hands/hips',
 ['head','chest','left-hand','right-hand','hips']
  .every(id=>H.TRACK_BODY_ANCHORS.some(a=>a.id===id)));
ok('faceAnchor centre + size',(()=>{const a=H.faceAnchor(
 {x:.3,y:.2,w:.4,h:.3});
 return a.x===.5&&a.y===.35&&a.size===.4;})());
ok('faceAnchor rejects empty box',H.faceAnchor(null)===null&&
 H.faceAnchor({x:0,y:0,w:0,h:0})===null);
const poseLm=Array.from({length:33},()=>({x:.5,y:.5,visibility:.9}));
poseLm[0]={x:.5,y:.15,visibility:.95};
poseLm[11]={x:.38,y:.3,visibility:.95};
poseLm[12]={x:.62,y:.3,visibility:.95};
poseLm[15]={x:.2,y:.55,visibility:.9};
poseLm[16]={x:.8,y:.55,visibility:.9};
poseLm[23]={x:.43,y:.6,visibility:.95};
poseLm[24]={x:.57,y:.6,visibility:.95};
ok('poseAnchor chest midpoint + shoulder size',(()=>{const a=
 H.poseAnchor(poseLm,'chest');
 return Math.abs(a.x-.5)<1e-9&&Math.abs(a.y-.3)<1e-9&&
  Math.abs(a.size-.24)<1e-9;})());
ok('poseAnchor head + hand',H.poseAnchor(poseLm,'head').y===.15&&
 H.poseAnchor(poseLm,'left-hand').x===.2);
ok('poseAnchor low visibility = missing',(()=>{
 const lm=poseLm.map(p=>Object.assign({},p));
 lm[0].visibility=.1;return H.poseAnchor(lm,'head')===null;})());
ok('poseAnchor rejects short landmark list',
 H.poseAnchor([{x:0,y:0}],'chest')===null);
ok('pickDetection largest without prev',
 H.pickDetection([{x:.2,y:.2,size:.1},{x:.8,y:.8,size:.3}],null)
  .size===.3);
ok('pickDetection nearest with prev (no person jump)',
 H.pickDetection([{x:.2,y:.2,size:.3},{x:.8,y:.8,size:.1}],
  {x:.75,y:.75}).x===.8);
ok('pickDetection empty = null',H.pickDetection([],null)===null);
ok('grayFromRgba luminance',(()=>{const g=H.grayFromRgba(
 new Uint8ClampedArray([255,0,0,255,0,255,0,255,0,0,255,255]),3,1);
 return g[0]===76&&g[1]===150&&g[2]===29;})());
/* synthetic moving target: bright disc with a dark core on texture */
function trackFrame(w,h,cx,cy){
 const g=new Uint8ClampedArray(w*h).fill(45);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const d=Math.hypot(x-cx,y-cy);
  if(d<5)g[y*w+x]=30;else if(d<10)g[y*w+x]=235;
  else if(d<14)g[y*w+x]=110;}
 for(let i=0;i<g.length;i++)g[i]+=((i*2654435761)%13)-6;
 return g;}
const tw15=160,th15=200;
const patch15=H.extractPatch(trackFrame(tw15,th15,40,60),
 tw15,th15,40,60,11);
ok('extractPatch finds texture',!!patch15&&patch15.std>20);
ok('extractPatch flat wall = null',
 H.extractPatch(new Uint8ClampedArray(100*100).fill(128),
  100,100,50,50,8)===null);
ok('extractPatch near edge = null',
 H.extractPatch(trackFrame(tw15,th15,40,60),tw15,th15,4,60,11)===null);
ok('nccAt identical = 1, shifted lower',(()=>{
 const f=trackFrame(tw15,th15,40,60);
 return Math.abs(H.nccAt(f,tw15,th15,patch15,40,60)-1)<.01&&
  H.nccAt(f,tw15,th15,patch15,90,140)<.55;})());
ok('nccSearch finds moved target',(()=>{const hit=H.nccSearch(
 trackFrame(tw15,th15,64,84),tw15,th15,patch15,52,72,26);
 return hit.x===64&&hit.y===84&&hit.score>.9;})());
const tracker15=H.createPatchTracker(
 H.extractPatch(trackFrame(tw15,th15,40,60),tw15,th15,40,60,11),{});
const trackPts15=[];
for(let i=0;i<=20;i++){
 const hit=tracker15.step(trackFrame(tw15,th15,40+i*4,60+i*3),
  tw15,th15);
 trackPts15.push({t:i/10,x:hit.x/tw15,y:hit.y/th15,size:.15,
  score:hit.score,found:hit.found});}
ok('patch tracker follows 80px move exactly',
 trackPts15.every((p,i)=>p.found&&
  Math.abs(p.x-(40+i*4)/tw15)<.01&&
  Math.abs(p.y-(60+i*3)/th15)<.01));
ok('patch tracker reports lost on blank frame',(()=>{
 const tr=H.createPatchTracker(
  H.extractPatch(trackFrame(tw15,th15,40,60),tw15,th15,40,60,11),{});
 const hit=tr.step(new Uint8ClampedArray(tw15*th15).fill(90),
  tw15,th15);
 return hit.found===false&&hit.x===40&&hit.y===60;})());
ok('trackStats found % + travel',(()=>{const s=
 H.trackStats(trackPts15);
 return s.total===21&&s.foundPct===100&&s.travel>.4;})());
ok('fillTrackGaps interpolates + holds ends',(()=>{
 const pts=[{t:0,x:0,y:0,size:.2,found:false},
  {t:1,x:.2,y:.4,size:.2,found:true},
  {t:2,x:0,y:0,size:.2,found:false},
  {t:3,x:.6,y:.8,size:.4,found:true},
  {t:4,x:0,y:0,size:.2,found:false}];
 const out=H.fillTrackGaps(pts);
 return out[0].x===.2&&Math.abs(out[2].x-.4)<1e-9&&
  Math.abs(out[2].size-.3)<1e-9&&out[4].x===.6&&
  pts[2].x===0;})());
ok('smoothTrack keeps ends exact, tames jitter',(()=>{
 const pts=[];for(let i=0;i<11;i++)pts.push({t:i/10,
  x:.5+(i%2?.04:-.04),y:.5,size:.2,found:true});
 const out=H.smoothTrack(pts,1);
 return out[0].x===pts[0].x&&out[10].x===pts[10].x&&
  Math.abs(out[5].x-.5)<.02;})());
ok('smoothTrack amount 0 = raw',(()=>{
 const pts=[{t:0,x:.1,y:.1,found:true},{t:1,x:.9,y:.9,found:true}];
 return H.smoothTrack(pts,0)[1].x===.9;})());
ok('decimateTrack caps + keeps ends',(()=>{
 const pts=Array.from({length:200},(_,i)=>({t:i,x:i/200,y:0,
  found:true}));
 const out=H.decimateTrack(pts,90);
 return out.length===90&&out[0].t===0&&out[89].t===199;})());
const kf15=H.trackToKf(trackPts15,{start:0,dur:2,
 placement:'above',aspect:9/16,smooth:.5,followScale:true});
ok('trackToKf x/y/scale diamonds span item',
 kf15.x.length===21&&kf15.y.length===21&&kf15.scale.length===21&&
 kf15.x[0].t===0&&kf15.x[20].t===2);
ok('trackToKf above sits over anchor, ends exact',(()=>{
 const rawY=60/th15,off=.85*.15*(9/16);
 return Math.abs(kf15.y[0].v-(rawY-off))<.001&&
  Math.abs(kf15.x[0].v-40/tw15)<.001&&
  Math.abs(kf15.x[20].v-120/tw15)<.001;})());
ok('trackToKf scale follows size ratio',(()=>{
 const pts=[{t:5,x:.5,y:.5,size:.2,found:true},
  {t:6,x:.5,y:.5,size:.3,found:true},
  {t:7,x:.5,y:.5,size:.4,found:true}];
 const kf=H.trackToKf(pts,{start:5,dur:2,smooth:0,
  followScale:true,baseScale:1});
 return kf.scale[0].v===1&&kf.scale[1].v===1.5&&
  kf.scale[2].v===2&&kf.x[0].t===0&&kf.x[2].t===2;})());
ok('trackToKf no scale unless asked',
 !H.trackToKf(trackPts15,{start:0,dur:2}).scale);
ok('trackToKf offset + clamp',(()=>{
 const pts=[{t:0,x:.98,y:.02,size:.2,found:true},
  {t:1,x:.99,y:.01,size:.2,found:true}];
 const kf=H.trackToKf(pts,{start:0,dur:1,smooth:0,
  offsetX:.1,offsetY:-.1});
 return kf.x[0].v<=1.2&&kf.y[0].v>=-.2;})());
ok('trackToKf pins ends when scan starts late',(()=>{
 const pts=[{t:1.5,x:.3,y:.3,size:.2,found:true},
  {t:2.5,x:.7,y:.7,size:.2,found:true}];
 const kf=H.trackToKf(pts,{start:1,dur:2,smooth:0});
 return kf.x[0].t===0&&kf.x[0].v===.3&&
  kf.x[kf.x.length-1].t===2;})());
ok('normalizeTrackMeta round-trip + junk',
 H.normalizeTrackMeta({mode:'face',points:42,foundPct:88,
  followScale:true}).points===42&&
 H.normalizeTrackMeta(null)===null&&
 H.normalizeTrackMeta({mode:'nope'}).mode==='tap');
ok('trackSampleTimes ~10/s capped',
 H.trackSampleTimes(0,2).length===21&&
 H.trackSampleTimes(3,60).length===141&&
 H.trackSampleTimes(3,2)[0]===3);
ok('day15 icons exist',
 ['track','face','anchor'].every(n=>!!H.ICONS[n]));
/* Day 16: auto-reframe */
ok('reframe aspects + modes + engines',
 H.REFRAME_ASPECTS.length===4&&H.REFRAME_MODES.length===3&&
 H.REFRAME_ENGINES.length===3&&
 H.reframeEngine('smart').name==='Smart focus'&&
 H.reframeMode('nope').id==='fill');
ok('cropLoss 16:9 into 9:16 throws away ~68%',
 Math.abs(H.cropLoss(1920,1080,'9:16')-.684)<.01&&
 H.cropLoss(1080,1920,'9:16')===0&&
 Math.abs(H.cropLoss(1920,1080,'1:1')-.4375)<.01);
ok('reframeRect fill centres the focus, frame covered',
 (()=>{const r=H.reframeRect(1920,1080,405,720,
  {mode:'fill',x:.2,y:.5,zoom:1});
  return Math.abs((r.x+.2*r.w)-202.5)<1&&r.x<=0&&r.x+r.w>=405&&
   Math.abs(r.visible-.316)<.01;})());
ok('reframeRect fill clamps at the edge, no gap',
 (()=>{const r=H.reframeRect(1920,1080,405,720,
  {mode:'fill',x:0,y:1,zoom:1});
  return r.x===0&&r.y===0;})());
ok('reframeRect bars fits whole frame',
 (()=>{const r=H.reframeRect(1920,1080,405,720,
  {mode:'bars',x:.9,y:.1,zoom:1});
  return r.w===405&&Math.abs(r.h-227.8)<1&&r.visible===1&&
   r.x===0&&r.y>200;})());
ok('reframeRect zoom tightens the crop',
 H.reframeRect(1920,1080,405,720,{mode:'fill',x:.5,y:.5,zoom:2})
  .visible<H.reframeRect(1920,1080,405,720,
  {mode:'fill',x:.5,y:.5,zoom:1}).visible);
ok('normalizeReframe clamps + dedups + junk',
 (()=>{const n=H.normalizeReframe({mode:'blur',x:2,y:-1,zoom:9,
   keys:[{t:1,x:.5,y:.5},{t:1.004,x:.6,y:.5},{t:'x',x:0,y:0}]});
  return n.mode==='blur'&&n.x===1&&n.y===0&&n.zoom===2.5&&
   n.keys.length===1&&n.keys[0].x===.6&&
   H.normalizeReframe(null)===null&&
   H.normalizeReframe('junk')===null;})());
ok('reframeAt smoothsteps between keys, holds ends',
 (()=>{const rf={mode:'fill',keys:[{t:0,x:.2,y:.4},
   {t:2,x:.8,y:.6}]};
  return H.reframeAt(rf,-1).x===.2&&H.reframeAt(rf,9).x===.8&&
   Math.abs(H.reframeAt(rf,1).x-.5)<.001&&
   H.reframeAt(rf,.5).x<.35;})());
ok('saliencyFocus finds the bright block, flat frame not found',
 (()=>{const g=new Uint8Array(64*48);
  for(let y=10;y<30;y++)for(let x=44;x<58;x++)g[y*64+x]=255;
  const f=H.saliencyFocus(g,64,48,null);
  const flat=H.saliencyFocus(new Uint8Array(64*48).fill(120),
   64,48,null);
  return f.found&&f.x>.7&&f.y>.3&&f.y<.55&&
   !flat.found&&flat.x===.5;})());
ok('saliencyFocus motion beats a static edge',
 (()=>{const a=new Uint8Array(64*48),b=new Uint8Array(64*48);
  for(let y=10;y<30;y++){for(let x=6;x<18;x++){a[y*64+x]=255;
   b[y*64+x]=255;}for(let x=46;x<56;x++)b[y*64+x]=200;}
  const f=H.saliencyFocus(b,64,48,a);
  return f.found&&f.x>.55;})());
ok('reframeKeysFromPoints follows, pins ends, headroom lifts',
 (()=>{const pts=[];for(let i=0;i<=20;i++)
   pts.push({t:i/10,x:.2+.03*i,y:.5,found:true});
  const k=H.reframeKeysFromPoints(pts,
   {dur:2,smooth:0,headroom:.08});
  return k[0].t===0&&Math.abs(k[0].x-.2)<.01&&
   k[k.length-1].t===2&&Math.abs(k[k.length-1].x-.8)<.01&&
   Math.abs(k[0].y-.42)<.01;})());
ok('reframeKeysFromPoints deadzone: still subject, still crop',
 (()=>{const pts=[];for(let i=0;i<=40;i++)
   pts.push({t:i/10,x:.5+((i%2)?.004:-.004),y:.5,found:true});
  return H.reframeKeysFromPoints(pts,{dur:4,smooth:.5})
   .length<=5;})());
ok('sliceReframe rebases with sampled boundaries',
 (()=>{const s=H.sliceReframe({mode:'fill',
   keys:[{t:0,x:.2,y:.5},{t:4,x:.8,y:.5}]},1,3);
  return s.keys.length===2&&s.keys[0].t===0&&
   Math.abs(s.keys[0].x-.294)<.01&&s.keys[1].t===2&&
   Math.abs(s.keys[1].x-.706)<.01;})());
ok('splitClip slices reframe keys with the clip',
 (()=>{const sp=H.splitClip({id:'a',trimStart:0,trimEnd:4,
   speed:1,reframe:{mode:'fill',
   keys:[{t:0,x:.2,y:.5},{t:4,x:.8,y:.5}]}},2,'b');
  return sp[0].reframe.keys[1].x===.5&&
   sp[1].reframe.keys[0].x===.5&&
   sp[1].reframe.keys[1].x===.8&&
   sp[0].reframe!==sp[1].reframe;})());
ok('day16 icons exist',
 ['reframe','focus'].every(n=>!!H.ICONS[n]));


/* Day 17: first-edit path */
ok('first-edit paths: 4 goals, templates resolve',
 H.FIRST_EDIT_PATHS.length===4&&
 H.FIRST_EDIT_PATHS.every(p=>!p.template||!!H.templateById(p.template))&&
 H.firstEditPath('talking').template==='talking-head'&&
 H.firstEditPath('junk').id==='quick');
ok('firstEditState empty project starts at media',
 (()=>{const st=H.firstEditState({clips:[],texts:[],audios:[]});
  return st.nextId==='media'&&st.pct===0&&!st.ready&&
   st.steps.length===4;})());
ok('firstEditState sample slots block export readiness',
 (()=>{const st=H.firstEditState({
   clips:[{type:'sample',duration:3,trimStart:0,trimEnd:3,speed:1,
    slot:{label:'Intro',filled:false}}],
   texts:[{kind:'text',text:'Hi'}],audios:[{id:'a'}],
   overlays:[{type:'sample'}]});
  return st.nextId==='media'&&st.sampleRemaining===1&&
   st.sampleOverlays===1&&st.pct===67&&!st.ready;})());
ok('firstEditState walks words then sound then ready',
 (()=>{const base={clips:[{type:'image',duration:4,trimStart:0,
    trimEnd:4,speed:1}],texts:[],audios:[]};
  const a=H.firstEditState(base);
  const b=H.firstEditState(Object.assign({},base,
   {texts:[{kind:'text',text:'Title'}]}));
  const c=H.firstEditState(Object.assign({},base,
   {texts:[{kind:'text',text:'Title'}],audios:[{id:'a'}]}));
  const d=H.firstEditState({clips:[{type:'video',duration:5,
    trimStart:0,trimEnd:5,speed:1,volume:1}],
   captions:{cues:[{text:'hello'}]},texts:[],audios:[]});
  return a.nextId==='words'&&b.nextId==='sound'&&
   c.nextId==='export'&&c.ready&&c.pct===100&&d.ready;})());
ok('firstEditState sticker alone is not words, muted clip not sound',
 (()=>{const st=H.firstEditState({
   clips:[{type:'video',duration:5,trimStart:0,trimEnd:5,speed:1,volume:0}],
   texts:[{kind:'sticker',text:''}],audios:[]});
  return st.nextId==='words'&&!st.steps[2].done;})());
ok('planSlotFill fills open slots in order, extras reported',
 (()=>{const slots=[{id:'a',filled:true},{id:'b',filled:false},
   {id:'c',filled:false}];
  const p1=H.planSlotFill(slots,5),p2=H.planSlotFill(slots,1),
   p3=H.planSlotFill([],3);
  return p1.slotIds.join()=== 'b,c'&&p1.extraFiles===3&&
   p1.remainingAfter===0&&p2.slotIds.join()==='b'&&
   p2.remainingAfter===1&&p3.used===0&&p3.extraFiles===3;})());


/* Day 18.6: timeline layout */
ok('timeline heights: compact/standard/roomy presets',
 H.TIMELINE_HEIGHTS.length===3&&
 H.timelineHeight('compact').scale<1&&
 H.timelineHeight('standard').scale===1&&
 H.timelineHeight('roomy').scale>1&&
 H.timelineHeight('junk').id==='standard');
ok('normalizeTimelineLayout defaults + junk-safe',
 (()=>{const a=H.normalizeTimelineLayout(null),
   b=H.normalizeTimelineLayout('nope'),
   c=H.normalizeTimelineLayout({collapsed:'yes',scale:'big'});
  return !a.collapsed&&a.preset==='standard'&&a.scale===1&&
   b.scale===1&&c.collapsed&&c.scale===1;})());
ok('normalizeTimelineLayout clamps scale, matches presets',
 (()=>{const a=H.normalizeTimelineLayout({scale:99}),
   b=H.normalizeTimelineLayout({scale:.01}),
   c=H.normalizeTimelineLayout({preset:'roomy'}),
   d=H.normalizeTimelineLayout({scale:1.12});
  return a.scale===1.65&&a.preset==='custom'&&
   b.scale===.62&&c.preset==='roomy'&&c.scale===1.3&&
   d.preset==='custom'&&d.scale===1.12;})());
ok('timelineScaleFromDrag up grows, down shrinks, clamped',
 H.timelineScaleFromDrag(1,-130)===1.5&&
 H.timelineScaleFromDrag(1,130)===.5+0.12&&
 H.timelineScaleFromDrag(1.6,-999)===1.65&&
 H.timelineScaleFromDrag(.7,999)===.62);
ok('day18.6 icons exist',
 ['chevronUp','panelBottom','grip'].every(n=>!!H.ICONS[n]));

console.log(pass+'/'+(pass+fail)+' unit tests passed');process.exit(fail?1:0);
