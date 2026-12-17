(function(){
  var REDIRECT=false, PHONE='972548071343', data=null, ui=null, flat=[], cur=0, view='', homeY=0, fromHome=false, pendingImg=null;
  if('scrollRestoration' in history) history.scrollRestoration='manual';
  var params=new URLSearchParams(location.search), PREVIEW=params.get('preview')==='1';
  var PAGE_LANG=document.documentElement.getAttribute('data-lang')==='fr'?'fr':'he', lang=PAGE_LANG;
  function root(l){return (l||lang)==='fr'?'/fr/':'/'}
  function pathSec(){var p=location.pathname;if(PAGE_LANG==='fr')p=p.replace(/^\/fr(\/|$)/,'/');return decodeURIComponent(p.split('/').filter(Boolean)[0]||'').replace(/\.html$/,'').replace(/^index$/,'')}
  function qs(){var u=new URLSearchParams(location.search);u.delete('lang');var t=u.toString();return t?'?'+t:''}
  // address of a page: /<lang>/<category>/#<sub>/<size>
  function href(secId,sub,size,l){return root(l)+(secId?secId+'/':'')+qs()+(secId&&(sub||size)?'#'+(sub||'all')+(size?'/'+size:''):'')}
  // old ?lang= links, a remembered choice, or a French browser on the Hebrew home page -> the matching page
  (function(){var q=params.get('lang'),st=null,want=null;try{st=localStorage.getItem('jd-lang')}catch(e){}
    if(q==='fr'||q==='he'){want=q;try{localStorage.setItem('jd-lang',q)}catch(e){}}
    else if(st==='fr'||st==='he')want=st;
    else if(PAGE_LANG==='he'&&!pathSec()&&!location.hash&&(navigator.language||'').toLowerCase().indexOf('fr')===0)want='fr';
    if(want&&want!==PAGE_LANG){REDIRECT=true;location.replace(root(want)+(pathSec()?pathSec()+'/':'')+qs()+location.hash)}
    else if(q)history.replaceState(null,'',location.pathname+qs()+location.hash)})();
  var SEO={};try{SEO=JSON.parse(document.getElementById('jd-seo').textContent)}catch(e){}
  function el(tag,attrs,kids){var e=document.createElement(tag);for(var k in attrs){if(k==='text')e.textContent=attrs[k];else e.setAttribute(k,attrs[k])}(kids||[]).forEach(function(c){e.appendChild(c)});return e}
  function svg(id){var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');var u=document.createElementNS('http://www.w3.org/2000/svg','use');u.setAttribute('href','#'+id);s.appendChild(u);return s}
  function wa(text){return 'https://wa.me/'+PHONE+'?text='+encodeURIComponent(text)}
  function waBtn(cls,label,msg){var a=el('a',{'class':cls,href:wa(msg),target:'_blank',rel:'noopener'},[svg('i-wa'),el('span',{text:label})]);return a}
  function jump(y){var h=document.documentElement,s=h.style.scrollBehavior;h.style.scrollBehavior='auto';window.scrollTo(0,Math.max(0,y));h.style.scrollBehavior=s}
  // soft fade-up as things scroll into view (skipped when the visitor prefers less motion)
  var io=('IntersectionObserver' in window)&&!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px'}):null;
  function reveal(list){if(!io)return;[].forEach.call(list,function(n,i){n.classList.add('rv');n.style.transitionDelay=Math.min(i%4,3)*70+'ms';io.observe(n)})}
  function barH(){return innerWidth>=900?72:60}
  function headH(){return innerWidth>=900?72:108}

  var head=document.getElementById('head'), tabs=document.getElementById('tabs');
  var homeEl=document.getElementById('home'), catEl=document.getElementById('catView');
  function visible(){return data.sections.filter(function(s){return (!s.draft||PREVIEW)&&(items(s).length||(s.intro&&s.intro[lang]))})}
  function findSec(id){var v=visible();for(var i=0;i<v.length;i++)if(v[i].id===id)return v[i];return null}
  // photos uploaded from admin.html stay hidden until approved (visible with ?preview=1)
  // one entry per design: extra views of the same design (item.of = main photo) ride along in it._v
  function items(s){
    var byId={}; s.items.forEach(function(it){byId[it.img]=it; it._v=null});
    function vis(it){return !it.status||(PREVIEW&&it.status==='pending')}
    function mainOf(it){var m=it.of&&byId[it.of];return (m&&m!==it&&!m.of)?m:null}
    var out=s.items.filter(function(it){if(mainOf(it)||!vis(it))return false;it._v=[it.img];return true});
    s.items.forEach(function(it){var m=mainOf(it);if(m&&m._v&&vis(it))m._v.push(it.img)});
    return out}
  function T(it){var v=it[lang];return (v&&v[0])?v:(it.he||['',''])}
  function subName(sec,id){var r='';(sec.subs||[]).forEach(function(x){if(x.id===id)r=x[lang]||x.he});return r}
  function liveSubs(sec){var its=items(sec);return (sec.subs||[]).filter(function(x){return its.some(function(it){return it.sub===x.id})})}

  function render(){
    ui=data.ui[lang];
    document.documentElement.lang=lang; document.documentElement.dir=lang==='he'?'rtl':'ltr';
    document.querySelectorAll('[data-t]').forEach(function(n){var v=ui[n.getAttribute('data-t')];if(v)n.textContent=v});
    var lb=document.getElementById('langBtn'); lb.textContent=ui.switchTo; lb.lang=lang==='he'?'fr':'he';
    setFloat();
    ['lbX','lbP','lbN'].forEach(function(id,i){document.getElementById(id).setAttribute('aria-label',[ui.close,ui.prev,ui.next][i])});
    document.getElementById('brand').setAttribute('aria-label','Jolie Design · '+(ui.home||''));
    var br=document.getElementById('brand'); br.setAttribute('href',root()); br.setAttribute('data-nav','1');
    var al=document.querySelector('.about-link'); al.setAttribute('href',root()+qs()+'#about'); al.setAttribute('data-nav','1');
    // an old shared link like /#flowers/bridal -> /flowers/#bridal
    var lh=decodeURIComponent(location.hash.replace(/^#/,'')).split('/');
    if(!pathSec()&&lh[0]&&findSec(lh[0])) history.replaceState(null,'',href(lh[0],lh[1]||'',lh[2]||''));
    // tabs
    tabs.setAttribute('aria-label',ui.menu||''); tabs.innerHTML='';
    visible().forEach(function(s){tabs.appendChild(el('a',{href:href(s.id),'data-nav':'1','data-sec':s.id,text:(s.navTitle||s.title)[lang]}))});
    // hero category labels
    var hc=document.getElementById('heroCats'); hc.innerHTML=''; hc.setAttribute('aria-label',ui.menu||'');
    visible().forEach(function(s){hc.appendChild(el('a',{href:href(s.id),'data-nav':'1',text:s.title[lang]}))});
    // home cards: one large cover photo per category
    var cats=document.getElementById('cats'); cats.innerHTML='';
    visible().forEach(function(s,si){
      var its=items(s), n=its.length, cover=null;
      if(n){cover=its[0]; if(s.cover){its.forEach(function(it){if(it.img===s.cover)cover=it})}}
      var hk=[];
      if(s.subs&&s.subs.length) hk.push(el('span',{'class':'subl',text:s.subs.map(function(x){return x[lang]||x.he}).join(' · ')}));
      hk.push(el('h2',{text:s.title[lang]}));
      if(n) hk.push(el('span',{'class':'n',text:ui.count.replace('{n}',n)}));
      if(s.teaser&&s.teaser[lang]) hk.push(el('p',{'class':'teaser',text:s.teaser[lang]}));
      var card=el('article',{'class':'cat '+s.id+(cover?' has-cover':''),id:'c-'+s.id});
      if(cover){
        var t=T(cover)[0], src='/images/'+cover.img;
        var img=el('img',{src:src+'-600.webp',srcset:src+'-600.webp 600w, '+src+'-1200.webp 1200w',sizes:'(min-width:760px) 380px, 88vw',
          width:'600',height:'600',loading:si===0?'eager':'lazy',decoding:'async',alt:t});
        card.appendChild(el('a',{'class':'cover',href:href(s.id),'data-nav':'1','aria-label':s.title[lang]},[el('span',{'class':'ph'},[img])]));
      }
      card.appendChild(n?el('a',{'class':'cat-body',href:href(s.id),'data-nav':'1'},hk):el('div',{'class':'cat-body'},hk));
      if(n) card.appendChild(el('div',{'class':'cat-foot'},[el('a',{'class':'more',href:href(s.id),'data-nav':'1'},[el('span',{text:ui.seeAll.replace('{n}',n)}),svg('i-arrow')])]));
      else card.appendChild(el('div',{'class':'cat-foot'},[el('a',{'class':'more',href:href(s.id),'data-nav':'1'},[el('span',{text:lang==='fr'?'En savoir plus':'לפרטים'}),svg('i-arrow')])]));
      cats.appendChild(card);
    });
    reveal(cats.querySelectorAll('.cat'));
    // about
    var ab=document.getElementById('about'), A=data.about&&data.about[lang]; ab.innerHTML=''; ab.hidden=true;
    if(A && (!data.about.draft || PREVIEW)){
      ab.hidden=false;
      ab.appendChild(el('h2',{text:A.title}));
      if(data.about.draft) ab.appendChild(el('span',{'class':'draft-badge',text:ui.draft||'DRAFT'}));
      ab.appendChild(el('p',{'class':'short',text:A.short}));
      if(A.full&&A.full.length){var det=el('details',{},[el('summary',{},[el('span',{text:ui.readMore})])]);var f=el('div',{'class':'full'});A.full.forEach(function(p){f.appendChild(el('p',{text:p}))});det.appendChild(f);ab.appendChild(det)}
      tabs.appendChild(el('a',{href:root()+qs()+'#about','data-nav':'1','data-sec':'about',text:ui.aboutTab||A.title}));
    }
    route(true);
  }

  function buildCat(sec,sub,size){
    catEl.innerHTML=''; flat=[];
    var ls=liveSubs(sec), allSubs=sec.subs||[]; if(!allSubs.some(function(x){return x.id===sub})) sub='';
    var sizes=sec.sizes||[], fr=lang==='fr';
    // sections with sizes (trays): overview = one photo per size, then a page per size with all its designs
    function bucketsOf(list){var b=[];sizes.forEach(function(z){var g=list.filter(function(it){return it.size===z.id});if(g.length)b.push({id:z.id,z:z,items:g})});
      var rest=list.filter(function(it){return !sizes.some(function(z){return z.id===it.size})});if(rest.length)b.push({id:'more',z:null,items:rest});return b}
    function bName(b){return b.z?(b.z[lang]||b.z.he):(ui.moreItems||(fr?'Autres':'עוד עיצובים'))}
    function bNote(b){return b.z?[b.z.note&&b.z.note[lang],b.z.dims&&b.z.dims[lang]].filter(Boolean).join(' · '):''}
    function subHref(sb){return href(sec.id,sb)}
    function sizeHref(sb,bid){return href(sec.id,sb||'all',bid)}
    var hasIntro=sec.intro&&sec.intro[lang];
    var back=el('a',{'class':'back',href:root()+qs(),'data-nav':'1'},[svg('i-back'),el('span',{text:ui.back})]);
    back.addEventListener('click',function(e){if(fromHome){e.preventDefault();history.back()}});
    var hk=[el('h1',{text:sec.title[lang]})];
    if(sec.draft) hk.push(el('span',{'class':'draft-badge',text:ui.draft||'DRAFT'}));
    var compact=!!(sizes.length&&size); // a size page: short header, photos first
    if(!compact){
      if(hasIntro) hk.push(el('p',{'class':'sec-intro',text:sec.intro[lang]}));
      else if(sec.teaser&&sec.teaser[lang]) hk.push(el('p',{'class':'sec-intro',text:sec.teaser[lang]}));
      var fl=svg('i-flourish'); fl.setAttribute('class','flourish'); fl.setAttribute('viewBox','0 0 180 34'); hk.push(fl);
    }
    var inner=el('div',{'class':'wrap'},[back,el('div',{'class':'sec-head'+(compact?' compact':'')},hk)]);
    var baseIts=items(sec).filter(function(it){return !sub||it.sub===sub});
    var sizePage=null; if(sizes.length&&size){var bb=bucketsOf(baseIts);sizePage=bb.filter(function(b){return b.id===size})[0]||null;if(sizePage)sizePage.all=bb}
    if(sizePage){ // back link goes to the sizes overview of this sub-category
      back.setAttribute('href',subHref(sub)); back.lastChild.textContent=fr?'Toutes les tailles':'כל הגדלים';
      back.replaceWith(back.cloneNode(true)); back=inner.querySelector('.back');
    }
    if(allSubs.length>1&&!sizePage){
      var chips=el('nav',{'class':'subchips','aria-label':sec.title[lang]});
      [{id:'',name:ui.all||'הכל'}].concat(allSubs.map(function(x){return {id:x.id,name:(x.short&&x.short[lang])||x[lang]||x.he}})).forEach(function(x){
        var a=el('a',{href:href(sec.id,x.id),'class':x.id===sub?'on':'',text:x.name});
        a.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();history.replaceState(history.state,'',href(sec.id,x.id));buildCat(sec,x.id)});
        chips.appendChild(a);
      });
      inner.appendChild(chips);
    }
    var its=baseIts;
    function addGrid(list){
      var grid=el('div',{'class':list.length===1?'grid single':'grid'});
      list.forEach(function(it){
        var idx=flat.length, t=T(it)[0], d=''; /* names only, no descriptions */ var zz=(sec.sizes||[]).filter(function(z){return z.id===it.size})[0]; flat.push({img:it.img,v:it._v||[it.img],t:t,sec:sec.title[lang],size:zz?(zz[lang]||zz.he):''});
        var src='/images/'+it.img;
        var img=el('img',{src:src+'-600.webp',srcset:src+'-600.webp 600w, '+src+'-1200.webp 1200w',sizes:'(min-width:980px) 360px, (min-width:620px) 46vw, 92vw',
          width:'600',height:'600',loading:idx<2?'eager':'lazy',decoding:'async',alt:d?t+' – '+d:t});
        var nv=(it._v||[]).length, kids=[img];
        if(nv>1) kids.push(el('span',{'class':'views-n','aria-hidden':'true'},[svg('i-stack'),el('span',{text:String(nv)})]));
        var b=el('button',{type:'button','aria-label':t+(nv>1?' ('+nv+' '+(lang==='fr'?'photos':'תמונות')+')':'')},kids); b.addEventListener('click',function(){openLb(idx)});
        grid.appendChild(el('figure',{'class':'item','data-img':it.img},[b])); /* photo only: the size heading carries the meaning */
      });
      inner.appendChild(grid);
    }
    function sizeCards(sb,list){ // one photo per size, with the number of designs; tap = that size's page
      var bs=bucketsOf(list), row=el('div',{'class':'szgrid','style':'--n:'+bs.length});
      bs.forEach(function(b){var it=b.items[0], src='/images/'+it.img, n=b.items.length, note=bNote(b);
        var img=el('img',{src:src+'-600.webp',srcset:src+'-600.webp 600w, '+src+'-1200.webp 1200w',sizes:'(min-width:1000px) 300px, (min-width:700px) 30vw, 46vw',width:'600',height:'600',loading:'lazy',decoding:'async',alt:''});
        var kids=[el('span',{'class':'ph'},[img]),el('span',{'class':'szt'},[el('b',{text:bName(b)}),note?el('small',{text:note}):null,
          el('span',{'class':'szn'},[el('span',{text:ui.count.replace('{n}',n)}),svg('i-arrow')])].filter(Boolean))];
        row.appendChild(el('a',{'class':'szcard','data-nav':'1',href:sizeHref(sb,b.id),'aria-label':bName(b)+(note?' – '+note:'')+' – '+ui.count.replace('{n}',n)},kids))});
      return row}
    if(sizePage){
      var sw=el('nav',{'class':'subchips','aria-label':fr?'Tailles':'גדלים'});
      sizePage.all.forEach(function(b){sw.appendChild(el('a',{'data-nav':'1',href:sizeHref(sub,b.id),'class':b.id===sizePage.id?'on':'',text:bName(b)}))});
      if(sizePage.all.length>1) inner.appendChild(sw);
      var nt=bNote(sizePage), sn=sub?subName(sec,sub):'';
      inner.appendChild(el('div',{'class':'size-h first'},[el('h3',{text:bName(sizePage)+(sn?' · '+sn:'')}),nt?el('p',{text:nt}):null].filter(Boolean)));
      addGrid(sizePage.items);
    } else if(sizes.length&&its.length){
      var groups=sub||!allSubs.length?[{id:sub,list:its}]:allSubs.map(function(x){return {id:x.id,x:x,list:its.filter(function(it){return it.sub===x.id})}}).filter(function(g){return g.list.length});
      groups.forEach(function(g,gi){
        if(g.x) inner.appendChild(el('a',{'class':'size-h sub-h'+(gi?'':' first'),'data-nav':'1',href:subHref(g.id)},[el('h3',{text:g.x[lang]||g.x.he}),el('p',{},[el('span',{text:ui.count.replace('{n}',g.list.length)}),svg('i-arrow')])]));
        if(bucketsOf(g.list).length>1) inner.appendChild(sizeCards(g.id,g.list)); else addGrid(g.list);
      });
    } else if(its.length) addGrid(its);
    else inner.appendChild(el('p',{'class':'soon',text:ui.soon||''}));
    catEl.appendChild(el('section',{'class':'band '+sec.id,'aria-labelledby':''},[inner]));
    reveal(catEl.querySelectorAll('.item,.size-h,.szcard'));
  }

  // ---- router: '' / #about = home, #<section id> = category page
  function setFloat(){var f=document.getElementById('waFloat'),sec=view&&view!=='home'?findSec(view):null;
    document.getElementById('waFloatT').textContent=lang==='fr'?'Infos et commandes':'לפרטים והזמנות';
    f.href=wa(sec?(lang==='fr'?'Bonjour Jolie Design, je souhaite des informations sur « '+sec.title.fr+' ».':'שלום ג׳ולי עיצובים, אשמח לפרטים על '+sec.title.he+'.'):ui.waGeneral);
    f.setAttribute('aria-label',(lang==='fr'?'WhatsApp – infos et commandes':'וואטסאפ – לפרטים והזמנות'))}
  function route(initial){
    var h=decodeURIComponent(location.hash.replace(/^#/,'')), parts=h.split('/'), ps=pathSec(), id=ps||parts[0], sub=ps?(parts[0]||''):'', size=ps?(parts[1]||''):''; if(sub==='all')sub=''; var sec=ps?findSec(ps):null;
    if(sec){
      if(view==='home') {homeY=window.scrollY; fromHome=true;} else if(view===sec.id) fromHome=false; // moving inside a category: "back" then goes home by link
      view=sec.id; buildCat(sec,sub,size); homeEl.hidden=true; catEl.hidden=false; document.body.classList.add('catview');
      document.title=(SEO[lang]&&SEO[lang][sec.id])||(sec.title[lang]+' · Jolie Design');
      var y=0;
      if(pendingImg){var f=catEl.querySelector('[data-img="'+pendingImg+'"]'); if(f){y=f.getBoundingClientRect().top+window.scrollY-headH()-12; f.classList.add('flash')}}
      pendingImg=null; jump(y);
    } else {
      var was=view; view='home'; catEl.hidden=true; catEl.innerHTML=''; homeEl.hidden=false; document.body.classList.remove('catview');
      document.title=(SEO[lang]&&SEO[lang]['']) ||ui.siteTitle||document.title;
      if(id==='about'){var ab=document.getElementById('about'); jump(ab.getBoundingClientRect().top+window.scrollY-headH()-12)}
      else if(was && was!=='home'){ if(fromHome) jump(homeY); else {var c=document.getElementById('c-'+was); jump(c?c.getBoundingClientRect().top+window.scrollY-headH()-12:0)} }
      else if(!initial) jump(0);
      fromHome=false;
    }
    [].forEach.call(tabs.children,function(a){a.classList.toggle('on',a.getAttribute('data-sec')===(view==='home'?(id==='about'?'about':''):view))});
    updHead(); setFloat();
  }
  // in-site links change the address without reloading the page
  document.addEventListener('click',function(e){
    if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    var a=e.target.closest&&e.target.closest('a[data-nav]'); if(!a||!data)return;
    var u=new URL(a.href,location.href); if(u.origin!==location.origin)return;
    e.preventDefault();
    if(u.pathname===location.pathname&&u.search===location.search&&u.hash===location.hash){ if(u.hash==='#about')route(false); else jump(0); return }
    history.pushState(null,'',u.pathname+u.search+u.hash); route(false);
  });
  document.getElementById('scrollCue').addEventListener('click',function(){var c=document.getElementById('cats');window.scrollTo({top:c.getBoundingClientRect().top+window.scrollY-headH()-8,behavior:'smooth'})});
  // header labels appear only once the hero's own labels have scrolled away (always on category pages)
  function updHead(){
    head.classList.toggle('scrolled',window.scrollY>8);
    var on=view!=='home'; if(!on){var hc=document.getElementById('heroCats'); on=hc.getBoundingClientRect().bottom<barH();}
    head.classList.toggle('tabs-on',on);
  }
  addEventListener('scroll',updHead,{passive:true}); addEventListener('resize',updHead);

  // ---- lightbox
  var lbEl=document.getElementById('lb'), lbImg=document.getElementById('lbImg'), lbCap=document.getElementById('lbCap'), lastFocus=null, lockY=0;
  var vi=0, lbViews=document.getElementById('lbViews');
  function show(i,v){cur=(i+flat.length)%flat.length;var f=flat[cur];vi=Math.max(0,Math.min(v||0,f.v.length-1));
    lbImg.src='/images/'+f.v[vi]+'-1200.webp'; lbImg.alt=f.t; lbCap.textContent=''; setAsk(f); document.getElementById('lbCount').textContent=(cur+1)+' / '+flat.length; lbEl.setAttribute('aria-label',f.t);
    lbViews.innerHTML=''; lbViews.hidden=f.v.length<2;
    if(f.v.length>1) f.v.forEach(function(id,k){var b=el('button',{type:'button','class':k===vi?'on':'','aria-label':(k+1)+' / '+f.v.length,'aria-pressed':k===vi?'true':'false'},[el('img',{src:'/images/'+id+'-600.webp',alt:'',loading:'lazy'})]);
      b.addEventListener('click',function(e){e.stopPropagation();show(cur,k)});lbViews.appendChild(b)});
    var nx=vi+1<f.v.length?f.v[vi+1]:flat[(cur+1)%flat.length].v[0]; (new Image()).src='/images/'+nx+'-1200.webp';}
  // forward/back walk through the views of a design, then on to the next design
  function step(d){var f=flat[cur];if(d>0){if(vi+1<f.v.length)show(cur,vi+1);else show(cur+1,0)}
    else{if(vi>0)show(cur,vi-1);else{var p=flat[(cur-1+flat.length)%flat.length];show(cur-1,p.v.length-1)}}}
  function setAsk(f){var url='https://joliedesign.co.il/images/'+f.img+'-1200.webp', what=f.sec+(f.size?' – '+f.size:'');
    document.getElementById('lbAskT').textContent=lang==='fr'?'Demander ce modèle':'לשאול על העיצוב הזה';
    document.getElementById('lbAsk').href=wa(lang==='fr'?'Bonjour Jolie Design, je souhaite des informations sur ce modèle ('+what+') :\n'+url
      :'שלום ג׳ולי עיצובים, אשמח לפרטים על העיצוב הזה ('+what+'):\n'+url)}
  function openLb(i){lastFocus=document.activeElement;show(i);lbEl.classList.add('open');lockY=window.scrollY;document.body.style.overflow='hidden';document.getElementById('lbX').focus({preventScroll:true});history.pushState({lb:1},'')}
  function closeLb(fromPop){if(!lbEl.classList.contains('open'))return;lbEl.classList.remove('open');document.body.style.overflow='';lbImg.style.transform='';
    if(lastFocus)lastFocus.focus({preventScroll:true}); jump(lockY); if(!fromPop&&history.state&&history.state.lb){skipPop=true;history.back()}}
  var skipPop=false; // closing the lightbox steps back over its own history entry: not a page change
  addEventListener('popstate',function(){ if(skipPop){skipPop=false;return} if(lbEl.classList.contains('open')) closeLb(true); else if(data) route(false) });
  var rtl=function(){return document.documentElement.dir==='rtl'};
  document.getElementById('lbX').onclick=function(){closeLb()};
  document.getElementById('lbN').onclick=function(e){e.stopPropagation();step(1)};
  document.getElementById('lbP').onclick=function(e){e.stopPropagation();step(-1)};
  lbEl.addEventListener('click',function(e){if(e.target===lbEl)closeLb()});
  document.addEventListener('keydown',function(e){if(!lbEl.classList.contains('open'))return;
    if(e.key==='Escape')closeLb();
    if(e.key==='ArrowRight')step(rtl()?-1:1);
    if(e.key==='ArrowLeft')step(rtl()?1:-1);
    if(e.key==='Tab'){var b=lbEl.querySelectorAll('button'),vis=[].filter.call(b,function(x){return x.offsetParent});var i=vis.indexOf(document.activeElement);e.preventDefault();vis[(i+(e.shiftKey?-1:1)+vis.length)%vis.length].focus()}});
  var sx=0,sy=0,touching=false;
  lbEl.addEventListener('touchstart',function(e){if(e.touches.length!==1)return;touching=true;sx=e.touches[0].clientX;sy=e.touches[0].clientY},{passive:true});
  lbEl.addEventListener('touchmove',function(e){if(!touching||e.touches.length!==1)return;var dx=e.touches[0].clientX-sx,dy=e.touches[0].clientY-sy;
    if(Math.abs(dx)>Math.abs(dy))lbImg.style.transform='translateX('+dx+'px)';else if(dy>0)lbImg.style.transform='translateY('+dy+'px)'},{passive:true});
  lbEl.addEventListener('touchend',function(e){if(!touching)return;touching=false;var t=e.changedTouches[0],ddx=t.clientX-sx,ddy=t.clientY-sy;lbImg.style.transform='';
    if(Math.abs(ddx)>60&&Math.abs(ddx)>Math.abs(ddy)){var fwd=ddx<0;if(rtl())fwd=!fwd;step(fwd?1:-1)}
    else if(ddy>90&&Math.abs(ddy)>Math.abs(ddx))closeLb()});

  document.getElementById('langBtn').addEventListener('click',function(){
    var other=lang==='he'?'fr':'he'; try{localStorage.setItem('jd-lang',other)}catch(e){}
    location.href=root(other)+(pathSec()?pathSec()+'/':'')+qs()+location.hash});

  if(!REDIRECT) fetch('/catalog.json',{cache:'no-cache'}).then(function(r){return r.json()}).then(function(j){data=j;render()})
    .catch(function(){});
})();
