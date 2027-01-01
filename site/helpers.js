(function(root,factory){if(typeof module!=='undefined'&&module.exports)module.exports=factory();else root.CutHelpers=factory();})(typeof self!=='undefined'?self:this,function(){
'use strict';
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function fmtTime(s){s=Math.max(0,s||0);var m=Math.floor(s/60),sec=Math.floor(s%60),cs=Math.floor((s%1)*10);return m+':'+String(sec).padStart(2,'0')+'.'+cs;}
/* ================= TIME MAP (Day 13: speed ramp + reverse +
   freeze + boomerang) =================
   One mapping drives preview, cover and both export engines:
   local timeline seconds -> source seconds.
   - Constant speed: c.speed (the original model).
   - Ramp: c.ramp={preset,points:[{p,s}]} — speed s as a function of
     pass progress p (0..1 across the trimmed range, in playback
     direction, so a hero slow-mo stays centred even reversed).
     Piecewise-linear speed; duration is the exact integral of
     len/s(p), inverted analytically per segment.
   - Reverse: c.reverse plays the pass backwards.
   - Boomerang: c.boomerang plays the pass, then retraces it
     (duration doubles; combines with reverse/ramp).
   - Freeze: c.freeze holds c.freezeAt for c.freezeDur timeline
     seconds and overrides the rest.
   Frame interpolation is explicitly out of scope: slow sections
   hold source frames longer, they do not invent new ones. */
var SPEED_MIN=0.1,SPEED_MAX=4;
var RAMP_PRESETS=[
 {id:'hero',name:'Hero slow-mo',icon:'curve',
  note:'Normal speed, slow right down on the moment, back to normal',
  points:[{p:0,s:1},{p:.35,s:1},{p:.5,s:.25},{p:.65,s:1},{p:1,s:1}]},
 {id:'speedup',name:'Speed up',icon:'gauge',
  note:'Starts dreamy, ends fast — good for builds and journeys',
  points:[{p:0,s:.4},{p:1,s:2.5}]},
 {id:'easeout',name:'Ease out',icon:'gauge',
  note:'Fast start settling into slow-mo at the end',
  points:[{p:0,s:2.5},{p:1,s:.4}]},
 {id:'fastin',name:'Fast in',icon:'zap',
  note:'Whip in fast, then play normal',
  points:[{p:0,s:3},{p:.25,s:1},{p:1,s:1}]},
 {id:'fastout',name:'Fast out',icon:'zap',
  note:'Normal, then whip away at the end',
  points:[{p:0,s:1},{p:.75,s:1},{p:1,s:3}]},
 {id:'slowintro',name:'Slow-mo intro',icon:'timer',
  note:'Slow opening that rises to normal speed',
  points:[{p:0,s:.3},{p:.4,s:1},{p:1,s:1}]},
 {id:'pulse',name:'Beat pulse',icon:'metronome',
  note:'Fast-slow-fast-slow, for cutting on a beat',
  points:[{p:0,s:1},{p:.25,s:2},{p:.5,s:.5},{p:.75,s:2},{p:1,s:1}]},
 {id:'montage',name:'Montage dip',icon:'film',
  note:'Fast montage with one slow dip in the middle',
  points:[{p:0,s:2},{p:.42,s:2},{p:.58,s:.5},{p:.72,s:2},{p:1,s:2}]}
];
function rampPreset(id){for(var i=0;i<RAMP_PRESETS.length;i++)
 if(RAMP_PRESETS[i].id===id)return RAMP_PRESETS[i];return null;}
/* Sanitise ramp points from storage/UI: sorted, endpoints pinned to
   0/1, speeds clamped, near-duplicate positions dropped. Returns
   null when there is no usable ramp. */
function normalizeRamp(ramp){
 if(!ramp||!Array.isArray(ramp.points))return null;
 var pts=ramp.points.filter(function(q){return q&&isFinite(q.p)&&isFinite(q.s);})
  .map(function(q){return{p:clamp(q.p,0,1),s:clamp(q.s,SPEED_MIN,SPEED_MAX)};})
  .sort(function(a,b){return a.p-b.p;});
 if(pts.length<2)return null;
 var out=[pts[0]];
 for(var i=1;i<pts.length;i++)
  if(pts[i].p-out[out.length-1].p>=0.02)out.push(pts[i]);
 if(out.length<2)return null;
 out[0].p=0;out[out.length-1].p=1;
 return{preset:ramp.preset||'custom',points:out};}
function rampPoints(c){var r=c&&normalizeRamp(c.ramp);return r?r.points:null;}
function speedAtP(points,p){p=clamp(p,0,1);
 for(var i=0;i<points.length-1;i++){var a=points[i],b=points[i+1];
  if(p<=b.p||i===points.length-2){
   var f=b.p>a.p?clamp((p-a.p)/(b.p-a.p),0,1):0;
   return a.s+(b.s-a.s)*f;}}
 return points[points.length-1].s;}
function clipLen(c){return Math.max(0.01,(c.trimEnd||0)-(c.trimStart||0));}
/* Timeline seconds for one pass through the trimmed range. */
function passDur(c){var len=clipLen(c),pts=rampPoints(c);
 if(!pts)return len/(c.speed||1);
 var total=0;
 for(var i=0;i<pts.length-1;i++){var a=pts[i],b=pts[i+1],dp=b.p-a.p;
  if(dp<=0)continue;
  total+=Math.abs(b.s-a.s)<1e-9?len*dp/a.s
   :len*dp*Math.log(b.s/a.s)/(b.s-a.s);}
 return Math.max(0.01,total);}
function clipDur(c){
 if(c.freeze)return clamp(c.freezeDur||2,0.2,30);
 return Math.max(0.1,passDur(c)*(c.boomerang?2:1));}
function totalDur(clips){return clips.reduce(function(a,c){return a+clipDur(c);},0);}
function clipAt(clips,t){var acc=0;for(var i=0;i<clips.length;i++){var d=clipDur(clips[i]);if(t<acc+d||i===clips.length-1)return{clip:clips[i],index:i,start:acc,local:clamp(t-acc,0,d),dur:d};acc+=d;}return null;}
/* Source seconds traversed after `local` seconds of one pass. */
function passOffsetAt(c,local){var len=clipLen(c),pts=rampPoints(c);
 var D=passDur(c);local=clamp(local,0,D);
 if(!pts)return Math.min(len,local*(c.speed||1));
 var acc=0;
 for(var i=0;i<pts.length-1;i++){var a=pts[i],b=pts[i+1],dp=b.p-a.p;
  if(dp<=0)continue;
  var seg=Math.abs(b.s-a.s)<1e-9?len*dp/a.s
   :len*dp*Math.log(b.s/a.s)/(b.s-a.s);
  if(local<=acc+seg||i===pts.length-2){
   var t=clamp(local-acc,0,seg),k=(b.s-a.s)/dp; /* ds/dp */
   var tau=Math.abs(k)<1e-9?a.s*t/len
    :a.s*(Math.exp(k*t/len)-1)/k;
   return clamp((a.p+clamp(tau,0,dp))*len,0,len);}
  acc+=seg;}
 return len;}
/* Inverse: pass seconds needed to traverse `offset` source seconds. */
function localAtPassOffset(c,offset){var len=clipLen(c),pts=rampPoints(c);
 offset=clamp(offset,0,len);
 if(!pts)return offset/(c.speed||1);
 var p=offset/len,acc=0;
 for(var i=0;i<pts.length-1;i++){var a=pts[i],b=pts[i+1],dp=b.p-a.p;
  if(dp<=0)continue;
  var seg=Math.abs(b.s-a.s)<1e-9?len*dp/a.s
   :len*dp*Math.log(b.s/a.s)/(b.s-a.s);
  if(p<=b.p||i===pts.length-2){
   var tau=clamp(p-a.p,0,dp),k=(b.s-a.s)/dp;
   var t=Math.abs(k)<1e-9?len*tau/a.s
    :len/k*Math.log((a.s+k*tau)/a.s);
   return acc+clamp(t,0,seg);}
  acc+=seg;}
 return acc;}
function sourceTime(c,local){
 if(c.freeze)return clamp(c.freezeAt==null?c.trimStart:c.freezeAt,
  c.trimStart,c.trimEnd);
 var D=passDur(c),passLocal=clamp(local,0,clipDur(c));
 if(c.boomerang&&passLocal>D)passLocal=2*D-passLocal;
 var d=passOffsetAt(c,passLocal);
 return c.reverse?c.trimEnd-d:c.trimStart+d;}
/* Signed instantaneous speed (source sec per timeline sec):
   negative while playing backwards, 0 on a freeze. */
function instantSpeed(c,local){
 if(c.freeze)return 0;
 var D=passDur(c),passLocal=clamp(local,0,clipDur(c)),dir=c.reverse?-1:1;
 if(c.boomerang&&passLocal>D){passLocal=2*D-passLocal;dir=-dir;}
 var pts=rampPoints(c);
 var mag=pts?speedAtP(pts,passOffsetAt(c,passLocal)/clipLen(c))
  :(c.speed||1);
 return dir*mag;}
/* First-pass timeline local time where a source time appears
   (silence/duck/caption mapping). Freeze: only its held frame. */
function localForSource(c,src){
 if(c.freeze)return Math.abs(src-sourceTime(c,0))<0.001?0:null;
 var d=c.reverse?c.trimEnd-src:src-c.trimStart;
 return localAtPassOffset(c,clamp(d,0,clipLen(c)));}
function timeFxActive(c){
 return !!(c&&(c.freeze||c.reverse||c.boomerang||rampPoints(c)));}
/* Short timeline badge for a clip's time setup, or null. */
function clipTimeBadge(c){
 if(c.freeze)return{icon:'snowflake',label:'freeze'};
 var bits=[];
 if(c.boomerang)bits.push('boomerang');
 if(c.reverse)bits.push('reverse');
 if(rampPoints(c))bits.push('ramp');
 else if((c.speed||1)!==1)bits.push((c.speed)+'×');
 if(!bits.length)return null;
 return{icon:c.boomerang?'boomerang':c.reverse?'rewind'
  :rampPoints(c)?'curve':'gauge',label:bits.join(' · ')};}
/* Ramp curve restricted to pass range [p0,p1] (p may sit outside
   0..1 when trimming extends the clip: edge speed holds flat).
   Returns null when the slice is a constant speed. */
function sliceRamp(points,p0,p1){
 if(!points||p1-p0<0.005)return null;
 var raw=[{p:p0,s:speedAtP(points,p0)}];
 points.forEach(function(q){if(q.p>p0+0.005&&q.p<p1-0.005)raw.push(q);});
 raw.push({p:p1,s:speedAtP(points,p1)});
 var out=raw.map(function(q){
  return{p:clamp((q.p-p0)/(p1-p0),0,1),s:q.s};});
 out[0].p=0;out[out.length-1].p=1;
 var flat=out.every(function(q){return Math.abs(q.s-out[0].s)<0.001;});
 return flat?null:{preset:'custom',points:out};}
/* Sub-clip covering pass range [p0,p1] of c, preserving direction
   and the exact slice of the ramp curve. */
function subClipPass(c,p0,p1){
 var len=clipLen(c),n=Object.assign({},c),pts=rampPoints(c);
 if(c.reverse){n.trimEnd=c.trimEnd-p0*len;n.trimStart=c.trimEnd-p1*len;}
 else{n.trimStart=c.trimStart+p0*len;n.trimEnd=c.trimStart+p1*len;}
 if(pts){var sliced=sliceRamp(pts,p0,p1);
  if(sliced)n.ramp=sliced;
  else{n.ramp=null;n.speed=speedAtP(pts,(p0+p1)/2);}}
 /* Day 16: reframe keys are clip-local; slice + rebase them with
    the sub-clip so split/trim never jumps the crop. Extending past
    an edge holds the end focus (negative t0 / t1 past the pass). */
 if(c.reframe){
  var spd=c.speed||1;
  var t0=p0>=0?localAtPassOffset(c,p0*len):p0*len/spd;
  var t1=p1<=1?localAtPassOffset(c,p1*len)
   :passDur(c)+(p1-1)*len/spd;
  n.reframe=sliceReframe(c.reframe,t0,t1);}
 return n;}
function splitClip(c,local,newId){
 if(c.boomerang)return null; /* return pass has no sub-clip form */
 if(c.freeze){var fd=clipDur(c);
  if(local<0.15||local>fd-0.15)return null;
  var fa=Object.assign({},c,{freezeDur:local});
  var fb=Object.assign({},c,{id:newId,freezeDur:fd-local});
  return[fa,fb];}
 var D=passDur(c);
 if(local<0.05||local>D-0.05)return null;
 var p=passOffsetAt(c,local)/clipLen(c);
 if(p<0.01||p>0.99)return null;
 var a=subClipPass(c,0,p),b=subClipPass(c,p,1);b.id=newId;
 return[a,b];}
/* Edge trim in timeline seconds, direction- and ramp-aware.
   Left delta >0 cuts the head; right delta >0 extends the tail.
   Extending stops at the source bounds; a freeze just holds
   longer/shorter. Boomerang trims move both passes, so its
   timeline width changes at twice the drag. */
function trimClip(c,edge,deltaSec){
 var n=Object.assign({},c);
 if(c.freeze){
  n.freezeDur=clamp(clipDur(c)+(edge==='left'?-deltaSec:deltaSec),0.2,30);
  return n;}
 var len=clipLen(c),D=passDur(c),pts=rampPoints(c);
 var edgeSpeed=function(p){return pts?speedAtP(pts,p):(c.speed||1);};
 var p0=0,p1=1;
 if(edge==='left'){
  if(deltaSec>0)p0=passOffsetAt(c,Math.min(deltaSec,D-0.1))/len;
  else{var availL=c.reverse
    ?Math.max(0,(c.duration||c.trimEnd)-c.trimEnd)
    :Math.max(0,c.trimStart);
   p0=-Math.min(availL,-deltaSec*edgeSpeed(0))/len;}
 }else{
  if(deltaSec<0)p1=passOffsetAt(c,Math.max(0.1,D+deltaSec))/len;
  else{var availR=c.reverse?Math.max(0,c.trimStart)
    :Math.max(0,(c.duration||c.trimEnd)-c.trimEnd);
   p1=1+Math.min(availR,deltaSec*edgeSpeed(1))/len;}
 }
 if((p1-p0)*len<0.2){ /* keep a usable sliver, anchored at the fixed edge */
  if(edge==='left')p0=p1-0.2/len;else p1=p0+0.2/len;}
 n=subClipPass(c,p0,p1);
 return n;}
/* Source seconds needed for this clip's time setup to occupy
   `dur` timeline seconds (template slot fitting). */
function sourceLenForDur(c,dur){
 if(c.freeze)return clipLen(c);
 var target=c.boomerang?dur/2:dur;
 return target*clipLen(c)/passDur(c);}
var PRESETS={none:{b:1,c:1,s:1},vivid:{b:1.05,c:1.15,s:1.5},mono:{b:1,c:1.1,s:0},warm:{b:1.05,c:1.05,s:1.2,sepia:.35},cool:{b:1,c:1.05,s:1.1,hue:15},vintage:{b:1.02,c:.9,s:.75,sepia:.55},
 noir:{b:.96,c:1.45,s:0},pastel:{b:1.12,c:.85,s:.8},sunset:{b:1.06,c:1.08,s:1.35,sepia:.28,hue:-12},ocean:{b:1.02,c:1.12,s:1.25,hue:28}};
function filterString(c){var p=PRESETS[c.preset]||PRESETS.none;var adj=c.adj||{};
 var b=p.b*(adj.b==null?1:adj.b),ct=p.c*(adj.c==null?1:adj.c),s=p.s*(adj.s==null?1:adj.s);
 var parts=['brightness('+b.toFixed(3)+')','contrast('+ct.toFixed(3)+')','saturate('+s.toFixed(3)+')'];
 if(p.sepia)parts.push('sepia('+p.sepia+')');if(p.hue)parts.push('hue-rotate('+p.hue+'deg)');
 if(adj.blur)parts.push('blur('+adj.blur+'px)');
 return parts.join(' ');}
var TRANSITIONS=['none','crossfade','zoom','slide','wipe','circle','blur','glitch','flash'];
var CLIP_EFFECTS=['none','kenburns','shake','pulse','drift'];
function transitionMix(local,dur,type,td){td=td||0.5;if(!type||type==='none'||local<dur-td)return null;
 var p=clamp((local-(dur-td))/td,0,1);return{type:type,p:p};}
function textAnim(anim,local,dur){var pIn=clamp(local/0.4,0,1),pOut=clamp((dur-local)/0.3,0,1);var o=Math.min(pIn,pOut);
 if(anim==='fade')return{opacity:o,scale:1,dy:0,chars:1};
 if(anim==='pop'){var s=local<0.4?0.6+0.4*(1-Math.pow(1-pIn,3))+Math.sin(pIn*Math.PI)*0.12:1;return{opacity:o,scale:s,dy:0,chars:1};}
 if(anim==='slide')return{opacity:o,scale:1,dy:(1-pIn)*40,chars:1};
 if(anim==='typewriter')return{opacity:Math.min(1,pOut+0.2),scale:1,dy:0,chars:clamp(local/1.2,0,1)};
 if(anim==='bounce'){var b=local<0.7?Math.abs(Math.sin(pIn*Math.PI*2.2))*(1-pIn)*36:0;return{opacity:o,scale:1,dy:-b,chars:1};}
 return{opacity:1,scale:1,dy:0,chars:1};}
function aspectSize(aspect,res){var base=res||720;var map={'9:16':[base*9/16,base],'16:9':[base,base*9/16],'1:1':[base,base],'4:5':[base*4/5,base]};
 var v=map[aspect]||map['9:16'];return{w:Math.round(v[0]/2)*2,h:Math.round(v[1]/2)*2};}
function coverRect(sw,sh,dw,dh,zoom){zoom=zoom||1;var scale=Math.max(dw/sw,dh/sh)*zoom;var w=sw*scale,h=sh*scale;
 return{x:(dw-w)/2,y:(dh-h)/2,w:w,h:h};}
function fadeGain(local,dur,fi,fo){var g=1;if(fi>0)g=Math.min(g,clamp(local/fi,0,1));if(fo>0)g=Math.min(g,clamp((dur-local)/fo,0,1));return g;}
function snapTime(t,points,thresh){var best=t,bd=thresh||0.15;points.forEach(function(p){var d=Math.abs(p-t);if(d<bd){bd=d;best=p;}});return best;}
function uid(){return 'id'+Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-4);}

/* ================= ICON SYSTEM =================
   Hand-drawn inline SVG set: 24px grid, 1.8 stroke, rounded caps/joins,
   currentColor. One registry, used for every UI control. */
var F=' fill="currentColor" stroke="none"';
var ICONS={
 logo:'<circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M8.1 7.6 20 19M8.1 16.4 20 5"/>',
 scissors:'<circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M8.1 7.6 20 19M8.1 16.4 20 5"/>',
 play:'<path d="M7.5 4.8v14.4c0 .8.9 1.3 1.6.9l11-7.2c.6-.4.6-1.4 0-1.8l-11-7.2c-.7-.4-1.6.1-1.6.9Z"'+F+'/>',
 pause:'<rect x="6" y="4.5" width="4.2" height="15" rx="1.4"'+F+'/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4"'+F+'/>',
 skipBack:'<path d="M6 5v14" stroke-width="2.4"/><path d="M19 5.8v12.4c0 .8-.9 1.3-1.6.9L8.6 12.9c-.6-.4-.6-1.4 0-1.8l8.8-6.2c.7-.4 1.6.1 1.6.9Z"'+F+'/>',
 skipForward:'<path d="M18 5v14" stroke-width="2.4"/><path d="M5 5.8v12.4c0 .8.9 1.3 1.6.9l8.8-6.2c.6-.4.6-1.4 0-1.8L6.6 4.9C5.9 4.5 5 5 5 5.8Z"'+F+'/>',
 undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
 redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
 folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8A2 2 0 0 1 21 9.5V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
 download:'<path d="M12 3.5v11"/><path d="m6.8 10.5 5.2 5.2 5.2-5.2"/><path d="M4 19.5h16"/>',
 upload:'<path d="M12 15V4"/><path d="m6.8 8.7 5.2-5.2 5.2 5.2"/><path d="M4 19.5h16"/>',
 film:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7.5 4v16M16.5 4v16M3 9h4.5M3 15h4.5M16.5 9H21M16.5 15H21"/>',
 type:'<path d="M5 6.5V4h14v2.5"/><path d="M12 4v16"/><path d="M9 20h6"/>',
 sticker:'<path d="M5 3.5h9.5L20 9v9.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M14.5 3.5V9H20"/><path d="M8.2 13.2h.01M15.8 13.2h.01" stroke-width="2.6"/><path d="M8.5 16.2a4.6 4.6 0 0 0 7 0"/>',
 music:'<path d="M9 18.2V5.6L20 3.5v12.7"/><circle cx="6" cy="18.2" r="3"/><circle cx="17" cy="16.2" r="3"/>',
 sliders:'<path d="M4 7h9M17.5 7H20M4 12h3M11.5 12H20M4 17h11M19.5 17H20"/><circle cx="15" cy="7" r="2.3"/><circle cx="9" cy="12" r="2.3"/><circle cx="17" cy="17" r="2.3"/>',
 trash:'<path d="M4 6.5h16"/><path d="M9.5 6.5v-2a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2"/><path d="M6 6.5 7 20a1.5 1.5 0 0 0 1.5 1.4h7A1.5 1.5 0 0 0 17 20l1-13.5"/><path d="M10 11v6M14 11v6"/>',
 copy:'<rect x="9" y="9" width="11.5" height="11.5" rx="2.2"/><path d="M5.5 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5"/>',
 zoomIn:'<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6M11 8v6M8 11h6"/>',
 zoomOut:'<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6M8 11h6"/>',
 maximize:'<path d="M8.5 3.5H5a1.5 1.5 0 0 0-1.5 1.5v3.5M15.5 3.5H19A1.5 1.5 0 0 1 20.5 5v3.5M8.5 20.5H5A1.5 1.5 0 0 1 3.5 19v-3.5M15.5 20.5H19a1.5 1.5 0 0 0 1.5-1.5v-3.5"/>',
 check:'<path d="m4.5 12.5 5 5L19.5 6.5"/>',
 checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8.2 12.4 2.6 2.6 5-5.4"/>',
 x:'<path d="M6 6l12 12M18 6 6 18"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 layers:'<path d="m12 3 9 4.8-9 4.8-9-4.8Z"/><path d="m3.8 12.6 8.2 4.4 8.2-4.4M3.8 16.8l8.2 4.4 8.2-4.4"/>',
 wand:'<path d="m4.5 19.5 9.2-9.2"/><path d="M16.8 3.2l.9 2.5 2.5.9-2.5.9-.9 2.5-.9-2.5-2.5-.9 2.5-.9Z"/><path d="M20.5 11.5l.5 1.4 1.4.5-1.4.5-.5 1.4-.5-1.4-1.4-.5 1.4-.5Z"/><path d="M8 3.5l.5 1.4 1.4.5-1.4.5L8 7.3l-.5-1.4-1.4-.5 1.4-.5Z"/>',
 sparkles:'<path d="M11 3.5l1.7 5 5 1.7-5 1.7L11 17l-1.7-5.1-5-1.7 5-1.7Z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/>',
 transition:'<path d="M4 6.5h3.5L16 17.5h4"/><path d="m17.2 14.7 2.8 2.8-2.8 2.8"/><path d="M4 17.5h3.5l2.6-3.4M13.9 9.9 16 6.5h4"/><path d="m17.2 3.7 2.8 2.8-2.8 2.8"/>',
 palette:'<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 2-2s-.6-1.6-.6-2.5c0-1 .8-1.8 2-1.8H18a3.5 3.5 0 0 0 3.5-3.5C21.5 6.3 17.2 3.5 12 3.5Z"/><circle cx="7.5" cy="10.5" r="1.15"'+F+'/><circle cx="11" cy="7.5" r="1.15"'+F+'/><circle cx="15.5" cy="8.5" r="1.15"'+F+'/>',
 gauge:'<path d="M4.5 19a9 9 0 1 1 15 0"/><path d="M12 14.5 15.8 8.8"/><circle cx="12" cy="14.5" r="1.4"'+F+'/>',
 volume:'<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5Z"/><path d="M16 9.2a4.2 4.2 0 0 1 0 5.6M18.4 6.8a7.6 7.6 0 0 1 0 10.4"/>',
 volumeX:'<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5Z"/><path d="m16.5 9.5 5 5M21.5 9.5l-5 5"/>',
 crop:'<path d="M6.5 2.5v13a2 2 0 0 0 2 2h13"/><path d="M17.5 21.5v-13a2 2 0 0 0-2-2h-13"/>',
 aspect:'<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M3 14h18" stroke-dasharray="2.5 3"/>',
 save:'<path d="M5 3.5h10.5L20 8v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-14A1.5 1.5 0 0 1 5.5 3.5Z" transform="translate(-.5,0)"/><path d="M8 3.5v5h7v-5M8 21v-7h8v7"/>',
 chevronDown:'<path d="m5.5 9.5 6.5 6.5 6.5-6.5"/>',
 chevronUp:'<path d="m5.5 14.5 6.5-6.5 6.5 6.5"/>',
 panelBottom:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 15h18"/><path d="m9.5 17.8 2.5-2 2.5 2"/>',
 grip:'<path d="M7 8h10M7 12h10M7 16h10" stroke-width="2.2"/>',
 chevronLeft:'<path d="M14.5 5.5 8 12l6.5 6.5"/>',
 chevronRight:'<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.4 2"/>',
 image:'<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.8" cy="9.8" r="1.7"/><path d="m4.5 18 5-5 3.5 3.5 2.8-2.8 3.7 4.3"/>',
 video:'<rect x="3" y="5.5" width="13" height="13" rx="2.5"/><path d="m16 10.2 5-3.2v10l-5-3.2"/>',
 eye:'<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/><circle cx="12" cy="12" r="3.2"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.8h.01" stroke-width="2.6"/>',
 alert:'<path d="M12 4 21.5 20h-19Z"/><path d="M12 10v4.2"/><path d="M12 17.2h.01" stroke-width="2.6"/>',
 keyboard:'<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6" stroke-width="2.4"/>',
 star:'<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z"/>',
 heart:'<path d="M12 20.3S4 15.4 4 9.6A4.4 4.4 0 0 1 12 6.7a4.4 4.4 0 0 1 8 2.9c0 5.8-8 10.7-8 10.7Z"/>',
 zap:'<path d="M13 2.8 4.8 13.5H11L9.8 21.2 18 10.5h-6.2Z"/>',
 cpu:'<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4" rx="1"/><path d="M9 6V3.5M15 6V3.5M9 20.5V18M15 20.5V18M6 9H3.5M6 15H3.5M20.5 9H18M20.5 15H18"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M18.8 5.2l-1.7 1.7M6.9 17.1l-1.7 1.7"/>',
 contrast:'<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z"'+F+'/>',
 droplet:'<path d="M12 3.2s6.2 6.8 6.2 11a6.2 6.2 0 0 1-12.4 0c0-4.2 6.2-11 6.2-11Z"/>',
 wind:'<path d="M3 8h9.5a2.8 2.8 0 1 0-2.8-2.8M2.5 12.5h14.5a2.8 2.8 0 1 1-2.8 2.8M4 16.8h6"/>',
 vignette:'<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="12" cy="12" r="4.2"/>',
 audioLines:'<path d="M4 10v4M8 7v10M12 4.5v15M16 7.5v9M20 10v4" stroke-width="2.2"/>',
 trim:'<path d="M5 4v16M19 4v16"/><path d="M5 9h4M5 15h4M15 9h4M15 15h4"/><path d="M12 7v10" stroke-dasharray="2 2.6"/>',
 move:'<path d="M12 3v18M3 12h18"/><path d="m8.5 6.5 3.5-3.5 3.5 3.5M8.5 17.5l3.5 3.5 3.5-3.5M6.5 8.5 3 12l3.5 3.5M17.5 8.5 21 12l-3.5 3.5"/>',
 rotate:'<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20.5 3.5v4h-4"/>',
 alignCenter:'<path d="M5 5h14M8 9.5h8M5 14h14M8 18.5h8"/>',
 timer:'<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.4 1.6M9.5 2.8h5M12 2.8v3.2"/>',
 filePlus:'<path d="M6 2.8h8L19 8v12.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20.2V4.3A1.5 1.5 0 0 1 6 2.8Z"/><path d="M13.8 2.8V8H19M12 12v6M9 15h6"/>',
 list:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="2.6"/>',
 tools:'<path d="M14.7 6.3a4.5 4.5 0 0 0-6 5.6L3 17.6V21h3.4l5.7-5.7a4.5 4.5 0 0 0 5.6-6l-3.2 3.2-2.6-.7-.7-2.6Z"/>',
 waveform:'<path d="M3 12h2.5l2-6 3 12 2.5-8 1.8 4H21"/>',
 silenceCut:'<path d="M3.5 9.5v5M7 6.5v11M10.5 9v6" stroke-width="2.2"/><path d="M14 9.5v5M17.5 6.5v11M21 9.5v5" stroke-width="2.2" opacity=".45"/><path d="m12.8 3.5-1.6 17" stroke-dasharray="2.4 2.6"/>',
 mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
 metronome:'<path d="M9.2 3.5h5.6l2.4 17H6.8Z"/><path d="M9.9 8h4.2"/><path d="M12 16.8 16.3 7.2"/><circle cx="12" cy="16.8" r="1.35"'+F+'/>',
 magnet:'<path d="M6 3.5v8a6 6 0 0 0 12 0v-8"/><path d="M6 3.5h4.5V9H6zM13.5 3.5H18V9h-4.5z"/>',
 lock:'<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7"/><path d="M12 14.8v2.4"/>',
 phone:'<rect x="7" y="2.8" width="10" height="18.4" rx="2.4"/><path d="M10.8 5.2h2.4"/><path d="M12 18.2h.01" stroke-width="2.6"/>',
 monitor:'<rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M9 20.5h6M12 17v3.5"/><path d="m10.2 8.2 4.6 2.6-4.6 2.6Z"'+F+'/>',
 chat:'<path d="M20.5 11.8a8.5 8.5 0 0 1-12.4 7.5L3.5 20.5l1.3-4.4a8.5 8.5 0 1 1 15.7-4.3Z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/>',
 camera:'<path d="M4 8h2.6l1.7-2.5h7.4L17.4 8H20a1.5 1.5 0 0 1 1.5 1.5V19A1.5 1.5 0 0 1 20 20.5H4A1.5 1.5 0 0 1 2.5 19V9.5A1.5 1.5 0 0 1 4 8Z"/><circle cx="12" cy="13.5" r="3.6"/>',
 safeFrame:'<path d="M4 8.5V5a1 1 0 0 1 1-1h3.5M15.5 4H19a1 1 0 0 1 1 1v3.5M20 15.5V19a1 1 0 0 1-1 1h-3.5M8.5 20H5a1 1 0 0 1-1-1v-3.5"/><rect x="8" y="8" width="8" height="8" rx="1.6" stroke-dasharray="2.4 2.2"/>',
 share:'<circle cx="6" cy="12" r="2.6"/><circle cx="17.5" cy="5.5" r="2.6"/><circle cx="17.5" cy="18.5" r="2.6"/><path d="m8.3 10.8 6.9-4M8.3 13.2l6.9 4"/>',
 captions:'<rect x="2.8" y="5" width="18.4" height="14" rx="2.6"/><path d="M6.2 10.2h5.4M13.4 10.2h4.4M6.2 14h8.2M16.2 14h1.6" stroke-width="2.1"/>',
 languages:'<path d="M4 5.5h8M8 3.5v2c0 3.8-2.2 7.3-4.8 9.4M5.8 8.2c1.2 2.6 3.4 4.9 6 6.3"/><path d="m12.8 20.5 3.9-9.5 3.9 9.5M14.4 17h4.6"/>',
 fileText:'<path d="M6 2.8h8L19 8v12.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20.2V4.3A1.5 1.5 0 0 1 6 2.8Z"/><path d="M13.8 2.8V8H19M8.5 13h7M8.5 16.5h5"/>',
 fileVideo:'<path d="M6 2.8h8L19 8v12.2a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20.2V4.3A1.5 1.5 0 0 1 6 2.8Z"/><path d="M13.8 2.8V8H19"/><path d="m10.2 11.8 4.3 2.5-4.3 2.5Z"'+F+'/>',
 transcript:'<path d="M4 4.5h12M4 9h16M4 13.5h8"/><circle cx="13.5" cy="19" r="2.1"/><circle cx="19.5" cy="19" r="2.1"/><path d="M14.9 17.4 20 11.5M18.1 17.4 13 11.5"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/>',
 pip:'<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><rect x="12.5" y="11.5" width="6.5" height="5.5" rx="1.4" fill="currentColor" stroke="none"/>',
 blend:'<circle cx="9" cy="12" r="6.5"/><circle cx="15" cy="12" r="6.5"/>',
 flip:'<path d="M12 3.5v17" stroke-dasharray="2.4 2.6"/><path d="M9.5 7 5 12l4.5 5Z"/><path d="m14.5 7 4.5 5-4.5 5Z" fill="currentColor" stroke="none"/>',
 eraser:'<path d="m7.2 20.5-3.7-3.7a2 2 0 0 1 0-2.8l8.6-8.6a2 2 0 0 1 2.8 0l5.2 5.2a2 2 0 0 1 0 2.8l-5.4 5.4"/><path d="M7.5 20.5H21"/><path d="m8.5 11.5 5.5 5.5"/>',
 keyframe:'<path d="M12 3.2 20.8 12 12 20.8 3.2 12Z"/><circle cx="12" cy="12" r="2.1"'+F+'/>',
 curve:'<path d="M4.5 4v15.5h15.5" stroke-dasharray="2.4 2.6"/><path d="M5 18.5C9 18.5 10 6 19 5.5"/><circle cx="5" cy="18.5" r="1.9"/><circle cx="19" cy="5.5" r="1.9"/>',
 expand:'<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/><path d="m4 4 6 6M20 4l-6 6M4 20l6-6M20 20l-6-6"/>',
 cutout:'<circle cx="12" cy="7.5" r="3.2"/><path d="M5.5 20.5c.8-3.8 3.4-5.7 6.5-5.7s5.7 1.9 6.5 5.7"/><path d="M3 3.5h4M3 3.5v4M21 3.5h-4M21 3.5v4" stroke-dasharray="2.2 2.4"/>',
 person:'<circle cx="12" cy="7.5" r="3.4"/><path d="M5 20.5c.9-4 3.6-6 7-6s6.1 2 7 6"/>',
 eyedropper:'<path d="m14.5 4.5 5 5L11 18H6v-5Z"/><path d="m13 6 5 5M5.5 18.5 3 21"/>',
 layout:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M9.5 9.5V20"/>',
 swap:'<path d="M7 4 3.8 7.2 7 10.4"/><path d="M3.8 7.2H17a3.5 3.5 0 0 1 3.5 3.5v.8"/><path d="m17 20 3.2-3.2L17 13.6"/><path d="M20.2 16.8H7a3.5 3.5 0 0 1-3.5-3.5v-.8"/>',
 briefcase:'<rect x="3" y="7.5" width="18" height="12.5" rx="2.5"/><path d="M9 7.5V6a3 3 0 0 1 3-3h0a3 3 0 0 1 3 3v1.5M3 12.8h18"/>',
 megaphone:'<path d="m4 11 13-5.5v13L4 13Z"/><path d="M7 13.2V18a2 2 0 0 0 4 0v-3.6"/><path d="M19.8 9.5a4.6 4.6 0 0 1 0 5"/>',
 tag:'<path d="M3.5 12.5v-8a1 1 0 0 1 1-1h8L21 12l-8.5 8.5Z"/><circle cx="8" cy="8" r="1.6"/>',
 laugh:'<circle cx="12" cy="12" r="9"/><path d="M7.5 10.2c.8-.9 2-.9 2.8 0M13.7 10.2c.8-.9 2-.9 2.8 0"/><path d="M6.8 13.8a6.6 6.6 0 0 0 10.4 0Z"/>',
 duck:'<path d="M3 6.5h18" stroke-width="2.2"/><path d="M3 12h5l2.2 4.5h3.6L16 12h5" stroke-width="2.2"/><path d="M3 20.5h18" opacity=".45"/>',
 eq:'<path d="M6 4v16M12 4v16M18 4v16" opacity=".45"/><circle cx="6" cy="9" r="2.2" fill="currentColor" stroke="none"/><circle cx="12" cy="15" r="2.2" fill="currentColor" stroke="none"/><circle cx="18" cy="7" r="2.2" fill="currentColor" stroke="none"/>',
 bell:'<path d="M6 16.5v-5a6 6 0 0 1 12 0v5l1.6 3H4.4Z"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/>',
 pop:'<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
 cursor:'<path d="M6 3.5 18.5 12l-6.8 1.4L9 20Z"/><path d="m12.5 13.5 4 6"/>',
 riser:'<path d="M4 19.5C8 19.5 12 15 15.5 8"/><path d="M15.8 3.8v5h-5"/><path d="M4 21h16" opacity=".45"/>',
 boom:'<path d="m12 3 1.8 5.2L19 6.5l-3.4 4.2 5 .8-4.9 2 3 4.1-5.3-1.1L12 21.5l-1.4-5-5.3 1.1 3-4.1-4.9-2 5-.8L5 6.5l5.2 1.7Z"/>',
 swipe:'<path d="M4 7.5h13M4 12h16M4 16.5h10"/><path d="m16.5 4.5 3.5 3-3.5 3"/>',
 gate:'<path d="M4 20V9M9.5 20V5M15 20v-8M20.5 20V7" stroke-width="2.2"/><path d="M2.5 13.5h19" stroke-dasharray="2.4 2.6"/>',
 histogram:'<path d="M4 20.5h16.5" stroke-width="2.2"/><path d="M6.5 20.5v-6M10.5 20.5V8M14.5 20.5v-9.5M18.5 20.5v-4" stroke-width="2.6"/>',
 thermometer:'<path d="M10 4.5a2 2 0 0 1 4 0v8.6a4.5 4.5 0 1 1-4 0Z"/><circle cx="12" cy="17.5" r="2" fill="currentColor" stroke="none"/><path d="M12 15.5V8"/>',
 cube:'<path d="m12 3 8.5 4.7v9.6L12 22l-8.5-4.7V7.7Z"/><path d="m3.5 7.7 8.5 4.6 8.5-4.6M12 12.3V22"/>',
 match:'<circle cx="9" cy="12" r="6.5"/><circle cx="15" cy="12" r="6.5" opacity=".55"/>',
 aperture:'<circle cx="12" cy="12" r="9"/><path d="m14.5 8 3.2-1.8M9 9.5 6.8 6.3M8 14.5 4.8 16.3M15 14.5l2.2 3.2M9.5 16h5M14.5 8h-5" opacity=".8"/>',
 rewind:'<path d="M11.5 5.6v12.8c0 .8-.9 1.3-1.6.9L3.2 13a1.15 1.15 0 0 1 0-2l6.7-6.3c.7-.4 1.6.1 1.6.9Z" fill="currentColor" stroke="none"/><path d="M20.5 5.6v12.8c0 .8-.9 1.3-1.6.9L12.2 13a1.15 1.15 0 0 1 0-2l6.7-6.3c.7-.4 1.6.1 1.6.9Z" fill="currentColor" stroke="none"/>',
 boomerang:'<path d="M4.2 9.2A8 8 0 0 1 18.4 5.6"/><path d="M18.9 2.6v3.9h-3.9"/><path d="M19.8 14.8A8 8 0 0 1 5.6 18.4"/><path d="M5.1 21.4v-3.9h3.9"/>',
 snowflake:'<path d="M12 2.8v18.4M4 7.4l16 9.2M20 7.4 4 16.6"/><path d="m8.8 5 3.2 2.6L15.2 5M8.8 19l3.2-2.6 3.2 2.6"/>',
 shield:'<path d="M12 3 5 5.8v5.4c0 4.6 3 7.8 7 9.8 4-2 7-5.2 7-9.8V5.8Z"/><path d="m8.8 11.8 2.2 2.2 4.2-4.4"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/><circle cx="12" cy="12" r="1"'+F+'/>',
 archive:'<rect x="3" y="4" width="18" height="4.5" rx="1.2"/><path d="M5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8.5"/><path d="M9.5 12.5h5"/>',
 history:'<path d="M4.5 12a7.5 7.5 0 1 1 2.2 5.3"/><path d="M4.2 20v-4.2h4.2"/><path d="M12 8v4.4l3 1.8"/>',
 activity:'<path d="M3 12h4l2.5-7 4 14 2.5-7h5"/>',
 hardDrive:'<path d="M4 13.5 6.2 5.8A2 2 0 0 1 8.1 4.5h7.8a2 2 0 0 1 1.9 1.3L20 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M4 13.5h4l1.2 2h5.6l1.2-2h4"/><circle cx="17.2" cy="17.2" r=".9"'+F+'/>',
 track:'<path d="M4 8V5.2A1.2 1.2 0 0 1 5.2 4H8M16 4h2.8A1.2 1.2 0 0 1 20 5.2V8M20 16v2.8a1.2 1.2 0 0 1-1.2 1.2H16M8 20H5.2A1.2 1.2 0 0 1 4 18.8V16"/><circle cx="12" cy="12" r="3.4"/><path d="M12 5.5v3M12 15.5v3M5.5 12h3M15.5 12h3"/>',
 face:'<circle cx="12" cy="12" r="8.6"/><path d="M8.8 10.2h.01M15.2 10.2h.01" stroke-width="2.7"/><path d="M8.6 14.6a4.6 4.6 0 0 0 6.8 0"/>',
 anchor:'<circle cx="12" cy="5.2" r="2.4"/><path d="M12 7.6V20M5 12.5H3.2a9 9 0 0 0 17.6 0H19M8.6 10.4H15.4"/>',
 reframe:'<path d="M8.5 3.5h7v17h-7z" stroke-dasharray="3 2.6"/><circle cx="12" cy="9" r="2.3"/><path d="M8.6 16.4a3.7 3.7 0 0 1 6.8 0"/><path d="M3.5 7.5h3M3.5 16.5h3M17.5 7.5h3M17.5 16.5h3"/>',
 focus:'<path d="M4 8V5.2A1.2 1.2 0 0 1 5.2 4H8M16 4h2.8A1.2 1.2 0 0 1 20 5.2V8M20 16v2.8a1.2 1.2 0 0 1-1.2 1.2H16M8 20H5.2A1.2 1.2 0 0 1 4 18.8V16"/><circle cx="12" cy="12" r="2.2"/>',
 grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
 bookmark:'<path d="M6.5 3.5h11V21L12 16.8 6.5 21Z"/>',
 package:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9M8 5.2l8 4.6"/>',
 calendar:'<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M7.5 14h.01M12 14h.01M16.5 14h.01M7.5 17.5h.01M12 17.5h.01" stroke-width="2.5"/>',
 book:'<path d="M5 3.5h13.5v17H5Z"/><path d="M5 3.5A1.5 1.5 0 0 0 3.5 5v14A1.5 1.5 0 0 0 5 20.5M8.5 8h6M8.5 11.5h4"/>',
 award:'<circle cx="12" cy="9" r="5.5"/><path d="m8.8 13.5-1.6 7 4.8-2.7 4.8 2.7-1.6-7"/><path d="m9.8 9 1.6 1.6 3-3.2"/>'
};
function icon(name,size,cls){var body=ICONS[name]||ICONS.info;size=size||20;
 return '<svg class="ic'+(cls?' '+cls:'')+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+body+'</svg>';}

/* ================= FONTS + TEXT STYLE LIBRARY ================= */
var FONTS=[
 {id:'inter',name:'Inter',stack:"'Inter',system-ui,-apple-system,'Segoe UI',sans-serif"},
 {id:'montserrat',name:'Montserrat',stack:"'Montserrat','Inter',system-ui,sans-serif"},
 {id:'bebas',name:'Bebas Neue',stack:"'Bebas Neue','Arial Narrow',system-ui,sans-serif"},
 {id:'playfair',name:'Playfair',stack:"'Playfair Display',Georgia,serif"},
 {id:'grotesk',name:'Space Grotesk',stack:"'Space Grotesk','Inter',system-ui,sans-serif"},
 {id:'caveat',name:'Caveat',stack:"'Caveat','Segoe Script',cursive"},
 {id:'system',name:'System',stack:"system-ui,-apple-system,'Segoe UI',Roboto,sans-serif"}
];
function fontStack(id){for(var i=0;i<FONTS.length;i++)if(FONTS[i].id===id)return FONTS[i].stack;return FONTS[0].stack;}
/* Each preset: font, weight, fill (solid) or gradient [a,b], stroke colour+width
   (ratio of font size), shadow {color,blur,dx,dy} ratios, bg pill, letter
   spacing (ratio), paired entrance animation, optional uppercase/italic/rotate/extrude. */
var TEXT_STYLES=[
 {id:'bold-caption',name:'Bold Caption',font:'montserrat',weight:800,fill:'#ffffff',stroke:'#0a0a14',strokeW:.13,shadow:{color:'rgba(0,0,0,.45)',blur:.16,dx:0,dy:.05},bg:false,spacing:.005,anim:'pop'},
 {id:'neon-glow',name:'Neon Glow',font:'grotesk',weight:700,fill:'#a5f3fc',stroke:'#083344',strokeW:.04,shadow:{color:'#22d3ee',blur:.5,dx:0,dy:0},bg:false,spacing:.03,anim:'fade'},
 {id:'outline',name:'Outline',font:'montserrat',weight:800,fill:'transparent',stroke:'#ffffff',strokeW:.045,shadow:{color:'rgba(0,0,0,.5)',blur:.12,dx:0,dy:.04},bg:false,spacing:.06,anim:'slide',uppercase:true},
 {id:'shadow-pop',name:'Shadow Pop',font:'inter',weight:900,fill:'#ffe14d',stroke:'#14100a',strokeW:.07,shadow:{color:'#14100a',blur:0,dx:.07,dy:.09},bg:false,spacing:0,anim:'bounce'},
 {id:'pill-label',name:'Pill Label',font:'inter',weight:700,fill:'#ffffff',stroke:null,strokeW:0,shadow:null,bg:true,bgColor:'#7c5cff',bgRadius:.5,spacing:.01,anim:'pop'},
 {id:'gradient',name:'Gradient',font:'montserrat',weight:800,gradient:['#ff4d8d','#ffb84d'],stroke:'rgba(60,0,40,.35)',strokeW:.03,shadow:{color:'rgba(0,0,0,.4)',blur:.18,dx:0,dy:.05},bg:false,spacing:.01,anim:'pop'},
 {id:'retro',name:'Retro',font:'bebas',weight:400,fill:'#ffd9a0',stroke:'#7a2d12',strokeW:.05,shadow:{color:'#7a2d12',blur:0,dx:.05,dy:.06},bg:false,spacing:.16,anim:'slide',uppercase:true},
 {id:'minimal',name:'Minimal',font:'inter',weight:500,fill:'#ffffff',stroke:null,strokeW:0,shadow:{color:'rgba(0,0,0,.55)',blur:.2,dx:0,dy:.04},bg:false,spacing:.14,anim:'fade',uppercase:true},
 {id:'karaoke',name:'Karaoke',font:'montserrat',weight:800,gradient:['#fef08a','#fb923c'],stroke:'#1c1005',strokeW:.06,shadow:null,bg:true,bgColor:'rgba(10,10,20,.72)',bgRadius:.32,spacing:.01,anim:'typewriter'},
 {id:'news',name:'News Lower-third',font:'inter',weight:800,fill:'#ffffff',stroke:null,strokeW:0,shadow:null,bg:true,bgColor:'#d92323',bgRadius:.14,spacing:.04,anim:'slide',uppercase:true},
 {id:'handwritten',name:'Handwritten',font:'caveat',weight:700,fill:'#ffffff',stroke:null,strokeW:0,shadow:{color:'rgba(0,0,0,.5)',blur:.14,dx:0,dy:.04},bg:false,spacing:.01,anim:'fade',rotate:-.035,sizeBoost:1.35},
 {id:'block-3d',name:'3D Block',font:'bebas',weight:400,gradient:['#c4b5fd','#6366f1'],stroke:'#1e1b4b',strokeW:.035,shadow:null,bg:false,spacing:.05,anim:'pop',uppercase:true,extrude:'#1e1b4b',sizeBoost:1.15},
 {id:'serif-elegant',name:'Serif Elegant',font:'playfair',weight:700,fill:'#fff7e6',stroke:null,strokeW:0,shadow:{color:'rgba(0,0,0,.55)',blur:.2,dx:0,dy:.05},bg:false,spacing:.02,anim:'fade',italic:true}
];
function textStyle(id){for(var i=0;i<TEXT_STYLES.length;i++)if(TEXT_STYLES[i].id===id)return TEXT_STYLES[i];return null;}
function applyTextStyle(tx,styleId){var st=textStyle(styleId);if(!st)return Object.assign({},tx);
 var n=Object.assign({},tx,{style:st.id,font:st.font,anim:st.anim,bg:!!st.bg,colorCustom:false});
 if(st.fill&&st.fill!=='transparent')n.color=st.fill;
 return n;}

/* ================= DRAWN STICKER SHAPES =================
   Single-path (or few-path) shapes on a 24 grid, filled on canvas via
   Path2D and in the picker via inline SVG. Colour variants applied live. */
function burstPath(points,rOuter,rInner){var d='';for(var i=0;i<points*2;i++){var r=i%2?rInner:rOuter;
 var a=(Math.PI*i/points)-Math.PI/2;var x=12+r*Math.cos(a),y=12+r*Math.sin(a);
 d+=(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2);}return d+'Z';}
var STICKER_SHAPES=[
 {id:'star',name:'Star',paths:['M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9Z']},
 {id:'heart',name:'Heart',paths:['M12 21S3.4 15.6 3.4 9.4A4.7 4.7 0 0 1 12 6a4.7 4.7 0 0 1 8.6 3.4C20.6 15.6 12 21 12 21Z']},
 {id:'bolt',name:'Bolt',paths:['M13.2 2.2 4.6 13.6h6.2L9.6 21.8l8.8-11.4h-6.2Z']},
 {id:'crown',name:'Crown',paths:['M3.5 19.5h17L22 7.5l-5.8 4L12 4.8 7.8 11.5 2 7.5Z','M4 21.4h16v1.6H4Z']},
 {id:'burst',name:'Burst',paths:[burstPath(12,11,7.6)]},
 {id:'bubble',name:'Speech',paths:['M4 3.5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5.5 4.5v-4.5H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z']},
 {id:'arrow',name:'Arrow',paths:['M2.5 9.8h10.7V4.8L22 12l-8.8 7.2v-5H2.5Z']},
 {id:'flame',name:'Flame',paths:['M12 2.4c.8 3.4-.6 5.2-2.1 6.9C8.5 10.9 7.2 12.4 7.2 14.6a4.8 4.8 0 0 0 9.6 0c0-1.5-.7-2.7-1.5-3.9-.4 1-1.1 1.7-2 2.1.4-3.6.1-7.3-1.3-10.4Z M12 22a7 7 0 0 1-7-7c0-2.8 1.4-4.9 2.9-6.7C9.6 6.3 11.2 4.4 11.2 1.6c3.9 2.3 7.8 6.9 7.8 13.4a7 7 0 0 1-7 7Z']},
 {id:'note',name:'Note',paths:['M9.5 18.6V5.4L20 3.4v13.2a3.6 3.6 0 1 1-2-3.2V7L11.5 8.6v10a3.6 3.6 0 1 1-2-3.2Z']},
 {id:'diamond',name:'Diamond',paths:['M7 3.5h10l4.5 6L12 21.5 2.5 9.5Z']},
 {id:'check',name:'Verified',paths:[burstPath(10,10.6,8.8)]},
 {id:'sparkle',name:'Sparkle',paths:['M12 2.2l2.2 7.6L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2Z']},
 {id:'sun',name:'Sun',paths:['M12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11Z M11 1.8h2v3.4h-2ZM11 18.8h2v3.4h-2ZM1.8 11h3.4v2H1.8ZM18.8 11h3.4v2h-3.4ZM4.4 3l2.4 2.4-1.4 1.4L3 4.4ZM17.6 16.2l2.4 2.4-1.4 1.4-2.4-2.4ZM19.6 3l1.4 1.4-2.4 2.4-1.4-1.4ZM6.4 16.2l1.4 1.4-2.4 2.4L4 18.6Z']},
 {id:'smiley',name:'Smiley',paths:['M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Z M8.6 9.2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z M15.4 9.2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z M6.8 13.6a6.4 6.4 0 0 0 10.4 0l-1.7 1a4.6 4.6 0 0 1-7 0Z']}
];
var STICKER_COLORS=['#ffd23f','#ff4d8d','#7c5cff','#22d3ee','#34d399','#fb923c','#f8fafc','#f43f5e'];
function stickerShape(id){for(var i=0;i<STICKER_SHAPES.length;i++)if(STICKER_SHAPES[i].id===id)return STICKER_SHAPES[i];return null;}

/* ================= SILENCE DETECTION (Day 1) =================
   RMS windows over decoded mono samples. Pure maths: unit-tested on
   synthetic buffers, reused live in the Tools panel. Times are in the
   same coordinate as opts.start/end (source seconds). */
function rmsDb(rms){return 20*Math.log10(Math.max(rms,1e-7));}
function detectSilences(samples,sampleRate,opts){
 opts=opts||{};
 var start=Math.max(0,opts.start||0);
 var end=opts.end==null?samples.length/sampleRate:Math.min(opts.end,samples.length/sampleRate);
 var thresholdDb=opts.thresholdDb==null?-40:opts.thresholdDb;
 var minSilence=opts.minSilence==null?0.5:opts.minSilence;
 var keepGap=opts.keepGap==null?0.12:opts.keepGap;
 var winSec=opts.windowSec||0.02;
 var duration=Math.max(0,end-start);
 if(duration<winSec||!samples.length)return{silences:[],keeps:duration?[{start:start,end:end}]:[],removed:0,duration:duration};
 var win=Math.max(1,Math.round(winSec*sampleRate));
 var s0=Math.floor(start*sampleRate),s1=Math.min(samples.length,Math.ceil(end*sampleRate));
 /* silent runs in window units */
 var runs=[],runStart=-1,nWin=Math.ceil((s1-s0)/win);
 for(var w=0;w<nWin;w++){
  var a=s0+w*win,b=Math.min(s1,a+win),sum=0;
  for(var i=a;i<b;i++)sum+=samples[i]*samples[i];
  var rms=Math.sqrt(sum/Math.max(1,b-a));
  var silent=rmsDb(rms)<thresholdDb;
  if(silent&&runStart<0)runStart=w;
  if(!silent&&runStart>=0){runs.push([runStart,w]);runStart=-1;}
 }
 if(runStart>=0)runs.push([runStart,nWin]);
 /* runs -> candidate silences (seconds), long enough, shrunk by keepGap.
    Edge silences trim fully: no padding kept against the clip boundary. */
 var silences=[];
 runs.forEach(function(r){
  var rs=start+r[0]*winSec,re=Math.min(end,start+r[1]*winSec);
  if(re-rs<minSilence)return;
  var cs=rs<=start+winSec?start:rs+keepGap;
  var ce=re>=end-winSec?end:re-keepGap;
  if(ce-cs>=0.05)silences.push({start:cs,end:ce});
 });
 /* merge silences separated by a sliver of sound (<0.1s keep is unusable) */
 var merged=[];
 silences.forEach(function(s){
  var last=merged[merged.length-1];
  if(last&&s.start-last.end<0.1)last.end=s.end;else merged.push({start:s.start,end:s.end});
 });
 var keeps=[],cur=start;
 merged.forEach(function(s){if(s.start>cur)keeps.push({start:cur,end:s.start});cur=Math.max(cur,s.end);});
 if(cur<end)keeps.push({start:cur,end:end});
 var removed=merged.reduce(function(a,s){return a+(s.end-s.start);},0);
 return{silences:merged,keeps:keeps,removed:removed,duration:duration};
}
/* Apply per-clip keep ranges (source seconds) to the main track.
   Returns new clips (first piece keeps the original id), timeline
   segments for rippling overlays, and piece provenance for blob copies. */
function applySilenceToClips(clips,keepsById,uidFn){
 var out=[],segments=[],pieces=[],oldT=0,newT=0,removed=0;
 clips.forEach(function(c){
  var dur=clipDur(c),keeps=keepsById[c.id];
  /* Freeze/boomerang have no source-range sub-clip form; callers
     exclude them and this guard keeps them whole regardless. */
  if(!keeps||c.freeze||c.boomerang){out.push(c);segments.push({oldStart:oldT,oldEnd:oldT+dur,newStart:newT});oldT+=dur;newT+=dur;return;}
  var keptTimeline=0,len=clipLen(c);
  /* Keeps are source ranges. A reversed clip plays them in
     descending source order; ramp slices keep the exact curve. */
  var ordered=c.reverse?keeps.slice().reverse():keeps;
  ordered.forEach(function(k,ki){
   var p0=c.reverse?(c.trimEnd-k.end)/len:(k.start-c.trimStart)/len;
   var p1=c.reverse?(c.trimEnd-k.start)/len:(k.end-c.trimStart)/len;
   var piece=subClipPass(c,clamp(p0,0,1),clamp(p1,0,1));
   if(ki>0)piece.id=uidFn();
   if(ki<ordered.length-1)piece.transition='none';
   out.push(piece);pieces.push({id:piece.id,fromId:c.id});
   var pd=clipDur(piece);keptTimeline+=pd;
   var l0=localForSource(c,k.start),l1=localForSource(c,k.end);
   segments.push({oldStart:oldT+Math.min(l0,l1),
    oldEnd:oldT+Math.max(l0,l1),newStart:newT});
   newT+=pd;
  });
  removed+=dur-keptTimeline;oldT+=dur;
 });
 return{clips:out,segments:segments,pieces:pieces,removed:removed};
}
function mapTimelineTime(segments,t){
 for(var i=0;i<segments.length;i++){var s=segments[i];
  if(t<s.oldStart)return s.newStart;
  if(t<=s.oldEnd)return s.newStart+(t-s.oldStart);}
 if(!segments.length)return 0;
 var last=segments[segments.length-1];
 return last.newStart+(last.oldEnd-last.oldStart);
}
/* Ripple an overlay range [start,start+dur] through kept segments.
   Returns null if fully cut; trimHead = seconds cut from its head
   (audio source offset must advance by this). */
function remapRange(segments,start,dur){
 var end=start+dur,overlaps=[];
 segments.forEach(function(s){
  var os=Math.max(start,s.oldStart),oe=Math.min(end,s.oldEnd);
  if(oe>os)overlaps.push({os:os,oe:oe,ns:s.newStart+(os-s.oldStart)});
 });
 if(!overlaps.length)return null;
 var newDur=overlaps.reduce(function(a,o){return a+(o.oe-o.os);},0);
 return{start:overlaps[0].ns,dur:newDur,trimHead:overlaps[0].os-start};
}
var SILENCE_PRESETS=[
 {id:'gentle',name:'Gentle',thresholdDb:-48,minSilence:0.8,keepGap:0.2},
 {id:'balanced',name:'Balanced',thresholdDb:-40,minSilence:0.5,keepGap:0.12},
 {id:'tight',name:'Tight',thresholdDb:-32,minSilence:0.3,keepGap:0.05}
];

/* ================= BEAT DETECTION (Day 2) =================
   Energy-flux onset envelope (10ms hop) -> autocorrelation tempo
   (60-180 BPM, mild 120-centred prior against octave errors) ->
   phase search -> per-beat refinement to the local onset peak.
   Pure maths on decoded mono samples; times in source seconds. */
function onsetEnvelope(samples,sampleRate,start,end){
 var hopSec=0.01,hop=Math.max(1,Math.round(hopSec*sampleRate));
 var frame=hop; /* 10ms blocks: longer windows bias onsets early */
 var s0=Math.floor(start*sampleRate),s1=Math.min(samples.length,Math.ceil(end*sampleRate));
 var n=Math.max(0,Math.floor((s1-s0)/hop));
 var env=new Float32Array(n),prev=0;
 for(var i=0;i<n;i++){
  var a=s0+i*hop,b=Math.min(s1,a+frame),sum=0;
  for(var j=a;j<b;j++)sum+=samples[j]*samples[j];
  var rms=Math.sqrt(sum/Math.max(1,b-a));
  env[i]=i?Math.max(0,rms-prev):rms;prev=rms; /* loud start = onset at 0 */
 }
 return{env:env,hopSec:hopSec};
}
function detectBeats(samples,sampleRate,opts){
 opts=opts||{};
 var start=Math.max(0,opts.start||0);
 var end=opts.end==null?samples.length/sampleRate:Math.min(opts.end,samples.length/sampleRate);
 var minBpm=opts.minBpm||60,maxBpm=opts.maxBpm||180;
 var empty={beats:[],bpm:0,period:0,confidence:0,start:start,end:end};
 if(end-start<2||!samples.length)return empty;
 var oe=onsetEnvelope(samples,sampleRate,start,end),env=oe.env,hopSec=oe.hopSec;
 var n=env.length,mean=0,i,k;
 for(i=0;i<n;i++)mean+=env[i];mean/=Math.max(1,n);
 var energy=0;for(i=0;i<n;i++){env[i]=Math.max(0,env[i]-mean*0.5);energy+=env[i]*env[i];}
 if(energy<=1e-12)return empty;
 var lagMin=Math.max(2,Math.round(60/maxBpm/hopSec));
 var lagMax=Math.min(n-2,Math.round(60/minBpm/hopSec));
 if(lagMax<=lagMin)return empty;
 var scores=new Float32Array(lagMax+2),bestLag=lagMin,bestScore=-1;
 for(var lag=lagMin;lag<=lagMax;lag++){
  var s=0;for(i=0;i+lag<n;i++)s+=env[i]*env[i+lag];
  s/=(n-lag);
  var bpmL=60/(lag*hopSec);
  var prior=Math.exp(-0.5*Math.pow(Math.log2(bpmL/120)/1.15,2));
  scores[lag]=s*(0.72+0.28*prior);
  if(scores[lag]>bestScore){bestScore=scores[lag];bestLag=lag;}
 }
 /* parabolic interpolation around the peak for sub-hop period */
 var period=bestLag*hopSec;
 if(bestLag>lagMin&&bestLag<lagMax){
  var y0=scores[bestLag-1],y1=scores[bestLag],y2=scores[bestLag+1];
  var denom=(y0-2*y1+y2);
  if(denom!==0){var shift=clamp(0.5*(y0-y2)/denom,-1,1);period=(bestLag+shift)*hopSec;}
 }
 var confidence=clamp(bestScore/Math.max(1e-12,energy/n)*1.6,0,1);
 /* phase: offset in [0,period) maximising onset sum on the grid.
    Smoothed envelope (max of neighbours) tolerates 10-20ms jitter. */
 var sm=new Float32Array(n);
 for(i=0;i<n;i++)sm[i]=Math.max(env[i],i?env[i-1]*0.7:0,i<n-1?env[i+1]*0.7:0);
 var steps=Math.max(8,Math.round(period/hopSec)),bestPhase=0,bestPhaseScore=-1;
 for(var p=0;p<steps;p++){
  var off=p*hopSec,sc=0,cnt=0;
  for(var t=off;t<end-start;t+=period){var idx=Math.round(t/hopSec);if(idx<n){sc+=sm[idx];cnt++;}}
  sc/=Math.max(1,cnt);
  if(sc>bestPhaseScore){bestPhaseScore=sc;bestPhase=off;}
 }
 /* grid beats, each refined to the strongest onset nearby */
 var beats=[],refineWin=Math.min(0.09,period*0.22);
 var bt0=bestPhase;
 while(bt0-period>=-refineWin)bt0-=period; /* first beat may sit at 0 */
 for(var bt=bt0;bt<=end-start+refineWin;bt+=period){
  var centre=Math.round(bt/hopSec),win=Math.round(refineWin/hopSec);
  var bi=centre,bv=-1;
  for(k=Math.max(0,centre-win);k<=Math.min(n-1,centre+win);k++)
   if(env[k]>bv){bv=env[k];bi=k;}
  var refined=bv>mean*0.35?bi*hopSec:bt;
  var abs=start+refined;
  if(abs>=start-0.001&&abs<=end+0.001&&(!beats.length||abs-beats[beats.length-1]>period*0.5))
   beats.push(abs);
 }
 return{beats:beats,bpm:60/period,period:period,confidence:confidence,start:start,end:end};
}
/* Every Nth beat (division 1/2/4) plus a manual nudge. */
function selectBeatTimes(beats,division,offset){
 division=Math.max(1,division||1);offset=offset||0;
 var out=[];
 for(var i=0;i<beats.length;i+=division)out.push({t:beats[i]+offset,down:i%4===0,index:i});
 return out;
}
/* Regenerate a steady grid (manual BPM / tap tempo), anchored at first. */
function gridBeats(first,period,start,end){
 var out=[];if(!(period>0.2))return out;
 var t=first;
 while(t-period>=start)t-=period;
 for(;t<=end+0.001;t+=period)if(t>=start-0.001)out.push(t);
 return out;
}
function tapTempoBpm(taps){
 if(!taps||taps.length<3)return 0;
 var iv=[];
 for(var i=1;i<taps.length;i++){var d=(taps[i]-taps[i-1])/1000;if(d>0.25&&d<2)iv.push(d);}
 if(iv.length<2)return 0;
 iv.sort(function(a,b){return a-b;});
 var med=iv[Math.floor(iv.length/2)];
 return clamp(60/med,40,220);
}
/* Split main-track clips at timeline times (auto-cut to beat).
   Guards: no piece shorter than minPiece; optionally one clip only.
   Returns new clips + piece provenance for blob copies. */
function splitClipsAtTimes(clips,times,uidFn,opts){
 opts=opts||{};
 var minPiece=opts.minPiece==null?0.4:opts.minPiece;
 var sorted=(times||[]).slice().sort(function(a,b){return a-b;});
 var out=[],pieces=[],cuts=0,acc=0,skipped=0;
 clips.forEach(function(c){
  var dur=clipDur(c),cStart=acc,cEnd=acc+dur;acc=cEnd;
  if(opts.onlyId&&c.id!==opts.onlyId){out.push(c);return;}
  var localCuts=[],last=0;
  sorted.forEach(function(t){
   var local=t-cStart;
   if(local>=minPiece&&local<=dur-minPiece&&local-last>=minPiece){localCuts.push(local);last=local;}
  });
  if(c.boomerang&&localCuts.length)skipped++;
  if(!localCuts.length||c.boomerang){out.push(c);return;}
  var bounds=[0].concat(localCuts,[dur]);
  for(var i=0;i<bounds.length-1;i++){
   var piece;
   if(c.freeze)piece=Object.assign({},c,
    {freezeDur:bounds[i+1]-bounds[i]});
   else piece=subClipPass(c,
    passOffsetAt(c,bounds[i])/clipLen(c),
    passOffsetAt(c,bounds[i+1])/clipLen(c));
   if(i>0)piece.id=uidFn();
   if(i<bounds.length-2&&!opts.keepTransition)piece.transition='none';
   out.push(piece);pieces.push({id:piece.id,fromId:c.id});
  }
  cuts+=localCuts.length;
 });
 return{clips:out,pieces:pieces,cuts:cuts,skipped:skipped};
}

/* ================= EXPORT PRESETS + COVER (Day 3) =================
   Platform presets hide codec maths behind one tap, but stay honest:
   real dimensions, target bitrate, estimated MB before rendering.
   Safe zones are fractions of the frame the platform UI tends to
   cover (buttons right, caption/name bottom) — guidance, not law. */
var EXPORT_PRESETS=[
 {id:'tiktok',name:'TikTok',icon:'phone',aspect:'9:16',w:1080,h:1920,videoBps:12000000,audioBps:128000,fps:30,
  note:'Full-screen vertical. Keep faces and captions inside the safe frame.',
  safe:{top:.08,right:.16,bottom:.22,left:.05}},
 {id:'reels',name:'Instagram Reels',icon:'phone',aspect:'9:16',w:1080,h:1920,videoBps:12000000,audioBps:128000,fps:30,
  note:'Full-screen vertical, same master as TikTok.',
  safe:{top:.08,right:.16,bottom:.24,left:.05}},
 {id:'shorts',name:'YouTube Shorts',icon:'phone',aspect:'9:16',w:1080,h:1920,videoBps:12000000,audioBps:128000,fps:30,
  note:'Full-screen vertical. Shorts UI covers the bottom and right edge.',
  safe:{top:.07,right:.15,bottom:.20,left:.05}},
 {id:'youtube',name:'YouTube',icon:'monitor',aspect:'16:9',w:1920,h:1080,videoBps:14000000,audioBps:160000,fps:30,
  note:'Landscape 1080p master for regular uploads.',safe:null},
 {id:'whatsapp',name:'WhatsApp',icon:'chat',aspect:'9:16',w:720,h:1280,videoBps:2500000,audioBps:96000,fps:30,
  note:'Small file that survives Status/chat sharing and weak data.',
  safe:{top:.06,right:.08,bottom:.14,left:.05}},
 {id:'feed',name:'Feed 4:5',icon:'image',aspect:'4:5',w:1080,h:1350,videoBps:10000000,audioBps:128000,fps:30,
  note:'Tall feed post — takes more screen than square.',safe:null},
 {id:'square',name:'Square 1:1',icon:'aspect',aspect:'1:1',w:1080,h:1080,videoBps:9000000,audioBps:128000,fps:30,
  note:'Classic square for feeds and ads.',safe:null},
 {id:'custom',name:'Project format',icon:'sliders',aspect:null,w:0,h:0,videoBps:0,audioBps:128000,fps:30,
  note:'Exports in the aspect you are editing, at full size.',safe:null}
];
function exportPreset(id){for(var i=0;i<EXPORT_PRESETS.length;i++)if(EXPORT_PRESETS[i].id===id)return EXPORT_PRESETS[i];return EXPORT_PRESETS[0];}
/* Dimensions for an aspect at a given long edge (even numbers). */
function dimsForAspect(aspect,longEdge){
 var parts=String(aspect||'9:16').split(':'),rw=+parts[0]||9,rh=+parts[1]||16,long=longEdge||1920;
 var w,h;
 if(rw>=rh){w=long;h=long*rh/rw;}else{h=long;w=long*rw/rh;}
 return{w:Math.round(w/2)*2,h:Math.round(h/2)*2};
}
/* Resolve a preset against the project aspect (custom = project). */
function resolveExportPreset(preset,projectAspect){
 var p=Object.assign({},preset);
 if(p.id==='custom'||!p.w){var d=dimsForAspect(projectAspect,1920);
  p.w=d.w;p.h=d.h;p.aspect=projectAspect||'9:16';
  p.videoBps=Math.round(p.w*p.h*30*0.16/100000)*100000;}
 return p;
}
var QUALITY_LEVELS=[
 {id:'small',name:'Smaller file',mult:.45,note:'Saves data, softer detail'},
 {id:'balanced',name:'Balanced',mult:1,note:'Recommended for most posts'},
 {id:'best',name:'Best quality',mult:1.6,note:'Biggest file, cleanest detail'}
];
function qualityLevel(id){for(var i=0;i<QUALITY_LEVELS.length;i++)if(QUALITY_LEVELS[i].id===id)return QUALITY_LEVELS[i];return QUALITY_LEVELS[1];}
function effectiveBitrates(preset,qualityId,fps){
 var q=qualityLevel(qualityId),f=fps||preset.fps||30;
 var fpsMult=f>=60?1.4:(f<=24?0.85:1);
 return{videoBps:Math.round(preset.videoBps*q.mult*fpsMult),
  audioBps:preset.audioBps,fps:f};
}
/* Target-size estimate. MediaRecorder is variable-bitrate, so this is
   a planning number ("about X MB"), never a promise. */
function estimateExportBytes(preset,durationSec,qualityId,fps){
 var b=effectiveBitrates(preset,qualityId,fps);
 return Math.max(0,(b.videoBps+b.audioBps)*Math.max(0,durationSec||0)/8);
}
function formatBytes(bytes){
 if(!(bytes>0))return '0 KB';
 if(bytes<1024*1024)return Math.max(1,Math.round(bytes/1024))+' KB';
 if(bytes<1024*1024*1024)return (bytes/1048576).toFixed(bytes<10*1048576?1:0)+' MB';
 return (bytes/1073741824).toFixed(2)+' GB';
}
function slugifyName(name){
 var s=String(name||'cutlab').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48);
 return s||'cutlab';
}
function exportFileName(projectName,presetId,ext){
 return slugifyName(projectName)+'-'+slugifyName(presetId)+'.'+String(ext||'mp4').replace(/^\./,'');
}
/* Evenly spaced cover candidates, inset from the very ends so the
   first/last transition frames do not dominate the choices. */
