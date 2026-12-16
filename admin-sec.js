// Admin page safety checks. Loaded before admin.js.
(function(){
  // 1. Refuse to show the admin page inside a frame on another site (clickjacking).
  if(window.top!==window.self){
    document.documentElement.style.display='none';
    try{window.top.location=window.location.href}catch(e){}
    throw new Error('admin.html must not be framed');
  }
  // 2. New passwords: at least 12 characters, not built from easy-to-guess words.
  //    The encrypted key file is public, so a weak password can be guessed offline.
  var WEAK=/jolie|johanna|nathalie|sultan|daniel|design|0548071343|8071343|password|123456|qwerty|abcdef/i;
  function msg(t){var e=document.getElementById('toast');if(!e)return;e.textContent=t;e.className='toast err';e.hidden=false;clearTimeout(e._t);e._t=setTimeout(function(){e.hidden=true},6000)}
  document.addEventListener('click',function(ev){
    var b=ev.target.closest&&ev.target.closest('#saveUser');if(!b)return;
    var pw=(document.getElementById('np')||{}).value||'', name=((document.getElementById('nu')||{}).value||'').trim().toLowerCase();
    var bad='';
    if(pw.length<12)bad='הסיסמה צריכה לפחות 12 תווים – עדיף משפט קצר שרק אתם מכירים';
    else if(WEAK.test(pw)||(name&&pw.toLowerCase().indexOf(name)>=0)||/^(.)\1+$/.test(pw))bad='סיסמה קלה לניחוש – בלי שם העסק, שמות, טלפון או רצפים';
    if(bad){ev.preventDefault();ev.stopImmediatePropagation();msg(bad)}
  },true);
})();
