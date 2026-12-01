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
    if(i===0||i===N-1)d.setAttribute('data-density','hard');
    d.innerHTML='<div class="ph"><i></i></div>';
    book.appendChild(d);
  }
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
    drawShadow:true,maxShadowOpacity:.42,flippingTime:850,
    mobileScrollSupport:false,swipeDistance:24,showPageCorners:true,startZIndex:0,
    disableFlipByClick:false,clickEventForward:true,useMouseEvents:true
  });
  pageFlip.loadFromHTML($('book').querySelectorAll('.page'));
  pageFlip.on('flip',update);
  pageFlip.on('changeOrientation',function(){update()});
  pageFlip.on('changeState',function(e){if(e.data==='read')shiftFor(pageFlip.getCurrentPageIndex())});
  pageFlip.on('changeState',function(e){if(e.data==='user_fold'||e.data==='flipping')hideHint();if(e.data==='user_fold'){var i=pageFlip.getCurrentPageIndex();if(i===0)shiftFor(1);else if(i>=N-1)shiftFor(N-2)}});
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
        requestAnimationFrame(function(){$('bookWrap').classList.remove('hidden');$('loader').classList.add('done')});
        if(matchMedia('(pointer:coarse)').matches)$('hint').textContent='Swipe or tap a page edge to turn';hintT=setTimeout(hideHint,6000);
      }
    });
  })(i);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