function coverTimes(durationSec,count){
 var dur=Math.max(0,durationSec||0),n=Math.max(1,count||6);
 if(dur<=0.2)return[0];
 var inset=Math.min(0.4,dur*0.06),out=[];
 for(var i=0;i<n;i++)out.push(n===1?dur/2:inset+(dur-2*inset)*i/(n-1));
 return out;
}
/* Greedy word wrap for cover titles (maxChars from font size). */
function wrapLines(text,maxChars,maxLines){
 var words=String(text||'').trim().split(/\s+/).filter(Boolean);
 if(!words.length)return[];
 var lines=[],cur='';
 words.forEach(function(w){
  if(cur&&(cur+' '+w).length>maxChars){lines.push(cur);cur=w;}
  else cur=cur?cur+' '+w:w;
 });
 if(cur)lines.push(cur);
 if(maxLines&&lines.length>maxLines){
  lines=lines.slice(0,maxLines);
  lines[maxLines-1]=lines.slice(maxLines-1).join(' ').slice(0,Math.max(4,maxChars-1)).trim()+'…';
 }
 return lines;
}

/* ================= FAST EXPORT (Day 4) =================
   WebCodecs frame-stepped encode + Mediabunny mux. Pure maths here:
   frame grid, codec ladder choice from probe results, speed readout.
   Codec ladder: MP4 (AVC+AAC) first — plays everywhere — then WebM
   (VP9/VP8+Opus). Audio codec may be null (video-only) only when the
   project has no audio; if it has audio and no audio codec encodes,
   fast export is refused so sound is never silently dropped. */
