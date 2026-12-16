(function(){
  var OWNER='Jolie-Design', REPO='jolie-design.github.io', BRANCH='main';
  var API='https://api.github.com/repos/'+OWNER+'/'+REPO;
  var RAW='https://raw.githubusercontent.com/'+OWNER+'/'+REPO+'/'+BRANCH+'/';
  var SECS=[{id:'fruit',he:'מגשים מעוצבים',tab:'מגשים'},{id:'carving',he:'גילוף אומנותי',tab:'גילוף'},{id:'flowers',he:'פרחים',tab:'פרחים'},{id:'workshops',he:'סדנאות',tab:'סדנאות'}];
  var token=''; try{token=localStorage.getItem('jd-admin-token')||''}catch(e){}
  var cat=null, tree=null, inbox=[], cur='fruit', busy=false, pollT=null, ups=[];
  var onlyPend=false, bgCmp=false; // filter: only designs waiting for approval · show every photo with and without background
  var $=function(id){return document.getElementById(id)};

  // ---------- utils
  function toast(msg,err){var t=$('toast');t.textContent=msg;t.className='toast'+(err?' err':'');t.hidden=false;clearTimeout(t._t);t._t=setTimeout(function(){t.hidden=true},err?6000:3000)}
  function open(id){$(id).hidden=false;document.body.style.overflow='hidden'}
  function close(id){$(id).hidden=true;document.body.style.overflow=''}
  document.addEventListener('click',function(e){var c=e.target.closest&&e.target.closest('[data-close]');if(c)close(c.getAttribute('data-close'));
    if(e.target.classList&&e.target.classList.contains('sheet')&&e.target.id!=='setup')close(e.target.id)});
  function el(tag,attrs,kids){var e=document.createElement(tag);for(var k in attrs){if(attrs[k]==null)continue;if(k==='text')e.textContent=attrs[k];else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),attrs[k]);else e.setAttribute(k,attrs[k])}(kids||[]).forEach(function(c){if(c)e.appendChild(c)});return e}
  function b64utf8(s){var bytes=new TextEncoder().encode(s),bin='';for(var i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(bin)}
  function utf8b64(b){var bin=atob(b.replace(/\n/g,'')),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new TextDecoder().decode(u)}
  function blobB64(blob){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result).split(',')[1])};r.onerror=rej;r.readAsDataURL(blob)})}

  var ICONS={star:'<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
    starOn:'<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="currentColor"/>',
    up:'<path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    down:'<path d="M12 5v14M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    edit:'<path d="M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>',
    trash:'<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    bg:'<rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 16l5-5 4 4 3-3 5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'};
  function svgIcon(n){var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.innerHTML=ICONS[n];return s}
  function ibtn(icon,label,fn,cls,disabled){var b=el('button',{type:'button','class':'ib'+(cls?' '+cls:''),'aria-label':label,title:label,disabled:disabled?'':null,onclick:fn},[svgIcon(icon)]);return b}
  // ---------- GitHub API
  function gh(path,opt){
    opt=opt||{};
    return fetch(path.indexOf('http')===0?path:API+path,{method:opt.method||'GET',cache:'no-store',
      headers:{'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},
      body:opt.body?JSON.stringify(opt.body):undefined}).then(function(r){
        if(r.status===401){throw Object.assign(new Error('המפתח לא תקין או שפג תוקפו'),{auth:true})}
        if(!r.ok){return r.text().then(function(t){var e=new Error('GitHub '+r.status+': '+t.slice(0,140));e.status=r.status;throw e})}
        return r.status===204?null:r.json()});
  }
  function head(){return gh('/git/ref/heads/'+BRANCH).then(function(r){return gh('/git/commits/'+r.object.sha).then(function(c){return {commit:r.object.sha,tree:c.tree.sha}})})}
  function loadState(){ // latest commit, then its file list + catalog in parallel
    return gh('/git/ref/heads/'+BRANCH).then(function(r){var sha=r.object.sha;
      return Promise.all([gh('/git/trees/'+sha+'?recursive=1'),gh('/contents/catalog.json?ref='+sha)]).then(function(res){
        var t={}; res[0].tree.forEach(function(n){if(n.type==='blob')t[n.path]=n.sha});
        tree=t; swapped={}; cat=JSON.parse(utf8b64(res[1].content));
        inbox=Object.keys(tree).filter(function(p){return /^inbox\/.+\.json$/.test(p)});
        try{localStorage.setItem('jd-admin-cache',JSON.stringify({cat:cat,tree:tree}))}catch(e){}
        return {commit:sha};
      });
    });
  }
  // one atomic commit: files = {path: {b64}|{text}|null(delete)}; mutate(cat) edits the catalog (optional)
  function commit(message,files,mutate,attempt,prep){
    attempt=attempt||0;
    return head().then(function(h){
      var catP = (mutate||prep) ? gh('/git/trees/'+h.tree+'?recursive=1').then(function(t){
          tree={}; t.tree.forEach(function(n){if(n.type==='blob')tree[n.path]=n.sha});
          if(prep) return prep(files,tree);
          return gh('/git/blobs/'+tree['catalog.json']).then(function(b){var c=JSON.parse(utf8b64(b.content));mutate(c);cat=c;files['catalog.json']={text:JSON.stringify(c,null,2)+'\n'}})
        }) : Promise.resolve();
      return catP.then(function(){
        var paths=Object.keys(files), entries=[];
        return paths.reduce(function(p,path){return p.then(function(){
          var f=files[path];
          if(f===null){ if(tree&&tree[path]) entries.push({path:path,mode:'100644',type:'blob',sha:null}); return; }
          if(f.sha){ entries.push({path:path,mode:'100644',type:'blob',sha:f.sha}); return; }
          return gh('/git/blobs',{method:'POST',body:f.b64?{content:f.b64,encoding:'base64'}:{content:b64utf8(f.text),encoding:'base64'}})
            .then(function(r){entries.push({path:path,mode:'100644',type:'blob',sha:r.sha})});
        })},Promise.resolve()).then(function(){
          if(!entries.length) return null;
          return gh('/git/trees',{method:'POST',body:{base_tree:h.tree,tree:entries}})
            .then(function(t){return gh('/git/commits',{method:'POST',body:{message:message,tree:t.sha,parents:[h.commit]}})})
            .then(function(c){return gh('/git/refs/heads/'+BRANCH,{method:'PATCH',body:{sha:c.sha,force:false}})});
        });
      });
    }).catch(function(e){
      if((e.status===422||e.status===409)&&attempt<3){return new Promise(function(r){setTimeout(r,1500)}).then(function(){return commit(message,files,mutate,attempt+1,prep)})}
      throw e;
    });
  }

  // ---------- rendering
  function secOf(c,id){return c.sections.filter(function(s){return s.id===id})[0]}
  function findItem(c,img){var r=null;c.sections.forEach(function(s){s.items.forEach(function(it,i){if(it.img===img)r={sec:s,it:it,i:i}})});return r}
  function subsOf(secId){var s=cat&&secOf(cat,secId);return (s&&s.subs)||[]}
  function subName(secId,id){var r='';subsOf(secId).forEach(function(x){if(x.id===id)r=x.he});return r}
  function fillSub(sel,secId,val){sel.innerHTML='';var subs=subsOf(secId);sel.hidden=!subs.length;if(sel.previousSibling&&sel.previousSibling.tagName==='LABEL')sel.previousSibling.hidden=!subs.length;
    subs.forEach(function(x){sel.appendChild(el('option',{value:x.id,text:x.he}))});if(subs.length)sel.value=val&&subs.some(function(x){return x.id===val})?val:subs[0].id}
  function sizesOf(secId){var s=cat&&secOf(cat,secId);return (s&&s.sizes)||[]}
  function sizeName(secId,id){var r='';sizesOf(secId).forEach(function(z){if(z.id===id)r=z.he+(z.note&&z.note.he?' · '+z.note.he.replace(/^ל־/,''):'')});return r}
  function fillSize(sel,secId,val,lab){sel.innerHTML='';var zs=sizesOf(secId);sel.hidden=!zs.length;if(lab)lab.hidden=!zs.length;
    sel.appendChild(el('option',{value:'',text:'— בלי גודל —'}));
    zs.forEach(function(z){sel.appendChild(el('option',{value:z.id,text:z.he+(z.note&&z.note.he?' ('+z.note.he+')':'')}))});
    sel.value=zs.some(function(z){return z.id===val})?val:''}
  // ---------- designs: one card per design. Extra photos of the same design carry item.of = the main photo's id
  function mainOfIt(sec,it){if(!it.of||it.of===it.img)return null;var m=null;sec.items.forEach(function(x){if(x.img===it.of)m=x});return (m&&!m.of)?m:null}
  var rc=null; // per-render cache of designs per section
  function groupsOf(sec){if(rc&&rc.has(sec))return rc.get(sec);var r=groupsOf0(sec);if(rc)rc.set(sec,r);return r}
  function groupsOf0(sec){var g=[],by={};sec.items.forEach(function(it){if(!mainOfIt(sec,it)){var o={main:it,views:[]};by[it.img]=o;g.push(o)}});
    sec.items.forEach(function(it){var m=mainOfIt(sec,it);if(m)by[m.img].views.push(it)});return g}
  function groupOf(sec,img){return groupsOf(sec).filter(function(g){return g.main.img===img||g.views.some(function(v){return v.img===img})})[0]}
  function flatten(sec,gs){sec.items=[];gs.forEach(function(g){sec.items.push(g.main);g.views.forEach(function(v){sec.items.push(v)})})}
  function allImgs(g){return [g.main.img].concat(g.views.map(function(v){return v.img}))}
  function mJoin(c,secId,mainId,ids){ // put ids (photos or whole designs) into mainId's design
    var sec=secOf(c,secId);if(!sec)return;var gs=groupsOf(sec),main=gs.filter(function(g){return allImgs(g).indexOf(mainId)>=0})[0];if(!main)return;
    if(main.main.img!==mainId){mMakeMain(c,secId,mainId);gs=groupsOf(sec);main=gs.filter(function(g){return g.main.img===mainId})[0]}
    var add=[];
    gs=gs.filter(function(g){if(g===main)return true;
      if(ids.indexOf(g.main.img)>=0){add=add.concat([g.main],g.views);return false}
      g.views=g.views.filter(function(v){if(ids.indexOf(v.img)>=0){add.push(v);return false}return true});return true});
    add.forEach(function(v){v.of=mainId;main.views.push(v);if(sec.cover===v.img)sec.cover=mainId;if(sec.pendingCover===v.img)delete sec.pendingCover});
    delete main.main.of;flatten(sec,gs)}
  function mSplit(c,secId,img){var sec=secOf(c,secId);if(!sec)return;var out=[];
    groupsOf(sec).forEach(function(g){out.push(g);var v=g.views.filter(function(x){return x.img===img})[0];
      if(v){g.views.splice(g.views.indexOf(v),1);delete v.of;['sub','size'].forEach(function(k){if(g.main[k]!=null)v[k]=g.main[k]});out.push({main:v,views:[]})}});
    flatten(sec,out)}
  function mMakeMain(c,secId,img){var sec=secOf(c,secId);if(!sec)return;var gs=groupsOf(sec);
    gs.forEach(function(g){var v=g.views.filter(function(x){return x.img===img})[0];if(!v)return;var old=g.main;
      g.views.splice(g.views.indexOf(v),1);g.views.unshift(old);g.main=v;delete v.of;g.views.forEach(function(x){x.of=v.img});
      ['he','fr','sub','size'].forEach(function(k){if(old[k]!=null)v[k]=old[k];else delete v[k]});
      if(sec.cover===old.img)sec.cover=v.img;if(sec.pendingCover===old.img)sec.pendingCover=v.img});
    flatten(sec,gs)}
  function hintKey(h){return h.sec+':'+h.ids.join(',')}
  function liveHints(c,secId){var sec=secOf(c,secId);if(!sec)return [];
    return (c.hints||[]).filter(function(h){if(h.sec!==secId)return false;var ids=h.ids.filter(function(id){return sec.items.some(function(x){return x.img===id})});
      if(ids.length<2)return false;var g=groupOf(sec,ids[0]);return !ids.every(function(id){return g&&allImgs(g).indexOf(id)>=0})})}
  function coverOf(s){var ok=s.items.filter(function(it){return !it.status&&!mainOfIt(s,it)});if(!ok.length)return null;var c=ok.filter(function(it){return it.img===s.cover})[0];return (c||ok[0]).img}
  var swapped={}; // background switched, files not swapped on GitHub yet: show each version from where it still is
  function mainKey(id,w){return swapped[id]?altKey(id,w):'images/'+id+'-'+w+'.webp'}
  function imgUrl(id){var k=mainKey(id,600);return RAW+k+'?v='+(tree&&tree[k]||'').slice(0,8)}
  function bigUrl(id){var k=mainKey(id,1200);return tree&&tree[k]?RAW+k+'?v='+tree[k].slice(0,8):(tree&&tree['originals/'+id+'.jpg']?RAW+'originals/'+id+'.jpg':imgUrl(id))}
  function altKey(id,w){return 'images/'+id+'.alt-'+w+'.webp'}
  function otherKey(id,w){return swapped[id]?'images/'+id+'-'+w+'.webp':altKey(id,w)}
  function hasAlt(id){return !!(tree&&tree[altKey(id,600)]&&tree[altKey(id,1200)])}
  function altUrl(id){var k=otherKey(id,600);return RAW+k+'?v='+(tree[k]||'').slice(0,8)}
  // both background versions side by side; tapping the other one switches at once (just swaps the files, no processing)
  function cmpRow(id,title){var f=findItem(cat,id);if(!f||!hasAlt(id))return null;var cur=f.it.mode==='photo'?'photo':'cutout';
    function tile(mode){var on=mode===cur,src=on?imgUrl(id):altUrl(id);
      var t=el('button',{type:'button','class':'cmpt'+(on?' on':''),'aria-pressed':on?'true':'false',onclick:function(){if(!on)swapMode(id)}},
        [el('img',{src:src,alt:'',loading:'lazy'}),el('span',{'class':'lbl',text:(on?'✓ ':'')+(mode==='photo'?'עם הרקע':'בלי רקע')}),
         el('span',{'class':'zoombtn',role:'button','aria-label':'הגדלה',onclick:function(e){e.stopPropagation();zList=[id];zI=0;$('zoom').hidden=false;document.body.style.overflow='hidden';$('zoom').classList.remove('zbig');$('zImg').src=on?bigUrl(id):RAW+otherKey(id,1200)+'?v='+(tree[otherKey(id,1200)]||'').slice(0,8);$('zP').hidden=$('zN').hidden=$('zC').hidden=true}},[document.createTextNode('🔍')])]);
      return t}
    return el('div',{'class':'cmp'},[title?el('p',{text:title}):null,tile('cutout'),tile('photo')])}
  function swapMode(id){var f=findItem(cat,id);if(!f||swapped[id])return; // one switch at a time per photo
    var to=f.it.mode==='photo'?'cutout':'photo',files={};
    [600,1200].forEach(function(w){var m='images/'+id+'-'+w+'.webp',a=altKey(id,w);files[m]={sha:tree[a]};files[a]={sha:tree[m]}});
    swapped[id]=true;
    change(id,'Show '+id+(to==='photo'?' with its background':' without background'),function(c){var g=findItem(c,id);if(g){g.it.mode=to;if(to==='photo')delete g.it.cut}},{files:files,reload:true})}
  // ---------- zoom: tap a photo to see it big; tap again (or pinch) to zoom in; arrows/swipe for the design's other photos
  var zList=[],zI=0;
  function zoomOpen(list,i){zList=list.filter(Boolean);if(!zList.length)return;zI=i||0;zShow();$('zoom').hidden=false;document.body.style.overflow='hidden'}
  function zShow(){var z=$('zoom');z.classList.remove('zbig');$('zImg').src=bigUrl(zList[zI]);var many=zList.length>1;$('zP').hidden=$('zN').hidden=$('zC').hidden=!many;$('zC').textContent=(zI+1)+' / '+zList.length}
  function zClose(){$('zoom').hidden=true;if([].every.call(document.querySelectorAll('.sheet'),function(x){return x.hidden}))document.body.style.overflow=''}
  function zStep(d){if(zList.length<2)return;zI=(zI+d+zList.length)%zList.length;zShow()}
  function zoomBtn(list,i){return el('span',{'class':'zoombtn',role:'button','aria-label':'הגדלה',onclick:function(e){e.stopPropagation();e.preventDefault();zoomOpen(list,i)}},[(function(){var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.innerHTML='<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5L21 21M10.5 7.5v6M7.5 10.5h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';return s})()])}
  $('zX').onclick=zClose;$('zP').onclick=function(e){e.stopPropagation();zStep(-1)};$('zN').onclick=function(e){e.stopPropagation();zStep(1)};
  $('zImg').onclick=function(e){e.stopPropagation();var z=$('zoom'),w=$('zWrap'),r=this.getBoundingClientRect(),fx=(e.clientX-r.left)/r.width,fy=(e.clientY-r.top)/r.height;
    z.classList.toggle('zbig');if(z.classList.contains('zbig'))requestAnimationFrame(function(){w.scrollLeft=fx*w.scrollWidth-w.clientWidth/2;w.scrollTop=fy*w.scrollHeight-w.clientHeight/2})};
  $('zWrap').onclick=function(e){if(e.target===this)zClose()};
  document.addEventListener('keydown',function(e){if($('zoom').hidden)return;if(e.key==='Escape')zClose();if(e.key==='ArrowLeft')zStep(1);if(e.key==='ArrowRight')zStep(-1)});
  (function(){var sx=0,sy=0,t=false;var z=$('zoom');
    z.addEventListener('touchstart',function(e){t=e.touches.length===1&&!z.classList.contains('zbig');if(t){sx=e.touches[0].clientX;sy=e.touches[0].clientY}},{passive:true});
    z.addEventListener('touchend',function(e){if(!t)return;t=false;var c=e.changedTouches[0],dx=c.clientX-sx,dy=c.clientY-sy;
      if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy))zStep(dx>0?1:-1);else if(dy>90&&Math.abs(dy)>Math.abs(dx))zClose()},{passive:true})})();
  function isPend(sec,g){return g.main.status==='pending'||g.views.some(function(v){return v.status==='pending'})}
  function pendCount(sec){return groupsOf(sec).filter(function(g){return isPend(sec,g)}).length}
  function renderTools(){var t=$('tools');t.innerHTML='';var total=0;cat.sections.forEach(function(s){total+=pendCount(s)});
    if(!total&&onlyPend)onlyPend=false;
    function chip(on,text,fn){return el('button',{type:'button','class':on?'on':'','aria-pressed':on?'true':'false',onclick:fn},[el('span',{'class':'bx',text:'✓'}),document.createTextNode(text)])}
    if(total||onlyPend){var pc=chip(onlyPend,total+' מחכים לאישור',function(){setPend(!onlyPend)});pc.classList.add('pendchip');t.appendChild(pc)}
    t.appendChild(chip(bgCmp,'עם / בלי רקע',function(){bgCmp=!bgCmp;render()}))}
  function setPend(v){onlyPend=v;if(v){var sec=secOf(cat,cur);if(!pendCount(sec)){var first=SECS.filter(function(x){var s=secOf(cat,x.id);return s&&pendCount(s)})[0];if(first)cur=first.id}}render();window.scrollTo(0,0)}
  function renderSegs(){
    var n=$('segs'); n.innerHTML='';
    SECS.forEach(function(s){var sec=secOf(cat,s.id); var cnt=sec?(onlyPend?pendCount(sec):groupsOf(sec).length):0;
      n.appendChild(el('button',{type:'button','class':s.id===cur?'on':'',onclick:function(){cur=s.id;render()}},[document.createTextNode(s.tab||s.he),el('span',{'class':'cnt',text:'('+cnt+')'})]))});
  }
  function render(){
    if(!cat) return;
    rc=new WeakMap();try{render0()}finally{rc=null}
  }
  function render0(){
    renderTools(); renderSegs();
    var sec=secOf(cat,cur), list=$('list'); list.innerHTML='';
    var cov=coverOf(sec), allG=groupsOf(sec), gs=onlyPend?allG.filter(function(g){return isPend(sec,g)}):allG;
    $('hint').textContent = '';
    var frag=document.createDocumentFragment();
    var hs=liveHints(cat,cur);
    if(hs.length){var hb=el('div',{'class':'hint-card'},[el('p',{},[document.createTextNode(hs.length>1?'הצעות: נראה שאלה אותם עיצובים מכמה זוויות':'הצעה: נראה שזה אותו עיצוב מכמה זוויות'),
      el('small',{text:'"כן" – באתר יופיע עיצוב אחד עם כל התמונות. לחיצה על תמונה מורידה אותה מההצעה.'})])]);
      hs.forEach(function(h){hb.appendChild(hintCard(h))});frag.appendChild(hb)}
    if(!gs.length){frag.appendChild(el('div',{'class':'empty',text:onlyPend?'אין כאן תמונות שממתינות לאישור.':'אין עדיין תמונות בקטגוריה הזו. לחצו על "הוספת תמונות".'}));}
    gs.forEach(function(g,i){
      var it=g.main, st=it.status, he=it.he||['',''], fr=it.fr||['',''];
      var th=el('div',{'class':'th',role:'button','aria-label':'הגדלת התמונה',onclick:function(){zoomOpen(allImgs(g),0)}},[ st==='error'?null:el('img',{src:imgUrl(it.img),alt:'',loading:i<4?'eager':'lazy',decoding:'async',width:'600',height:'600'}) ]);
      if(st && tree['originals/'+it.img+'.jpg']) th.appendChild(el('img',{'class':'orig',src:RAW+'originals/'+it.img+'.jpg',alt:'מקור',loading:'lazy'}));
      if(g.views.length) th.appendChild(el('span',{'class':'nv',text:(g.views.length+1)+' תמונות'}));
      if(st!=='error') th.appendChild(el('button',{type:'button','class':'addv','aria-label':'להוסיף זווית (עוד תמונה של העיצוב)',onclick:function(e){e.stopPropagation();pickOpen(it.img)}},[el('b',{text:'+'}),document.createTextNode('זווית')]));
      var badges=el('div',{'class':'badges'});
      if(st==='pending') badges.appendChild(el('span',{'class':'b pend',text:'ממתין לאישור'}));
      if(st==='error') badges.appendChild(el('span',{'class':'b errb',text:'העיבוד נכשל'}));
      if(it.size&&sizeName(cur,it.size)) badges.appendChild(el('span',{'class':'b size',title:sizeName(cur,it.size),text:sizeName(cur,it.size).split(' · ')[0]}));
      else if(sizesOf(cur).length&&!st) badges.appendChild(el('span',{'class':'b nosize',text:'בלי גודל'}));
      if(st==='pending'&&it.cut&&it.mode!=='photo') badges.appendChild(el('span',{'class':'b cutb',text:'הצילום חותך את העיצוב בשוליים – אולי עדיף עם הרקע'}));
      if(st==='pending'&&it.cut&&it.mode!=='photo') badges.style.flexWrap='wrap';
      var info=el('div',{'class':'info'},[el('p',{'class':'nm',title:(he[0]||'')+(fr[0]?' · '+fr[0]:''),text:he[0]||'(ללא שם)'}), badges]);
      // the other photos of this design + "add angle"
      var strip=el('div',{'class':'views'});
      g.views.forEach(function(v){strip.appendChild(el('button',{type:'button','class':'vt'+(v.status==='pending'?' pend':v.status==='error'?' err':''),'aria-label':'תמונה נוספת של העיצוב',onclick:function(){viewOpen(v.img)}},
        [v.status==='error'?null:el('img',{src:imgUrl(v.img),alt:'',loading:'lazy',decoding:'async'})]))});
      var pendViews=g.views.filter(function(v){return v.status==='pending'}).length, pendRow=null;
      if(!st&&pendViews) pendRow=el('div',{'class':'pendrow'},[el('button',{type:'button',text:'✓ לפרסם '+(pendViews>1?pendViews+' תמונות חדשות':'תמונה חדשה')+' של העיצוב',onclick:function(){approveGroup(it.img)}})]);
      var acts=el('div',{'class':'acts'});
      var hasOrig=!!tree['originals/'+it.img+'.jpg'];
      if(st==='pending'){
        acts.appendChild(el('button',{type:'button','class':'pri',text:'✓ לפרסם',onclick:function(){approveGroup(it.img)}}));
        if(hasOrig&&!hasAlt(it.img)) acts.appendChild(el('button',{type:'button','class':(it.cut&&it.mode!=='photo')?'sug':null,text:it.mode==='photo'?'הסרת רקע':'עם הרקע',onclick:function(){reprocess(it.img,it.mode==='photo'?'cutout':'photo')}}));
      } else if(st==='error'){
        if(hasOrig) acts.appendChild(el('button',{type:'button','class':'pri',text:'עם הרקע',onclick:function(){reprocess(it.img,'photo')}}));
      } else {
        var isCov=it.img===cov, ai=allG.indexOf(g); acts.className='acts row1';
        th.appendChild(ibtn(isCov?'starOn':'star',isCov?'התמונה הראשית בדף הבית':'לקבוע כתמונה הראשית בדף הבית',function(e){e.stopPropagation();if(!isCov)setCover(it.img)},'cov'+(isCov?' on':'')));
        if(!onlyPend){
          acts.appendChild(ibtn('up','להזיז למעלה',function(){move(it.img,-1)},null,ai===0));
          acts.appendChild(ibtn('down','להזיז למטה',function(){move(it.img,1)},null,ai===allG.length-1));
        }
      }
      acts.appendChild(ibtn('edit','עריכה',function(){editOpen(it.img)}));
      acts.appendChild(ibtn('trash','מחיקה',function(){remove(it.img)},'del'));
      var busyG=allImgs(g).some(function(x){return savingIds[x]}), fl=allImgs(g).indexOf(flashId)>=0;
      var cmp=null;
      if(bgCmp){cmp=el('div',{'class':'cmpall'});allImgs(g).forEach(function(x,k){
          var r=cmpRow(x,g.views.length?(k===0?'תמונה ראשית':'זווית '+(k+1)):'');
          cmp.appendChild(r||el('p',{'class':'none',text:(g.views.length?(k===0?'תמונה ראשית':'זווית '+(k+1))+': ':'')+(tree['originals/'+x+'.jpg']?'הגרסה השנייה בהכנה – תופיע כאן בעוד כמה דקות':'אין צילום מקורי של התמונה הזו (מהאתר הישן), אז אין גרסה עם רקע. אפשר להעלות אותה מחדש.')}))})}
      else if(st==='pending') cmp=cmpRow(it.img,'איך להציג? לחצו על הגרסה שמתאימה');
      frag.appendChild(el('div',{'class':'it'+(st?' '+st:'')+(cmp?' wide':'')+(busyG?' saving':'')+(fl?' flash':''),'data-img':it.img},[th,info,g.views.length?strip:null,cmp,pendRow,acts].filter(Boolean)));
    });
    list.appendChild(frag);
    banner(); flashId=null;
  }
  // "these look like the same design" – suggested groups, confirmed (or not) by the owners
  function hintCard(h){
    var sec=secOf(cat,h.sec), ids=h.ids.filter(function(id){return sec.items.some(function(x){return x.img===id})}), on={};
    ids.forEach(function(id){on[id]=1});
    var row=el('div',{'class':'hrow'}), yes, tiles={};
    function chosen(){return ids.filter(function(id){return on[id]})}
    function mainPick(c){return c.filter(function(id){var f=findItem(cat,id);return f&&!f.it.status})[0]||c[0]} // a published photo leads the design
    function upd(){var c=chosen(),m0=mainPick(c);yes.disabled=c.length<2;yes.textContent=c.length<2?'צריך לפחות 2':'כן, עיצוב אחד';
      ids.forEach(function(id){var t=tiles[id];t.classList.toggle('on',!!on[id]);var m=t.querySelector('.mainlbl');if(m)m.remove();if(id===m0)t.appendChild(el('span',{'class':'mainlbl',text:'ראשית'}))})}
    ids.forEach(function(id){var t=el('button',{type:'button','class':'ht on','aria-label':'תמונה בהצעה',onclick:function(){on[id]=!on[id];upd()}},[el('img',{src:imgUrl(id),alt:'',loading:'lazy'}),el('span',{'class':'tick',text:'✓'}),zoomBtn(ids,ids.indexOf(id))]);tiles[id]=t;row.appendChild(t)});
    yes=el('button',{type:'button','class':'yes',onclick:function(){var c=chosen();if(c.length<2)return;var m0=mainPick(c);
      change(m0,'Group photos into one design',function(cc){mJoin(cc,h.sec,m0,c);cc.hints=(cc.hints||[]).filter(function(x){return hintKey(x)!==hintKey(h)})})}});
    var no=el('button',{type:'button',text:'לא',onclick:function(){change(null,'Dismiss suggestion',function(cc){cc.hints=(cc.hints||[]).filter(function(x){return hintKey(x)!==hintKey(h)})})}});
    var card=el('div',{'class':'hint1'},[row,el('div',{'class':'hbtns'},[yes,no])]);
    upd(); return card;
  }
  // one photo of a design (not the main one)
  function viewOpen(id){var f=findItem(cat,id);if(!f)return;var g=groupOf(f.sec,id),v=f.it,secId=f.sec.id,acts=$('vActs');acts.innerHTML='';
    $('vImg').src=v.status==='error'?(RAW+'originals/'+id+'.jpg'):imgUrl(id);
    var gi=allImgs(g);$('vImg').onclick=function(){zoomOpen(gi,gi.indexOf(id))};
    $('vNote').textContent=v.status==='pending'?'התמונה הזו עדיין לא מופיעה באתר – ממתינה לאישור.':v.status==='error'?'העיבוד של התמונה נכשל.':'';
    function b(cls,text,fn){acts.appendChild(el('button',{type:'button','class':cls,text:text,onclick:function(){close('vsheet');fn()}}))}
    if(v.status==='pending') b('pri','✓ לפרסם את התמונה',function(){approve(id)});
    if(v.status!=='error') b(v.status==='pending'?'':'pri','★ להפוך לתמונה הראשית של העיצוב',function(){change(id,'Main photo of design '+id,function(c){mMakeMain(c,secId,id)})});
    var vc=cmpRow(id,'רקע: לחצו על הגרסה שמתאימה');if(vc){vc.addEventListener('click',function(e){if(e.target.closest('.cmpt:not(.on)')&&!e.target.closest('.zoombtn'))close('vsheet')},true);acts.appendChild(vc)}
    else if(tree&&tree['originals/'+id+'.jpg']) b('',v.mode==='photo'?'↺ לנסות שוב הסרת רקע':'להציג עם הרקע המקורי',function(){reprocess(id,v.mode==='photo'?'cutout':'photo')});
    b('','להוציא מהעיצוב (עיצוב נפרד)',function(){change(id,'Split '+id+' from its design',function(c){mSplit(c,secId,id)})});
    b('del','מחיקת התמונה הזו',function(){removeImgs([id],'Remove photo '+id,'למחוק את התמונה הזו?')});
    open('vsheet')}
  // add photos to a design: new ones from the gallery, or ones already in the catalog
  var pickFor=null, pickSel=[];
  function pickOpen(mainId){var sec=secOf(cat,cur);pickFor=mainId;pickSel=[];$('pMainImg').src=imgUrl(mainId);
    var grid=$('pGrid');grid.innerHTML='';
    var others=groupsOf(sec).filter(function(g){return g.main.img!==mainId});
    $('pOldH').hidden=$('pOldNote').hidden=!others.length;
    others.forEach(function(g){var id=g.main.img,n=g.views.length+1;
      var t=el('button',{type:'button','class':'ht','aria-label':'בחירת תמונה',onclick:function(){var k=pickSel.indexOf(id);if(k>=0)pickSel.splice(k,1);else pickSel.push(id);t.classList.toggle('on',k<0);pupd()}},
        [g.main.status==='error'?null:el('img',{src:imgUrl(id),alt:'',loading:'lazy'}),el('span',{'class':'tick',text:'✓'}),n>1?el('span',{'class':'cnt',text:n+' תמונות'}):null,zoomBtn(allImgs(g),0)]);
      grid.appendChild(t)});
    pupd();open('pick2')}
  function pupd(){var b=$('pDo');b.disabled=!pickSel.length;b.textContent=pickSel.length?'הוספה לעיצוב ('+pickSel.length+')':'הוספה'}
  $('pDo').onclick=function(){if(!pickSel.length)return;var id=pickFor,sel=pickSel.slice(),secId=cur;close('pick2');
    change(id,'Add '+sel.length+' photo(s) to design '+id,function(c){mJoin(c,secId,id,sel)})};
  $('pNew').onclick=function(){close('pick2');openUpload(pickFor)};
  function banner(){
    var b=$('banner'), pend=0; cat.sections.forEach(function(s){s.items.forEach(function(it){if(it.status==='pending')pend++})});
    var bt=null;try{bt=JSON.parse(localStorage.getItem('jd-batch')||'null')}catch(e){}
    statusBar();
    if(false){}
    else {try{localStorage.removeItem('jd-batch')}catch(e){};b.hidden=true;}
    if(inbox.length)startPoll();else stopPoll();
  }
  // ---------- what is running in the background, always shown at the top: uploads, processing (with start time and expected end)
  var runInfo=null, runAt=0, lastJobs=0, doneAt=0, jobsSeen=null;
  function hm(t){return new Date(t).toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'})}
  function fetchRun(){ // the photo workflow run: when it started (one call per minute at most)
    if(Date.now()-runAt<60000)return;runAt=Date.now();
    var u='/actions/runs?per_page=6';
    gh(u).catch(function(){return fetch(API+u,{cache:'no-store'}).then(function(r){return r.ok?r.json():null})}).then(function(r){
      if(!r||!r.workflow_runs)return;var w=r.workflow_runs.filter(function(x){return x.name==='Process uploaded photos'&&x.status!=='completed'});
      w.sort(function(a,b){return a.created_at<b.created_at?-1:1});
      runInfo=w.length?{status:w[0].status,started:Date.parse(w[0].run_started_at||w[0].created_at)}:null;statusBar()}).catch(function(){})}
  function statusBar(){
    var b=$('status'),ico=$('stIco'),main=$('stMain'),sub=$('stSub'),fill=$('stFill');
    if(upRunning){var batch=ups.filter(function(u){return u.inBatch}),dn=batch.filter(function(u){return u.state==='done'||u.state==='sent'}).length;
      b.hidden=false;b.className='status';ico.className='spin';ico.textContent='';main.textContent='מעלה תמונות לאתר: '+dn+' מתוך '+batch.length;
      sub.textContent='אל תסגרו את הדף עד שההעלאה מסתיימת';fill.style.width=Math.round(100*(dn+0.3)/Math.max(batch.length,1))+'%';return}
    var jobs=inbox.filter(function(p){return !/^inbox\/exp-/.test(p)}).length, tests=inbox.length-jobs;
    if(inbox.length){
      if(!jobsSeen)jobsSeen={max:jobs,since:Date.now()};if(jobs>jobsSeen.max)jobsSeen.max=jobs;
      fetchRun();
      b.hidden=false;b.className='status';ico.className='spin';ico.textContent='';
      var total=Math.max(jobsSeen.max,jobs),done=total-jobs;
      main.textContent=jobs?('מעבד '+total+' תמונות · '+done+' מוכנות'):'בדיקה טכנית ברקע (האתר לא משתנה)';
      b.title='עיבוד: הסרת רקע, צבע וגודל. אפשר לסגור את הדף ולחזור.';
      var started=runInfo&&runInfo.status==='in_progress'?runInfo.started:null;
      if(!started){sub.textContent=runInfo&&runInfo.status==='queued'?'ממתין לתחילת העיבוד…':'מתחיל…';fill.style.width='3%'}
      else{var per=40000,eta=started+90000+(jobs+tests*8)*per+done*per;if(eta<Date.now()+30000)eta=Date.now()+30000;
        sub.textContent='התחיל '+hm(started)+' · סיום משוער '+hm(eta);
        fill.style.width=Math.min(97,Math.round(100*(Date.now()-started)/(eta-started)))+'%'}
      lastJobs=inbox.length;return}
    if(lastJobs){lastJobs=0;doneAt=Date.now();jobsSeen=null;runInfo=null}
    if(doneAt&&Date.now()-doneAt<90000){b.hidden=false;b.className='status ok';ico.className='ico';ico.textContent='✓';
      main.textContent='העיבוד הסתיים ב־'+hm(doneAt);sub.textContent='התמונות החדשות מחכות לאישור למטה';fill.style.width='0';
      setTimeout(statusBar,90000-(Date.now()-doneAt)+50);return}
    b.hidden=true}
  setInterval(function(){if(!$('status').hidden&&!document.hidden)statusBar()},20000);
  function startPoll(){if(pollT)return;pollT=setInterval(function(){if(busy||document.hidden)return;loadState().then(render).catch(function(){})},15000)}
  function stopPoll(){clearInterval(pollT);pollT=null}

  // ---------- actions: change the screen at once, save in the background (queued, one quick API round-trip per change)
  var saveQ=Promise.resolve(), pendingSaves=0, savingIds={}, flashId=null, stT=null;
  function saveState(state,text){var b=$('saveSt');clearTimeout(stT);b.hidden=false;b.className='savest'+(state==='ok'?' ok':state==='err'?' err':'');b.innerHTML='';
    if(state==='busy')b.appendChild(el('span',{'class':'spin'}));b.appendChild(document.createTextNode(text));
    if(state==='ok')stT=setTimeout(function(){b.hidden=true},2500)}
  function saveCatalog(message,mutate,attempt){ // 2 calls: read catalog (with its version) + write it back; retried on conflicts
    attempt=attempt||0;
    return gh('/contents/catalog.json?ref='+BRANCH+'&t='+Date.now()).then(function(f){
      var c=JSON.parse(utf8b64(f.content)); mutate(c);
      return gh('/contents/catalog.json',{method:'PUT',body:{message:message,content:b64utf8(JSON.stringify(c,null,2)+'\n'),sha:f.sha,branch:BRANCH}})
        .then(function(r){if(tree&&r&&r.content)tree['catalog.json']=r.content.sha;return c});
    }).catch(function(e){
      if((e.status===409||e.status===422)&&attempt<4)return new Promise(function(r){setTimeout(r,700*(attempt+1))}).then(function(){return saveCatalog(message,mutate,attempt+1)});
      throw e;
    });
  }
  function change(id,message,mutate,opts){ // opts.files: extra file changes (needs a full commit); opts.reload: refresh after
    opts=opts||{};
    mutate(cat); if(id){savingIds[id]=(savingIds[id]||0)+1;flashId=id} render();
    pendingSaves++; busy=true; saveState('busy','שומר…');
    saveQ=saveQ.then(function(){
      return (opts.files?commit(message,opts.files,mutate):saveCatalog(message,mutate)).then(function(c){
        if(id&&!--savingIds[id])delete savingIds[id];
        if(!--pendingSaves){busy=false;saveState('ok','✓ נשמר');
          var done=opts.reload?loadState():Promise.resolve();return done.then(function(){if(c&&!opts.reload)cat=c;render()})}
        render();
      });
    }).catch(function(e){
      console.error(e); pendingSaves=0; savingIds={}; busy=false;
      saveState('err','לא נשמר');toast(e.auth?e.message:'השינוי לא נשמר: '+e.message,true);
      if(e.auth){goLogin('הכניסה פגה – היכנסו שוב');return}
      return loadState().then(render).catch(function(){});
    });
    return saveQ;
  }
  function run(label,fn){ // kept for rare multi-file jobs
    if(busy) return; busy=true; saveState('busy',label+'…');
    return fn().then(function(){saveState('ok','✓ נשמר');return loadState()}).then(render)
      .catch(function(e){console.error(e);saveState('err','לא נשמר');toast(e.auth?e.message:'משהו השתבש: '+e.message,true);if(e.auth)goLogin('הכניסה פגה – היכנסו שוב')})
      .then(function(){busy=false});
  }
  function approveGroup(id){change(id,'Approve design '+id,function(c){var f=findItem(c,id);if(!f)return;var g=groupOf(f.sec,id);
    allImgs(g).forEach(function(x){var h=findItem(c,x);if(h&&h.it.status==='pending'){delete h.it.status;delete h.it.error}});
    if(f.sec.pendingCover===g.main.img){f.sec.cover=g.main.img;delete f.sec.pendingCover}})}
  function approve(id){change(id,'Approve photo '+id,function(c){var f=findItem(c,id);if(!f)return;delete f.it.status;delete f.it.error;
    if(f.sec.pendingCover===id){f.sec.cover=id;delete f.sec.pendingCover}})}
  function setCover(id){change(id,'Set cover '+id,function(c){var f=findItem(c,id);if(f)f.sec.cover=id})}
  function move(id,d){change(id,'Reorder '+id,function(c){var f=findItem(c,id);if(!f)return;var gs=groupsOf(f.sec),i=-1;
    gs.forEach(function(g,k){if(g.main.img===id)i=k});var j=i+d;if(i<0||j<0||j>=gs.length)return;var t=gs[i];gs[i]=gs[j];gs[j]=t;flatten(f.sec,gs)})}
  function remove(id){ // the whole design (all its photos)
    var f=findItem(cat,id); if(!f) return; var ids=allImgs(groupOf(f.sec,id));
    removeImgs(ids,'Remove design '+id,ids.length>1?'למחוק את העיצוב הזה מהאתר, עם כל '+ids.length+' התמונות שלו?':'למחוק את "'+((f.it.he||[])[0]||id)+'" מהאתר?');
  }
  function removeImgs(ids,message,question){
    if(!confirm(question)) return;
    var files={}; ids.forEach(function(id){['images/'+id+'-600.webp','images/'+id+'-1200.webp',altKey(id,600),altKey(id,1200),'originals/'+id+'.jpg'].forEach(function(p){if(tree&&tree[p])files[p]=null})});
    var m=function(c){ids.forEach(function(id){var g=findItem(c,id);if(!g)return;g.sec.items.splice(g.i,1);if(g.sec.cover===id)delete g.sec.cover;if(g.sec.pendingCover===id)delete g.sec.pendingCover})};
    change(null,message,m,{files:Object.keys(files).length?files:null,reload:true});
  }
  function reprocess(id,mode){
    var f=findItem(cat,id); if(!f) return;
    var job={id:id,section:f.sec.id,mode:mode,src:'originals/'+id+'.jpg'}, files={}; files['inbox/'+id+'.json']={text:JSON.stringify(job)};
    change(id,'Reprocess '+id+' as '+mode,function(c){var g=findItem(c,id);if(g){g.it.status='pending';}},{files:files,reload:true});
  }
  var editing=null;
  function fillSecSelect(sel,val){sel.innerHTML='';SECS.forEach(function(s){sel.appendChild(el('option',{value:s.id,text:s.he}))});sel.value=val}
  function editOpen(id){var f=findItem(cat,id);if(!f)return;editing=id;var he=f.it.he||['',''],fr=f.it.fr||['',''];
    $('eHeN').value=he[0]||'';$('eFrN').value=fr[0]||'';fillSecSelect($('eSec'),f.sec.id);fillSub($('eSub'),f.sec.id,f.it.sub);fillSize($('eSize'),f.sec.id,f.it.size,$('eSizeL'));
    var old=$('eCmp');if(old)old.remove();var ec=cmpRow(id,'רקע: לחצו על הגרסה שמתאימה');
    if(ec){ec.id='eCmp';ec.addEventListener('click',function(e){if(e.target.closest('.cmpt:not(.on)')&&!e.target.closest('.zoombtn'))close('edit')},true);$('saveEdit').parentNode.insertBefore(ec,$('saveEdit'))}
    var m=$('eMode'),hasOrig=!!(tree&&tree['originals/'+id+'.jpg']);m.hidden=!hasOrig||!!f.it.status||!!ec;
    m.textContent=f.it.mode==='photo'?'↺ לנסות שוב הסרת רקע':'↺ להציג את התמונה עם הרקע המקורי';
    m.onclick=function(){close('edit');reprocess(id,f.it.mode==='photo'?'cutout':'photo')};
    open('edit')}
  $('eSec').onchange=function(){fillSub($('eSub'),this.value,'');fillSize($('eSize'),this.value,'',$('eSizeL'))};
  $('saveEdit').onclick=function(){
    var id=editing,v={he:[$('eHeN').value.trim(),''],fr:[$('eFrN').value.trim(),''],sec:$('eSec').value,sub:$('eSub').hidden?'':$('eSub').value,size:$('eSize').hidden?'':$('eSize').value};
    if(!v.he[0]){toast('צריך שם בעברית',true);return}
    close('edit');
    var moved=false;
    change(id,'Edit '+id,function(c){var f=findItem(c,id);if(!f)return;var g=groupOf(f.sec,id),all=[g.main].concat(g.views);
      all.forEach(function(x){if(x===f.it){x.he=v.he;x.fr=v.fr}if(v.sub)x.sub=v.sub;else delete x.sub;if(v.size)x.size=v.size;else delete x.size});
      if(v.sec!==f.sec.id){moved=true;var to=secOf(c,v.sec);all.forEach(function(x){f.sec.items.splice(f.sec.items.indexOf(x),1);if(f.sec.cover===x.img)delete f.sec.cover;to.items.push(x)})}});
    if(moved){cur=v.sec;render()}
  };

  // ---------- upload (batch: up to MAXUP photos, each uploaded separately with retries, then ONE commit)
  var MAXUP=20, upRunning=false, wake=null;
  function secTitle(secId){var s=cat&&secOf(cat,secId);return s?s.title:{he:'',fr:''}}
  function subObj(secId,id){var r=null;subsOf(secId).forEach(function(x){if(x.id===id)r=x});return r}
  function defName(u,lang){var sec=$('upSec').value,sb=u.sub&&subObj(sec,u.sub),t=secTitle(sec);return sb?(sb[lang]||sb.he):((t&&(t[lang]||t.he))||'')}
  function upCounter(){if(typeof oneUpd==='function')oneUpd();var c=$('upCounter');if(!c){c=el('p',{'class':'counter',id:'upCounter'});$('ups').parentNode.insertBefore(c,$('ups'))}
    c.textContent=ups.length?ups.length+' תמונות נבחרו'+(ups.length>=MAXUP?' (המקסימום)':''):'';c.hidden=!ups.length;
    $('pickT').textContent=ups.length?'הוספת עוד תמונות':'בחירת תמונות מהגלריה'}
  function resetUpload(){$('pasteZone').hidden=true;ups=[];$('ups').innerHTML='';$('upbar').hidden=true;$('upNote').hidden=false;$('doUpload').textContent='העלאה';upCounter();check()}
  function fillUpSub(){var sec=$('upSec').value;fillSub($('upSub'),sec,'');var has=!$('upSub').hidden;$('upSubL').hidden=!has;
    fillSize($('upSize'),sec,'',$('upSizeL'));var hz=!$('upSize').hidden;
    ups.forEach(function(u){if(u.state==='done')return;fillSub(u.subSel,sec,$('upSub').value);u.sub=has?u.subSel.value:'';
      fillSize(u.sizeSel,sec,$('upSize').value,u.sizeL);u.size=hz?u.sizeSel.value:'';u.heN.placeholder=defName(u,'he')})}
  $('upSize').onchange=function(){var v=this.value;ups.forEach(function(u){if(u.state==='done')return;u.sizeSel.value=v;u.size=v})};
  var upTo=null; // id of the design the new photos join ("+ זווית"), else null
  function openUpload(toId){if(upRunning){open('upload');return}upTo=toId||null;fillSecSelect($('upSec'),cur);resetUpload();fillUpSub();
    $('upTo').hidden=!upTo;if(upTo)$('upToImg').src=imgUrl(upTo);
    ['upSec','upSecL'].forEach(function(k){$(k).hidden=!!upTo});if(upTo){$('upSub').hidden=$('upSubL').hidden=$('upSize').hidden=$('upSizeL').hidden=true}
    $('ups').classList.toggle('lean',!!upTo);$('upOne').checked=false;oneUpd();open('upload')}
  function oneUpd(){$('upOneL').hidden=!!upTo||ups.length<2;var one=!$('upOneL').hidden&&$('upOne').checked;
    ups.forEach(function(u,k){if(u.box)u.box.classList.toggle('lean1',one&&k>0)})}
  $('upOne').onchange=oneUpd;
  $('addBtn').onclick=function(){openUpload(null)};
  $('upSec').onchange=fillUpSub;
  $('upSub').onchange=function(){var v=this.value;ups.forEach(function(u){if(u.state==='done')return;u.subSel.value=v;u.sub=v;u.heN.placeholder=defName(u,'he')})};
  function thumbOf(file){ // small preview without keeping full-size photos decoded in memory
    return new Promise(function(res){var img=new Image(),url=URL.createObjectURL(file);
      img.onload=function(){try{var s=176/Math.min(img.naturalWidth,img.naturalHeight),w=Math.round(img.naturalWidth*s),h=Math.round(img.naturalHeight*s),cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d').drawImage(img,0,0,w,h);
        var d=cv.toDataURL('image/jpeg',0.7);cv.width=cv.height=0;URL.revokeObjectURL(url);res(d)}catch(e){URL.revokeObjectURL(url);res('')}};
      img.onerror=function(){URL.revokeObjectURL(url);res('')};img.src=url});
  }
  function setState(u,state,text,frac){u.state=state;u.box.className='up'+(state==='done'?' ok':state==='error'?' bad':'')+(upRunning||state==='done'?' lock':'');
    u.stText.textContent=text||'';u.stBar.hidden=!(frac>0&&frac<1);u.stBar.firstChild.style.width=Math.round((frac||0)*100)+'%';u.frac=state==='done'?1:(frac||0);upProgress()}
  $('files').addEventListener('change',function(){var f=[].slice.call(this.files);this.value='';addFiles(f)});
  function addFiles(picked){
    var room=MAXUP-ups.length;
    if(picked.length>room){toast('אפשר עד '+MAXUP+' תמונות בכל העלאה – נוספו '+Math.max(room,0)+' הראשונות',true);picked=picked.slice(0,Math.max(room,0))}
    var sec=$('upSec').value;
    picked.reduce(function(p,file){return p.then(function(){
      var u={file:file,he:'',fr:'',heD:'',frD:'',cover:false,sub:'',state:'ready',frac:0}; ups.push(u);
      var th=el('div',{'class':'thumb'}), subSel=el('select',{}); u.subSel=subSel; subSel.onchange=function(){u.sub=subSel.value;u.heN.placeholder=defName(u,'he')};
      var sizeSel=el('select',{}), sizeL=el('label',{text:'גודל'}); u.sizeSel=sizeSel; u.sizeL=sizeL; sizeSel.onchange=function(){u.size=sizeSel.value};
      var heN=el('input',{type:'text'}), frN=el('input',{type:'text',dir:'ltr',placeholder:'ex. Bouquet de mariée'}),
          cv=el('input',{type:'checkbox'});
      u.heN=heN; heN.oninput=function(){u.he=heN.value};frN.oninput=function(){u.fr=frN.value};
      cv.onchange=function(){if(cv.checked)ups.forEach(function(o){if(o!==u&&o.cv){o.cv.checked=false;o.cover=false}});u.cover=cv.checked};u.cv=cv;
      u.stText=el('span',{text:'מוכנה להעלאה'}); u.stBar=el('div',{'class':'prog'},[el('i')]); u.stBar.hidden=true;
      var box=el('div',{'class':'up'},[th,
        el('div',{},[el('label',{text:'שם (לא חובה)'}),heN,el('label',{text:'תת־קטגוריה'}),subSel,sizeL,sizeSel]),
        el('div',{'class':'ust'},[u.stText,u.stBar]),
        el('div',{'class':'row2'},[el('details',{},[el('summary',{text:'+ שם בצרפתית ותמונה ראשית'}),el('label',{text:'Nom (français)'}),frN,
            el('label',{'class':'chk'},[cv,document.createTextNode('להציג כתמונה הראשית בדף הבית')])]),
          el('button',{type:'button','class':'rm',text:'הסרה מהרשימה',onclick:function(){if(upRunning)return;ups.splice(ups.indexOf(u),1);box.remove();upCounter();check()}})])]);
      u.box=box; $('ups').appendChild(box);
      fillSub(subSel,sec,$('upSub').value); u.sub=subSel.hidden?'':subSel.value; heN.placeholder=defName(u,'he');
      fillSize(sizeSel,sec,$('upSize').value,sizeL); u.size=sizeSel.hidden?'':sizeSel.value;
      upCounter(); check();
      return thumbOf(file).then(function(d){if(d)th.style.backgroundImage='url('+d+')'});
    })},Promise.resolve());
  }
  // ---- paste a copied image (iPhone: copy an image anywhere, then tap the button)
  function pastedFile(blob,i){var ext=(blob.type.split('/')[1]||'png').replace('jpeg','jpg');
    try{return new File([blob],'pasted-'+Date.now()+'-'+i+'.'+ext,{type:blob.type})}catch(e){blob.name='pasted.'+ext;return blob}}
  function takeClipboardData(dt){var out=[];if(!dt)return out;
    [].forEach.call(dt.items||[],function(it,i){if(it.kind==='file'&&/^image\//.test(it.type)){var f=it.getAsFile();if(f)out.push(f.name&&!/^image\.\w+$/.test(f.name)?f:pastedFile(f,i))}});
    if(!out.length)[].forEach.call(dt.files||[],function(f){if(/^image\//.test(f.type))out.push(f)});
    return out}
  function showPasteZone(){var z=$('pasteZone');z.hidden=false;z.textContent='';z.focus();toast('לחיצה ארוכה על המסגרת ← "הדבק"')}
  $('pasteBtn').onclick=function(){
    if(upRunning)return;
    if(!(navigator.clipboard&&navigator.clipboard.read)){showPasteZone();return}
    navigator.clipboard.read().then(function(items){
      var ps=[];items.forEach(function(item,i){var t=(item.types||[]).filter(function(x){return /^image\//.test(x)})[0];if(t)ps.push(item.getType(t).then(function(b){return pastedFile(b,i)}))});
      if(!ps.length){toast('אין תמונה בהעתקה. העתיקו תמונה (לחיצה ארוכה ← העתק) ונסו שוב',true);return}
      return Promise.all(ps).then(function(fs){addFiles(fs);toast(fs.length>1?fs.length+' תמונות הודבקו ✓':'התמונה הודבקה ✓')});
    }).catch(function(e){console.warn(e);showPasteZone()});
  };
  $('pasteZone').addEventListener('input',function(){this.innerHTML=''});
  document.addEventListener('paste',function(e){
    if($('upload').hidden||upRunning)return;
    var t=e.target; if(t&&t.tagName==='INPUT'&&t.type==='text'||t&&t.tagName==='TEXTAREA')return; // normal text paste
    var fs=takeClipboardData(e.clipboardData);
    if(fs.length){e.preventDefault();addFiles(fs);toast(fs.length>1?fs.length+' תמונות הודבקו ✓':'התמונה הודבקה ✓');$('pasteZone').hidden=true}
    else if(t&&t.id==='pasteZone'){e.preventDefault();toast('אין תמונה בהעתקה',true)}
  });
  function check(){var todo=ups.filter(function(u){return u.state!=='done'}).length;$('doUpload').disabled=upRunning||!todo;
    if(!upRunning)$('doUpload').textContent=todo?(ups.some(function(u){return u.state==='error'})?'ניסיון חוזר ('+todo+')':'העלאת '+todo+' תמונות'):'העלאה'}
  function upProgress(){if($('upbar').hidden)return;var batch=ups.filter(function(u){return u.inBatch}),n=batch.length||1,sum=0,done=0;
    batch.forEach(function(u){sum+=u.frac||0;if(u.state==='done'||u.state==='sent')done++});
    $('upFill').style.width=Math.round(100*sum/n)+'%';$('upCount').textContent=done+' מתוך '+batch.length;statusBar()}
  function shrink(file){ // decode (incl. iPhone HEIC in Safari), max 2048px, JPEG
    return new Promise(function(res,rej){
      var img=new Image(), url=URL.createObjectURL(file);
      img.onload=function(){var s=Math.min(1,2048/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.round(img.naturalWidth*s),h=Math.round(img.naturalHeight*s);
        var cv=document.createElement('canvas');cv.width=w;cv.height=h;var ctx=cv.getContext('2d');ctx.drawImage(img,0,0,w,h);URL.revokeObjectURL(url);
        cv.toBlob(function(b){cv.width=cv.height=0;b?res(b):rej(new Error('לא הצלחנו לקרוא את התמונה'))},'image/jpeg',0.9)};
      img.onerror=function(){URL.revokeObjectURL(url);rej(new Error('הפורמט של התמונה לא נתמך'))}; img.src=url;
    });
  }
  function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
  function blobUp(b64,tries){tries=tries||0; // one photo = one request, retried on network/server errors
    return gh('/git/blobs',{method:'POST',body:{content:b64,encoding:'base64'}}).catch(function(e){
      if(e.auth||tries>=3||(e.status&&e.status<500&&e.status!==403&&e.status!==429))throw e;
      return wait(2000*(tries+1)).then(function(){return blobUp(b64,tries+1)})});
  }
  function guard(e){if(upRunning){e.preventDefault();e.returnValue=''}}
  window.addEventListener('beforeunload',guard);
  $('doUpload').onclick=function(){
    if(upRunning||busy) return;
    var sec=$('upSec').value, todo=ups.filter(function(u){return u.state!=='done'});
    if(!todo.length) return;
    upRunning=true; busy=true; check(); $('doUpload').textContent='מעלה…'; $('upClose').hidden=true;
    try{navigator.wakeLock&&navigator.wakeLock.request('screen').then(function(w){wake=w}).catch(function(){})}catch(e){}
    ups.forEach(function(u){u.inBatch=u.state!=='done'||u.inBatch});
    $('upbar').hidden=false;$('upNote').hidden=true;$('upHint').hidden=false;$('upStage').textContent='מכין ומעלה תמונות';
    todo.forEach(function(u){setState(u,'wait','ממתינה בתור',0)});
    var stamp=new Date(), base=(sec==='flowers'?'fl':sec==='workshops'?'ws':sec==='carving'?'ca':'fr')+'-'+stamp.getFullYear().toString().slice(2)+('0'+(stamp.getMonth()+1)).slice(-2)+('0'+stamp.getDate()).slice(-2);
    var queue=todo.slice(), rnd=function(){return base+'-'+Math.random().toString(36).slice(2,7)};
    ups.forEach(function(u){u.id=u.id||rnd()});
    var oneOf=upTo||(!$('upOneL').hidden&&$('upOne').checked?ups[0].id:'');
    function one(u){
      setState(u,'prep','מכינה (הקטנה)…',0.15);
      return shrink(u.file).then(blobB64).then(function(b64){
        setState(u,'up','מעלה…',0.4);
        var id=u.id, of=(oneOf&&oneOf!==id)?oneOf:'';
        return blobUp(b64).then(function(r){
          var he=[u.he.trim()||defName(u,'he'),''], fr=[u.fr.trim()||(u.he.trim()?'':defName(u,'fr')),''];
          u.files={}; u.files['originals/'+id+'.jpg']={sha:r.sha};
          u.files['inbox/'+id+'.json']={text:JSON.stringify({id:id,section:sec,he:he,fr:fr,sub:u.sub||'',size:u.size||'',mode:'cutout',cover:!!u.cover&&!of,of:of})};
          setState(u,'sent','הועלתה ✓',0.9);
        });
      }).catch(function(e){console.error(e);if(e.auth)throw e;setState(u,'error','נכשלה: '+(e.message||'שגיאת רשת').slice(0,60)+' – אפשר לנסות שוב',0)});
    }
    function worker(){var u=queue.shift();if(!u)return Promise.resolve();return one(u).then(worker)}
    Promise.all([worker(),worker()]).then(function(){
      var sent=ups.filter(function(u){return u.state==='sent'});
      if(!sent.length) throw new Error('אף תמונה לא הועלתה');
      $('upStage').textContent='שומר באתר…';
      var files={}; sent.forEach(function(u){for(var k in u.files)files[k]=u.files[k]});
      return commit('Upload '+sent.length+' photo(s) to '+sec,files).then(function(){
        sent.forEach(function(u){setState(u,'done','נשלחה לעיבוד ✓',1)});
        try{var bt=JSON.parse(localStorage.getItem('jd-batch')||'null');var ids=(bt&&bt.ids||[]).concat(sent.map(function(u){return u.id}));
          localStorage.setItem('jd-batch',JSON.stringify({ids:ids,t:Date.now()}))}catch(e){}
        return sent.length;
      });
    }).then(function(n){
      var failed=ups.filter(function(u){return u.state==='error'}).length;
      cur=sec;
      if(failed){$('upStage').textContent=n+' הועלו, '+failed+' נכשלו';toast(failed+' תמונות לא הועלו – לחצו "ניסיון חוזר"',true)}
      else{toast(n+' תמונות הועלו ✓ העיבוד התחיל');close('upload');resetUpload()}
      return loadState().then(render);
    }).catch(function(e){console.error(e);toast('ההעלאה נכשלה: '+e.message,true);$('upStage').textContent='ההעלאה נעצרה';
        ups.forEach(function(u){if(u.state==='wait'||u.state==='prep'||u.state==='up'||u.state==='sent')setState(u,'error','לא נשמרה – אפשר לנסות שוב',0)});
        if(e.auth)goLogin('הכניסה פגה – היכנסו שוב')})
      .then(function(){upRunning=false;busy=false;$('upClose').hidden=false;$('upHint').hidden=true;try{wake&&wake.release()}catch(e){}wake=null;
        ups.forEach(function(u){if(u.box)u.box.classList.toggle('lock',u.state==='done')});check()});
  };

  // ---------- login: username + password unlock the GitHub key, stored encrypted in admin-auth.json
  var AUTH_PATH='admin-auth.json', ITER=600000, user='';
  try{user=localStorage.getItem('jd-admin-user')||''}catch(e){}
  $('tokLink').href='https://github.com/settings/personal-access-tokens/new?name='+encodeURIComponent('Jolie Design admin')+'&description='+encodeURIComponent('admin.html photo uploads')+'&target_name=Jolie-Design&expires_in=365&contents=write';
  function b64(buf){var u=new Uint8Array(buf),s='';for(var i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s)}
  function unb64(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
  function normUser(u){return String(u||'').trim().toLowerCase()}
  function deriveKey(pw,salt,name,iter){var enc=new TextEncoder(),s=new Uint8Array(salt.length+enc.encode(name).length);s.set(salt);s.set(enc.encode(name),salt.length);
    return crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveKey']).then(function(k){
      return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:iter,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])})}
  function sealToken(tok,name,pw){var salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    return deriveKey(pw,salt,name,ITER).then(function(k){return crypto.subtle.encrypt({name:'AES-GCM',iv:iv},k,new TextEncoder().encode(tok))})
      .then(function(ct){return {s:b64(salt),i:b64(iv),c:b64(ct),n:ITER,t:new Date().toISOString().slice(0,10)}})}
  function openToken(rec,name,pw){return deriveKey(pw,unb64(rec.s),name,rec.n||ITER).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(rec.i)},k,unb64(rec.c))})
      .then(function(pt){return new TextDecoder().decode(pt)})}
  function fetchAuth(){ // public file; newest copy from the repo, fall back to the site copy
    return fetch(RAW+AUTH_PATH+'?t='+Date.now(),{cache:'no-store'}).then(function(r){if(r.ok)return r.json();throw 0})
      .catch(function(){return fetch(AUTH_PATH+'?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.ok?r.json():{users:{}}})})
      .catch(function(){return {users:{}}})}
  function remember(){try{localStorage.setItem('jd-admin-token',token);localStorage.setItem('jd-admin-user',user)}catch(e){}}
  function goLogin(msg){token='';try{localStorage.removeItem('jd-admin-token')}catch(e){}
    $('loginMsg').hidden=!msg;$('loginMsg').textContent=msg||'';$('lu').value=$('lu').value||user;$('lp').value='';open('login')}
  function checkToken(t){var old=token;token=t;return gh('').then(function(r){if(!r.permissions||!r.permissions.push)throw new Error('למפתח אין הרשאת כתיבה (Contents: Read and write)');return r})
    .catch(function(e){token=old;throw e})}
  $('loginForm').onsubmit=function(ev){ev.preventDefault();
    var name=normUser($('lu').value), pw=$('lp').value, btn=$('doLogin');
    if(!name||!pw){toast('מלאו שם משתמש וסיסמה',true);return}
    btn.disabled=true;btn.textContent='בודק…';
    fetchAuth().then(function(a){var rec=a.users&&a.users[name];if(!rec)throw new Error('bad');
      return openToken(rec,name,pw).catch(function(){throw new Error('bad')})})
    .then(function(t){return checkToken(t).catch(function(e){throw new Error(e.auth?'expired':e.message)})})
    .then(function(){user=name;remember();close('login');start()})
    .catch(function(e){var m=e.message==='bad'?'שם המשתמש או הסיסמה לא נכונים':e.message==='expired'?'הסיסמה נכונה, אבל מפתח GitHub שמאחוריה פג או בוטל – צריך הגדרה ראשונית מחדש':e.message;
      $('loginMsg').hidden=false;$('loginMsg').textContent=m;$('loginMsg').style.color='var(--color-error)'})
    .then(function(){btn.disabled=false;btn.textContent='כניסה'});
  };
  var authCache=null;
  function renderUsers(){var box=$('usersBox');box.innerHTML='';var names=Object.keys((authCache&&authCache.users)||{}).sort();
    if(!names.length)return;
    box.appendChild(el('h3',{'class':'sub-h',text:'משתמשים קיימים'}));
    names.forEach(function(n){box.appendChild(el('div',{'class':'urow'},[el('b',{text:n}),
      n===user?el('span',{'class':'note',style:'margin:0',text:'(את/ה)'}):el('button',{type:'button','class':'rm',text:'הסרה',onclick:function(){removeUser(n)}})]))})}
  function openSetup(){var logged=!!token;
    $('tokStep').hidden=logged;$('sessBox').hidden=!logged;$('setupClose').hidden=false;
    $('setupTitle').firstChild.textContent=logged?'משתמשים ':'הגדרה ראשונית ';
    $('whoami').textContent=logged?'מחובר/ת כ־'+(user||'?'):'';
    $('tok').value='';$('nu').value='';$('np').value='';$('np2').value='';
    authCache=null;renderUsers();fetchAuth().then(function(a){authCache=a;renderUsers()});
    close('login');open('setup')}
  $('toSetup').onclick=openSetup;
  $('setBtn').onclick=openSetup;
  $('setupClose').addEventListener('click',function(){if(!token)setTimeout(function(){goLogin()},0)});
  $('saveUser').onclick=function(){
    var name=normUser($('nu').value), pw=$('np').value, btn=this;
    if(!name){toast('הקלידו שם משתמש (למשל johanna)',true);$('nu').focus();return}
    if(!/^[a-z0-9._-]{2,30}$/.test(name)){toast('שם משתמש באותיות אנגליות ומספרים בלבד, בלי רווחים',true);return}
    if(pw.length<10){toast('הסיסמה צריכה לפחות 10 תווים',true);return}
    if(pw!==$('np2').value){toast('הסיסמאות לא זהות',true);return}
    var first=!token, t=first?$('tok').value.trim():token;
    if(!t){toast('הדביקו את מפתח GitHub',true);return}
    btn.disabled=true;
    (first?checkToken(t):Promise.resolve()).then(function(){return sealToken(t,name,pw)}).then(function(rec){
      return commit((first?'Admin login: add user ':'Admin login: set user ')+name,{},null,0,function(files,tr){
        return (tr[AUTH_PATH]?gh('/git/blobs/'+tr[AUTH_PATH]).then(function(b){return JSON.parse(utf8b64(b.content))}):Promise.resolve(null))
          .then(function(a){a=(a&&a.users)?a:{v:1,users:{}};a.users[name]=rec;authCache=a;files[AUTH_PATH]={text:JSON.stringify(a,null,2)+'\n'}})});
    }).then(function(){
      toast('המשתמש '+name+' נשמר ✓');renderUsers();$('nu').value='';$('np').value='';$('np2').value='';
      if(first){user=name;remember();close('setup');start()}
    }).catch(function(e){console.error(e);toast(e.auth?'מפתח GitHub לא תקין':'לא נשמר: '+e.message,true)}).then(function(){btn.disabled=false});
  };
  function removeUser(n){if(!confirm('להסיר את המשתמש '+n+'?'))return;
    commit('Admin login: remove user '+n,{},null,0,function(files,tr){
      return gh('/git/blobs/'+tr[AUTH_PATH]).then(function(b){var a=JSON.parse(utf8b64(b.content));delete a.users[n];authCache=a;files[AUTH_PATH]={text:JSON.stringify(a,null,2)+'\n'}})})
    .then(function(){toast('הוסר ✓');renderUsers()}).catch(function(e){toast('לא הוסר: '+e.message,true)})}
  $('logout').onclick=function(){try{localStorage.removeItem('jd-admin-token');localStorage.removeItem('jd-admin-cache')}catch(e){}token='';close('setup');$('list').innerHTML='';$('addBtn').hidden=true;goLogin()};

  function start(){
    var cached=null;try{cached=JSON.parse(localStorage.getItem('jd-admin-cache')||'null')}catch(e){}
    if(cached&&cached.cat&&cached.tree&&!cat){cat=cached.cat;tree=cached.tree;inbox=Object.keys(tree).filter(function(p){return /^inbox\/.+\.json$/.test(p)});$('addBtn').hidden=false;render()} // instant, refreshed below
    else $('list').innerHTML='<div class="empty">טוען…</div>';
    loadState().then(function(){$('addBtn').hidden=false;render()})
      .catch(function(e){console.error(e);if(e.auth){goLogin('הכניסה פגה – היכנסו שוב')}else{if(!cat)$('list').innerHTML='';toast('לא הצלחנו לטעון: '+e.message,true)}});
  }
  document.addEventListener('visibilitychange',function(){if(!document.hidden&&token&&cat&&!busy)loadState().then(render).catch(function(){})});
  if(token) start(); else goLogin();
})();
