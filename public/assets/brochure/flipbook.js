/* Brochure flipbook (/brochure). Adapted from the supplied Alphapine-Aromatics-Flipbook HTML:
   same layout, controls and page-turn engine (vendor/page-flip.min.js); pages are pre-rendered
   images (scripts/brochure-pages.mjs) instead of a PDF decoded in the browser, and the PDF
   button downloads the original brochure PDF. Config: window.BROCHURE (set by the page). */
(function(){
'use strict';
var B=window.BROCHURE||{};
var SECTIONS=B.sections||[];
var PW=595, PH=842, RATIO=PW/PH;

var $=function(id){return document.getElementById(id)};
var N=(B.pages||[]).length, pageFlip=null, portrait=false;
var pad2=function(n){return (n<10?'0':'')+n};

function setLoad(p,t){$('lbar').style.width=Math.round(p*100)+'%';if(t)$('lp').textContent=t}
function fail(msg){$('lerr').style.display='block';$('lerr').innerHTML=msg;$('lp').textContent='Could not open the catalogue'}

// --- size the book container so the whole book always fits the stage
function availBox(){var s=$('stage'),cs=getComputedStyle(s);return{w:s.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight),h:s.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)}}
function fitBook(){
  var a=availBox(), edge=window.innerWidth>760?140:0;
  portrait=(a.w-edge)<640 || a.w/a.h<1.05;
  var w;
  if(portrait){w=Math.min(a.w,a.h*RATIO)}else{w=Math.min(a.w-edge,a.h*RATIO*2)}
  w=Math.max(260,Math.floor(w));
  $('book').style.width=w+'px';
  $('bookWrap').style.width=w+'px';
  return w;
}

function buildPages(){
  var book=$('book');
  for(var i=0;i<N;i++){
    var d=document.createElement('div');d.className='page';
    if(i===0||i===N-1){d.setAttribute('data-density','hard');d.classList.add('cover')}
    d.innerHTML='<div class="ph"><i></i></div><span class="sheen"></span>';
    book.appendChild(d);
  }
  // depth: page-block edges either side and a contact shadow, positioned by decorate()
  var sh=$('bookShift');['stack l','stack r','floor','shade'].forEach(function(c){var e=document.createElement('div');e.className=c;e.setAttribute('aria-hidden','true');sh.insertBefore(e,sh.firstChild)});
  var ticks=$('ticks');for(var j=0;j<N;j++){ticks.appendChild(document.createElement('span'))}
  var g=$('grid');
  for(var k=0;k<N;k++){
    var b=document.createElement('button');b.className='th';b.setAttribute('data-p',k);
    b.innerHTML='<div class="im"><img alt="" decoding="async" data-src="'+B.pages[k].thumb+'"></div><div class="c"><b>'+pad2(k+1)+'</b><span>'+(SECTIONS[k]||'')+'</span></div>';
    b.setAttribute('aria-label','Page '+(k+1)+(SECTIONS[k]?' — '+SECTIONS[k]:''));
    b.addEventListener('click',function(){var p=+this.getAttribute('data-p');closeOv();goTo(p)});
    g.appendChild(b);
  }
}

// thumbnails load the first time the page grid opens, so they don't compete with the first pages
function loadThumbs(){$('grid').querySelectorAll('img[data-src]').forEach(function(i){i.src=i.getAttribute('data-src');i.removeAttribute('data-src')})}

// load one page image into the book; resolves either way (a failed page keeps its placeholder)
function loadPage(i){
  return new Promise(function(res){
    var el=$('book').querySelectorAll('.page')[i];
    var img=new Image();img.alt='Brochure page '+(i+1)+(SECTIONS[i]?' — '+SECTIONS[i]:'');img.decoding='async';
    img.onload=function(){if(el){var ph=el.querySelector('.ph');if(ph)ph.remove()}res(true)};
    img.onerror=function(){res(false)};
    img.src=B.pages[i].book;
    if(el)el.appendChild(img);
  });
}