var EXPORT_ENGINES=[
 {id:'auto',name:'Auto',icon:'wand',note:'Fast when this device can, realtime otherwise'},
 {id:'fast',name:'Fast',icon:'zap',note:'WebCodecs hardware encode, faster than realtime'},
 {id:'realtime',name:'Realtime',icon:'timer',note:'Compatibility mode: plays through once while recording'}
];
function exportEngine(id){for(var i=0;i<EXPORT_ENGINES.length;i++)if(EXPORT_ENGINES[i].id===id)return EXPORT_ENGINES[i];return EXPORT_ENGINES[0];}
function frameCount(durationSec,fps){return Math.max(1,Math.ceil(Math.max(0,durationSec||0)*(fps||30)-1e-6));}
function frameTime(i,fps){return i/(fps||30);}
/* probe: {avc,aac,vp9,vp8,opus} booleans from isConfigSupported. */
function pickFastCodec(probe,hasAudio){
 probe=probe||{};
 if(probe.avc&&(!hasAudio||probe.aac))
  return{container:'mp4',ext:'mp4',mime:'video/mp4',video:'avc',audio:hasAudio?'aac':null,label:'MP4 · H.264'+(hasAudio?' + AAC':'')};
 var v=probe.vp8?'vp8':(probe.vp9?'vp9':null); /* VP8 before VP9: software VP9 encode can be slower than realtime; speed is the point */
 if(v&&(!hasAudio||probe.opus))
  return{container:'webm',ext:'webm',mime:'video/webm',video:v,audio:hasAudio?'opus':null,
   label:'WebM · '+(v==='vp9'?'VP9':'VP8')+(hasAudio?' + Opus':'')};
 return null;
}
function exportSpeed(durationSec,elapsedSec){
 if(!(durationSec>0)||!(elapsedSec>0))return 0;
 return durationSec/elapsedSec;
}
function formatSpeed(durationSec,elapsedSec){
 var x=exportSpeed(durationSec,elapsedSec);
 if(!x)return '';
 if(x>=1.05)return x.toFixed(x>=10?0:1)+'x faster than realtime';
 if(x<=0.95)return 'slower than realtime on this device';
 return 'about realtime speed';
}
/* Clip start times (timeline seconds) — keyframes land here so the
   exported file seeks cleanly at every cut. */
function clipStartTimes(clips){
 var out=[],acc=0;
 (clips||[]).forEach(function(c){out.push(acc);acc+=clipDur(c);});
 return out;
}
function isKeyframeFrame(i,fps,starts){
 var t=frameTime(i,fps);
 return (starts||[]).some(function(s){return Math.abs(s-t)<0.5/(fps||30);});
}

/* ================= AUTO-CAPTIONS (Day 5) =================
   Whisper (Transformers.js, on-device) returns word chunks when the
   model supports alignment, segment chunks otherwise. Pure maths
   here normalises either into timed words, groups them into readable
   cues, and serialises/parses SRT + WebVTT. Word times spread from a
   segment are proportional to word length — good enough for karaoke
   highlighting, and labelled approximate in the UI. */
var CAPTION_MODELS=[
 {id:'tiny',name:'Tiny',modelId:'onnx-community/whisper-tiny.en',sizeMB:41,
  note:'Fastest, smallest download. Clear speech, quiet rooms.'},
 {id:'base',name:'Base',modelId:'onnx-community/whisper-base.en',sizeMB:77,
  note:'Better with accents and background noise. Slower on weak phones.'}
];
function captionModel(id){for(var i=0;i<CAPTION_MODELS.length;i++)if(CAPTION_MODELS[i].id===id)return CAPTION_MODELS[i];return CAPTION_MODELS[0];}
var CAPTION_POSITIONS=[
 {id:'bottom',name:'Bottom',y:.83},{id:'lower',name:'Lower third',y:.72},
 {id:'center',name:'Centre',y:.5},{id:'top',name:'Top',y:.14}
];
function captionPosition(id){for(var i=0;i<CAPTION_POSITIONS.length;i++)if(CAPTION_POSITIONS[i].id===id)return CAPTION_POSITIONS[i];return CAPTION_POSITIONS[0];}
function cleanCaptionWord(w){return String(w||'').replace(/\s+/g,' ').trim();}
/* Spread a segment's words across [start,end] by character length. */
function spreadWords(text,start,end){
 var parts=String(text||'').trim().split(/\s+/).filter(Boolean);
 if(!parts.length)return[];
 var weights=parts.map(function(w){return w.length+1;});
 var totalW=weights.reduce(function(a,b){return a+b;},0);
 var dur=Math.max(0.1,end-start),t=start,out=[];
 parts.forEach(function(w,i){
  var d=dur*weights[i]/totalW;
  out.push({w:w,start:t,end:i===parts.length-1?end:t+d});t+=d;});
 return out;
}
/* result: {text, chunks:[{text,timestamp:[s,e]}]} from Transformers.js.
   opts: {duration, offset} — offset shifts onto the timeline.
   Returns {words, wordTimed} wordTimed=false when times were spread. */
function normalizeTranscript(result,opts){
 opts=opts||{};var offset=opts.offset||0;
 var chunks=(result&&result.chunks)||[];
 var words=[],wordTimed=false;
 if(chunks.length){
  var singleWordChunks=chunks.filter(function(c){
   return cleanCaptionWord(c.text).split(' ').length<=2;}).length;
  wordTimed=singleWordChunks>=Math.max(2,chunks.length*0.7);
  chunks.forEach(function(c){
   var ts=c.timestamp||[0,null];
   var s=Math.max(0,ts[0]==null?0:ts[0]);
   var e=ts[1]==null?s+0.6:Math.max(s+0.05,ts[1]);
   var text=cleanCaptionWord(c.text);
   if(!text)return;
   if(wordTimed&&text.split(' ').length<=2){
    words.push({w:text,start:s+offset,end:e+offset});
   }else{
    spreadWords(text,s,e).forEach(function(w){
     words.push({w:w.w,start:w.start+offset,end:w.end+offset});});
   }
  });
 }else if(result&&cleanCaptionWord(result.text)){
  var dur=opts.duration||Math.max(2,cleanCaptionWord(result.text).split(' ').length*0.4);
  words=spreadWords(result.text,0,dur).map(function(w){
   return{w:w.w,start:w.start+offset,end:w.end+offset};});
 }
 /* merge punctuation-only tokens into the previous word, sort, clamp */
 var merged=[];
 words.forEach(function(w){
  if(/^[^\p{L}\p{N}]+$/u.test(w.w)&&merged.length){
   merged[merged.length-1].w+=w.w;
   merged[merged.length-1].end=Math.max(merged[merged.length-1].end,w.end);
  }else merged.push({w:w.w,start:w.start,end:Math.max(w.end,w.start+0.05)});
 });
 merged.sort(function(a,b){return a.start-b.start;});
 return{words:merged,wordTimed:wordTimed};
}
/* Group timed words into cues: break on word count, char count,
   duration, long pauses, and sentence ends. */
