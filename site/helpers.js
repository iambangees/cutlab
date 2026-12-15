(function(root,factory){if(typeof module!=='undefined'&&module.exports)module.exports=factory();else root.CutHelpers=factory();})(typeof self!=='undefined'?self:this,function(){
'use strict';
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function fmtTime(s){s=Math.max(0,s||0);var m=Math.floor(s/60),sec=Math.floor(s%60),cs=Math.floor((s%1)*10);return m+':'+String(sec).padStart(2,'0')+'.'+cs;}
function clipDur(c){return Math.max(0.1,((c.trimEnd-c.trimStart)/(c.speed||1)));}
function totalDur(clips){return clips.reduce(function(a,c){return a+clipDur(c);},0);}
function clipAt(clips,t){var acc=0;for(var i=0;i<clips.length;i++){var d=clipDur(clips[i]);if(t<acc+d||i===clips.length-1)return{clip:clips[i],index:i,start:acc,local:clamp(t-acc,0,d),dur:d};acc+=d;}return null;}
function sourceTime(c,local){return c.trimStart+local*(c.speed||1);}
function splitClip(c,local,newId){var st=sourceTime(c,local);if(st<=c.trimStart+0.05||st>=c.trimEnd-0.05)return null;
 var a=Object.assign({},c,{trimEnd:st});var b=Object.assign({},c,{id:newId,trimStart:st});return[a,b];}
function trimClip(c,edge,deltaSec){var n=Object.assign({},c);var d=deltaSec*(c.speed||1);
 if(edge==='left')n.trimStart=clamp(c.trimStart+d,0,c.trimEnd-0.2);
 else n.trimEnd=clamp(c.trimEnd+d,c.trimStart+0.2,c.duration||c.trimEnd);
 return n;}
var PRESETS={none:{b:1,c:1,s:1},vivid:{b:1.05,c:1.15,s:1.5},mono:{b:1,c:1.1,s:0},warm:{b:1.05,c:1.05,s:1.2,sepia:.35},cool:{b:1,c:1.05,s:1.1,hue:15},vintage:{b:1.02,c:.9,s:.75,sepia:.55}};
function filterString(c){var p=PRESETS[c.preset]||PRESETS.none;var adj=c.adj||{};
 var b=p.b*(adj.b==null?1:adj.b),ct=p.c*(adj.c==null?1:adj.c),s=p.s*(adj.s==null?1:adj.s);
 var parts=['brightness('+b.toFixed(3)+')','contrast('+ct.toFixed(3)+')','saturate('+s.toFixed(3)+')'];
 if(p.sepia)parts.push('sepia('+p.sepia+')');if(p.hue)parts.push('hue-rotate('+p.hue+'deg)');
 if(adj.blur)parts.push('blur('+adj.blur+'px)');
 return parts.join(' ');}
function transitionMix(local,dur,type,td){td=td||0.5;if(!type||type==='none'||local<dur-td)return null;
 var p=clamp((local-(dur-td))/td,0,1);return{type:type,p:p};}
function textAnim(anim,local,dur){var pIn=clamp(local/0.4,0,1),pOut=clamp((dur-local)/0.3,0,1);var o=Math.min(pIn,pOut);
 if(anim==='fade')return{opacity:o,scale:1,dy:0,chars:1};
 if(anim==='pop'){var s=local<0.4?0.6+0.4*(1-Math.pow(1-pIn,3))+Math.sin(pIn*Math.PI)*0.12:1;return{opacity:o,scale:s,dy:0,chars:1};}
 if(anim==='slide')return{opacity:o,scale:1,dy:(1-pIn)*40,chars:1};
 if(anim==='typewriter')return{opacity:Math.min(1,pOut+0.2),scale:1,dy:0,chars:clamp(local/1.2,0,1)};
 return{opacity:1,scale:1,dy:0,chars:1};}
function aspectSize(aspect,res){var base=res||720;var map={'9:16':[base*9/16,base],'16:9':[base,base*9/16],'1:1':[base,base],'4:5':[base*4/5,base]};
 var v=map[aspect]||map['9:16'];return{w:Math.round(v[0]/2)*2,h:Math.round(v[1]/2)*2};}
function coverRect(sw,sh,dw,dh,zoom){zoom=zoom||1;var scale=Math.max(dw/sw,dh/sh)*zoom;var w=sw*scale,h=sh*scale;
 return{x:(dw-w)/2,y:(dh-h)/2,w:w,h:h};}
function fadeGain(local,dur,fi,fo){var g=1;if(fi>0)g=Math.min(g,clamp(local/fi,0,1));if(fo>0)g=Math.min(g,clamp((dur-local)/fo,0,1));return g;}
function snapTime(t,points,thresh){var best=t,bd=thresh||0.15;points.forEach(function(p){var d=Math.abs(p-t);if(d<bd){bd=d;best=p;}});return best;}
function uid(){return 'id'+Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-4);}
return{clamp:clamp,fmtTime:fmtTime,clipDur:clipDur,totalDur:totalDur,clipAt:clipAt,sourceTime:sourceTime,splitClip:splitClip,trimClip:trimClip,filterString:filterString,PRESETS:PRESETS,transitionMix:transitionMix,textAnim:textAnim,aspectSize:aspectSize,coverRect:coverRect,fadeGain:fadeGain,snapTime:snapTime,uid:uid};
});