function initFlip(){
  var w=fitBook();
  pageFlip=new St.PageFlip($('book'),{
    width:PW,height:PH,size:'stretch',
    minWidth:260,maxWidth:2000,minHeight:368,maxHeight:2830,
    showCover:true,usePortrait:true,autoSize:true,
    drawShadow:true,maxShadowOpacity:.26,flippingTime:900,
    mobileScrollSupport:false,swipeDistance:24,showPageCorners:true,startZIndex:0,
    disableFlipByClick:false,clickEventForward:true,useMouseEvents:true
  });
  pageFlip.loadFromHTML($('book').querySelectorAll('.page'));
  pageFlip.on('flip',update);
  pageFlip.on('changeOrientation',function(){update()});
  pageFlip.on('changeState',function(e){if(e.data==='read'){shiftFor(pageFlip.getCurrentPageIndex());decorate()}});
  pageFlip.on('changeState',function(e){if((e.data==='user_fold'||e.data==='flipping')&&!peeking)hideHint();if(e.data==='user_fold'){var i=pageFlip.getCurrentPageIndex();if(i===0)shiftFor(1);else if(i>=N-1)shiftFor(N-2)}});
  update();
}

function visiblePages(){
  if(!pageFlip)return[0];
  var i=pageFlip.getCurrentPageIndex();
  if(pageFlip.getOrientation()==='portrait')return[i];
  if(i===0)return[0];
  if(i>=N-1&&N%2===0)return[N-1];
  var l=(i%2===1)?i:i-1;
  return (l+1<N)?[l,l+1]:[l];
}

function update(){
  var v=visiblePages(),cur=v[0],last=v[v.length-1];
  $('ind').innerHTML='<b>'+(v.length>1?pad2(v[0]+1)+'–'+pad2(v[1]+1):pad2(cur+1))+'</b> / '+pad2(N);
  var frac=N>1?last/(N-1):1;$('fill').style.width=(frac*100)+'%';
  var tk=$('ticks').children;for(var i=0;i<tk.length;i++)tk[i].classList.toggle('on',i<=last);
  $('sec').textContent=SECTIONS[v.length>1?v[1]:cur]||'';
  var atStart=cur===0, atEnd=last>=N-1;
  ['bPrev','bFirst','ePrev'].forEach(function(id){$(id).disabled=atStart});
  ['bNext','bLast','eNext'].forEach(function(id){$(id).disabled=atEnd});
  var th=$('grid').children;for(var j=0;j<th.length;j++)th[j].classList.toggle('cur',v.indexOf(j)>-1);
  if($('ovRead').classList.contains('open'))fillRead();
  shiftFor(pageFlip?pageFlip.getCurrentPageIndex():0);
  decorate();
}

// page-block edges: turned leaves stack on the left, remaining ones on the right; the desk shadow sits under the visible pages
function decorate(){
  if(!pageFlip)return;
  var blk=$('book').querySelector('.stf__block');if(!blk)return;
  var R=pageFlip.getBoundsRect(), pw=R.pageWidth, land=pageFlip.getOrientation()!=='portrait';
  var ox=blk.getBoundingClientRect().left-$('bookShift').getBoundingClientRect().left, oy=blk.getBoundingClientRect().top-$('bookShift').getBoundingClientRect().top;
  var v=visiblePages(), first=v[0], last=v[v.length-1], x0, x1;
  if(!land){x0=R.left;x1=R.left+pw}
  else if(v.length===1&&first===0){x0=R.left+pw;x1=R.left+2*pw}
  else if(v.length===1){x0=R.left;x1=R.left+pw}
  else{x0=R.left;x1=R.left+2*pw}
  x0+=ox;x1+=ox;
  var T=Math.max(4,Math.min(12,Math.round(pw*.021))), span=Math.max(1,N-1);
  var rightLeft=(N-1-last)/span, leftTurned=land&&!(v.length===1&&first===0)?first/span:0;
  var wr=rightLeft>0?Math.max(2,Math.round(T*rightLeft)):0, wl=leftTurned>0?Math.max(2,Math.round(T*leftTurned)):0;
  var top=R.top+oy, h=R.height, sr=$('bookShift').querySelector('.stack.r'), sl=$('bookShift').querySelector('.stack.l'), fl=$('bookShift').querySelector('.floor');
  sr.style.cssText='left:'+x1+'px;top:'+(top+1)+'px;height:'+(h-2)+'px;width:'+wr+'px';sr.classList.toggle('on',wr>0);
  sl.style.cssText='left:'+(x0-wl)+'px;top:'+(top+1)+'px;height:'+(h-2)+'px;width:'+wl+'px';sl.classList.toggle('on',wl>0);
  fl.style.cssText='left:'+(x0+(x1-x0)*.04)+'px;width:'+((x1-x0)*.92)+'px;top:'+(top+h-22)+'px';fl.classList.add('on');
  var sd=$('bookShift').querySelector('.shade');sd.style.cssText='left:'+(x0-wl)+'px;width:'+(x1-x0+wl+wr)+'px;top:'+top+'px;height:'+h+'px';sd.classList.add('on');
}