function groupCaptionWords(words,opts){
 opts=opts||{};
 var maxWords=opts.maxWords||6,maxChars=opts.maxChars||42;
 var maxDur=opts.maxDur||3.2,maxGap=opts.maxGap==null?0.7:opts.maxGap;
 var cues=[],cur=[];
 function flush(){
  if(!cur.length)return;
  cues.push({start:cur[0].start,end:Math.max(cur[cur.length-1].end,cur[0].start+0.4),
   text:cur.map(function(w){return w.w;}).join(' '),
   words:cur.map(function(w){return{w:w.w,start:w.start,end:w.end};})});
  cur=[];
 }
 (words||[]).forEach(function(w){
  if(cur.length){
   var prev=cur[cur.length-1];
   var chars=cur.map(function(x){return x.w;}).join(' ').length+1+w.w.length;
   if(cur.length>=maxWords||chars>maxChars||w.end-cur[0].start>maxDur||
      w.start-prev.end>maxGap||/[.!?…]["')\]]?$/.test(prev.w))flush();
  }
  cur.push(w);
 });
 flush();
 /* no cue flashes by: extend short cues into following silence */
 cues.forEach(function(c,i){
  var next=cues[i+1];
  if(c.end-c.start<0.9)c.end=Math.min(c.start+0.9,next?next.start-0.02:c.start+0.9);
  if(c.end<=c.start)c.end=c.start+0.4;
 });
 return cues;
}
function regroupCues(cues,opts){
 var words=[];
 (cues||[]).forEach(function(c){
  if(c.words&&c.words.length)c.words.forEach(function(w){words.push(w);});
  else spreadWords(c.text,c.start,c.end).forEach(function(w){words.push(w);});
 });
 return groupCaptionWords(words,opts);
}
function captionAt(cues,t){
 if(!cues)return null;
 for(var i=0;i<cues.length;i++)
  if(t>=cues[i].start&&t<=cues[i].end)return{cue:cues[i],index:i};
 return null;
}
function shiftCues(cues,delta){
 return (cues||[]).map(function(c){
  var n=Object.assign({},c,{start:Math.max(0,c.start+delta),end:Math.max(0.05,c.end+delta)});
  if(c.words)n.words=c.words.map(function(w){
   return{w:w.w,start:Math.max(0,w.start+delta),end:Math.max(0.05,w.end+delta)};});
  return n;});
}
function srtTime(sec,sep){
 sec=Math.max(0,sec||0);
 var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=Math.floor(sec%60);
 var ms=Math.round((sec-Math.floor(sec))*1000);
 if(ms===1000){ms=0;s+=1;}
 return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+
  String(s).padStart(2,'0')+sep+String(ms).padStart(3,'0');
}
function cuesToSrt(cues){
 return (cues||[]).map(function(c,i){
  return (i+1)+'\n'+srtTime(c.start,',')+' --> '+srtTime(c.end,',')+'\n'+c.text;
 }).join('\n\n')+((cues||[]).length?'\n':'');
}
function cuesToVtt(cues){
 return 'WEBVTT\n\n'+(cues||[]).map(function(c){
  return srtTime(c.start,'.')+' --> '+srtTime(c.end,'.')+'\n'+c.text;
 }).join('\n\n')+((cues||[]).length?'\n':'');
}
function parseSubtitleTime(str){
 var m=String(str||'').trim().match(/(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/);
 if(!m)return null;
 return (+(m[1]||0))*3600+(+m[2])*60+(+m[3])+(+m[4].padEnd(3,'0'))/1000;
}
/* Parse SRT or WebVTT text into cues (tags stripped, words spread). */
function parseSubtitles(text){
 var raw=String(text||'').replace(/\r\n?/g,'\n').replace(/^WEBVTT.*\n/,'');
 var blocks=raw.split(/\n\s*\n/),cues=[];
 blocks.forEach(function(b){
  var lines=b.split('\n').map(function(l){return l.trim();}).filter(Boolean);
  var ti=lines.findIndex(function(l){return l.indexOf('-->')>=0;});
  if(ti<0)return;
  var parts=lines[ti].split('-->');
  var start=parseSubtitleTime(parts[0]),end=parseSubtitleTime(parts[1]);
  if(start==null||end==null||end<=start)return;
  var body=lines.slice(ti+1).join(' ')
   .replace(/<[^>]+>/g,'').replace(/\{[^}]+\}/g,'')
   .replace(/\s+/g,' ').trim();
  if(!body)return;
  cues.push({start:start,end:end,text:body,words:spreadWords(body,start,end)});
 });
 cues.sort(function(a,b){return a.start-b.start;});
 return cues;
}
/* Linear resample (mono) — Whisper wants 16kHz; speed-adjusted clip
   audio is resampled so transcript times land on the timeline. */
function resampleLinear(samples,fromRate,toRate){
 if(!samples||!samples.length||!(fromRate>0)||!(toRate>0))return new Float32Array(0);
 if(fromRate===toRate)return Float32Array.from(samples);
 var n=Math.max(1,Math.round(samples.length*toRate/fromRate));
 var out=new Float32Array(n),ratio=fromRate/toRate;
 for(var i=0;i<n;i++){
  var pos=i*ratio,i0=Math.floor(pos),frac=pos-i0;
  var a=samples[Math.min(i0,samples.length-1)];
  var b=samples[Math.min(i0+1,samples.length-1)];
  out[i]=a+(b-a)*frac;
 }
 return out;
}

/* ================= TRANSCRIPT EDITING (Day 6) =================
   Descript's pattern: the transcript IS the timeline. Words carry
   timeline times (from Day 5 captions); selecting words and cutting
   removes those ranges from the main track, then captions, text and
   music ripple through the kept segments. Pure maths here.
   Filler groups are opt-in by risk: hesitations are almost always
   safe to cut; discourse words ("like", "actually") and Pidgin
   fillers ("sha", "abi") can carry meaning, so they start OFF and
   the UI says review first. */
var FILLER_GROUPS=[
 {id:'hesitation',name:'Um / uh',note:'Hesitations — almost always safe to cut',
  words:['um','umm','uh','uhh','erm','er','err','ehm','hmm','mmm','mm'],phrases:[]},
 {id:'discourse',name:'Like / you know',note:'Can carry meaning — review each one',
  words:['like','basically','actually','literally'],
  phrases:[['you','know'],['i','mean'],['sort','of'],['kind','of']]},
 {id:'pidgin',name:'Pidgin fillers',note:'Sha, abi, ehn — review, emphasis is meaning too',
  words:['sha','abi','ehn','ahn','eh','ah'],phrases:[]}
];
function fillerGroup(id){for(var i=0;i<FILLER_GROUPS.length;i++)if(FILLER_GROUPS[i].id===id)return FILLER_GROUPS[i];return null;}
function matchWord(w){
 return String(w||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');}
/* Flatten cues into one word list with global indices. Cues without
   word timings get spread words, same as the caption renderer. */
function flattenCueWords(cues){
 var out=[];
 (cues||[]).forEach(function(c,ci){
  var ws=(c.words&&c.words.length)?c.words:spreadWords(c.text,c.start,c.end);
  ws.forEach(function(w){
   out.push({w:w.w,start:w.start,end:Math.max(w.end,w.start+0.05),
    cue:ci,index:out.length});});
 });
 return out;
}
/* Find filler matches. Returns [{index,count,group,label}] where
   index/count address the flattened word list. Phrases win over
   single words; a word is never matched twice. opts.repeats also
   flags the first of an immediately repeated word ("the the"). */
function findFillerWords(words,groupIds,opts){
 opts=opts||{};
 var groups=(groupIds||[]).map(fillerGroup).filter(Boolean);
 var norm=(words||[]).map(function(w){return matchWord(w.w);});
 var taken={},matches=[];
 function claim(index,count,group,label){
  for(var i=index;i<index+count;i++)if(taken[i])return false;
  for(var j=index;j<index+count;j++)taken[j]=true;
  matches.push({index:index,count:count,group:group,label:label});
  return true;
 }
 groups.forEach(function(g){
  (g.phrases||[]).forEach(function(ph){
   for(var i=0;i+ph.length<=norm.length;i++){
    var hit=true;
    for(var k=0;k<ph.length;k++)if(norm[i+k]!==ph[k]){hit=false;break;}
    if(hit)claim(i,ph.length,g.id,ph.join(' '));
   }
  });
 });
 groups.forEach(function(g){
  var set={};g.words.forEach(function(w){set[w]=true;});
  norm.forEach(function(n,i){if(set[n])claim(i,1,g.id,n);});
 });
 if(opts.repeats){
  for(var i=0;i+1<norm.length;i++){
   if(norm[i]&&norm[i]===norm[i+1]&&!/^\d+$/.test(norm[i]))
    claim(i,1,'repeat',norm[i]+' '+norm[i]);
  }
 }
 matches.sort(function(a,b){return a.index-b.index;});
 return matches;
}
/* Phrase search over the transcript (normalised, punctuation-free). */
function searchTranscript(words,query){
 var q=String(query||'').trim().split(/\s+/).map(matchWord).filter(Boolean);
 if(!q.length)return[];
 var norm=(words||[]).map(function(w){return matchWord(w.w);});
 var out=[];
 for(var i=0;i+q.length<=norm.length;i++){
  var hit=true;
  for(var k=0;k<q.length;k++)if(norm[i+k]!==q[k]){hit=false;break;}
  if(hit){out.push({index:i,count:q.length});i+=q.length-1;}
 }
 return out;
}
var CUT_TIGHTNESS=[
 {id:'gentle',name:'Gentle',keepPad:0.06,note:'Leaves a breath around each cut — safest for approximate timings'},
 {id:'balanced',name:'Balanced',keepPad:0.02,note:'Small guard so neighbour words are not clipped'},
 {id:'tight',name:'Tight',keepPad:-0.03,note:'Bites 30ms into the neighbours — cleanest with word timings'}
];
function cutTightness(id){for(var i=0;i<CUT_TIGHTNESS.length;i++)if(CUT_TIGHTNESS[i].id===id)return CUT_TIGHTNESS[i];return CUT_TIGHTNESS[1];}
/* Pad (keepPad>0 shrinks, <0 expands), clamp, drop slivers, merge
   ranges separated by an unusable sliver of kept audio. */
function mergeCutRanges(ranges,opts){
 opts=opts||{};
 var keepPad=opts.keepPad==null?0.02:opts.keepPad;
 var mergeGap=opts.mergeGap==null?0.08:opts.mergeGap;
 var lo=opts.min==null?0:opts.min,hi=opts.max==null?Infinity:opts.max;
 var out=[];
 (ranges||[]).map(function(r){
  return{start:clamp(r.start+keepPad,lo,hi),end:clamp(r.end-keepPad,lo,hi)};
 }).filter(function(r){return r.end-r.start>=0.04;})
 .sort(function(a,b){return a.start-b.start;})
 .forEach(function(r){
  var last=out[out.length-1];
  if(last&&r.start-last.end<mergeGap)last.end=Math.max(last.end,r.end);
  else out.push({start:r.start,end:r.end});
 });
 return out;
}
/* Plan timeline cut ranges against the main track. Returns per-clip
   keep ranges in SOURCE seconds (feed to applySilenceToClips), the
   effective removed intervals on the timeline, and honest stats:
   seconds skipped because they fall outside every clip, sliver
   keeps dropped instead of becoming unusable micro-clips. */
function planTranscriptCuts(clips,cutRanges,opts){
 opts=opts||{};
 var minKeep=opts.minKeep==null?0.08:opts.minKeep;
 var total=totalDur(clips||[]);
 var cuts=mergeCutRanges(cutRanges,{keepPad:0,mergeGap:0,min:0,max:total});
 var requested=(cutRanges||[]).reduce(function(a,r){
  return a+Math.max(0,r.end-r.start);},0);
 var inRange=cuts.reduce(function(a,r){return a+(r.end-r.start);},0);
 var keepsById={},keptTimeline=[],acc=0,blocked=0;
 (clips||[]).forEach(function(c){
  var dur=clipDur(c),cStart=acc,cEnd=acc+dur;acc=cEnd;
  var local=cuts.map(function(r){
   return{start:Math.max(r.start,cStart)-cStart,end:Math.min(r.end,cEnd)-cStart};
  }).filter(function(r){return r.end>r.start;});
  if(!local.length){keptTimeline.push({start:cStart,end:cEnd});return;}
  /* Freeze/boomerang clips stay whole: their timeline does not
     map to one source range. Counted so the UI can say why. */
  if(c.freeze||c.boomerang){
   blocked+=local.reduce(function(a,r){return a+(r.end-r.start);},0);
   keptTimeline.push({start:cStart,end:cEnd});return;}
  var keeps=[],cur=0;
  local.forEach(function(r){
   if(r.start>cur)keeps.push({start:cur,end:r.start});
   cur=Math.max(cur,r.end);});
  if(cur<dur)keeps.push({start:cur,end:dur});
  keeps=keeps.filter(function(k){return k.end-k.start>=minKeep;});
  keepsById[c.id]=keeps.map(function(k){
   var s0=sourceTime(c,k.start),s1=sourceTime(c,k.end);
   return{start:Math.min(s0,s1),end:Math.max(s0,s1)};});
  keeps.forEach(function(k){
   keptTimeline.push({start:cStart+k.start,end:cStart+k.end});});
 });
 var removedIntervals=[],cur2=0;
 keptTimeline.sort(function(a,b){return a.start-b.start;}).forEach(function(k){
  if(k.start>cur2+0.005)removedIntervals.push({start:cur2,end:k.start});
  cur2=Math.max(cur2,k.end);});
 if(cur2<total-0.005)removedIntervals.push({start:cur2,end:total});
 var removed=removedIntervals.reduce(function(a,r){return a+(r.end-r.start);},0);
 return{keepsById:keepsById,removed:removed,removedIntervals:removedIntervals,
  cutCount:removedIntervals.length,newDuration:Math.max(0,total-removed),
  skipped:Math.max(0,requested-inRange),blocked:blocked,total:total};
}
/* Ripple cues through kept segments after a transcript cut.
   deletedIdx = global flattened indices the user cut: those words
   leave the captions even if padding kept a few ms of their audio.
   Other words compress/shift; empty cues disappear. */
function remapCues(cues,segments,deletedIdx){
 var deleted={};(deletedIdx||[]).forEach(function(i){deleted[i]=true;});
 var flat=flattenCueWords(cues);
 var byCue={};
 flat.forEach(function(w){
  if(deleted[w.index])return;
  var r=remapRange(segments,w.start,w.end-w.start);
  if(!r)return;
  (byCue[w.cue]=byCue[w.cue]||[]).push(
   {w:w.w,start:r.start,end:r.start+Math.max(r.dur,0.04)});
 });
 var out=[];
 (cues||[]).forEach(function(c,ci){
  var ws=byCue[ci];
  if(!ws||!ws.length)return;
  out.push(Object.assign({},c,{
   start:ws[0].start,
   end:Math.max(ws[ws.length-1].end,ws[0].start+0.3),
   text:ws.map(function(w){return w.w;}).join(' '),
   words:ws}));
 });
 return out;
}

/* ================= OVERLAY / PiP TRACK (Day 7) =================
   A second video/image layer over the main clip: reaction cam, duet,
   split screen, logo bug. Geometry is in fractions of the canvas so
   it survives aspect/export-size changes. x/y = centre, size = width
   as a fraction of canvas width, hFrac optionally pins height as a
   fraction of canvas height (split/full layouts), ratio = source
   width/height used when hFrac is unset. Pure maths, unit-tested. */
var OVERLAY_LAYOUTS=[
 {id:'reaction-br',name:'Reaction corner',x:.76,y:.76,size:.42,hFrac:null,shape:'rounded',radius:.12},
 {id:'reaction-bl',name:'Corner left',x:.24,y:.76,size:.42,hFrac:null,shape:'rounded',radius:.12},
 {id:'circle-cam',name:'Circle cam',x:.77,y:.78,size:.38,hFrac:null,shape:'circle',radius:.5},
 {id:'top-cam',name:'Top cam',x:.5,y:.2,size:.58,hFrac:null,shape:'rounded',radius:.1},
 {id:'split-right',name:'Split right',x:.75,y:.5,size:.5,hFrac:1,shape:'rect',radius:0},
 {id:'split-left',name:'Split left',x:.25,y:.5,size:.5,hFrac:1,shape:'rect',radius:0},
 {id:'banner',name:'Bottom banner',x:.5,y:.87,size:.94,hFrac:.22,shape:'rounded',radius:.08},
 {id:'full',name:'Full screen',x:.5,y:.5,size:1,hFrac:1,shape:'rect',radius:0},
 {id:'logo-bug',name:'Logo bug',x:.86,y:.1,size:.2,hFrac:null,shape:'rounded',radius:.14}
];
function overlayLayout(id){for(var i=0;i<OVERLAY_LAYOUTS.length;i++)if(OVERLAY_LAYOUTS[i].id===id)return OVERLAY_LAYOUTS[i];return null;}
function applyOverlayLayout(ov,id){var l=overlayLayout(id);if(!l)return Object.assign({},ov);
 return Object.assign({},ov,{layout:l.id,x:l.x,y:l.y,size:l.size,hFrac:l.hFrac,shape:l.shape,radius:l.radius,rotation:0});}
var OVERLAY_SHAPES=[{id:'rounded',name:'Rounded'},{id:'rect',name:'Square corners'},{id:'circle',name:'Circle'}];
var OVERLAY_BLENDS=[
 {id:'normal',name:'Normal',css:'source-over'},
 {id:'screen',name:'Screen',css:'screen'},
 {id:'multiply',name:'Multiply',css:'multiply'},
 {id:'overlay',name:'Overlay',css:'overlay'},
 {id:'lighten',name:'Lighten',css:'lighten'},
 {id:'darken',name:'Darken',css:'darken'},
 {id:'difference',name:'Difference',css:'difference'}
];
function overlayBlend(id){for(var i=0;i<OVERLAY_BLENDS.length;i++)if(OVERLAY_BLENDS[i].id===id)return OVERLAY_BLENDS[i];return OVERLAY_BLENDS[0];}
var OVERLAY_ANIMS=['none','fade','pop','slide-left','slide-right','rise'];
/* Entrance animation: first 0.45s. Returns opacity + centre offsets
   as canvas fractions + scale multiplier. */
function overlayAnim(anim,local){
 var p=clamp(local/0.45,0,1),e=1-Math.pow(1-p,3);
 if(anim==='fade')return{opacity:e,dx:0,dy:0,scale:1};
 if(anim==='pop')return{opacity:e,dx:0,dy:0,scale:.7+.3*e+Math.sin(p*Math.PI)*.06};
 if(anim==='slide-left')return{opacity:e,dx:-(1-e)*.35,dy:0,scale:1};
 if(anim==='slide-right')return{opacity:e,dx:(1-e)*.35,dy:0,scale:1};
 if(anim==='rise')return{opacity:e,dx:0,dy:(1-e)*.22,scale:1};
 return{opacity:1,dx:0,dy:0,scale:1};}
function overlayRect(ov,w,h){
 var size=clamp(ov.size==null?.42:ov.size,.05,1.6);
 var ow=size*w,oh;
 if(ov.shape==='circle')oh=ow;
 else if(ov.hFrac)oh=clamp(ov.hFrac,.03,1.2)*h;
 else oh=ow/clamp(ov.ratio||16/9,.2,5);
 var cx=(ov.x==null?.76:ov.x)*w,cy=(ov.y==null?.76:ov.y)*h;
 return{x:cx-ow/2,y:cy-oh/2,w:ow,h:oh,cx:cx,cy:cy};}
function overlayAt(list,t){return (list||[]).filter(function(o){
 return t>=o.start&&t<o.start+o.dur;});}
function overlaySourceTime(ov,t){return (ov.trimStart||0)+Math.max(0,t-ov.start)*(ov.speed||1);}
/* Keep an overlay reachable: centre can leave the canvas a little
   (half-offscreen slides) but never get lost entirely. */
function clampOverlay(ov){
 var n=Object.assign({},ov);
 n.x=clamp(n.x==null?.76:n.x,-.2,1.2);n.y=clamp(n.y==null?.76:n.y,-.2,1.2);
 n.size=clamp(n.size==null?.42:n.size,.08,1.6);
 n.rotation=clamp(n.rotation||0,-45,45);
 n.opacity=clamp(n.opacity==null?1:n.opacity,.05,1);
 n.radius=clamp(n.radius==null?.12:n.radius,0,.5);
 n.borderW=clamp(n.borderW==null?3:n.borderW,0,16);
 n.volume=clamp(n.volume==null?0:n.volume,0,1);
 return n;}
/* Hit test in canvas fractions, rotation-aware. */
function pointInOverlay(ov,fx,fy,canvasRatio){
 var r=overlayRect(ov,1,1/(canvasRatio||9/16));
 var dx=fx-r.cx,dy=fy/(canvasRatio||9/16)-r.cy; /* fy is a height fraction; rect is in width units */
 var rot=-(ov.rotation||0)*Math.PI/180;
 var lx=dx*Math.cos(rot)-dy*Math.sin(rot);
 var ly=dx*Math.sin(rot)+dy*Math.cos(rot);
 if(ov.shape==='circle')return (lx*lx+ly*ly)<=(r.w/2)*(r.w/2);
 return Math.abs(lx)<=r.w/2&&Math.abs(ly)<=r.h/2;}

/* ================= KEYFRAMES (Day 8) =================
   Position/scale/rotation/opacity keyframes for overlays + text,
   CapCut-style: a diamond at a moment stores a value, the editor
   tweens between diamonds with an easing curve. Times are LOCAL
   seconds from the item's start, so moving the item on the timeline
   carries its animation with it. item.kf = {x:[{t,v,e}], y:[...],
   scale:[...], rot:[...], opacity:[...]} where e is the easing of
   the segment STARTING at that keyframe. Before the first / after
   the last keyframe the value holds. Pure maths, unit-tested. */
var KF_PROPS=[
 {id:'x',name:'Position X',min:-0.1,max:1.1,step:0.01,fmt:'pct'},
 {id:'y',name:'Position Y',min:-0.1,max:1.1,step:0.01,fmt:'pct'},
 {id:'scale',name:'Scale',min:0.1,max:2.5,step:0.01,fmt:'x'},
 {id:'rot',name:'Rotation',min:-180,max:180,step:1,fmt:'deg'},
 {id:'opacity',name:'Opacity',min:0,max:1,step:0.01,fmt:'pct'}];
var KF_GROUPS=[
 {id:'pos',name:'Position',icon:'move',props:['x','y']},
 {id:'scale',name:'Scale',icon:'expand',props:['scale']},
 {id:'rot',name:'Rotation',icon:'rotate',props:['rot']},
 {id:'opacity',name:'Opacity',icon:'eye',props:['opacity']}];
function kfProp(id){for(var i=0;i<KF_PROPS.length;i++)if(KF_PROPS[i].id===id)return KF_PROPS[i];return null;}
function kfGroup(id){for(var i=0;i<KF_GROUPS.length;i++)if(KF_GROUPS[i].id===id)return KF_GROUPS[i];return KF_GROUPS[0];}
var EASINGS=[
 {id:'linear',name:'Linear',note:'Steady speed the whole way'},
 {id:'smooth',name:'Smooth',note:'Slow start, slow landing — the safe default'},
 {id:'in',name:'Ease in',note:'Starts slow, speeds up'},
 {id:'out',name:'Ease out',note:'Fast start, gentle landing'},
 {id:'back',name:'Back',note:'Overshoots a little, then settles'},
 {id:'bounce',name:'Bounce',note:'Lands with a bounce'}];
function easing(id){for(var i=0;i<EASINGS.length;i++)if(EASINGS[i].id===id)return EASINGS[i];return EASINGS[1];}
function easeValue(id,p){
 p=clamp(p,0,1);
 if(id==='linear')return p;
 if(id==='in')return p*p*p;
 if(id==='out')return 1-Math.pow(1-p,3);
 if(id==='back'){var c1=1.70158,c3=c1+1;return 1+c3*Math.pow(p-1,3)+c1*Math.pow(p-1,2);}
 if(id==='bounce'){
  if(p<1/2.75)return 7.5625*p*p;
  if(p<2/2.75){p-=1.5/2.75;return 7.5625*p*p+.75;}
  if(p<2.5/2.75){p-=2.25/2.75;return 7.5625*p*p+.9375;}
  p-=2.625/2.75;return 7.5625*p*p+.984375;}
 /* smooth (ease-in-out cubic) is the default for unknown ids too */
 return p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2;}
function kfRound(v,n){var m=Math.pow(10,n);return Math.round(v*m)/m;}
function kfList(item,prop){
 return (item&&item.kf&&Array.isArray(item.kf[prop]))?item.kf[prop]:[];}
function kfHas(item,prop){
 if(prop)return kfList(item,prop).length>0;
 return KF_PROPS.some(function(p){return kfList(item,p.id).length>0;});}
/* Base (un-keyframed) values for either kind of item. */
function kfBase(item){
 item=item||{};
 return{x:item.x==null?.5:item.x,y:item.y==null?.5:item.y,scale:1,
  rot:item.rotation||0,opacity:item.opacity==null?1:item.opacity};}
function kfSorted(list){
 return (list||[]).slice().sort(function(a,b){return a.t-b.t;});}
function kfValueAt(list,t,fallback){
 var l=kfSorted(list);
 if(!l.length)return fallback;
 if(t<=l[0].t)return l[0].v;
 if(t>=l[l.length-1].t)return l[l.length-1].v;
 for(var i=0;i<l.length-1;i++){
  var a=l[i],b=l[i+1];
  if(t>=a.t&&t<=b.t){
   if(b.t-a.t<1e-6)return b.v;
   return a.v+(b.v-a.v)*easeValue(a.e,(t-a.t)/(b.t-a.t));}}
 return l[l.length-1].v;}
/* Effective transform of an item at a local time. */
function kfSample(item,local){
 var base=kfBase(item),out={};
 KF_PROPS.forEach(function(p){
  out[p.id]=kfValueAt(kfList(item,p.id),local,base[p.id]);});
 return out;}
/* Overlay copy with the keyframed transform applied (size and any
   pinned height scale together, so split/banner layouts grow too). */
function kfApplyOverlay(ov,local){
 var s=kfSample(ov,local),n=Object.assign({},ov);
 n.x=s.x;n.y=s.y;n.rotation=s.rot;n.opacity=s.opacity;
 n.size=(ov.size==null?.42:ov.size)*s.scale;
 if(ov.hFrac)n.hFrac=ov.hFrac*s.scale;
 n.kfScale=s.scale;
 return n;}
/* Insert or replace (within 30ms) a keyframe. Mutates item.kf. */
function kfUpsert(item,prop,t,v,e){
 if(!item.kf)item.kf={};
 var list=kfList(item,prop).slice();
 t=kfRound(Math.max(0,t),3);v=kfRound(v,4);
 var hit=null;
 list.forEach(function(k){if(Math.abs(k.t-t)<=0.03)hit=k;});
 if(hit){hit.t=t;hit.v=v;if(e)hit.e=e;}
 else list.push({t:t,v:v,e:e||'smooth'});
 item.kf[prop]=kfSorted(list);
 return item.kf[prop];}
function kfRemoveAt(item,prop,t){
 if(!item.kf||!item.kf[prop])return 0;
 var before=item.kf[prop].length;
 item.kf[prop]=item.kf[prop].filter(function(k){return Math.abs(k.t-t)>0.03;});
 if(!item.kf[prop].length)delete item.kf[prop];
 if(!Object.keys(item.kf).length)item.kf=null;
 return before-(item.kf&&item.kf[prop]?item.kf[prop].length:0);}
function kfAt(item,prop,t){
 var l=kfList(item,prop);
 for(var i=0;i<l.length;i++)if(Math.abs(l[i].t-t)<=0.03)return l[i];
 return null;}
/* Union of keyframe times across properties (the diamond row). */
function kfTimes(item){
 var seen={},out=[];
 KF_PROPS.forEach(function(p){
  kfList(item,p.id).forEach(function(k){
   var key=kfRound(k.t,3);
   if(!seen[key]){seen[key]=true;out.push(key);}});});
 return out.sort(function(a,b){return a-b;});}
function kfTotal(item){
 return KF_PROPS.reduce(function(a,p){return a+kfList(item,p.id).length;},0);}
/* Sampled curve for the graph-lite view: [{t,v}] across the item. */
function kfGraph(item,prop,n){
 var dur=Math.max(.1,item.dur||1),base=kfBase(item)[prop],out=[];
 n=n||41;
 for(var i=0;i<n;i++){
  var t=dur*i/(n-1);
  out.push({t:t,v:kfValueAt(kfList(item,prop),t,base)});}
 return out;}
/* Slice keyframes to a local window [from,to], shifted so the window
   starts at 0, with boundary keyframes sampled at both ends so the
   motion continues seamlessly across a split or a ripple cut. */
function kfSlice(kf,from,to,base){
 if(!kf)return null;
 var out={},any=false;
 KF_PROPS.forEach(function(p){
  var list=kf[p.id];
  if(!list||!list.length)return;
  var segKf=null;
  kfSorted(list).forEach(function(k){if(k.t<=from)segKf=k;});
  var pts=[{t:0,v:kfRound(kfValueAt(list,from,base[p.id]),4),
   e:segKf?(segKf.e||'smooth'):'smooth'}];
  kfSorted(list).forEach(function(k){
   if(k.t>from+0.03&&k.t<to-0.03)
    pts.push({t:kfRound(k.t-from,3),v:k.v,e:k.e||'smooth'});});
  var endKf=null;
  kfSorted(list).forEach(function(k){if(k.t<to)endKf=k;});
  pts.push({t:kfRound(Math.max(0,to-from),3),
   v:kfRound(kfValueAt(list,to,base[p.id]),4),
   e:endKf?(endKf.e||'smooth'):'smooth'});
  out[p.id]=pts;any=true;});
 return any?out:null;}
function kfSplit(item,cut){
 var base=kfBase(item),dur=item.dur||cut;
 return[kfSlice(item.kf,0,cut,base),kfSlice(item.kf,cut,dur,base)];}
/* Ripple: head trimmed by trimHead, new duration newDur. */
function kfRemap(kf,trimHead,newDur,base){
 return kfSlice(kf,trimHead,trimHead+newDur,base);}
/* Animation presets as keyframe bundles — one tap, then tweak the
   diamonds. path = 24-grid mini diagram for the preset button. */
var KF_PRESETS=[
 {id:'pop-in',name:'Pop in',note:'Grows in with a springy overshoot',
  path:'M4 19c4 0 5-13 9-13 3 0 3 4 7 4'},
 {id:'zoom-in',name:'Zoom in',note:'Settles from small to full size',
  path:'M4 19C9 19 12 6 20 5'},
 {id:'slow-zoom',name:'Slow zoom',note:'Ken Burns push for the whole clip',
  path:'M4 17 20 7'},
 {id:'slide-left',name:'Slide from left',note:'Enters from the left edge',
  path:'M3 12h14M13 6l6 6-6 6'},
 {id:'slide-right',name:'Slide from right',note:'Enters from the right edge',
  path:'M21 12H7M11 6l-6 6 6 6'},
 {id:'rise-up',name:'Rise up',note:'Floats up into place',
  path:'M12 21V7M6 13l6-6 6 6'},
 {id:'drop-in',name:'Drop in',note:'Falls in and bounces',
  path:'M12 3v11M6 9l6 6 6-6M5 21h14'},
 {id:'spin-in',name:'Spin in',note:'Twirls in while growing',
  path:'M19 12a7 7 0 1 1-2-4.9M19.5 3.5v4h-4'},
 {id:'fade-in-out',name:'Fade in + out',note:'Gentle appear and disappear',
  path:'M3 18c4-9 7-12 9-12s5 3 9 12'},
 {id:'pulse',name:'Pulse',note:'Heartbeat scale loop',
  path:'M3 12h5l2.5-6 4 12 2.5-6h4'},
 {id:'float',name:'Float',note:'Slow bob, like a sticker on water',
  path:'M3 12c3-5 6-5 9 0s6 5 9 0'},
 {id:'pan',name:'Pan across',note:'Drifts sideways the whole clip',
  path:'M3 17c6-6 12-6 18-9M16 5l5 3-3 5'}];
function kfPreset(id){for(var i=0;i<KF_PRESETS.length;i++)if(KF_PRESETS[i].id===id)return KF_PRESETS[i];return null;}
function kfPresetKf(id,dur,base){
 dur=Math.max(.3,dur||2);
 var bx=base&&base.x!=null?base.x:.5,by=base&&base.y!=null?base.y:.5;
 var e=clamp(dur*.35,.3,.8);if(dur<1)e=dur*.5;
 function K(t,v,ease){return{t:kfRound(clamp(t,0,dur),3),v:kfRound(v,4),e:ease||'smooth'};}
 if(id==='pop-in')return{scale:[K(0,.3,'back'),K(e,1)],
  opacity:[K(0,0,'out'),K(Math.min(.25,e),1)]};
 if(id==='zoom-in')return{scale:[K(0,.55,'out'),K(e,1)],
  opacity:[K(0,0,'out'),K(Math.min(.3,e),1)]};
 if(id==='slow-zoom')return{scale:[K(0,1,'linear'),K(dur,1.35,'linear')]};
 if(id==='slide-left')return{x:[K(0,bx-.5,'out'),K(e,bx)],
  opacity:[K(0,0,'out'),K(Math.min(.3,e),1)]};
 if(id==='slide-right')return{x:[K(0,bx+.5,'out'),K(e,bx)],
  opacity:[K(0,0,'out'),K(Math.min(.3,e),1)]};
 if(id==='rise-up')return{y:[K(0,by+.35,'out'),K(e,by)],
  opacity:[K(0,0,'out'),K(Math.min(.3,e),1)]};
 if(id==='drop-in')return{y:[K(0,by-.4,'bounce'),K(Math.max(e,.55),by)],
  opacity:[K(0,0,'out'),K(.18,1)]};
 if(id==='spin-in')return{rot:[K(0,-160,'out'),K(e,0)],
  scale:[K(0,.4,'back'),K(e,1)],opacity:[K(0,0,'out'),K(Math.min(.3,e),1)]};
 if(id==='fade-in-out'){
  var fi=Math.min(e,dur/2),fo=Math.max(fi,dur-e);
  return{opacity:[K(0,0,'smooth'),K(fi,1,'smooth'),K(fo,1,'smooth'),K(dur,0)]};}
 if(id==='pulse'||id==='float'){
  var step=id==='pulse'?.45:.8,pts=[],i=0;
  for(var t=0;t<dur-.05;t+=step,i++){
   pts.push(id==='pulse'
    ?K(t,i%2?1.14:1,'smooth')
    :K(t,i%2?by-.035:by,'smooth'));}
  pts.push(id==='pulse'?K(dur,1):K(dur,by));
  return id==='pulse'?{scale:pts}:{y:pts};}
 if(id==='pan')return{x:[K(0,bx-.16,'linear'),K(dur,bx+.16,'linear')]};
 return null;}
function kfApplyPreset(item,id){
 var kf=kfPresetKf(id,item.dur,kfBase(item));
 if(kf)item.kf=kf;
 return kf;}


/* ================= Day 9: background removal + chroma key =================
   Two ways to drop a background, both on-device:
   - Person cutout: MediaPipe selfie segmentation (loaded by app.js only
     after explicit consent); the mask maths below is pure + tested.
   - Chroma key: colour-distance keying with soft edges + spill cleanup,
     no download at all. Works for green/blue screens and plain walls. */
var BG_MODES=[
 {id:'none',name:'Off',icon:'x',note:'Keep the original background'},
 {id:'person',name:'Person cutout',icon:'person',note:'AI finds the person, drops the room'},
 {id:'chroma',name:'Chroma key',icon:'eyedropper',note:'Drop one colour — green screen or plain wall'}];
var BG_REPLACES=[
 {id:'transparent',name:'See-through',note:'Shows whatever is underneath'},
 {id:'blur',name:'Blurred',note:'Same shot, background blurred out'},
 {id:'color',name:'Colour',note:'Flat studio colour'},
 {id:'gradient',name:'Gradient',note:'Designed gradient backdrop'}];
var BG_GRADIENTS=[
 {id:'violet',name:'Violet studio',stops:['#7c5cff','#2b1055']},
 {id:'sunset',name:'Sunset',stops:['#ff9a5c','#c2185b']},
 {id:'ocean',name:'Ocean',stops:['#22d3ee','#1e3a8a']},
 {id:'mint',name:'Mint',stops:['#6ee7b7','#065f46']},
 {id:'gold',name:'Gold hour',stops:['#ffd23f','#b45309']},
 {id:'mono',name:'Mono',stops:['#3f3f46','#09090b']}];
var BG_COLORS=['#7c5cff','#ff4d8d','#22d3ee','#34d399','#ffd23f','#ffffff','#0b0b12'];
var CHROMA_PRESETS=[
 {id:'green',name:'Green screen',key:'#00b140'},
 {id:'blue',name:'Blue screen',key:'#0047bb'},
 {id:'white',name:'White wall',key:'#f2f2f2'},
 {id:'black',name:'Black backdrop',key:'#101014'}];
function bgGradient(id){for(var i=0;i<BG_GRADIENTS.length;i++)if(BG_GRADIENTS[i].id===id)return BG_GRADIENTS[i];return BG_GRADIENTS[0];}
function defaultBg(){return{mode:'none',replace:'transparent',color:'#7c5cff',
 gradient:'violet',key:'#00b140',tol:.18,soft:.12,spill:.7,
 edge:.5,feather:.35,invert:false,blur:18};}
function normalizeBg(bg){
 var d=defaultBg(),o={};bg=bg||{};
 o.mode=BG_MODES.some(function(m){return m.id===bg.mode;})?bg.mode:d.mode;
 o.replace=BG_REPLACES.some(function(r){return r.id===bg.replace;})?bg.replace:d.replace;
 o.color=/^#[0-9a-f]{6}$/i.test(bg.color||'')?bg.color:d.color;
 o.key=/^#[0-9a-f]{6}$/i.test(bg.key||'')?bg.key:d.key;
 o.gradient=bgGradient(bg.gradient).id;
 o.tol=clamp(bg.tol==null?d.tol:bg.tol,.02,.6);
 o.soft=clamp(bg.soft==null?d.soft:bg.soft,.01,.5);
 o.spill=clamp(bg.spill==null?d.spill:bg.spill,0,1);
 o.edge=clamp(bg.edge==null?d.edge:bg.edge,.1,.9);
 o.feather=clamp(bg.feather==null?d.feather:bg.feather,.02,.9);
 o.blur=clamp(bg.blur==null?d.blur:bg.blur,2,60);
 o.invert=!!bg.invert;
 return o;}
function hexToRgb(hex){var m=/^#?([0-9a-f]{6})$/i.exec(hex||'');
 if(!m)return{r:0,g:177,b:64};
 var n=parseInt(m[1],16);return{r:(n>>16)&255,g:(n>>8)&255,b:n&255};}
function rgbToHex(r,g,b){function h(v){return ('0'+clamp(Math.round(v),0,255).toString(16)).slice(-2);}
 return '#'+h(r)+h(g)+h(b);}
/* Chroma distance in Cb/Cr space (brightness ignored, so a shaded green
   screen still keys). Near-grey keys (white/black walls) have no chroma,
   so fall back to plain RGB distance. Returns alpha 0 (keyed out) .. 1. */
function chromaAlpha(r,g,b,key,tol,soft){
 tol=tol==null?.18:tol;soft=Math.max(.005,soft==null?.12:soft);
 var d,kSat=Math.max(key.r,key.g,key.b)-Math.min(key.r,key.g,key.b);
 if(kSat<24){
  d=Math.sqrt((r-key.r)*(r-key.r)+(g-key.g)*(g-key.g)+(b-key.b)*(b-key.b))/441;
 }else{
  function cbcr(R,G,B){var y=.299*R+.587*G+.114*B;
   return[(B-y)*.564,(R-y)*.713];}
  var p=cbcr(r,g,b),k=cbcr(key.r,key.g,key.b);
  d=Math.sqrt((p[0]-k[0])*(p[0]-k[0])+(p[1]-k[1])*(p[1]-k[1]))/255;
 }
 if(d<=tol)return 0;
 if(d>=tol+soft)return 1;
 var x=(d-tol)/soft;return x*x*(3-2*x);}
/* Spill: pull the key colour's dominant channel back toward the other
   two, so green fringes on hair/shoulders go neutral. amount 0..1. */
function despill(r,g,b,key,amount){
 if(!amount)return[r,g,b];
 var ch=[r,g,b],k=[key.r,key.g,key.b];
 var dom=k.indexOf(Math.max(k[0],k[1],k[2]));
 var others=ch.filter(function(_,i){return i!==dom;});
 var cap=Math.max(others[0],others[1]);
 if(ch[dom]>cap)ch[dom]=cap+(ch[dom]-cap)*(1-amount);
 return ch;}
/* Apply chroma key in place to RGBA bytes. Returns fraction keyed out. */
function applyChromaKey(data,bg){
 bg=normalizeBg(bg);var key=hexToRgb(bg.key),keyed=0,n=data.length/4;
 for(var i=0;i<data.length;i+=4){
  var a=chromaAlpha(data[i],data[i+1],data[i+2],key,bg.tol,bg.soft);
  if(a<1){data[i+3]=Math.round(data[i+3]*a);if(a<.5)keyed++;}
  if(a>0&&bg.spill>0){
   var d=despill(data[i],data[i+1],data[i+2],key,bg.spill*(1-a*.5));
   data[i]=d[0];data[i+1]=d[1];data[i+2]=d[2];}}
 return n?keyed/n:0;}
/* Person mask confidence -> alpha, with edge threshold + feather width. */
function maskAlpha(conf,bg){
 bg=normalizeBg(bg);
 var lo=bg.edge-bg.feather/2,hi=bg.edge+bg.feather/2;
 var x=clamp((conf-lo)/Math.max(.01,hi-lo),0,1);
 var a=x*x*(3-2*x);
 return bg.invert?1-a:a;}
/* Apply a float confidence mask (mw x mh) to RGBA bytes (w x h),
   nearest-sampled. Returns fraction kept as person. */
function applyPersonMask(data,w,h,mask,mw,mh,bg){
 if(!mask||!mw||!mh)return 1;
 var kept=0;
 for(var y=0;y<h;y++){
  var my=Math.min(mh-1,Math.floor(y/h*mh));
  for(var x=0;x<w;x++){
   var mx=Math.min(mw-1,Math.floor(x/w*mw));
   var a=maskAlpha(mask[my*mw+mx],bg);
   var i=(y*w+x)*4;
   data[i+3]=Math.round(data[i+3]*a);
   if(a>.5)kept++;}}
 return w*h?kept/(w*h):0;}


/* ================= Day 10: templates =================
   Starter projects that lend taste (CapCut/Canva pattern): pacing,
   transitions, text styles and captions are already placed; every
   clip is a labelled placeholder slot the user swaps their own
   video/photo into. Pure data + builders, unit-tested; app.js owns
   the picker UI, file swapping and IndexedDB for user templates. */
var TEMPLATE_THEMES=[
 {id:'signature',name:'Signature',hueShift:0,accent:'#ff4d8d',swatch:['#7c5cff','#ff4d8d']},
 {id:'ocean',name:'Ocean',hueShift:130,accent:'#22d3ee',swatch:['#0ea5e9','#22d3ee']},
 {id:'sunset',name:'Sunset',hueShift:-70,accent:'#fb923c',swatch:['#f43f5e','#fb923c']},
 {id:'mint',name:'Mint',hueShift:80,accent:'#34d399',swatch:['#059669','#a3e635']}];
function templateTheme(id){for(var i=0;i<TEMPLATE_THEMES.length;i++)
 if(TEMPLATE_THEMES[i].id===id)return TEMPLATE_THEMES[i];return TEMPLATE_THEMES[0];}
var TEMPLATES=[
 {id:'talking-head',category:'creator',level:'Easy',bestFor:'Advice, stories, lessons',keywords:'talking head advice story lesson creator hook captions',name:'Talking Head',icon:'mic',aspect:'9:16',music:false,
  tagline:'Hook, point, proof, call to action — for advice and story videos.',
  slots:[
   {label:'Hook',hint:'Your strongest line, face to camera',dur:3,hue:265,transition:'crossfade'},
   {label:'Main point',hint:'Explain the one big idea',dur:6,hue:285,transition:'crossfade'},
   {label:'Proof / example',hint:'Show it, do not just say it',dur:5,hue:240,transition:'slide'},
   {label:'Call to action',hint:'Follow, comment, or DM me',dur:3,hue:310,transition:'crossfade'}],
  texts:[
   {text:'Stop scrolling — watch this',slot:0,at:.15,dur:2.6,x:.5,y:.14,size:52,style:'bold-caption',accent:true},
   {text:'Your name · what you do',slot:0,at:.4,dur:2.4,x:.5,y:.88,size:34,style:'pill-label'},
   {text:'Here is the part nobody tells you',slot:1,at:.2,dur:3,x:.5,y:.14,size:44,style:'gradient'},
   {text:'Follow for part 2',slot:3,at:.2,dur:2.6,x:.5,y:.82,size:52,style:'shadow-pop',accent:true}],
  captions:[
   {slot:0,text:'Stop scrolling, watch this first'},
   {slot:1,text:'Here is the main point, in one breath'},
   {slot:2,text:'And here is the proof it works'},
   {slot:3,text:'Follow for part two'}]},
 {id:'product-ad',category:'sell',level:'Easy',bestFor:'WhatsApp + TikTok selling',keywords:'product ad sell shop whatsapp tiktok offer price',name:'Product Ad',icon:'tag',aspect:'9:16',music:true,
  tagline:'Hero shot to offer in 12 seconds. Built for selling on WhatsApp and TikTok.',
  slots:[
   {label:'Hero shot',hint:'The product, best angle, good light',dur:2.5,hue:18,preset:'vivid',transition:'zoom'},
   {label:'Close-up detail',hint:'Texture, quality, the small thing that sells it',dur:3,hue:38,preset:'vivid',transition:'slide'},
   {label:'In use',hint:'Hands using it — size and feel become obvious',dur:3.5,hue:150,transition:'crossfade'},
   {label:'Offer / end card',hint:'Product again, or your shop front',dur:3,hue:265,transition:'crossfade'}],
  texts:[
   {text:'Your product name',slot:0,at:.15,dur:2.2,x:.5,y:.15,size:56,style:'gradient',accent:true},
   {text:'The benefit in five words',slot:1,at:.2,dur:2.6,x:.5,y:.85,size:44,style:'bold-caption'},
   {text:'Quality you can feel',slot:2,at:.2,dur:3,x:.5,y:.15,size:46,style:'pill-label'},
   {text:'DM to order — we deliver',slot:3,at:.2,dur:2.7,x:.5,y:.8,size:48,style:'shadow-pop',accent:true}],
  sticker:{shape:'burst',slot:3,at:.3,dur:2.4,x:.84,y:.18,size:104}},
 {id:'lyrics',category:'creator',level:'Medium',bestFor:'Songs + artist clips',keywords:'lyrics music song karaoke artist performance',name:'Lyrics Video',icon:'music',aspect:'9:16',music:true,
  tagline:'Four lines, karaoke timing, beat included. Add your song in Audio.',
  slots:[
   {label:'Line 1 visual',hint:'Performance clip or moody background',dur:4,hue:280,transition:'crossfade'},
   {label:'Line 2 visual',hint:'Cut closer or change angle',dur:4,hue:320,transition:'slide'},
   {label:'Line 3 visual',hint:'The emotional peak — best shot here',dur:4,hue:200,transition:'zoom'},
   {label:'Line 4 visual',hint:'End on the face or the logo',dur:4,hue:160,transition:'crossfade'}],
  texts:[
   {text:'First line of the song',slot:0,at:.2,dur:3.6,x:.5,y:.72,size:54,style:'karaoke'},
   {text:'Second line lands here',slot:1,at:.2,dur:3.6,x:.5,y:.72,size:54,style:'karaoke'},
   {text:'The line everybody sings',slot:2,at:.2,dur:3.6,x:.5,y:.72,size:56,style:'karaoke',accent:true},
   {text:'Artist name — song title',slot:3,at:.2,dur:3.6,x:.5,y:.72,size:48,style:'karaoke'}],
  sticker:{shape:'note',slot:0,at:.3,dur:3,x:.85,y:.16,size:88}},
 {id:'photo-story',category:'story',level:'Easy',bestFor:'Trips, events, memories',keywords:'photo story trip event memory throwback slideshow',name:'Photo Story',icon:'image',aspect:'4:5',music:true,
  tagline:'Five photos with slow zooms and handwritten notes. Trips, events, throwbacks.',
  slots:[
   {label:'Opening photo',hint:'The one that makes people stop',dur:2.4,hue:200,effect:'kenburns',transition:'crossfade'},
   {label:'Photo 2',hint:'A different angle or moment',dur:2.4,hue:160,effect:'drift',transition:'crossfade'},
   {label:'Photo 3',hint:'People, details, close-ups',dur:2.4,hue:40,effect:'kenburns',transition:'crossfade'},
   {label:'Photo 4',hint:'The funny or candid one',dur:2.4,hue:320,effect:'drift',transition:'crossfade'},
   {label:'Closing photo',hint:'End on the memory you keep',dur:2.4,hue:265,effect:'kenburns',transition:'crossfade'}],
  texts:[
   {text:'Our story',slot:0,at:.15,dur:2.1,x:.5,y:.14,size:58,style:'serif-elegant'},
   {text:'that day still lives here',slot:2,at:.2,dur:2.1,x:.5,y:.87,size:48,style:'handwritten',accent:true},
   {text:'until the next one',slot:4,at:.2,dur:2.1,x:.5,y:.87,size:50,style:'handwritten'}]},
 {id:'meme',category:'fun',level:'Easy',bestFor:'Skits + reactions',keywords:'meme skit funny reaction pov comedy',name:'Meme / Skit',icon:'laugh',aspect:'1:1',music:true,
  tagline:'Setup, reaction, punchline. Big text, fast cuts, square for every feed.',
  slots:[
   {label:'Setup',hint:'Normal moment, before it goes wrong',dur:2.5,hue:45,transition:'none'},
   {label:'Reaction',hint:'The face. Hold it a beat too long',dur:2.5,hue:0,effect:'pulse',transition:'flash'},
   {label:'Punchline',hint:'The payoff shot',dur:3,hue:265,transition:'crossfade'}],
  texts:[
   {text:'POV: the plan was simple',slot:0,at:.1,dur:2.3,x:.5,y:.13,size:50,style:'shadow-pop'},
   {text:'…until it was not',slot:1,at:.15,dur:2.2,x:.5,y:.87,size:52,style:'shadow-pop',accent:true},
   {text:'Tag who this reminds you of',slot:2,at:.2,dur:2.7,x:.5,y:.87,size:44,style:'bold-caption'}],
  sticker:{shape:'smiley',slot:1,at:.2,dur:2.1,x:.85,y:.18,size:96}},
 {id:'business-promo',category:'business',level:'Easy',bestFor:'Local business adverts',keywords:'business promo shop local advert customer contact',name:'Business Promo',icon:'briefcase',aspect:'16:9',music:false,
  tagline:'Shop, team, happy customer, contact card — a 13-second advert for your business.',
  slots:[
   {label:'Shop / front',hint:'Outside or inside, widest clean shot',dur:3,hue:210,transition:'crossfade'},
   {label:'Team at work',hint:'Hands doing the actual work',dur:4,hue:160,transition:'slide'},
   {label:'Happy customer',hint:'Result, smile, or finished job',dur:3,hue:35,preset:'vivid',transition:'crossfade'},
   {label:'Logo / end card',hint:'Signboard, logo, or product line-up',dur:3,hue:265,transition:'crossfade'}],
  texts:[
   {text:'Your business name',slot:0,at:.2,dur:2.6,x:.5,y:.85,size:52,style:'news',accent:true},
   {text:'What you do, done well',slot:1,at:.2,dur:3.4,x:.5,y:.14,size:48,style:'bold-caption'},
   {text:'Customers keep coming back',slot:2,at:.2,dur:2.6,x:.5,y:.85,size:44,style:'pill-label'},
   {text:'Your area · Call / WhatsApp your number',slot:3,at:.2,dur:2.7,x:.5,y:.82,size:42,style:'news'}]},
 {id:'how-to',name:'How-To Tutorial',icon:'book',category:'creator',level:'Medium',bestFor:'Teaching one clear skill',keywords:'tutorial how to teach steps lesson guide diy',aspect:'9:16',music:false,
  tagline:'Problem, three steps, result — teach one thing without rambling.',
  slots:[
   {label:'The problem',hint:'Show the pain in the first seconds',dur:3,hue:18,transition:'crossfade'},
   {label:'Step 1',hint:'First action, hands close to camera',dur:4,hue:210,transition:'slide'},
   {label:'Step 2',hint:'The key move people usually miss',dur:4,hue:160,transition:'slide'},
   {label:'Step 3',hint:'Finish it cleanly',dur:3,hue:265,transition:'crossfade'},
   {label:'Result',hint:'Before/after or the finished thing',dur:3,hue:45,preset:'vivid',transition:'zoom'}],
  texts:[
   {text:'How to fix this in 3 steps',slot:0,at:.15,dur:2.6,x:.5,y:.14,size:50,style:'bold-caption',accent:true},
   {text:'Step 1 — start here',slot:1,at:.2,dur:3.2,x:.5,y:.87,size:46,style:'pill-label'},
   {text:'Step 2 — the key move',slot:2,at:.2,dur:3.2,x:.5,y:.87,size:46,style:'pill-label'},
   {text:'Step 3 — finish clean',slot:3,at:.2,dur:2.5,x:.5,y:.87,size:46,style:'pill-label'},
   {text:'Save this for later',slot:4,at:.2,dur:2.6,x:.5,y:.84,size:50,style:'shadow-pop',accent:true}],
  captions:[
   {slot:0,text:'Here is the problem, and the fix'},
   {slot:1,text:'Step one, start like this'},
   {slot:2,text:'Step two is the key move'},
   {slot:3,text:'Step three, finish it clean'},
   {slot:4,text:'Save this and try it today'}]},
 {id:'before-after',name:'Before & After',icon:'swap',category:'sell',level:'Easy',bestFor:'Makeovers, repairs, results',keywords:'before after transformation makeover repair result proof',aspect:'9:16',music:true,
  tagline:'The transformation arc: rough start, work, reveal. Proof sells.',
  slots:[
   {label:'Before',hint:'The honest starting point, same angle as the reveal',dur:3,hue:220,transition:'crossfade'},
   {label:'The work',hint:'Process clip — hands, tools, effort',dur:4,hue:35,transition:'slide'},
   {label:'Detail moment',hint:'Close-up of the change happening',dur:3,hue:160,transition:'crossfade'},
   {label:'After reveal',hint:'Same angle as Before, best light',dur:3.5,hue:320,preset:'vivid',transition:'zoom'}],
  texts:[
   {text:'Before',slot:0,at:.2,dur:2.5,x:.5,y:.15,size:62,style:'outline'},
   {text:'The work nobody sees',slot:1,at:.2,dur:3.4,x:.5,y:.87,size:46,style:'bold-caption'},
   {text:'Watch the detail',slot:2,at:.2,dur:2.5,x:.5,y:.15,size:48,style:'pill-label'},
   {text:'After — want yours done?',slot:3,at:.2,dur:3,x:.5,y:.84,size:50,style:'shadow-pop',accent:true}],
  sticker:{shape:'sparkle',slot:3,at:.25,dur:2.8,x:.85,y:.18,size:96}},
 {id:'unboxing',name:'Unboxing',icon:'package',category:'sell',level:'Easy',bestFor:'New stock + first impressions',keywords:'unboxing package reveal product review first look',aspect:'9:16',music:true,
  tagline:'Sealed box to first use, with the reveal held to the right beat.',
  slots:[
   {label:'Sealed box',hint:'Package in hand, build curiosity',dur:2.5,hue:265,transition:'zoom'},
   {label:'Opening',hint:'Tape, lid, first peek inside',dur:3,hue:18,transition:'slide'},
   {label:'The reveal',hint:'Lift it out toward camera',dur:3,hue:45,preset:'vivid',transition:'flash'},
   {label:'Details',hint:'Close-ups: finish, size, extras in the box',dur:3.5,hue:160,transition:'crossfade'},
   {label:'First use / verdict',hint:'Use it, react honestly',dur:3,hue:210,transition:'crossfade'}],
  texts:[
   {text:'It finally arrived',slot:0,at:.15,dur:2.1,x:.5,y:.15,size:52,style:'shadow-pop',accent:true},
   {text:'Let us open it',slot:1,at:.2,dur:2.5,x:.5,y:.87,size:48,style:'bold-caption'},
   {text:'Look at that',slot:2,at:.2,dur:2.5,x:.5,y:.15,size:54,style:'gradient',accent:true},
   {text:'The details matter',slot:3,at:.2,dur:3,x:.5,y:.87,size:46,style:'pill-label'},
   {text:'Worth it? Full review next',slot:4,at:.2,dur:2.6,x:.5,y:.84,size:46,style:'bold-caption'}]},
 {id:'testimonial',name:'Customer Testimonial',icon:'award',category:'business',level:'Easy',bestFor:'Trust + social proof',keywords:'testimonial review customer trust proof rating business',aspect:'4:5',music:false,
  tagline:'A happy customer does the selling: problem, experience, verdict.',
  slots:[
   {label:'Customer intro',hint:'Face to camera, name + what they bought',dur:3,hue:210,transition:'crossfade'},
   {label:'Their problem',hint:'What life was like before',dur:4,hue:18,transition:'crossfade'},
   {label:'The experience',hint:'Working with you, delivery, result',dur:4,hue:160,transition:'slide'},
   {label:'Verdict + rating',hint:'Would they recommend you? Say it plainly',dur:3,hue:45,preset:'vivid',transition:'crossfade'}],
  texts:[
   {text:'Real customer, real result',slot:0,at:.15,dur:2.6,x:.5,y:.13,size:48,style:'pill-label',accent:true},
   {text:'“I had tried everything”',slot:1,at:.2,dur:3.4,x:.5,y:.86,size:46,style:'serif-elegant'},
   {text:'“Then this changed it”',slot:2,at:.2,dur:3.4,x:.5,y:.86,size:46,style:'serif-elegant'},
   {text:'Your business name',slot:3,at:.2,dur:2.6,x:.5,y:.84,size:50,style:'news',accent:true}],
  captions:[
   {slot:0,text:'My name is on the screen, here is my story'},
   {slot:1,text:'Before, this was my biggest problem'},
   {slot:2,text:'The experience was smooth from start to finish'},
   {slot:3,text:'I recommend them, five stars'}],
  sticker:{shape:'star',slot:3,at:.25,dur:2.5,x:.85,y:.18,size:92}},
 {id:'event-recap',name:'Event Recap',icon:'calendar',category:'story',level:'Medium',bestFor:'Parties, launches, match days',keywords:'event recap party launch concert wedding match highlight',aspect:'9:16',music:true,
  tagline:'Best moments in rising order, ending on the shot everyone shares.',
  slots:[
   {label:'Arrival / venue',hint:'Establishing shot, sign or crowd arriving',dur:2.5,hue:265,transition:'crossfade'},
   {label:'First highlight',hint:'Energy up — performance, goal, entrance',dur:2.5,hue:18,transition:'flash'},
   {label:'People moment',hint:'Faces, laughter, the human bit',dur:2.5,hue:45,transition:'crossfade'},
   {label:'Peak moment',hint:'The biggest cheer or reveal',dur:3,hue:320,preset:'vivid',transition:'zoom'},
   {label:'Closing shot',hint:'Group photo, sunset, thank-you moment',dur:3,hue:160,effect:'kenburns',transition:'crossfade'}],
  texts:[
   {text:'Last night was different',slot:0,at:.15,dur:2.1,x:.5,y:.15,size:52,style:'gradient',accent:true},
   {text:'The energy was real',slot:1,at:.2,dur:2.1,x:.5,y:.87,size:48,style:'shadow-pop'},
   {text:'These faces say it all',slot:2,at:.2,dur:2.1,x:.5,y:.15,size:46,style:'handwritten'},
   {text:'That moment',slot:3,at:.2,dur:2.5,x:.5,y:.87,size:56,style:'bold-caption',accent:true},
   {text:'Until the next one',slot:4,at:.2,dur:2.6,x:.5,y:.85,size:50,style:'serif-elegant'}]},
 {id:'announcement',name:'Announcement',icon:'megaphone',category:'creator',level:'Easy',bestFor:'Launches, dates, big news',keywords:'announcement launch date news countdown coming soon drop',aspect:'1:1',music:true,
  tagline:'Tease, build, reveal the date. Square so it lands in every feed.',
  slots:[
   {label:'The tease',hint:'Something is coming — do not show it yet',dur:2.5,hue:265,effect:'pulse',transition:'flash'},
   {label:'The build',hint:'Hints, behind-the-scenes, countdown energy',dur:3,hue:18,transition:'slide'},
   {label:'The reveal',hint:'The thing itself, biggest shot you have',dur:3.5,hue:45,preset:'vivid',transition:'zoom'},
   {label:'Date + action',hint:'When, where, what to do next',dur:3,hue:160,transition:'crossfade'}],
  texts:[
   {text:'Something is coming',slot:0,at:.15,dur:2.1,x:.5,y:.16,size:54,style:'outline'},
   {text:'We have been working quietly',slot:1,at:.2,dur:2.6,x:.5,y:.86,size:46,style:'bold-caption'},
   {text:'It is here',slot:2,at:.2,dur:3,x:.5,y:.16,size:64,style:'gradient',accent:true},
   {text:'Save the date — link in bio',slot:3,at:.2,dur:2.6,x:.5,y:.84,size:48,style:'shadow-pop',accent:true}],
  sticker:{shape:'burst',slot:2,at:.25,dur:2.8,x:.85,y:.2,size:104}}];


var TEMPLATE_CATEGORIES=[
 {id:'all',name:'All',icon:'grid'},
 {id:'creator',name:'Creator',icon:'video'},
 {id:'sell',name:'Sell',icon:'tag'},
 {id:'story',name:'Story',icon:'image'},
 {id:'business',name:'Business',icon:'briefcase'},
 {id:'fun',name:'Fun',icon:'laugh'},
 {id:'favourites',name:'Favourites',icon:'bookmark'}];
function templateCategory(id){for(var i=0;i<TEMPLATE_CATEGORIES.length;i++)
 if(TEMPLATE_CATEGORIES[i].id===id)return TEMPLATE_CATEGORIES[i];return TEMPLATE_CATEGORIES[0];}
function filterTemplates(category,query,favourites,sort){
 var q=String(query||'').trim().toLowerCase();
 var favs={};(favourites||[]).forEach(function(id){favs[id]=true;});
 var out=TEMPLATES.filter(function(t){
  if(category==='favourites'&&!favs[t.id])return false;
  if(category&&category!=='all'&&category!=='favourites'&&t.category!==category)return false;
  if(!q)return true;
  var hay=(t.name+' '+t.tagline+' '+(t.keywords||'')+' '+(t.bestFor||'')+' '+
   templateCategory(t.category).name+' '+t.aspect+' '+
   t.slots.map(function(s){return s.label+' '+s.hint;}).join(' ')).toLowerCase();
  return q.split(/\s+/).every(function(w){return hay.indexOf(w)>=0;});});
 if(sort==='shortest')out=out.slice().sort(function(a,b){return templateDuration(a)-templateDuration(b);});
 else if(sort==='slots')out=out.slice().sort(function(a,b){return b.slots.length-a.slots.length;});
 else if(sort==='name')out=out.slice().sort(function(a,b){return a.name.localeCompare(b.name);});
 return out;}
/* Storyboard model for the preview sheet: proportional scenes with
   themed hues + the words that appear in each scene. */
function templatePreviewModel(t,themeId){
 if(!t)return null;var theme=templateTheme(themeId),starts=slotStarts(t.slots);
 var total=templateDuration(t);
 return{id:t.id,name:t.name,aspect:t.aspect,duration:total,
  category:templateCategory(t.category).name,level:t.level||'Easy',
  bestFor:t.bestFor||'',music:!!t.music,
  scenes:t.slots.map(function(s,i){return{index:i,label:s.label,hint:s.hint,
   start:starts[i],dur:s.dur,pct:total?s.dur/total*100:0,
   hue:((s.hue+theme.hueShift)%360+360)%360,
   transition:s.transition||'crossfade',effect:s.effect||'none',
   words:(t.texts||[]).filter(function(tx){return tx.slot===i;})
    .map(function(tx){return tx.text;})};}),
  captions:(t.captions||[]).map(function(c){return c.text;})};}
/* Day 18 brand kit: saved once on-device, applied to every new
   template — name/handle fill the placeholders, colours take over
   accents + label pills, optional corner bug rides the whole edit.
   It never touches media or existing projects. */
var BRAND_STYLES=['pill-label','minimal','news','gradient','bold-caption'];
var BRAND_POSITIONS=['top-left','top-right','bottom-left','bottom-right'];
function brandColor(v,fallback){return /^#[0-9a-f]{6}$/i.test(String(v||''))?String(v).toLowerCase():fallback;}
function normalizeBrandKit(raw){
 raw=(raw&&typeof raw==='object')?raw:{};
 function txt(v,n){return String(v==null?'':v).trim().slice(0,n);}
 return{enabled:!!raw.enabled,name:txt(raw.name,48),handle:txt(raw.handle,32),
  tagline:txt(raw.tagline,64),cta:txt(raw.cta,64),
  primary:brandColor(raw.primary,'#7c5cff'),
  secondary:brandColor(raw.secondary,'#ff4d8d'),
  style:BRAND_STYLES.indexOf(raw.style)>=0?raw.style:'pill-label',
  position:BRAND_POSITIONS.indexOf(raw.position)>=0?raw.position:'top-right',
  watermark:raw.watermark!==false};}
function brandInitials(name){var parts=String(name||'').trim().split(/\s+/).filter(Boolean);
 if(!parts.length)return'';
 return parts.slice(0,2).map(function(w){return w[0].toUpperCase();}).join('');}
function applyBrandKit(project,rawBrand,uidFn){
 var brand=normalizeBrandKit(rawBrand);uidFn=uidFn||uid;
 if(!project||!brand.enabled)return project;
 project.texts=(project.texts||[]).filter(function(tx){return !tx.brand;});
 project.texts.forEach(function(tx){
  if(tx.kind==='sticker'){tx.color=brand.primary;return;}
  var text=String(tx.text||'');
  if(/your name/i.test(text))
   text=brand.name?(brand.name+(brand.tagline?' · '+brand.tagline:'')):text;
  else if(/your (business|product) name/i.test(text)&&brand.name)text=brand.name;
  else if(/artist name/i.test(text)&&brand.name)
   text=text.replace(/artist name/i,brand.name);
  if(/call \/ whatsapp your number/i.test(text)&&brand.handle)
   text=text.replace(/call \/ whatsapp your number/i,brand.handle);
  if(brand.cta&&/(dm to order|follow for part|save the date|want yours done)/i.test(text))
   text=brand.cta;
  tx.text=text;
  if(tx.colorCustom){tx.color=brand.primary;}
  if(tx.bg||tx.style==='pill-label'||tx.style==='news')tx.bgColor=brand.primary;});
 var total=totalDur(project.clips||[]);
 var label=brand.handle||brand.name;
 if(brand.watermark&&label&&total>0){
  var pos={'top-left':[.16,.07],'top-right':[.84,.07],
   'bottom-left':[.16,.93],'bottom-right':[.84,.93]}[brand.position];
  var bug={id:uidFn(),text:label,start:0,dur:total,x:pos[0],y:pos[1],
   size:30,color:'#ffffff',bg:true,bgColor:brand.primary,anim:'fade',
   kind:'text',brand:true};
  bug=applyTextStyle(bug,brand.style);bug.bg=true;bug.bgColor=brand.primary;
  bug.color='#ffffff';bug.colorCustom=true;bug.brand=true;
  project.texts.push(bug);}
 project.brand=brand;return project;}
function templateById(id){for(var i=0;i<TEMPLATES.length;i++)
 if(TEMPLATES[i].id===id)return TEMPLATES[i];return null;}
function templateDuration(t){return t.slots.reduce(function(a,s){return a+s.dur;},0);}
function slotStarts(slots){var out=[],acc=0;
 slots.forEach(function(s){out.push(acc);acc+=s.dur;});return out;}
/* Build a fresh project-shaped object from a template. Every clip is a
   sample placeholder carrying slot:{label,hint,filled:false}; swapping
   media in keeps the slot so progress + re-swap keep working. */
function buildTemplate(id,opts){
 opts=opts||{};var t=templateById(id)||TEMPLATES[0];
 var theme=templateTheme(opts.theme),uidFn=opts.uidFn||uid;
 var starts=slotStarts(t.slots);
 var clips=t.slots.map(function(s){
  return{id:uidFn(),type:'sample',name:s.label,
   hue:((s.hue+theme.hueShift)%360+360)%360,
   duration:s.dur,trimStart:0,trimEnd:s.dur,speed:1,
   preset:s.preset||'none',adj:{},volume:1,
   transition:s.transition||'crossfade',effect:s.effect||'none',
   zoom:1,opacity:1,slot:{label:s.label,hint:s.hint,filled:false}};});
 var texts=(t.texts||[]).map(function(tx){
  var base={id:uidFn(),text:tx.text,start:starts[tx.slot]+(tx.at||0),
   dur:tx.dur,x:tx.x,y:tx.y,size:tx.size,color:'#ffffff',bg:false,
   anim:'pop',kind:'text'};
  var styled=applyTextStyle(base,tx.style);
  if(tx.accent){styled.color=theme.accent;styled.colorCustom=true;}
  return styled;});
 if(t.sticker)texts.push({id:uidFn(),text:'',shape:t.sticker.shape,
  start:starts[t.sticker.slot]+(t.sticker.at||0),dur:t.sticker.dur,
  x:t.sticker.x,y:t.sticker.y,size:t.sticker.size,color:theme.accent,
  bg:false,anim:'pop',kind:'sticker'});
 var captions=null;
 if(t.captions&&t.captions.length){
  captions={cues:t.captions.map(function(c){
    var st=starts[c.slot]+.15,en=starts[c.slot]+t.slots[c.slot].dur-.15;
    return{id:uidFn(),start:st,end:en,text:c.text,
     words:spreadWords(c.text,st,en)};}),
   style:'bold-caption',position:'bottom',size:44,karaoke:true,
   background:true,show:true,maxWords:6,wordTimed:false,
   source:'Template captions — edit or regenerate'};}
 var built={name:t.name+' — my edit',aspect:t.aspect,clips:clips,texts:texts,
  overlays:[],audios:[],captions:captions,templateId:t.id,theme:theme.id,
  music:!!t.music};
 return applyBrandKit(built,opts.brand,uidFn);}
/* Placeholder slots in a project, with timeline starts + progress. */
function templateSlots(project){
 var out=[],acc=0;
 ((project&&project.clips)||[]).forEach(function(c){
  if(c.slot)out.push({id:c.id,label:c.slot.label,hint:c.slot.hint||'',
   filled:!!c.slot.filled,start:acc,dur:clipDur(c),name:c.name});
  acc+=clipDur(c);});
 return out;}
function templateProgress(project){
 var slots=templateSlots(project);
 var filled=slots.filter(function(s){return s.filled;}).length;
 return{total:slots.length,filled:filled,remaining:slots.length-filled,
  pct:slots.length?Math.round(filled/slots.length*100):100};}
/* Swap real media into a placeholder slot. The slot's pacing survives:
   longer video is trimmed to the slot (edge-drag can extend it back),
   shorter media shortens the clip, photos hold for the slot length.
   Filter/transition/effect/zoom/volume chosen by the template stay. */
function replaceSlotClip(clip,media){
 var slotDur=clipDur(clip);
 var n=Object.assign({},clip,{id:media.id,type:media.type,
  name:media.name||clip.name,
  slot:Object.assign({},clip.slot||{label:clip.name,hint:''},{filled:true})});
 delete n.hue;
 if(media.type==='image'){n.duration=slotDur;n.trimStart=0;n.trimEnd=slotDur;
  if(n.freeze){n.freezeDur=slotDur;n.freezeAt=0;}}
 else{var d=media.duration>0?media.duration:slotDur;
  /* Source length that keeps the slot pacing under the clip's
     speed/ramp/reverse/boomerang setup; shorter media shortens. */
  n.duration=d;n.trimStart=0;
  n.trimEnd=Math.min(d,Math.max(0.2,sourceLenForDur(clip,slotDur)));
  if(n.freeze){n.freezeDur=slotDur;
   n.freezeAt=clamp(clip.freezeAt||0,0,Math.max(0,d-0.05));}}
 return n;}
/* Turn the current project into a reusable template: media becomes
   labelled placeholders (pacing/text/captions kept), audio is dropped
   (music belongs to the original edit, not the recipe). */
var SLOT_HUES=[265,18,160,210,320,45,120,285];
function projectToTemplate(project,name,uidFn){
 uidFn=uidFn||uid;
 var clone=JSON.parse(JSON.stringify(project||{}));
 var clips=(clone.clips||[]).map(function(c,i){
  var d=clipDur(c);
  return{id:uidFn(),type:'sample',name:c.slot?c.slot.label:('Clip '+(i+1)),
   hue:c.hue==null?SLOT_HUES[i%SLOT_HUES.length]:c.hue,
   duration:d,trimStart:0,trimEnd:d,speed:1,preset:c.preset||'none',
   adj:c.adj||{},volume:1,transition:c.transition||'crossfade',
   effect:c.effect||'none',zoom:c.zoom||1,opacity:c.opacity==null?1:c.opacity,
   slot:{label:c.slot?c.slot.label:('Clip '+(i+1)),
    hint:c.slot?(c.slot.hint||''):'Swap in your video or photo',
    filled:false}};});
 var overlays=(clone.overlays||[]).map(function(o,i){
  var n=Object.assign({},o,{id:uidFn(),type:'sample',
   hue:o.hue==null?190:o.hue,duration:o.dur,trimStart:0,volume:0});
  return n;});
 return{id:uidFn(),name:(name||'My template').slice(0,60),
  aspect:clone.aspect||'9:16',clips:clips,
  texts:(clone.texts||[]).filter(function(t){return !t.brand;}),
  overlays:overlays,captions:clone.captions||null,created:Date.now()};}
/* Fresh editable copy of a saved user template (new ids everywhere so
   edits never touch the saved recipe). */
function instantiateTemplate(rec,uidFn){
 uidFn=uidFn||uid;
 var clone=JSON.parse(JSON.stringify(rec||{}));
 (clone.clips||[]).forEach(function(c){c.id=uidFn();
  if(c.slot)c.slot.filled=false;});
 (clone.overlays||[]).forEach(function(o){o.id=uidFn();});
 (clone.texts||[]).forEach(function(t){t.id=uidFn();});
 if(clone.captions&&clone.captions.cues)
  clone.captions.cues.forEach(function(c){c.id=uidFn();});
 return{name:(clone.name||'My template')+' — my edit',
  aspect:clone.aspect||'9:16',clips:clone.clips||[],
  texts:clone.texts||[],overlays:clone.overlays||[],audios:[],
  captions:clone.captions||null,templateId:'mine:'+(rec&&rec.id),
  theme:'signature',music:false};}


/* ================= DAY 11: AUDIO POLISH =================
   Auto-duck (music dips under voice), loudness normalise, noise gate,
   voice EQ presets, generated sound effects. Pure maths here; the app
   wires it into preview volume + both export engines. Honest ceiling:
   EQ is a biquad chain, so it is heard in fast export; preview and
   realtime export play the original tone (element volume cannot EQ). */
var DUCK_PRESETS=[
 {id:'light',name:'Light',level:.62,desc:'Music steps back a little'},
 {id:'balanced',name:'Balanced',level:.36,desc:'Voice clearly on top'},
 {id:'strong',name:'Strong',level:.17,desc:'Music becomes a bed'}];
function duckPreset(id){for(var i=0;i<DUCK_PRESETS.length;i++)if(DUCK_PRESETS[i].id===id)return DUCK_PRESETS[i];return DUCK_PRESETS[1];}
function defaultAudioFx(){return{duck:{on:false,preset:'balanced',attack:.18,release:.45,segments:[],source:''}};}
function normalizeAudioFx(fx){
 var d=defaultAudioFx();if(!fx||typeof fx!=='object')return d;
 var dk=(fx.duck&&typeof fx.duck==='object')?fx.duck:{};
 d.duck.on=!!dk.on;d.duck.preset=duckPreset(dk.preset).id;
 d.duck.attack=clamp(dk.attack==null?.18:+dk.attack,.02,1);
 d.duck.release=clamp(dk.release==null?.45:+dk.release,.05,2);
 d.duck.source=typeof dk.source==='string'?dk.source:'';
 d.duck.segments=mergeSegments((Array.isArray(dk.segments)?dk.segments:[])
  .filter(function(g){return g&&isFinite(g.start)&&isFinite(g.end)&&g.end>g.start;})
  .map(function(g){return{start:Math.max(0,+g.start),end:+g.end};}),.25);
 return d;}
function mergeSegments(segs,gap){
 gap=gap==null?.25:gap;
 var sorted=(segs||[]).filter(function(g){return g&&g.end>g.start;})
  .map(function(g){return{start:g.start,end:g.end};})
  .sort(function(a,b){return a.start-b.start;});
 var out=[];
 sorted.forEach(function(g){var last=out[out.length-1];
  if(last&&g.start<=last.end+gap)last.end=Math.max(last.end,g.end);
  else out.push(g);});
 return out;}
function voiceSegmentsFromCues(cues,pad){
 pad=pad==null?.08:pad;
 return mergeSegments((cues||[]).map(function(c){
  return{start:Math.max(0,c.start-pad),end:c.end+pad};}),.35);}
/* Speech ranges from mono samples: 50ms RMS windows above a threshold,
   short gaps bridged, blips dropped. Times are source times. */
function voiceSegmentsFromSamples(samples,sampleRate,opts){
 opts=opts||{};var thr=opts.thresholdDb==null?-38:opts.thresholdDb;
 var win=Math.max(1,Math.round(sampleRate*.05)),segs=[],cur=null;
 for(var i=0;i<samples.length;i+=win){
  var sum=0,n=Math.min(win,samples.length-i);
  for(var j=0;j<n;j++)sum+=samples[i+j]*samples[i+j];
  var db=rmsDb(Math.sqrt(sum/Math.max(1,n))),t=i/sampleRate;
  if(db>thr){if(!cur)cur={start:t,end:t+.05};else cur.end=t+.05;}
  else if(cur){segs.push(cur);cur=null;}}
 if(cur)segs.push(cur);
 return mergeSegments(segs,.35).filter(function(g){return g.end-g.start>=.18;});}
function smooth01(x){x=clamp(x,0,1);return x*x*(3-2*x);}
/* Music gain at timeline time t: 1 outside voice, preset level inside,
   smooth attack before the voice starts and release after it ends. */
function duckGainAt(segments,t,opts){
 opts=opts||{};var level=opts.level==null?.36:opts.level;
 var attack=opts.attack==null?.18:opts.attack,release=opts.release==null?.45:opts.release;
 var g=1;
 (segments||[]).forEach(function(seg){
  var local=1;
  if(t>=seg.start-attack&&t<seg.start)
   local=1-(1-level)*smooth01((t-(seg.start-attack))/Math.max(attack,.001));
  else if(t>=seg.start&&t<=seg.end)local=level;
  else if(t>seg.end&&t<=seg.end+release)
   local=level+(1-level)*smooth01((t-seg.end)/Math.max(release,.001));
  if(local<g)g=local;});
 return clamp(g,0,1);}
/* Loudness stats with gated RMS: silent windows do not drag the level
   down, so a quiet voice with long pauses still normalises sensibly.
   This is an RMS approximation, not broadcast LUFS — labelled as such. */
function audioStats(samples,sampleRate){
 var peak=0;for(var i=0;i<samples.length;i++){var a=Math.abs(samples[i]);if(a>peak)peak=a;}
 var win=Math.max(1,Math.round((sampleRate||16000)*.05)),levels=[];
 for(var k=0;k<samples.length;k+=win){
  var sum=0,n=Math.min(win,samples.length-k);
  for(var j=0;j<n;j++)sum+=samples[k+j]*samples[k+j];
  levels.push(rmsDb(Math.sqrt(sum/Math.max(1,n))));}
 var peakDb=rmsDb(peak),gate=Math.max(-55,peakDb-38);
 var active=levels.filter(function(db){return db>gate;});
 var use=active.length?active:levels;
 var meanSq=use.reduce(function(acc,db){var r=Math.pow(10,db/20);return acc+r*r;},0)/Math.max(1,use.length);
 return{peak:peak,peakDb:peakDb,rmsDb:rmsDb(Math.sqrt(meanSq)),
  activeWindows:active.length,windows:levels.length};}
/* Gain to reach target RMS, capped so peaks stay under -0.2 dBFS and
   the boost never exceeds +12 dB (noise would come up with it). */
function normalizeGain(stats,targetDb){
 if(!stats||!isFinite(stats.rmsDb)||stats.peak<=0)return 1;
 var want=Math.pow(10,((targetDb==null?-16:targetDb)-stats.rmsDb)/20);
 var peakCap=.98/Math.max(stats.peak,.0001);
 return clamp(Math.min(want,peakCap),.2,4);}
var LOUDNESS_TARGETS=[
 {id:'social',name:'Social',db:-14,desc:'Loud like TikTok / Reels'},
 {id:'balanced',name:'Balanced',db:-16,desc:'Safe everywhere'},
 {id:'gentle',name:'Gentle',db:-19,desc:'Keeps dynamics'}];
function loudnessTarget(id){for(var i=0;i<LOUDNESS_TARGETS.length;i++)if(LOUDNESS_TARGETS[i].id===id)return LOUDNESS_TARGETS[i];return LOUDNESS_TARGETS[1];}
var EQ_PRESETS=[
 {id:'none',name:'Original',desc:'No tone change',filters:[]},
 {id:'voice-clear',name:'Voice clear',desc:'Cuts rumble, lifts presence',
  filters:[{type:'highpass',freq:85,q:.7},{type:'peaking',freq:320,gain:-3,q:1},
   {type:'peaking',freq:3200,gain:4,q:.9},{type:'highshelf',freq:8000,gain:2}]},
 {id:'warm',name:'Warm',desc:'Fuller, softer top',
  filters:[{type:'highpass',freq:60,q:.7},{type:'lowshelf',freq:220,gain:4},
   {type:'peaking',freq:3500,gain:-2,q:1}]},
 {id:'bright',name:'Bright',desc:'Crisp and forward',
  filters:[{type:'highpass',freq:90,q:.7},{type:'peaking',freq:2500,gain:3,q:.8},
   {type:'highshelf',freq:9000,gain:4}]},
 {id:'phone-fix',name:'Phone fix',desc:'Tames thin phone audio',
  filters:[{type:'highpass',freq:140,q:.7},{type:'peaking',freq:500,gain:3,q:1},
   {type:'peaking',freq:1800,gain:2,q:.9},{type:'lowpass',freq:9500,q:.7}]},
 {id:'deep',name:'Deep',desc:'Bigger low end',
  filters:[{type:'highpass',freq:45,q:.7},{type:'lowshelf',freq:130,gain:6},
   {type:'peaking',freq:400,gain:-2,q:1}]},
 {id:'clean-room',name:'Clean room',desc:'Less room boom and hiss',
  filters:[{type:'highpass',freq:110,q:.7},{type:'peaking',freq:260,gain:-4,q:1.1},
   {type:'peaking',freq:3000,gain:2.5,q:.9},{type:'highshelf',freq:10000,gain:-3}]}];
function eqPreset(id){for(var i=0;i<EQ_PRESETS.length;i++)if(EQ_PRESETS[i].id===id)return EQ_PRESETS[i];return EQ_PRESETS[0];}
/* Noise-gate envelope: RMS dB per 50ms window, stored on the item so
   preview volume and export gain use the exact same curve. */
function gateEnvelope(samples,sampleRate){
 var win=Math.max(1,Math.round(sampleRate*.05)),levels=[];
 for(var i=0;i<samples.length;i+=win){
  var sum=0,n=Math.min(win,samples.length-i);
  for(var j=0;j<n;j++)sum+=samples[i+j]*samples[i+j];
  levels.push(Math.round(rmsDb(Math.sqrt(sum/Math.max(1,n)))*10)/10);}
 return{window:.05,levels:levels};}
function gateGainAt(env,t,thresholdDb,floor){
 if(!env||!env.levels||!env.levels.length)return 1;
 var thr=thresholdDb==null?-42:thresholdDb,fl=floor==null?.06:floor;
 var pos=clamp(t/env.window,0,env.levels.length-1);
 var i=Math.floor(pos),frac=pos-i;
 var db=env.levels[i]+((env.levels[Math.min(i+1,env.levels.length-1)]-env.levels[i])*frac);
 /* 8 dB soft knee so the gate breathes instead of chattering */
 return fl+(1-fl)*smooth01((db-(thr-4))/8);}
function defaultItemFx(){return{eq:'none',gateOn:false,gateDb:-42,gateEnv:null,
 normGain:1,normLabel:'',loudness:'balanced'};}
function normalizeItemFx(item){
 var d=defaultItemFx(),fx=(item&&item.fx&&typeof item.fx==='object')?item.fx:{};
 d.eq=eqPreset(fx.eq).id;d.gateOn=!!fx.gateOn;
 d.gateDb=clamp(fx.gateDb==null?-42:+fx.gateDb,-60,-20);
 d.gateEnv=(fx.gateEnv&&Array.isArray(fx.gateEnv.levels))?fx.gateEnv:null;
 d.normGain=clamp(fx.normGain==null?1:+fx.normGain,.2,4);
 d.normLabel=typeof fx.normLabel==='string'?fx.normLabel:'';
 d.loudness=loudnessTarget(fx.loudness).id;
 return d;}
function itemFxActive(item){var fx=normalizeItemFx(item);
 return fx.eq!=='none'||fx.gateOn||Math.abs(fx.normGain-1)>.01;}
/* Generated sound effects: synthesised on-device, no downloads, no
   copyright. dur is the rendered length in seconds. */
var SFX=[
 {id:'whoosh',name:'Whoosh',icon:'wind',dur:.7,desc:'Transition sweep'},
 {id:'swipe',name:'Swipe',icon:'swipe',dur:.35,desc:'Quick page turn'},
 {id:'pop',name:'Pop',icon:'pop',dur:.25,desc:'Text or sticker pop'},
 {id:'click',name:'Click',icon:'cursor',dur:.15,desc:'Tap / button'},
 {id:'ding',name:'Ding',icon:'bell',dur:.9,desc:'Notification bell'},
 {id:'chime',name:'Success',icon:'checkCircle',dur:1.1,desc:'Two-note win'},
 {id:'riser',name:'Riser',icon:'riser',dur:1.4,desc:'Builds tension'},
 {id:'boom',name:'Boom',icon:'boom',dur:1.2,desc:'Deep impact'},
 {id:'shutter',name:'Shutter',icon:'camera',dur:.3,desc:'Photo snap'},
 {id:'sparkle',name:'Sparkle',icon:'sparkles',dur:.9,desc:'Magic shimmer'},
 {id:'buzz',name:'Error',icon:'alert',dur:.5,desc:'Wrong answer'},
 {id:'drum',name:'Drum hit',icon:'audioLines',dur:.6,desc:'Punchy kick'}];
function sfxById(id){for(var i=0;i<SFX.length;i++)if(SFX[i].id===id)return SFX[i];return null;}


/* ================= COLOUR GRADE (Day 12) =================
   Per-clip grade: 8 built-in looks + imported .cube LUTs, manual
   exposure/contrast/saturation/vibrance/temperature/tint/shadows/
   highlights/fade, 8-range HSL, auto-enhance (histogram stretch +
   gray-world cast fix) and match-colour (Reinhard mean/std transfer).
   Everything bakes into ONE 33^3 LUT, so preview and both export
   engines apply the identical transform (WebGL in the app, CPU
   fallback here). Pure maths only; storage/rendering live in app.js. */
var HSL_RANGES=[
 {id:'red',name:'Reds',center:0,color:'#f43f5e'},
 {id:'orange',name:'Oranges',center:30,color:'#fb923c'},
 {id:'yellow',name:'Yellows',center:58,color:'#facc15'},
 {id:'green',name:'Greens',center:128,color:'#4ade80'},
 {id:'cyan',name:'Cyans',center:186,color:'#22d3ee'},
 {id:'blue',name:'Blues',center:224,color:'#60a5fa'},
 {id:'purple',name:'Purples',center:272,color:'#a78bfa'},
 {id:'magenta',name:'Magentas',center:318,color:'#f472b6'}];
/* Look params: contrast (slope-1), lift (black point), gamma,
   sat (multiplier-1), temp/tint (-1..1), mono (0..1), split-tone
   shadow/highlight RGB offsets + strength. */
var LOOKS=[
 {id:'blockbuster',name:'Blockbuster',desc:'Teal shadows, orange skin, cinema contrast',
  swatch:['#0f766e','#f59e0b'],contrast:.22,lift:.012,gamma:1,sat:.16,temp:.06,tint:0,mono:0,
  shadow:[-.045,.028,.052],high:[.055,.018,-.045],split:1},
 {id:'golden',name:'Golden Hour',desc:'Warm sunset glow, soft highlights',
  swatch:['#f59e0b','#f43f5e'],contrast:.06,lift:.03,gamma:.96,sat:.14,temp:.42,tint:.05,mono:0,
  shadow:[.035,.008,-.04],high:[.06,.025,-.05],split:.9},
 {id:'tropical',name:'Tropical Punch',desc:'Loud greens and blues, holiday energy',
  swatch:['#22c55e','#06b6d4'],contrast:.14,lift:0,gamma:1,sat:.42,temp:.05,tint:-.04,mono:0,
  shadow:[-.02,.03,.02],high:[.01,.02,.03],split:.6},
 {id:'faded-film',name:'Faded Film',desc:'Lifted blacks, muted colour, old photo',
  swatch:['#d6c7a8','#8a7a5f'],contrast:-.14,lift:.11,gamma:1.02,sat:-.34,temp:.2,tint:.03,mono:0,
  shadow:[.04,.025,-.015],high:[.03,.02,-.01],split:.7},
 {id:'silver-mono',name:'Silver Mono',desc:'Black and white with silver contrast',
  swatch:['#e5e7eb','#374151'],contrast:.3,lift:.015,gamma:.98,sat:0,temp:0,tint:0,mono:1,
  shadow:[-.01,0,.018],high:[.012,.008,0],split:.55},
 {id:'pastel',name:'Pastel Dream',desc:'Soft, bright, pink and cyan air',
  swatch:['#f9a8d4','#67e8f9'],contrast:-.2,lift:.07,gamma:.94,sat:-.12,temp:.04,tint:.1,mono:0,
  shadow:[.03,-.005,.045],high:[.045,.005,.03],split:.85},
 {id:'night-city',name:'Night City',desc:'Cool shadows, neon saturation',
  swatch:['#1e3a8a','#d946ef'],contrast:.26,lift:-.01,gamma:1.04,sat:.3,temp:-.3,tint:.14,mono:0,
  shadow:[-.03,-.005,.065],high:[.035,-.01,.05],split:1},
 {id:'desert',name:'Desert Matte',desc:'Dry warm matte, dusty highlights',
  swatch:['#e7c08a','#9a6a3f'],contrast:-.05,lift:.055,gamma:1,sat:-.08,temp:.34,tint:-.02,mono:0,
  shadow:[.045,.02,-.03],high:[.05,.03,-.035],split:.8}];
function lookById(id){for(var i=0;i<LOOKS.length;i++)if(LOOKS[i].id===id)return LOOKS[i];return null;}
function defaultGrade(){
 var hsl={};HSL_RANGES.forEach(function(r){hsl[r.id]={h:0,s:0,l:0};});
 return{look:'none',lutId:null,lutName:'',amount:1,exposure:0,contrast:0,
  saturation:0,vibrance:0,temp:0,tint:0,shadows:0,highlights:0,fade:0,
  hsl:hsl,match:null,auto:null};}
function gradeNum(v,lo,hi){v=+v;return isFinite(v)?clamp(v,lo,hi):0;}
function normalizeGrade(item){
 var gradeKeys=['look','hsl','match','exposure','contrast','saturation',
  'vibrance','temp','tint','shadows','highlights','fade','amount'];
 var g=(item&&item.grade&&typeof item.grade==='object')?item.grade:
  (item&&typeof item==='object'&&gradeKeys.some(function(k){return k in item;})
   ?item:{});
 var d=defaultGrade();
 d.look=(g.look==='custom'&&g.lutId)?'custom':(lookById(g.look)?g.look:'none');
 d.lutId=g.lutId?String(g.lutId):null;
 d.lutName=typeof g.lutName==='string'?g.lutName.slice(0,80):'';
 if(d.look!=='custom'){d.lutId=null;d.lutName='';}
 d.amount=gradeNum(g.amount==null?1:g.amount,0,1);
 ['exposure','contrast','saturation','vibrance','temp','tint','shadows',
  'highlights','fade'].forEach(function(k){d[k]=gradeNum(g[k],-100,100);});
 if(g.hsl&&typeof g.hsl==='object')HSL_RANGES.forEach(function(r){
  var v=g.hsl[r.id]||{};d.hsl[r.id]={h:gradeNum(v.h,-100,100),
   s:gradeNum(v.s,-100,100),l:gradeNum(v.l,-100,100)};});
 if(g.match&&Array.isArray(g.match.gain)&&Array.isArray(g.match.offset)){
  d.match={refId:g.match.refId?String(g.match.refId):null,
   refName:typeof g.match.refName==='string'?g.match.refName.slice(0,60):'',
   gain:[0,1,2].map(function(i){return gradeNum(g.match.gain[i]==null?1:g.match.gain[i],.4,2.2);}),
   offset:[0,1,2].map(function(i){return gradeNum(g.match.offset[i],-.45,.45);}),
   amount:gradeNum(g.match.amount==null?1:g.match.amount,0,1)};}
 if(g.auto&&typeof g.auto==='object')
  d.auto={label:typeof g.auto.label==='string'?g.auto.label.slice(0,120):''};
 return d;}
function gradeActive(item){
 var g=normalizeGrade(item);
 if(g.look!=='none'&&g.amount>.001)return true;
 if(g.match&&g.match.amount>.001)return true;
 var keys=['exposure','contrast','saturation','vibrance','temp','tint',
  'shadows','highlights','fade'];
 for(var i=0;i<keys.length;i++)if(Math.abs(g[keys[i]])>.01)return true;
 return HSL_RANGES.some(function(r){var v=g.hsl[r.id];
  return Math.abs(v.h)>.01||Math.abs(v.s)>.01||Math.abs(v.l)>.01;});}
function rgbToHsl(r,g,b){
 var mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn,h=0,s=0;
 if(d>1e-9){s=l>.5?d/(2-mx-mn):d/(mx+mn);
  if(mx===r)h=((g-b)/d+(g<b?6:0))*60;
  else if(mx===g)h=((b-r)/d+2)*60;
  else h=((r-g)/d+4)*60;}
 return[h,s,l];}
function hslToRgb(h,s,l){
 h=((h%360)+360)%360/360;
 if(s<=1e-9)return[l,l,l];
 var q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;
 function f(t){if(t<0)t+=1;if(t>1)t-=1;
  if(t<1/6)return p+(q-p)*6*t;
  if(t<1/2)return q;
  if(t<2/3)return p+(q-p)*(2/3-t)*6;
  return p;}
 return[f(h+1/3),f(h),f(h-1/3)];}
function luma(r,g,b){return .2126*r+.7152*g+.0722*b;}
/* One built-in look on normalized RGB. */
function applyLook(look,r,g,b){
 var y=luma(r,g,b),c=[r,g,b],i;
 if(look.temp||look.tint){
  c[0]*=1+look.temp*.14+look.tint*.03;
  c[1]*=1+look.temp*.03-look.tint*.1;
  c[2]*=1-look.temp*.14+look.tint*.03;}
 y=luma(c[0],c[1],c[2]);
 var satF=1+look.sat;
 for(i=0;i<3;i++)c[i]=y+(c[i]-y)*satF;
 if(look.mono){y=luma(c[0],c[1],c[2]);
  for(i=0;i<3;i++)c[i]+=(y-c[i])*look.mono;}
 for(i=0;i<3;i++){
  var v=clamp(c[i],0,1.5);
  v=Math.pow(Math.max(0,v),look.gamma||1);
  v=(v-.5)*(1+look.contrast)+.5;
  v=v*(1-look.lift)+look.lift;
  c[i]=v;}
 y=clamp(luma(c[0],c[1],c[2]),0,1);
 var sw=(1-y)*(1-y)*look.split,hw=y*y*look.split;
 for(i=0;i<3;i++)c[i]+=look.shadow[i]*sw+look.high[i]*hw;
 return[clamp(c[0],0,1),clamp(c[1],0,1),clamp(c[2],0,1)];}
/* Trilinear sample of a 3D LUT in .cube order (red fastest).
   data values are scaled by `scale` (255 for byte LUTs, 1 for float). */
function sampleLut(data,size,r,g,b,scale){
 scale=scale||255;
 var n=size-1;
 var x=clamp(r,0,1)*n,y=clamp(g,0,1)*n,z=clamp(b,0,1)*n;
 var x0=Math.min(Math.floor(x),n-1),y0=Math.min(Math.floor(y),n-1),
     z0=Math.min(Math.floor(z),n-1);
 var fx=x-x0,fy=y-y0,fz=z-z0,out=[0,0,0];
 for(var dz=0;dz<2;dz++)for(var dy=0;dy<2;dy++)for(var dx=0;dx<2;dx++){
  var w=(dx?fx:1-fx)*(dy?fy:1-fy)*(dz?fz:1-fz);
  if(!w)continue;
  var idx=(((z0+dz)*size+(y0+dy))*size+(x0+dx))*3;
  out[0]+=data[idx]*w;out[1]+=data[idx+1]*w;out[2]+=data[idx+2]*w;}
 return[out[0]/scale,out[1]/scale,out[2]/scale];}
/* Full grade on normalized RGB. lut (optional) is the imported LUT
   {data,size,scale,domainMin,domainMax} used when look==='custom'. */
function prepareGrade(grade,lut){
 var gr=normalizeGrade(grade);
 return{gr:gr,lut:lut,look:lookById(gr.look),
  hslTouched:HSL_RANGES.some(function(rr){var v=gr.hsl[rr.id];
   return !!(v.h||v.s||v.l);})};}
function applyGradeRgb(r,g,b,grade,lut){
 return applyGradePrepared(r,g,b,prepareGrade(grade,lut));}
function applyGradePrepared(r,g,b,prep){
 var gr=prep.gr,lut=prep.lut,c=[r,g,b],i,y;
 if(gr.match&&gr.match.amount>0){var a=gr.match.amount;
  for(i=0;i<3;i++)c[i]=c[i]*(1-a+a*gr.match.gain[i])+a*gr.match.offset[i];}
 if(gr.exposure){var ev=Math.pow(2,gr.exposure/100);
  for(i=0;i<3;i++)c[i]*=ev;}
 if(gr.temp||gr.tint){var t=gr.temp/100,tn=gr.tint/100;
  c[0]*=1+t*.18+tn*.05;c[1]*=1+t*.04-tn*.14;c[2]*=1-t*.18+tn*.05;}
 if(gr.shadows||gr.highlights){
  y=clamp(luma(c[0],c[1],c[2]),0,1);
  var add=gr.shadows/100*.2*(1-y)*(1-y)+gr.highlights/100*.2*y*y;
  for(i=0;i<3;i++)c[i]+=add;}
 if(gr.contrast){var cf=1+gr.contrast/100*.85;
  for(i=0;i<3;i++)c[i]=(c[i]-.5)*cf+.5;}
 if(gr.fade){var fd=gr.fade/100;
  for(i=0;i<3;i++)c[i]=c[i]*(1-fd*.28)+fd*.13;}
 if(gr.saturation||gr.vibrance){
  y=luma(c[0],c[1],c[2]);
  var spread=Math.max(c[0],c[1],c[2])-Math.min(c[0],c[1],c[2]);
  var sf=1+gr.saturation/100+gr.vibrance/100*(1-clamp(spread,0,1));
  for(i=0;i<3;i++)c[i]=y+(c[i]-y)*sf;}
 if(prep.hslTouched){
  var hsl=rgbToHsl(clamp(c[0],0,1),clamp(c[1],0,1),clamp(c[2],0,1));
  var dh=0,sMul=1,dl=0,greyGuard=clamp(hsl[1]*2.4,0,1);
  HSL_RANGES.forEach(function(rr){var v=gr.hsl[rr.id];
   if(!v.h&&!v.s&&!v.l)return;
   var dist=Math.abs(((hsl[0]-rr.center+540)%360)-180);
   var w=clamp(1-dist/52,0,1)*greyGuard;
   if(!w)return;
   dh+=v.h/100*32*w;sMul*=1+v.s/100*w;dl+=v.l/100*.2*w;});
  c=hslToRgb(hsl[0]+dh,clamp(hsl[1]*sMul,0,1),clamp(hsl[2]+dl,0,1));}
 for(i=0;i<3;i++)c[i]=clamp(c[i],0,1);
 if(gr.look!=='none'&&gr.amount>0){
  var looked=null;
  if(gr.look==='custom'&&lut&&lut.data&&lut.size>=2){
   var dMin=lut.domainMin||[0,0,0],dMax=lut.domainMax||[1,1,1];
   looked=sampleLut(lut.data,lut.size,
    (c[0]-dMin[0])/Math.max(1e-6,dMax[0]-dMin[0]),
    (c[1]-dMin[1])/Math.max(1e-6,dMax[1]-dMin[1]),
    (c[2]-dMin[2])/Math.max(1e-6,dMax[2]-dMin[2]),lut.scale);}
  else if(prep.look)looked=applyLook(prep.look,c[0],c[1],c[2]);
  if(looked)for(i=0;i<3;i++)
   c[i]=clamp(c[i]+(looked[i]-c[i])*gr.amount,0,1);}
 return c;}
/* Bake the whole grade into a byte LUT (.cube order). Returns null
   when the grade does nothing, so callers can skip the pipeline. */
function bakeGradeLut(grade,lut,size){
 if(!gradeActive(grade))return null;
 size=size||33;
 var out=new Uint8ClampedArray(size*size*size*3),n=size-1,idx=0;
 var prep=prepareGrade(grade,lut);
 for(var bi=0;bi<size;bi++)for(var gi=0;gi<size;gi++)for(var ri=0;ri<size;ri++){
  var c=applyGradePrepared(ri/n,gi/n,bi/n,prep);
  out[idx++]=Math.round(clamp(c[0],0,1)*255);
  out[idx++]=Math.round(clamp(c[1],0,1)*255);
  out[idx++]=Math.round(clamp(c[2],0,1)*255);}
 return{data:out,size:size};}
/* Apply a baked byte LUT to RGBA pixels in place (alpha untouched). */
function applyLutToPixels(pixels,lut){
 if(!lut)return pixels;
 for(var i=0;i<pixels.length;i+=4){
  var c=sampleLut(lut.data,lut.size,
   pixels[i]/255,pixels[i+1]/255,pixels[i+2]/255,255);
  pixels[i]=Math.round(clamp(c[0],0,1)*255);
  pixels[i+1]=Math.round(clamp(c[1],0,1)*255);
  pixels[i+2]=Math.round(clamp(c[2],0,1)*255);}
 return pixels;}
/* Parse an Adobe .cube 3D LUT. Throws Error with a plain message. */
function parseCube(text){
 if(typeof text!=='string'||!text.trim())
  throw new Error('That file is empty.');
 var size=0,title='',dMin=[0,0,0],dMax=[1,1,1],vals=[];
 var lines=text.split(/\r?\n/);
 for(var li=0;li<lines.length;li++){
  var line=lines[li].trim();
  if(!line||line[0]==='#')continue;
  var up=line.toUpperCase();
  if(up.indexOf('TITLE')===0){
   var m=line.match(/"([^"]*)"/);title=m?m[1]:line.slice(5).trim();continue;}
  if(up.indexOf('LUT_1D_SIZE')===0)
   throw new Error('That is a 1D LUT — CutLab needs a 3D .cube LUT.');
  if(up.indexOf('LUT_3D_SIZE')===0){
   size=parseInt(line.split(/\s+/)[1],10);continue;}
  if(up.indexOf('DOMAIN_MIN')===0){
   dMin=line.split(/\s+/).slice(1,4).map(Number);continue;}
  if(up.indexOf('DOMAIN_MAX')===0){
   dMax=line.split(/\s+/).slice(1,4).map(Number);continue;}
  if(/^[A-Za-z_]/.test(line))continue; /* unknown keyword: skip */
  var parts=line.split(/\s+/).map(Number);
  if(parts.length<3||parts.some(function(v){return !isFinite(v);}))
   throw new Error('Could not read a colour row: "'+line.slice(0,40)+'"');
  vals.push(parts[0],parts[1],parts[2]);}
 if(!size||size<2)
  throw new Error('No LUT_3D_SIZE found — is that a 3D .cube file?');
 if(size>64)
  throw new Error('That LUT is '+size+'^3 — CutLab caps imports at 64^3.');
 var need=size*size*size*3;
 if(vals.length<need)
  throw new Error('LUT is incomplete: expected '+(need/3)+' rows, found '+(vals.length/3)+'.');
 return{title:title||'',size:size,
  data:Float32Array.from(vals.slice(0,need)),
  domainMin:dMin,domainMax:dMax};}
function lutFloatToBytes(data){
 var out=new Uint8ClampedArray(data.length);
 for(var i=0;i<data.length;i++)out[i]=Math.round(clamp(data[i],0,1)*255);
 return out;}
/* Downsample a byte LUT (imports cap at 33^3 for storage + speed). */
function resampleLut(data,size,newSize){
 if(size<=newSize)return{data:data,size:size};
 var out=new Uint8ClampedArray(newSize*newSize*newSize*3),n=newSize-1,idx=0;
 for(var bi=0;bi<newSize;bi++)for(var gi=0;gi<newSize;gi++)for(var ri=0;ri<newSize;ri++){
  var c=sampleLut(data,size,ri/n,gi/n,bi/n,255);
  out[idx++]=Math.round(clamp(c[0],0,1)*255);
  out[idx++]=Math.round(clamp(c[1],0,1)*255);
  out[idx++]=Math.round(clamp(c[2],0,1)*255);}
 return{data:out,size:newSize};}
/* Frame statistics from RGBA pixels (alpha ignored). */
function frameStats(pixels){
 var count=0,sum=[0,0,0],sumSq=[0,0,0],satSum=0,clipS=0,clipH=0;
 var hist=new Array(256).fill(0);
 for(var i=0;i<pixels.length;i+=4){
  var r=pixels[i]/255,g=pixels[i+1]/255,b=pixels[i+2]/255;
  var y=luma(r,g,b);
  sum[0]+=r;sum[1]+=g;sum[2]+=b;
  sumSq[0]+=r*r;sumSq[1]+=g*g;sumSq[2]+=b*b;
  var mx=Math.max(r,g,b),mn=Math.min(r,g,b);
  satSum+=mx>1e-6?(mx-mn)/mx:0;
  if(y<.02)clipS++;if(y>.98)clipH++;
  hist[Math.min(255,Math.floor(y*256))]++;
  count++;}
 if(!count)return{count:0,mean:[0,0,0],std:[0,0,0],lumaMean:0,satMean:0,
  p1:0,p50:0,p99:1,clipShadow:0,clipHigh:0};
 var mean=sum.map(function(s){return s/count;});
 var std=sumSq.map(function(s,i){
  return Math.sqrt(Math.max(0,s/count-mean[i]*mean[i]));});
 function pct(p){var target=count*p,acc=0;
  for(var k=0;k<256;k++){acc+=hist[k];if(acc>=target)return k/255;}
  return 1;}
 return{count:count,mean:mean,std:std,
  lumaMean:luma(mean[0],mean[1],mean[2]),satMean:satSum/count,
  p1:pct(.01),p50:pct(.5),p99:pct(.99),
  clipShadow:clipS/count,clipHigh:clipH/count};}
/* RGB + luma histogram bins (normalized 0..1 by the tallest bin). */
function histogramBins(pixels,bins){
 bins=bins||64;
 var r=new Array(bins).fill(0),g=new Array(bins).fill(0),
     b=new Array(bins).fill(0),y=new Array(bins).fill(0),count=0;
 for(var i=0;i<pixels.length;i+=4){
  r[Math.min(bins-1,Math.floor(pixels[i]/256*bins))]++;
  g[Math.min(bins-1,Math.floor(pixels[i+1]/256*bins))]++;
  b[Math.min(bins-1,Math.floor(pixels[i+2]/256*bins))]++;
  var lum=luma(pixels[i],pixels[i+1],pixels[i+2]);
  y[Math.min(bins-1,Math.floor(lum/256*bins))]++;
  count++;}
 var peak=Math.max(1,Math.max.apply(null,r.concat(g,b,y)));
 function norm(a){return a.map(function(v){return v/peak;});}
 return{bins:bins,r:norm(r),g:norm(g),b:norm(b),y:norm(y),count:count};}
/* Auto-enhance: histogram stretch + exposure to a sane mean +
   gray-world cast fix + saturation toward a natural level.
   strength 0..1 scales every move (Gentle/Balanced/Strong in UI). */
function autoEnhance(stats,strength){
 var s=strength==null?.75:clamp(strength,0,1);
 var range=Math.max(.05,stats.p99-stats.p1);
 var contrast=clamp((.94-range)*95,-8,52);
 var exposure=clamp(Math.log2(.46/Math.max(.03,stats.lumaMean))*52,-46,46);
 var saturation=clamp((.34-stats.satMean)*95,-18,42);
 var temp=clamp((stats.mean[2]-stats.mean[0])*170,-42,42);
 var tint=clamp((stats.mean[1]-(stats.mean[0]+stats.mean[2])/2)*170,-36,36);
 var shadows=stats.p50<.4?clamp((.42-stats.p50)*70,0,34):0;
 var highlights=stats.clipHigh>.02?-clamp(stats.clipHigh*300,8,38):0;
 function sc(v){return Math.round(clamp(v*s,-100,100));}
 var out={exposure:sc(exposure),contrast:sc(contrast),
  saturation:sc(saturation),temp:sc(temp),tint:sc(tint),
  shadows:sc(shadows),highlights:sc(highlights)};
 var bits=[];
 if(Math.abs(out.exposure)>=4)bits.push(out.exposure>0?'brightened':'darkened');
 if(out.contrast>=4)bits.push('contrast stretched');
 if(out.saturation>=4)bits.push('colour lifted');
 if(Math.abs(out.temp)>=4)bits.push(out.temp>0?'warmed up':'cooled down');
 if(Math.abs(out.tint)>=4)bits.push(out.tint>0?'green cast removed':'magenta cast removed');
 if(out.shadows>=4)bits.push('shadows opened');
 if(out.highlights<=-4)bits.push('highlights protected');
 out.label=bits.length?bits.join(', '):'already balanced — tiny nudge only';
 return out;}
/* Reinhard match: per-channel gain/offset taking src stats to ref. */
function matchColour(src,ref){
 var gain=[0,1,2].map(function(i){
  return clamp(ref.std[i]/Math.max(.015,src.std[i]),.55,1.8);});
 var offset=[0,1,2].map(function(i){
  return clamp(ref.mean[i]-gain[i]*src.mean[i],-.35,.35);});
 return{gain:gain,offset:offset};}


/* ================= DAY 14: HARDENING + DELIGHT =================
   Proxy preview, project backup file, crash recovery decision,
   performance budget, guided tour steps. Pure data/maths here;
   the app wires storage, downloads and the overlay. */

/* Preview quality = the compositor's render size while editing
   (the browser-editor form of proxy preview: same layout, fewer
   pixels to push). Export and cover always render full size. */
var PREVIEW_QUALITIES=[
 {id:'full',name:'Full',res:720,icon:'monitor',
  note:'Sharpest preview. Heaviest on weak phones.'},
 {id:'balanced',name:'Balanced',res:540,icon:'gauge',
  note:'Still clear, about 44% fewer pixels to draw.'},
 {id:'smooth',name:'Smooth',res:360,icon:'zap',
  note:'Quarter of the pixels. Best for 4K clips and effects.'},
 {id:'saver',name:'Saver',res:270,icon:'activity',
  note:'Lightest preview for low-RAM phones and long timelines.'}
];
function previewQuality(id){
 for(var i=0;i<PREVIEW_QUALITIES.length;i++)
  if(PREVIEW_QUALITIES[i].id===id)return PREVIEW_QUALITIES[i];
 return PREVIEW_QUALITIES[0];}
function previewSize(aspect,id){
 return aspectSize(aspect,previewQuality(id).res);}
/* Suggest a preview quality from what the device reports and how
   playback actually performed. fps 0/null = not measured yet. */
function suggestPreviewQuality(sig){
 sig=sig||{};
 var fps=sig.fps>0?sig.fps:null,mem=sig.deviceMemory||null;
 var clips=sig.clipCount||0;
 if(fps!=null&&fps<18)
  return{id:'saver',reason:'Preview is running at about '+
   Math.round(fps)+' fps — Saver should make it fluid again.'};
 if(fps!=null&&fps<26)
  return{id:'smooth',reason:'Preview is running at about '+
   Math.round(fps)+' fps — Smooth trades a little sharpness for fluid playback.'};
 if(mem!=null&&mem<=2)
  return{id:'smooth',reason:'This device reports about '+mem+
   ' GB of RAM — Smooth keeps big clips from stuttering.'};
 if(mem!=null&&mem<=4&&clips>=12)
  return{id:'balanced',reason:'A long timeline on a '+
   mem+' GB device — Balanced keeps scrubbing responsive.'};
 if(fps!=null&&fps>=50)
  return{id:'full',reason:'Preview is holding about '+
   Math.round(fps)+' fps — this device can afford Full quality.'};
 return{id:'balanced',
  reason:'Balanced is the safe default until playback is measured.'};}

/* Guided tour: each step spotlights one place in the editor.
   tab switches the panel first (null = leave as is). */
var TOUR_STEPS=[
 {id:'welcome',icon:'compass',tab:null,target:'#stage',
  title:'Welcome to CutLab',
  body:'A full video editor in your browser — free, no watermark, no account. Your files never leave this device. This tour takes about a minute.'},
 {id:'media',icon:'film',tab:'media',target:'#tabs',
  title:'Start with media or a template',
  body:'Add your video and photos in the Media tab, or start from a template with the pacing and text already placed — just swap your clips into the labelled slots.'},
 {id:'timeline',icon:'layers',tab:null,target:'#timelineWrap',
  title:'The timeline is your story',
  body:'Drag clips to reorder, drag their edges to trim, tap Split at the playhead to cut. Need a bigger stage? Minimise the timeline (or press T) and it tucks into a mini strip.'},
 {id:'tools',icon:'wand',tab:'tools',target:'#tabs',
  title:'Tools do the tedious parts',
  body:'Auto-captions on your device, silence removal, beat markers, and transcript editing — delete words and the video cuts itself.'},
 {id:'style',icon:'palette',tab:'filter',target:'#tabs',
  title:'Make it look intentional',
  body:'Filters, colour looks, imported LUTs, text styles and stickers. Every clip can have keyframed motion, speed ramps, even background removal.'},
 {id:'export',icon:'download',tab:null,target:'#exportBtn',
  title:'Export for where it will live',
  body:'Presets for TikTok, Reels, YouTube and WhatsApp with honest file-size estimates, a cover-frame picker, and fast export where your device supports it.'},
 {id:'safety',icon:'shield',tab:'tools',target:'#healthCard',
  title:'Your work is protected',
  body:'Projects autosave on this device, crash recovery keeps a second copy, and you can download a project backup file to move or archive an edit. Preview quality lives here too if playback ever stutters.'}
];

/* ---- Day 17: 60-second first-edit path ----
   Pure state over the project: what is done, what is next. The UI
   turns nextId into one obvious button, so a first-time user never
   has to guess which of seven tabs matters right now. Sample and
   unfilled template slots count as not-yet-yours: exporting the
   demo graphics by accident is the failure this prevents. */
var FIRST_EDIT_PATHS=[
 {id:'quick',icon:'zap',name:'Quick social clip',template:'meme',
  blurb:'Setup, reaction, punchline. Three swaps and you are posting.'},
 {id:'talking',icon:'mic',name:'Talking to camera',template:'talking-head',
  blurb:'Your face, big captions, clean cuts. Built for muted feeds.'},
 {id:'photos',icon:'image',name:'Photo story',template:'photo-story',
  blurb:'Five photos, slow zooms, handwritten notes, beat included.'},
 {id:'own',icon:'film',name:'Start with my media',template:null,
  blurb:'No template. Add clips, add words, add sound, export.'}];
function firstEditPath(id){
 for(var i=0;i<FIRST_EDIT_PATHS.length;i++)
  if(FIRST_EDIT_PATHS[i].id===id)return FIRST_EDIT_PATHS[i];
 return FIRST_EDIT_PATHS[0];}
function firstEditState(project){
 var clips=(project&&project.clips)||[];
 var overlays=(project&&project.overlays)||[];
 var texts=((project&&project.texts)||[]).filter(function(t){
  return t.kind!=='sticker'&&String(t.text||'').trim();});
 var cues=(project&&project.captions&&project.captions.cues)||[];
 var audios=(project&&project.audios)||[];
 var sampleClips=clips.filter(function(c){
  return c.type==='sample'||(c.slot&&!c.slot.filled);});
 var ownClips=clips.length-sampleClips.length;
 var sampleOverlays=overlays.filter(function(o){
  return o.type==='sample';}).length;
 var hasWords=texts.length>0||cues.length>0;
 var hasSound=audios.length>0||clips.some(function(c){
  return c.type==='video'&&(c.volume==null||c.volume>0);});
 var mediaDone=clips.length>0&&sampleClips.length===0;
 var steps=[
  {id:'media',icon:'film',label:'Your media in',
   done:mediaDone,
   detail:!clips.length?'Add a video or photo, or start from a template':
    sampleClips.length?sampleClips.length+' sample slot'+
     (sampleClips.length===1?'':'s')+' still to replace with yours':
     ownClips+' clip'+(ownClips===1?'':'s')+' of yours on the timeline'},
  {id:'words',icon:'type',label:'Words on screen',
   done:hasWords,
   detail:cues.length?cues.length+' caption lines ready':
    texts.length?texts.length+' text layer'+(texts.length===1?'':'s')+' placed':
    'A title or captions — most people watch muted'},
  {id:'sound',icon:'music',label:'Sound sorted',
   done:hasSound,
   detail:audios.length?audios.length+' audio track'+
     (audios.length===1?'':'s')+' in the mix':
    hasSound?'Clip sound is on':'Add music, or one tap for a generated beat'},
  {id:'export',icon:'download',label:'Export & post',
   done:false,
   detail:mediaDone&&hasWords&&hasSound?
    'Ready — pick TikTok, Reels, YouTube or WhatsApp':
    'Unlocks when the three steps above are done'}];
 var prepDone=steps.slice(0,3).filter(function(s){return s.done;}).length;
 var next=steps.filter(function(s){return !s.done;})[0];
 return{steps:steps,prepDone:prepDone,prepTotal:3,
  pct:Math.round(prepDone/3*100),nextId:next?next.id:'export',
  ready:prepDone===3,clipCount:clips.length,ownClips:ownClips,
  sampleRemaining:sampleClips.length,sampleOverlays:sampleOverlays,
  duration:totalDur(clips)};}
/* Bulk sample-to-own: files land in unfilled slots in order.
   Extra files are reported, never silently dropped or appended. */
function planSlotFill(slots,fileCount){
 var open=(slots||[]).filter(function(s){return !s.filled;});
 var take=Math.min(open.length,Math.max(0,fileCount||0));
 return{slotIds:open.slice(0,take).map(function(s){return s.id;}),
  used:take,extraFiles:Math.max(0,(fileCount||0)-open.length),
  remainingAfter:open.length-take};}

/* ---- Day 18.6: timeline layout (minimise + height) ----
   Pure preference state: the timeline can collapse to a mini strip
   so the stage/inspector take the room, and its track height has
   presets plus a dragged custom scale. Normalising here means a
   stale or hand-edited stored value can never break the shell. */
var TIMELINE_HEIGHTS=[
 {id:'compact',name:'Compact',scale:.76},
 {id:'standard',name:'Standard',scale:1},
 {id:'roomy',name:'Roomy',scale:1.3}];
function timelineHeight(id){
 for(var i=0;i<TIMELINE_HEIGHTS.length;i++)
  if(TIMELINE_HEIGHTS[i].id===id)return TIMELINE_HEIGHTS[i];
 return TIMELINE_HEIGHTS[1];}
function normalizeTimelineLayout(raw){
 var o=(raw&&typeof raw==='object')?raw:{};
 var preset=timelineHeight(o.preset).id;
 var scale=(typeof o.scale==='number'&&isFinite(o.scale))?
  clamp(o.scale,.62,1.65):timelineHeight(preset).scale;
 /* A scale that matches a preset reports as that preset, so the
    picker never shows Custom for a value the user picked there. */
 var match=TIMELINE_HEIGHTS.filter(function(h){
  return Math.abs(h.scale-scale)<.015;})[0];
 return{collapsed:!!o.collapsed,
  preset:match?match.id:'custom',
  scale:Math.round(scale*1000)/1000};}
function timelineScaleFromDrag(startScale,dy){
 /* Dragging the handle up (negative dy) grows the timeline. */
 return clamp((startScale||1)-(dy||0)/260,.62,1.65);}

/* ---- project backup file (.cutlab.json) ----
   One JSON file: the project plus every media blob as base64, so
   an edit can move between devices or survive a browser wipe.
   Base64 inflates media by about a third — the UI says so. */
var PROJECT_FILE_VERSION=1;
function projectMediaIds(project){
 var seen={},out=[];
 function add(item){
  if(!item||!item.id||item.type==='sample')return;
  if(seen[item.id])return;seen[item.id]=1;out.push(item.id);}
 (project&&project.clips||[]).forEach(add);
 (project&&project.overlays||[]).forEach(add);
 (project&&project.audios||[]).forEach(add);
 return out;}
function buildProjectFile(project,media,now){
 return{app:'cutlab',kind:'project',version:PROJECT_FILE_VERSION,
  exportedAt:now||Date.now(),
  project:JSON.parse(JSON.stringify(project)),
  media:(media||[]).map(function(m){
   return{id:m.id,name:m.name||'',type:m.type||'',data:m.data};})};}
function base64ByteLength(data){
 if(typeof data!=='string'||!data.length)return 0;
 var pad=data.endsWith('==')?2:data.endsWith('=')?1:0;
 return Math.max(0,Math.floor(data.length*3/4)-pad);}
function validateProjectFile(obj){
 var errors=[];
 if(!obj||typeof obj!=='object')
  return{ok:false,errors:['That file is not a CutLab project backup.']};
 if(obj.app!=='cutlab'||obj.kind!=='project')
  errors.push('That file is not a CutLab project backup.');
 if(!(obj.version>=1&&obj.version<=PROJECT_FILE_VERSION))
  errors.push('This backup was made by a newer CutLab (version '+
   obj.version+'). Update CutLab, then import again.');
 var p=obj.project;
 if(!p||typeof p!=='object'||!Array.isArray(p.clips))
  errors.push('The backup has no readable project inside.');
 if(!Array.isArray(obj.media))
  errors.push('The backup has no media list.');
 if(errors.length)return{ok:false,errors:errors};
 var mediaBytes=0;
 for(var i=0;i<obj.media.length;i++){
  var m=obj.media[i];
  if(!m||typeof m.id!=='string'||typeof m.data!=='string'||
     !/^[A-Za-z0-9+/=]+$/.test(m.data.slice(0,64))){
   errors.push('Media item '+(i+1)+' in the backup is damaged.');
   break;}
  mediaBytes+=base64ByteLength(m.data);}
 if(errors.length)return{ok:false,errors:errors};
 var wanted=projectMediaIds(p);
 var have={};obj.media.forEach(function(m){have[m.id]=1;});
 var missing=wanted.filter(function(id){return !have[id];});
 return{ok:true,errors:[],project:p,media:obj.media,
  mediaBytes:mediaBytes,missing:missing,
  exportedAt:obj.exportedAt||null};}
/* Importing must never overwrite media already on this device:
   every item gets a fresh id, the project gets a fresh id, and
   the caller stores each blob under its new id. */
function remapProjectIds(project,idGen){
 var gen=idGen||uid;
 var copy=JSON.parse(JSON.stringify(project));
 var map={};
 function remap(item){
  if(!item||!item.id||item.type==='sample')return;
  if(!map[item.id])map[item.id]=gen();
  item.id=map[item.id];}
 (copy.clips||[]).forEach(remap);
 (copy.overlays||[]).forEach(remap);
 (copy.audios||[]).forEach(remap);
 copy.id=gen();
 return{project:copy,idMap:map};}
function projectFileName(projectName){
 return slugifyName(projectName||'cutlab-project')+'.cutlab.json';}

/* ---- crash recovery ----
   The app keeps a second autosave copy and a clean-shutdown flag.
   Offer recovery when the last session did not close cleanly, or
   when the recovery copy is newer than what loaded. */
function recoveryDecision(sig){
 sig=sig||{};
 var rec=sig.recovery,cur=sig.current;
 if(!rec||!rec.project||!Array.isArray(rec.project.clips)||
    !rec.project.clips.length)
  return{show:false,reason:'no-recovery-copy'};
 var recAt=rec.savedAt||rec.project.updated||0;
 var curAt=(cur&&cur.updated)||0;
 var sameProject=cur&&rec.project.id===cur.id;
 if(sig.sessionClean===false)
  return{show:true,reason:'unclean-shutdown',savedAt:recAt,
   sameProject:!!sameProject};
 if(recAt>curAt+1500)
  return{show:true,reason:'recovery-newer',savedAt:recAt,
   sameProject:!!sameProject};
 return{show:false,reason:'up-to-date'};}

/* ---- performance budget ----
   Plain-language rows for the health panel. Levels: ok/warn/bad.
   Unknown values are reported as unknown, never invented. */
function perfBudget(sig){
 sig=sig||{};
 var rows=[];
 var fps=sig.fps>0?sig.fps:null;
 rows.push({id:'fps',label:'Preview playback',
  value:fps?('about '+Math.round(fps)+' fps'):'press play to measure',
  level:fps==null?'unknown':fps>=26?'ok':fps>=18?'warn':'bad',
  note:fps==null?'Measured live while the preview plays.':
   fps>=26?'Fluid enough to judge cuts and timing.':
   'Lower the preview quality below for smoother playback.'});
 var mem=sig.deviceMemory||null;
 rows.push({id:'memory',label:'Device memory',
  value:mem?('about '+mem+' GB'):'not reported by this browser',
  level:mem==null?'unknown':mem>=4?'ok':mem>=2?'warn':'bad',
  note:mem!=null&&mem<=2?
   'Use Smooth or Saver preview with big clips.':
   'Bigger memory handles 4K and long timelines better.'});
 var cores=sig.cores||null;
 rows.push({id:'cores',label:'Processor cores',
  value:cores?String(cores):'not reported by this browser',
  level:cores==null?'unknown':cores>=4?'ok':'warn',
  note:'Fast export and captions use every core they can.'});
 if(sig.quota>0){
  var frac=(sig.usage||0)/sig.quota;
  rows.push({id:'storage',label:'Browser storage',
   value:formatBytes(sig.usage||0)+' of '+formatBytes(sig.quota)+
    ' ('+Math.round(frac*100)+'%)',
   level:frac<.7?'ok':frac<.9?'warn':'bad',
   note:frac>=.7?
    'Nearly full — download project backups and delete old projects.':
    'Projects, media and downloaded models live here.'});
 }else{
  rows.push({id:'storage',label:'Browser storage',
   value:'not reported by this browser',level:'unknown',
   note:'Projects and media are stored on this device.'});}
 var clips=sig.clipCount||0;
 rows.push({id:'timeline',label:'Timeline size',
  value:clips+' clip'+(clips===1?'':'s')+
   (sig.mediaBytes?(' · '+formatBytes(sig.mediaBytes)+' of media'):''),
  level:clips<25?'ok':clips<60?'warn':'bad',
  note:clips>=25?
   'Long timelines scrub better at Smooth preview quality.':
   'Comfortable size for this editor.'});
 return rows;}

/* ================= Day 15: motion tracking =================
   Stickers, text and overlays follow a face, a person, or any object
   you tap. Three engines, one output: a list of anchor points over
   time that becomes ordinary position (and optionally scale)
   keyframes — so preview, cover and both exports follow for free,
   and every diamond stays tweakable in the Keyframes panel.
   - Tap object: normalised cross-correlation patch tracking on
     downscaled grey frames. Zero download, works on anything with
     texture (a logo, a ball, a product). Pure maths below.
   - Face: MediaPipe BlazeFace (app.js loads it only after consent).
   - Person: MediaPipe Pose Landmarker lite (same consent pattern).
   Points are {t, x, y, size, score, found} with x/y/size as canvas
   fractions (x of width, y of height, size of width) and t in
   timeline seconds. */
var TRACK_MODES=[
 {id:'tap',name:'Tap object',icon:'cursor',
  note:'Tap anything with texture — a logo, ball or product. No download.'},
 {id:'face',name:'Face',icon:'face',
  note:'Follows a face. Best within about 2 metres of the camera.'},
 {id:'person',name:'Person',icon:'person',
  note:'Follows a body point — head, chest or a hand. Full body in frame works best.'}];
function trackMode(id){
 for(var i=0;i<TRACK_MODES.length;i++)if(TRACK_MODES[i].id===id)return TRACK_MODES[i];
 return TRACK_MODES[0];}
/* Where the follower sits relative to the anchor. Offsets scale with
   the anchor size so a hat stays on the head as it moves closer. */
var TRACK_PLACEMENTS=[
 {id:'on',name:'On it',dx:0,dy:0},
 {id:'above',name:'Above',dx:0,dy:-0.85},
 {id:'below',name:'Below',dx:0,dy:0.85},
 {id:'left',name:'Left',dx:-0.9,dy:0},
 {id:'right',name:'Right',dx:0.9,dy:0}];
function trackPlacement(id){
 for(var i=0;i<TRACK_PLACEMENTS.length;i++)
  if(TRACK_PLACEMENTS[i].id===id)return TRACK_PLACEMENTS[i];
 return TRACK_PLACEMENTS[0];}
/* MediaPipe pose landmark indices (33-point BlazePose topology). */
var TRACK_BODY_ANCHORS=[
 {id:'head',name:'Head',pts:[0]},
 {id:'chest',name:'Chest',pts:[11,12]},
 {id:'left-hand',name:'Left hand',pts:[15]},
 {id:'right-hand',name:'Right hand',pts:[16]},
 {id:'hips',name:'Hips',pts:[23,24]}];
function trackBodyAnchor(id){
 for(var i=0;i<TRACK_BODY_ANCHORS.length;i++)
  if(TRACK_BODY_ANCHORS[i].id===id)return TRACK_BODY_ANCHORS[i];
 return TRACK_BODY_ANCHORS[1];}
/* Anchor point + size from a face box (canvas fractions). */
function faceAnchor(box){
 if(!box||!(box.w>0)||!(box.h>0))return null;
 return{x:box.x+box.w/2,y:box.y+box.h/2,size:box.w};}
/* Anchor point + size from pose landmarks [{x,y,visibility}].
   Size is shoulder width, a stable proxy for distance. Landmarks
   the model barely sees (visibility under 0.3) count as missing. */
function poseAnchor(landmarks,anchorId){
 if(!landmarks||landmarks.length<25)return null;
 var spec=trackBodyAnchor(anchorId),sx=0,sy=0,n=0;
 for(var i=0;i<spec.pts.length;i++){
  var p=landmarks[spec.pts[i]];
  if(p&&isFinite(p.x)&&isFinite(p.y)&&
   (p.visibility==null||p.visibility>=0.3)){sx+=p.x;sy+=p.y;n++;}}
 if(!n)return null;
 var l=landmarks[11],r=landmarks[12],size=0.22;
 if(l&&r&&isFinite(l.x)&&isFinite(r.x))
  size=Math.max(0.05,Math.abs(r.x-l.x));
 return{x:sx/n,y:sy/n,size:size};}
/* Pick which detection to follow: nearest to the previous point so
   the follower does not jump between people, else the largest. */
function pickDetection(cands,prev){
 if(!cands||!cands.length)return null;
 var best=null,bestKey=Infinity;
 cands.forEach(function(c){
  if(!c)return;
  var key=prev?Math.hypot(c.x-prev.x,c.y-prev.y):-(c.size||0);
  if(key<bestKey){bestKey=key;best=c;}});
 return best;}
/* RGBA pixels -> grey luminance (0..255), one byte per pixel. */
function grayFromRgba(data,w,h){
 var out=new Uint8ClampedArray(w*h);
 for(var i=0,j=0;i<w*h;i++,j+=4)
  out[i]=(data[j]*0.299+data[j+1]*0.587+data[j+2]*0.114);
 return out;}
/* Template patch around (cx,cy) in pixels. Returns null when the
   patch would leave the frame or is too flat to follow (a blank
   wall matches everywhere — better to say so than to wander). */
function extractPatch(gray,w,h,cx,cy,r){
 cx=Math.round(cx);cy=Math.round(cy);r=Math.max(3,Math.round(r));
 if(cx-r<0||cy-r<0||cx+r>=w||cy+r>=h)return null;
 var size=2*r+1,data=new Float32Array(size*size),sum=0,k=0;
 for(var y=cy-r;y<=cy+r;y++)for(var x=cx-r;x<=cx+r;x++){
  var v=gray[y*w+x];data[k++]=v;sum+=v;}
 var mean=sum/data.length,varSum=0;
 for(var i=0;i<data.length;i++){var d=data[i]-mean;varSum+=d*d;}
 var std=Math.sqrt(varSum/data.length);
 if(std<6)return null;
 var zero=new Float32Array(data.length);
 for(var j=0;j<data.length;j++)zero[j]=data[j]-mean;
 return{r:r,size:size,data:zero,norm:Math.sqrt(varSum),std:std,
  cx:cx,cy:cy};}
/* Normalised cross-correlation of the patch centred at (cx,cy).
   1 = identical pattern, 0 = unrelated, negative = inverted. */
function nccAt(gray,w,h,patch,cx,cy){
 var r=patch.r;
 if(cx-r<0||cy-r<0||cx+r>=w||cy+r>=h)return -2;
 var n=patch.data.length,sum=0;
 for(var y=cy-r;y<=cy+r;y++){var row=y*w;
  for(var x=cx-r;x<=cx+r;x++)sum+=gray[row+x];}
 var mean=sum/n,num=0,varSum=0,k=0;
 for(var yy=cy-r;yy<=cy+r;yy++){var row2=yy*w;
  for(var xx=cx-r;xx<=cx+r;xx++){
   var d=gray[row2+xx]-mean;
   num+=d*patch.data[k++];varSum+=d*d;}}
 if(varSum<1e-6)return -2;
 return num/(Math.sqrt(varSum)*patch.norm);}
/* Best match near (cx,cy): coarse scan every 2px, then refine the
   winning neighbourhood at 1px. Keeps a phone-fast search honest. */
function nccSearch(gray,w,h,patch,cx,cy,radius){
 var best={x:Math.round(cx),y:Math.round(cy),score:-2};
 function scan(x0,x1,y0,y1,step){
  for(var y=y0;y<=y1;y+=step)for(var x=x0;x<=x1;x+=step){
   var s=nccAt(gray,w,h,patch,x,y);
   if(s>best.score)best={x:x,y:y,score:s};}}
 var r=Math.max(2,Math.round(radius));
 scan(Math.round(cx)-r,Math.round(cx)+r,
  Math.round(cy)-r,Math.round(cy)+r,2);
 scan(best.x-2,best.x+2,best.y-2,best.y+2,1);
 return best;}
/* Streaming patch tracker: feed grey frames in time order (either
   direction), get a point per frame. Predicts from velocity, widens
   the search while lost, and never updates the template from a weak
   match — drift is the classic failure of template tracking. */
function createPatchTracker(patch,opts){
 opts=opts||{};
 var minScore=opts.minScore==null?0.55:opts.minScore;
 var baseRadius=opts.radius||26;
 var pos={x:patch.cx,y:patch.cy},vel={x:0,y:0},lost=0;
 return{
  start:{x:patch.cx,y:patch.cy},
  step:function(gray,w,h){
   var px=pos.x+vel.x,py=pos.y+vel.y;
   var radius=baseRadius*(1+Math.min(3,lost)*0.9);
   var hit=nccSearch(gray,w,h,patch,px,py,radius);
   if(hit.score<minScore){
    lost++;vel={x:0,y:0};
    return{x:pos.x,y:pos.y,score:hit.score,found:false,lost:lost};}
   var nx=hit.x,ny=hit.y;
   /* gentle template refresh on strong matches only, so slow
      lighting/angle change is followed without chasing noise */
   if(hit.score>0.82){
    var fresh=extractPatch(gray,w,h,nx,ny,patch.r);
    if(fresh){
     for(var i=0;i<patch.data.length;i++)
      patch.data[i]=patch.data[i]*0.88+fresh.data[i]*0.12;
     var ns=0;
     for(var j=0;j<patch.data.length;j++)ns+=patch.data[j]*patch.data[j];
     patch.norm=Math.sqrt(ns)||patch.norm;}}
   vel={x:clamp(nx-pos.x,-radius,radius)*0.7,
    y:clamp(ny-pos.y,-radius,radius)*0.7};
   pos={x:nx,y:ny};lost=0;
   return{x:nx,y:ny,score:hit.score,found:true,lost:0};},
  reset:function(x,y){pos={x:x,y:y};vel={x:0,y:0};lost=0;}};}
/* Fill missing points by interpolation between found neighbours
   (ends hold the nearest found point). Input is not mutated. */
function fillTrackGaps(points){
 var out=(points||[]).map(function(p){return Object.assign({},p);});
 var foundIdx=[];
 out.forEach(function(p,i){if(p.found)foundIdx.push(i);});
 if(!foundIdx.length)return out;
 out.forEach(function(p,i){
  if(p.found)return;
  var before=null,after=null;
  foundIdx.forEach(function(fi){
   if(fi<i)before=fi;
   if(fi>i&&after==null)after=fi;});
  if(before!=null&&after!=null){
   var a=out[before],b=out[after];
   var f=(b.t-a.t)>1e-6?(p.t-a.t)/(b.t-a.t):0;
   p.x=a.x+(b.x-a.x)*f;p.y=a.y+(b.y-a.y)*f;
   if(a.size&&b.size)p.size=a.size+(b.size-a.size)*f;
   else p.size=a.size||b.size;
  }else{
   var src=out[before!=null?before:after];
   p.x=src.x;p.y=src.y;p.size=src.size;}
  p.filled=true;});
 return out;}
/* Smooth a track: amount 0 keeps raw points, 1 is a wide moving
   average. Gaps are filled first so a lost stretch glides instead
   of snapping. Size is smoothed too (scale following). */
function smoothTrack(points,amount){
 var pts=fillTrackGaps(points);
 var a=clamp(amount==null?0.5:amount,0,1);
 if(a<=0.01||pts.length<3)return pts;
 var half=Math.max(1,Math.round(a*4));
 return pts.map(function(p,i){
  var sx=0,sy=0,ss=0,sw=0;
  for(var j=Math.max(0,i-half);j<=Math.min(pts.length-1,i+half);j++){
   var wgt=1-Math.abs(j-i)/(half+1);
   sx+=pts[j].x*wgt;sy+=pts[j].y*wgt;
   ss+=(pts[j].size||0)*wgt;sw+=wgt;}
  var n=Object.assign({},p);
  n.x=sx/sw;n.y=sy/sw;
  if(p.size)n.size=ss/sw;
  /* ends stay exact: the follower starts and lands on the anchor */
  if(i===0||i===pts.length-1){n.x=p.x;n.y=p.y;n.size=p.size;}
  return n;});}
/* Cap keyframe count: even sampling that always keeps both ends.
   Linear tweens between sampled points read as smooth motion once
   the track itself is smoothed. */
function decimateTrack(points,maxPoints){
 var pts=(points||[]).slice();
 maxPoints=Math.max(2,maxPoints||90);
 if(pts.length<=maxPoints)return pts;
 var out=[];
 for(var i=0;i<maxPoints;i++){
  var idx=Math.round(i*(pts.length-1)/(maxPoints-1));
  if(!out.length||out[out.length-1]!==pts[idx])out.push(pts[idx]);}
 return out;}
function trackStats(points){
 var pts=points||[],found=0,travel=0,prev=null;
 pts.forEach(function(p){
  if(p.found)found++;
  if(prev&&isFinite(p.x)&&isFinite(prev.x))
   travel+=Math.hypot(p.x-prev.x,p.y-prev.y);
  prev=p;});
 return{total:pts.length,found:found,
  foundPct:pts.length?Math.round(found/pts.length*100):0,
  travel:Math.round(travel*1000)/1000};}
/* Anchor points -> keyframes for one follower item.
   opts: {start, dur, placement, offsetX, offsetY, aspect (w/h),
   followScale, baseScale}. Placement offsets are in anchor-size
   units; y offsets convert through the aspect so "above" moves the
   same visual distance on a tall frame as on a wide one. Scale
   follows anchor size relative to its first found size. */
function trackToKf(points,opts){
 opts=opts||{};
 var start=opts.start||0,dur=Math.max(0.1,opts.dur||1);
 var place=trackPlacement(opts.placement);
 var aspect=opts.aspect||9/16;
 var ox=opts.offsetX||0,oy=opts.offsetY||0;
 var pts=decimateTrack(smoothTrack(points,opts.smooth),
  opts.maxPoints||90);
 if(!pts.length)return null;
 var refSize=null;
 pts.forEach(function(p){
  if(refSize==null&&p.found&&p.size>0)refSize=p.size;});
 if(refSize==null)refSize=pts[0].size||0.2;
 var xs=[],ys=[],scales=[];
 pts.forEach(function(p){
  var size=p.size||refSize;
  var t=kfRound(clamp(p.t-start,0,dur),3);
  xs.push({t:t,v:kfRound(clamp(p.x+place.dx*size+ox,-0.2,1.2),4),
   e:'linear'});
  ys.push({t:t,v:kfRound(clamp(
   p.y+place.dy*size*aspect+oy,-0.2,1.2),4),e:'linear'});
  if(opts.followScale)
   scales.push({t:t,e:'linear',v:kfRound(clamp(
    (opts.baseScale||1)*(size/refSize),0.1,2.5),4)});});
 /* hold the ends: first/last diamonds pinned to the item bounds */
 function pin(list){
  if(list.length&&list[0].t>0)
   list.unshift({t:0,v:list[0].v,e:'linear'});
  if(list.length&&list[list.length-1].t<dur)
   list.push({t:kfRound(dur,3),v:list[list.length-1].v,e:'linear'});
  /* drop duplicate times, keeping the last value at each time */
  var out=[];
  list.forEach(function(k){
   if(out.length&&Math.abs(out[out.length-1].t-k.t)<0.001)
    out[out.length-1]=k;
   else out.push(k);});
  return out;}
 var kf={x:pin(xs),y:pin(ys)};
 if(opts.followScale&&scales.length)kf.scale=pin(scales);
 return kf;}
/* What the panel remembers about a finished track. */
function normalizeTrackMeta(meta){
 if(!meta||typeof meta!=='object')return null;
 return{mode:trackMode(meta.mode).id,
  anchor:meta.anchor||null,placement:meta.placement||'on',
  points:Math.max(0,Math.round(meta.points||0)),
  foundPct:clamp(Math.round(meta.foundPct||0),0,100),
  followScale:!!meta.followScale,
  at:meta.at||0};}
/* Sample times across a follower's window: about 10 a second,
   capped so a long clip stays a short scan on a phone. */
function trackSampleTimes(start,dur){
 dur=Math.max(0.1,dur||1);
 var n=clamp(Math.round(dur*10)+1,5,141);
 var out=[];
 for(var i=0;i<n;i++)out.push(
  Math.round((start+dur*i/(n-1))*1000)/1000);
 return out;}

/* ================= AUTO-REFRAME (Day 16) =================
   One video, every aspect: the crop window follows a focus point
   instead of sitting dead centre and cutting heads off.
   clip.reframe = {mode:'fill'|'blur'|'bars', x, y, zoom,
     keys:[{t,x,y}] (clip-local seconds), engine, foundPct, aspect}
   x/y are SOURCE-frame fractions (0..1), so the same keys work in
   9:16, 16:9, 1:1 and 4:5 — the crop just tightens differently.
   fill  = crop to fill, focus kept as central as coverage allows
   blur  = whole frame fitted over a blurred cover of itself
   bars  = whole frame fitted on black (nothing cropped, ever)
   No reframe object = the classic centre crop, unchanged. */
var REFRAME_ASPECTS=[
 {id:'9:16',name:'9:16',use:'TikTok · Reels · Shorts',icon:'phone'},
 {id:'16:9',name:'16:9',use:'YouTube · TV',icon:'monitor'},
 {id:'1:1',name:'1:1',use:'Square feed',icon:'aspect'},
 {id:'4:5',name:'4:5',use:'Feed portrait',icon:'image'}];
var REFRAME_MODES=[
 {id:'fill',name:'Fill crop',icon:'crop',
  note:'Crop to fill the frame and follow the subject — no bars, some edges go.'},
 {id:'blur',name:'Blur fill',icon:'gradient',
  note:'Whole frame, nothing cropped, blurred copy fills the gaps.'},
 {id:'bars',name:'Fit + bars',icon:'aspect',
  note:'Whole frame on black bars. Honest, but smaller on screen.'}];
var REFRAME_ENGINES=[
 {id:'smart',name:'Smart focus',icon:'wand',
  note:'No download. Follows the busiest, most-moving part of the frame. Great for products and action; it does not know what a face is.'},
 {id:'face',name:'Face',icon:'face',
  note:'Best for talking head. Finds a face and keeps it framed with headroom.'},
 {id:'person',name:'Person',icon:'person',
  note:'Follows the whole person — dance, sport, walking shots.'}];
function reframeMode(id){for(var i=0;i<REFRAME_MODES.length;i++)
 if(REFRAME_MODES[i].id===id)return REFRAME_MODES[i];
 return REFRAME_MODES[0];}
function reframeEngine(id){for(var i=0;i<REFRAME_ENGINES.length;i++)
 if(REFRAME_ENGINES[i].id===id)return REFRAME_ENGINES[i];
 return REFRAME_ENGINES[0];}
function aspectRatio(aspect){
 var p=String(aspect||'9:16').split(':');
 var rw=+p[0],rh=+p[1];
 return(rw>0&&rh>0)?rw/rh:9/16;}
/* Fraction of the source a fill-crop to this aspect throws away. */
function cropLoss(sw,sh,aspect){
 if(!(sw>0)||!(sh>0))return 0;
 var src=sw/sh,dst=aspectRatio(aspect);
 return clamp(1-Math.min(src,dst)/Math.max(src,dst),0,0.95);}
function normalizeReframe(rf){
 if(!rf||typeof rf!=='object')return null;
 var mode=reframeMode(rf.mode).id;
 var keys=[];
 if(Array.isArray(rf.keys)){
  keys=rf.keys.filter(function(k){return k&&isFinite(k.t)&&
   isFinite(k.x)&&isFinite(k.y);})
   .map(function(k){return{t:Math.max(0,Math.round(k.t*1000)/1000),
    x:clamp(k.x,0,1),y:clamp(k.y,0,1)};})
   .sort(function(a,b){return a.t-b.t;});
  var dedup=[];
  keys.forEach(function(k){
   if(dedup.length&&Math.abs(dedup[dedup.length-1].t-k.t)<0.01)
    dedup[dedup.length-1]=k;
   else dedup.push(k);});
  keys=dedup.slice(0,240);}
 return{mode:mode,
  x:clamp(isFinite(rf.x)?rf.x:.5,0,1),
  y:clamp(isFinite(rf.y)?rf.y:.5,0,1),
  zoom:clamp(isFinite(rf.zoom)?rf.zoom:1,1,2.5),
  keys:keys,
  engine:rf.engine?reframeEngine(rf.engine).id:null,
  foundPct:rf.foundPct==null?null:clamp(Math.round(rf.foundPct),0,100),
  aspect:rf.aspect||null,at:rf.at||0};}
/* Focus at clip-local time t: smoothstep between keys so the crop
   glides and settles instead of sliding at constant speed. */
function reframeAt(rf,local){
 var n=normalizeReframe(rf);
 if(!n)return{x:.5,y:.5,zoom:1,mode:'fill'};
 if(!n.keys.length)return{x:n.x,y:n.y,zoom:n.zoom,mode:n.mode};
 var t=Math.max(0,local||0),keys=n.keys;
 if(t<=keys[0].t)return{x:keys[0].x,y:keys[0].y,
  zoom:n.zoom,mode:n.mode};
 var last=keys[keys.length-1];
 if(t>=last.t)return{x:last.x,y:last.y,zoom:n.zoom,mode:n.mode};
 for(var i=0;i<keys.length-1;i++){
  var a=keys[i],b=keys[i+1];
  if(t>=a.t&&t<=b.t){
   var f=b.t>a.t?(t-a.t)/(b.t-a.t):0;
   f=f*f*(3-2*f);
   return{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,
    zoom:n.zoom,mode:n.mode};}}
 return{x:last.x,y:last.y,zoom:n.zoom,mode:n.mode};}
/* Destination rect for drawing the whole source into dw x dh.
   Fill: cover scale, focus pulled to centre but clamped so the
   frame always stays covered (no gaps at the edges).
   Blur/bars: fit scale (whole source visible), focus only matters
   once zoom pushes past the frame. visible = fraction of the
   source actually on screen. */
function reframeRect(sw,sh,dw,dh,state){
 state=state||{};
 var mode=state.mode||'fill';
 var zoom=clamp(state.zoom||1,1,2.5);
 var fx=clamp(state.x==null?.5:state.x,0,1);
 var fy=clamp(state.y==null?.5:state.y,0,1);
 var scale=(mode==='fill'?Math.max(dw/sw,dh/sh)
  :Math.min(dw/sw,dh/sh))*zoom;
 var w=sw*scale,h=sh*scale;
 function place(dest,size,focus){
  if(size<=dest)return(dest-size)/2;
  return clamp(dest/2-focus*size,dest-size,0);}
 var visW=Math.min(1,dw/w),visH=Math.min(1,dh/h);
 return{x:place(dw,w,fx),y:place(dh,h,fy),w:w,h:h,scale:scale,
  visible:Math.round(visW*visH*1000)/1000};}
/* Smart focus: where is the action? Edge energy + frame-to-frame
   motion, squared so one strong subject beats a busy background,
   centroid of the result. Flat frame -> found:false, centre.
   gray/prev are Uint8 grey frames (grayFromRgba). */
function saliencyFocus(gray,w,h,prev){
 if(!gray||w<8||h<8||gray.length<w*h)
  return{x:.5,y:.5,score:0,found:false};
 var sx=0,sy=0,sw2=0,energy=0,count=0;
 for(var y=1;y<h-1;y++){
  for(var x=1;x<w-1;x++){
   var i=y*w+x;
   var gx=Math.abs(gray[i+1]-gray[i-1]);
   var gy=Math.abs(gray[i+w]-gray[i-w]);
   var e=(gx+gy)/510;
   if(prev&&prev.length===gray.length)
    e+=Math.abs(gray[i]-prev[i])/255*1.6;
   energy+=e;count++;
   var weight=e*e;
   sx+=x*weight;sy+=y*weight;sw2+=weight;}}
 var score=count?energy/count:0;
 if(sw2<=1e-9||score<0.004)
  return{x:.5,y:.5,score:Math.round(score*10000)/10000,found:false};
 return{x:clamp(sx/sw2/(w-1),0,1),y:clamp(sy/sw2/(h-1),0,1),
  score:Math.round(score*10000)/10000,found:true};}
/* Scan points -> crop keys: gaps filled, smoothed, headroom lifted,
   then a deadzone so a still subject writes a still crop (no
   jitter keys), capped, ends pinned to the clip bounds. */
function reframeKeysFromPoints(points,opts){
 opts=opts||{};
 var dur=Math.max(0.1,opts.dur||1);
 var pts=smoothTrack(points||[],opts.smooth==null?.55:opts.smooth)
  .filter(function(p){return isFinite(p.t)&&isFinite(p.x)&&
   isFinite(p.y);});
 if(!pts.length)return[];
 var headroom=clamp(opts.headroom||0,0,.25);
 var dead=opts.deadzone==null?.018:opts.deadzone;
 var keys=[],lastKey=null;
 pts.forEach(function(p,i){
  var k={t:clamp(Math.round(p.t*1000)/1000,0,dur),
   x:clamp(p.x,0,1),y:clamp(p.y-headroom,0,1)};
  var moved=!lastKey||Math.hypot(k.x-lastKey.x,k.y-lastKey.y)>=dead;
  var stale=lastKey&&(k.t-lastKey.t)>=1.5;
  if(i===0||i===pts.length-1||moved||stale){
   keys.push(k);lastKey=k;}});
 var maxKeys=Math.max(2,opts.maxKeys||90);
 if(keys.length>maxKeys){
  var sampled=decimateTrack(keys.map(function(k){
   return{t:k.t,x:k.x,y:k.y,found:true};}),maxKeys);
  keys=sampled.map(function(p){return{t:p.t,x:p.x,y:p.y};});}
 if(keys[0].t>0)keys.unshift({t:0,x:keys[0].x,y:keys[0].y});
 var tail=keys[keys.length-1];
 if(tail.t<dur)keys.push({t:Math.round(dur*1000)/1000,
  x:tail.x,y:tail.y});
 return keys;}
/* Keys for a sub-range [t0,t1] of the clip, rebased to 0, with the
   boundary focus sampled so a split never jumps the crop. */
function sliceReframe(rf,t0,t1){
 var n=normalizeReframe(rf);
 if(!n)return null;
 if(!n.keys.length)return n;
 var dur=Math.max(0.01,t1-t0);
 var keys=[{t:0,x:reframeAt(n,t0).x,y:reframeAt(n,t0).y}];
 n.keys.forEach(function(k){
  if(k.t>t0+0.005&&k.t<t1-0.005)
   keys.push({t:Math.round((k.t-t0)*1000)/1000,x:k.x,y:k.y});});
 var end=reframeAt(n,t1);
 keys.push({t:Math.round(dur*1000)/1000,x:end.x,y:end.y});
 n.keys=keys;
 n.x=keys[0].x;n.y=keys[0].y;
 return n;}


return{clamp:clamp,fmtTime:fmtTime,clipDur:clipDur,totalDur:totalDur,clipAt:clipAt,sourceTime:sourceTime,splitClip:splitClip,trimClip:trimClip,filterString:filterString,PRESETS:PRESETS,TRANSITIONS:TRANSITIONS,CLIP_EFFECTS:CLIP_EFFECTS,transitionMix:transitionMix,textAnim:textAnim,aspectSize:aspectSize,coverRect:coverRect,fadeGain:fadeGain,snapTime:snapTime,uid:uid,
 SPEED_MIN:SPEED_MIN,SPEED_MAX:SPEED_MAX,RAMP_PRESETS:RAMP_PRESETS,
 rampPreset:rampPreset,normalizeRamp:normalizeRamp,rampPoints:rampPoints,
 speedAtP:speedAtP,clipLen:clipLen,passDur:passDur,
 passOffsetAt:passOffsetAt,localAtPassOffset:localAtPassOffset,
 instantSpeed:instantSpeed,localForSource:localForSource,
 timeFxActive:timeFxActive,clipTimeBadge:clipTimeBadge,
 sliceRamp:sliceRamp,subClipPass:subClipPass,
 sourceLenForDur:sourceLenForDur,
 ICONS:ICONS,icon:icon,FONTS:FONTS,fontStack:fontStack,TEXT_STYLES:TEXT_STYLES,textStyle:textStyle,applyTextStyle:applyTextStyle,
 STICKER_SHAPES:STICKER_SHAPES,STICKER_COLORS:STICKER_COLORS,stickerShape:stickerShape,burstPath:burstPath,
 rmsDb:rmsDb,detectSilences:detectSilences,applySilenceToClips:applySilenceToClips,
 mapTimelineTime:mapTimelineTime,remapRange:remapRange,SILENCE_PRESETS:SILENCE_PRESETS,
 onsetEnvelope:onsetEnvelope,detectBeats:detectBeats,selectBeatTimes:selectBeatTimes,
 gridBeats:gridBeats,tapTempoBpm:tapTempoBpm,splitClipsAtTimes:splitClipsAtTimes,
 EXPORT_PRESETS:EXPORT_PRESETS,exportPreset:exportPreset,dimsForAspect:dimsForAspect,
 resolveExportPreset:resolveExportPreset,QUALITY_LEVELS:QUALITY_LEVELS,qualityLevel:qualityLevel,
 effectiveBitrates:effectiveBitrates,estimateExportBytes:estimateExportBytes,formatBytes:formatBytes,
 slugifyName:slugifyName,exportFileName:exportFileName,coverTimes:coverTimes,wrapLines:wrapLines,
 EXPORT_ENGINES:EXPORT_ENGINES,exportEngine:exportEngine,frameCount:frameCount,frameTime:frameTime,
 pickFastCodec:pickFastCodec,exportSpeed:exportSpeed,formatSpeed:formatSpeed,
 clipStartTimes:clipStartTimes,isKeyframeFrame:isKeyframeFrame,
 CAPTION_MODELS:CAPTION_MODELS,captionModel:captionModel,
 CAPTION_POSITIONS:CAPTION_POSITIONS,captionPosition:captionPosition,
 spreadWords:spreadWords,normalizeTranscript:normalizeTranscript,
 groupCaptionWords:groupCaptionWords,regroupCues:regroupCues,
 captionAt:captionAt,shiftCues:shiftCues,srtTime:srtTime,
 cuesToSrt:cuesToSrt,cuesToVtt:cuesToVtt,parseSubtitles:parseSubtitles,
 parseSubtitleTime:parseSubtitleTime,resampleLinear:resampleLinear,
 FILLER_GROUPS:FILLER_GROUPS,fillerGroup:fillerGroup,matchWord:matchWord,
 flattenCueWords:flattenCueWords,findFillerWords:findFillerWords,
 searchTranscript:searchTranscript,CUT_TIGHTNESS:CUT_TIGHTNESS,
 cutTightness:cutTightness,mergeCutRanges:mergeCutRanges,
 planTranscriptCuts:planTranscriptCuts,remapCues:remapCues,
 OVERLAY_LAYOUTS:OVERLAY_LAYOUTS,overlayLayout:overlayLayout,
 applyOverlayLayout:applyOverlayLayout,OVERLAY_SHAPES:OVERLAY_SHAPES,
 OVERLAY_BLENDS:OVERLAY_BLENDS,overlayBlend:overlayBlend,
 OVERLAY_ANIMS:OVERLAY_ANIMS,overlayAnim:overlayAnim,
 overlayRect:overlayRect,overlayAt:overlayAt,
 overlaySourceTime:overlaySourceTime,clampOverlay:clampOverlay,
 pointInOverlay:pointInOverlay,
 KF_PROPS:KF_PROPS,KF_GROUPS:KF_GROUPS,kfProp:kfProp,kfGroup:kfGroup,
 EASINGS:EASINGS,easing:easing,easeValue:easeValue,
 kfList:kfList,kfHas:kfHas,kfBase:kfBase,kfValueAt:kfValueAt,
 kfSample:kfSample,kfApplyOverlay:kfApplyOverlay,kfUpsert:kfUpsert,
 kfRemoveAt:kfRemoveAt,kfAt:kfAt,kfTimes:kfTimes,kfTotal:kfTotal,
 kfGraph:kfGraph,kfSlice:kfSlice,kfSplit:kfSplit,kfRemap:kfRemap,
 KF_PRESETS:KF_PRESETS,kfPreset:kfPreset,kfPresetKf:kfPresetKf,
 kfApplyPreset:kfApplyPreset,
 BG_MODES:BG_MODES,BG_REPLACES:BG_REPLACES,BG_GRADIENTS:BG_GRADIENTS,
 BG_COLORS:BG_COLORS,CHROMA_PRESETS:CHROMA_PRESETS,bgGradient:bgGradient,
 defaultBg:defaultBg,normalizeBg:normalizeBg,hexToRgb:hexToRgb,
 rgbToHex:rgbToHex,chromaAlpha:chromaAlpha,despill:despill,
 applyChromaKey:applyChromaKey,maskAlpha:maskAlpha,
 applyPersonMask:applyPersonMask,
 TEMPLATE_THEMES:TEMPLATE_THEMES,templateTheme:templateTheme,
 TEMPLATE_CATEGORIES:TEMPLATE_CATEGORIES,templateCategory:templateCategory,
 filterTemplates:filterTemplates,templatePreviewModel:templatePreviewModel,
 BRAND_STYLES:BRAND_STYLES,BRAND_POSITIONS:BRAND_POSITIONS,
 normalizeBrandKit:normalizeBrandKit,brandInitials:brandInitials,
 applyBrandKit:applyBrandKit,
 TEMPLATES:TEMPLATES,templateById:templateById,
 templateDuration:templateDuration,buildTemplate:buildTemplate,
 templateSlots:templateSlots,templateProgress:templateProgress,
 replaceSlotClip:replaceSlotClip,projectToTemplate:projectToTemplate,
 instantiateTemplate:instantiateTemplate,
 DUCK_PRESETS:DUCK_PRESETS,duckPreset:duckPreset,defaultAudioFx:defaultAudioFx,
 normalizeAudioFx:normalizeAudioFx,mergeSegments:mergeSegments,
 voiceSegmentsFromCues:voiceSegmentsFromCues,
 voiceSegmentsFromSamples:voiceSegmentsFromSamples,duckGainAt:duckGainAt,
 audioStats:audioStats,normalizeGain:normalizeGain,
 LOUDNESS_TARGETS:LOUDNESS_TARGETS,loudnessTarget:loudnessTarget,
 EQ_PRESETS:EQ_PRESETS,eqPreset:eqPreset,gateEnvelope:gateEnvelope,
 gateGainAt:gateGainAt,defaultItemFx:defaultItemFx,
 normalizeItemFx:normalizeItemFx,itemFxActive:itemFxActive,
 SFX:SFX,sfxById:sfxById,
 HSL_RANGES:HSL_RANGES,LOOKS:LOOKS,lookById:lookById,
 defaultGrade:defaultGrade,normalizeGrade:normalizeGrade,
 gradeActive:gradeActive,rgbToHsl:rgbToHsl,hslToRgb:hslToRgb,
 applyLook:applyLook,sampleLut:sampleLut,applyGradeRgb:applyGradeRgb,
 bakeGradeLut:bakeGradeLut,applyLutToPixels:applyLutToPixels,
 parseCube:parseCube,lutFloatToBytes:lutFloatToBytes,
 resampleLut:resampleLut,frameStats:frameStats,
 histogramBins:histogramBins,autoEnhance:autoEnhance,
 matchColour:matchColour,
 PREVIEW_QUALITIES:PREVIEW_QUALITIES,previewQuality:previewQuality,
 previewSize:previewSize,suggestPreviewQuality:suggestPreviewQuality,
 TOUR_STEPS:TOUR_STEPS,FIRST_EDIT_PATHS:FIRST_EDIT_PATHS,
 firstEditPath:firstEditPath,firstEditState:firstEditState,
 planSlotFill:planSlotFill,
 TIMELINE_HEIGHTS:TIMELINE_HEIGHTS,timelineHeight:timelineHeight,
 normalizeTimelineLayout:normalizeTimelineLayout,
 timelineScaleFromDrag:timelineScaleFromDrag,
 PROJECT_FILE_VERSION:PROJECT_FILE_VERSION,
 projectMediaIds:projectMediaIds,buildProjectFile:buildProjectFile,
 base64ByteLength:base64ByteLength,
 validateProjectFile:validateProjectFile,
 remapProjectIds:remapProjectIds,projectFileName:projectFileName,
 recoveryDecision:recoveryDecision,perfBudget:perfBudget,
 TRACK_MODES:TRACK_MODES,trackMode:trackMode,
 TRACK_PLACEMENTS:TRACK_PLACEMENTS,trackPlacement:trackPlacement,
 TRACK_BODY_ANCHORS:TRACK_BODY_ANCHORS,trackBodyAnchor:trackBodyAnchor,
 faceAnchor:faceAnchor,poseAnchor:poseAnchor,
 pickDetection:pickDetection,grayFromRgba:grayFromRgba,
 extractPatch:extractPatch,nccAt:nccAt,nccSearch:nccSearch,
 createPatchTracker:createPatchTracker,fillTrackGaps:fillTrackGaps,
 smoothTrack:smoothTrack,decimateTrack:decimateTrack,
 trackStats:trackStats,trackToKf:trackToKf,
 normalizeTrackMeta:normalizeTrackMeta,
 trackSampleTimes:trackSampleTimes,
 REFRAME_ASPECTS:REFRAME_ASPECTS,REFRAME_MODES:REFRAME_MODES,
 REFRAME_ENGINES:REFRAME_ENGINES,reframeMode:reframeMode,
 reframeEngine:reframeEngine,aspectRatio:aspectRatio,
 cropLoss:cropLoss,normalizeReframe:normalizeReframe,
 reframeAt:reframeAt,reframeRect:reframeRect,
 saliencyFocus:saliencyFocus,
 reframeKeysFromPoints:reframeKeysFromPoints,
 sliceReframe:sliceReframe};
});