// once, on devices with a mouse: lift the cover a little and let it settle, so it's clear the book opens
// (a short press-drag-release on the cover's corner, played through the page-turn engine's own mouse handling)
var peeked=false, touched=false, peeking=false, release=null;
// the reader's own input always wins: end the peek (cover back at rest) before their event is handled
['pointerdown','mousedown','keydown','wheel','touchstart'].forEach(function(t){window.addEventListener(t,function(e){if(!e.isTrusted)return;touched=true;if(release)release()},{capture:true,passive:true})});
function peek(){
  if(peeked||touched||!pageFlip)return;peeked=true;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||!matchMedia('(hover: hover) and (pointer: fine)').matches)return;
  if(pageFlip.getCurrentPageIndex()!==0||pageFlip.getOrientation()==='portrait')return;
  var blk=$('book').querySelector('.stf__block');if(!blk)return;
  var b=blk.getBoundingClientRect(), cx=b.right-4, cy=b.bottom-4, tgt=document.elementFromPoint(cx,cy);
  if(!tgt||!blk.contains(tgt))return;
  var D=Math.min(46,b.width*.045), path=[.1,.25,.42,.58,.72,.84,.93,1,1,1,.96,.88,.76,.6,.42,.26,.12,.04,0], k=0;
  var ev=function(type,x,y,el){(el||window).dispatchEvent(new MouseEvent(type,{clientX:x,clientY:y,bubbles:true,cancelable:true,button:0}))};
  peeking=true;ev('mousedown',cx,cy,tgt);
  release=function(){release=null;ev('mousemove',cx,cy);ev('mouseup',cx,cy);setTimeout(function(){peeking=false},900)};
  (function step(){
    if(!release)return;
    if(touched||k>=path.length){release();return}
    var f=path[k++];ev('mousemove',cx-D*f,cy-D*.55*f);setTimeout(step,30);
  })();
}

// keep a lone cover / back cover centred on screen; spreads sit centred as a pair
function shiftFor(idx){
  if(!pageFlip)return;
  var W=$('book').offsetWidth, land=pageFlip.getOrientation()!=='portrait', x=0;
  if(land){ if(idx<=0)x=-W/4; else if(idx>=N-1&&N%2===0)x=W/4; }
  $('bookShift').style.transform='translateX('+x+'px)';
  var q=land?W/4:0;
  $('eNext').style.right=(idx<=0&&land?(-64+q):-64)+'px';
  $('ePrev').style.left=(idx>=N-1&&land&&N%2===0?(-64+q):-64)+'px';
}
function targetIdx(dir){var v=visiblePages();return dir>0?Math.min(N-1,v[v.length-1]+1):Math.max(0,v[0]-1)}
function goTo(p){if(!pageFlip)return;p=Math.max(0,Math.min(N-1,p));shiftFor(p);pageFlip.flip(p,'top')}
function next(){if(!pageFlip)return;shiftFor(targetIdx(1));pageFlip.flipNext('top')}
function prev(){if(!pageFlip)return;shiftFor(targetIdx(-1));pageFlip.flipPrev('top')}

var hintT;function hideHint(){$('hint').classList.add('off')}

// overlays
var lastFocus=null;
function openOv(id){closeOv(true);lastFocus=document.activeElement;var o=$(id);o.classList.add('open');o.setAttribute('aria-hidden','false');var c=o.querySelector('[data-close]');if(c)c.focus()}
function closeOv(keepFocus){var was=false;['ovThumbs','ovRead'].forEach(function(id){if($(id).classList.contains('open'))was=true;$(id).classList.remove('open');$(id).setAttribute('aria-hidden','true')});if(was&&keepFocus!==true&&lastFocus&&lastFocus.focus)lastFocus.focus()}
function fillRead(){
  var v=visiblePages(),r=$('read');r.classList.toggle('single',v.length===1);
  // the reader uses the high-resolution page images
  r.innerHTML=v.map(function(i){return '<img alt="Brochure page '+(i+1)+'" decoding="async" src="'+B.pages[i].zoom+'">'}).join('');
  $('readTi').innerHTML='Page <em>'+v.map(function(i){return pad2(i+1)}).join('–')+'</em><small>'+(SECTIONS[v[v.length-1]]||'')+'</small>';
}
function toggleFull(){
  var d=document,el=d.documentElement;
  if(!(d.fullscreenElement||d.webkitFullscreenElement)){(el.requestFullscreen||el.webkitRequestFullscreen||function(){}).call(el)}
  else{(d.exitFullscreen||d.webkitExitFullscreen).call(d)}
}

function wire(){
  $('bNext').onclick=next;$('bPrev').onclick=prev;$('eNext').onclick=next;$('ePrev').onclick=prev;
  $('bFirst').onclick=function(){goTo(0)};$('bLast').onclick=function(){goTo(N-1)};
  $('bThumbs').onclick=function(){loadThumbs();openOv('ovThumbs')};
  $('bRead').onclick=function(){fillRead();openOv('ovRead');$('readScroll').scrollTop=0};
  $('bZoomMore').onclick=function(){var r=$('read');r.classList.toggle('zoom');$('zl').textContent=r.classList.contains('zoom')?'Fit':'Enlarge'};
  if(!(document.fullscreenEnabled||document.webkitFullscreenEnabled))$('bFull').hidden=true; // e.g. iPhone Safari
  $('bFull').onclick=toggleFull;
  document.querySelectorAll('[data-close]').forEach(function(b){b.onclick=function(){closeOv()}});
  var tr=$('track');
  function tp(e){var r=tr.getBoundingClientRect();var x=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));return Math.round(x*(N-1))}
  tr.addEventListener('click',function(e){goTo(tp(e))});
  tr.addEventListener('mousemove',function(e){var p=tp(e),r=tr.getBoundingClientRect();var l=$('tlbl');l.style.left=(p/(N-1)*r.width)+'px';l.textContent=pad2(p+1)+' · '+(SECTIONS[p]||'')});
  document.addEventListener('keydown',function(e){
    if(e.metaKey||e.ctrlKey||e.altKey)return;
    var ov=$('ovThumbs').classList.contains('open')||$('ovRead').classList.contains('open');
    if(e.key==='Escape'){closeOv();return}
    if(e.key==='f'||e.key==='F'){toggleFull();return}
    if(e.key==='g'||e.key==='G'){if(ov)closeOv();else{loadThumbs();openOv('ovThumbs')}return}
    if(e.key==='z'||e.key==='Z'){if($('ovRead').classList.contains('open'))closeOv();else{fillRead();openOv('ovRead')}return}
    if(ov&&!$('ovRead').classList.contains('open'))return;
    var t=e.target;if(t&&(t.tagName==='A'||t.tagName==='BUTTON')&&e.key===' ')return; // let Space activate the focused control
    if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' '){e.preventDefault();next()}
    else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();prev()}
    else if(e.key==='Home'){goTo(0)}else if(e.key==='End'){goTo(N-1)}
  });
  var rt;window.addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(function(){fitBook();if(pageFlip){pageFlip.update();update()}},120)});
  // keep the page-block edges glued to the book while the cover slides to centre
  $('bookShift').addEventListener('transitionend',function(e){if(e.target===this)decorate()});
}

function start(){
  wire();
  if(!N||!window.St){fail('The brochure viewer could not start. <a href="'+B.pdf+'" download>Download the PDF</a> instead.');return}
  buildPages();
  setLoad(.06,'Loading page 01 / '+pad2(N));
  // pages load in order; the book opens once the first spread is ready, the rest keep loading
  var done=0, ok=0, shown=false, FIRST=Math.min(3,N), chain=Promise.resolve();
  for(var i=0;i<N;i++)(function(i){
    chain=chain.then(function(){return loadPage(i)}).then(function(loaded){
      done++;if(loaded)ok++;
      setLoad(.06+.94*Math.min(done,FIRST)/FIRST,'Loading page '+pad2(Math.min(done+1,N))+' / '+pad2(N));
      if(!shown&&done>=FIRST){
        if(!ok){fail('The brochure pages could not be loaded. Check your connection and reload, or <a href="'+B.pdf+'" download>download the PDF</a>.');shown=true;return}
        shown=true;initFlip();
        requestAnimationFrame(function(){$('bookWrap').classList.remove('hidden');$('loader').classList.add('done');decorate()});
        setTimeout(peek,1300);
        if(matchMedia('(pointer:coarse)').matches)$('hint').textContent='Swipe or tap a page edge to turn';hintT=setTimeout(hideHint,6000);
      }
    });
  })(i);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
