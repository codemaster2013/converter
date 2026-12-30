(()=>{const S={url:'https://xdkxihfcfafhbxlhpqxp.supabase.co',key:'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhka3hpaGZjZmFmaGJ4bGhwcXhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNDA0MTEsImV4cCI6MjExMjkxNjQxMX0.JYmUog_Ctc8rDLFVWulkAj9xkwdV-NGRUDB4Cuv5uoo'};
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch(e){return d}},put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const page=document.body.dataset.doc,reading=/[?&]read=1/.test(location.search);let box=null,shown='',painted='';
const el=(t,x,p)=>{const e=document.createElement(t);if(x)e.textContent=x;if(p)p.appendChild(e);return e};
function paint(d){const m=document.querySelector('main');if(!m||painted===d.version)return;painted=d.version;
 [...m.children].forEach(c=>{if(!c.matches('a,.k,h1'))c.remove()});
 el('p','Last updated: '+(d.updated_at?new Date(d.updated_at).toLocaleString('en-IN',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST':new Date(d.updated_on+'T00:00:00').toLocaleDateString('en-IN',{dateStyle:'long'})),m);
 let ul=null;d.body.split(/\n/).forEach(l=>{l=l.trim();if(!l){ul=null;return}if(l.startsWith('- ')){if(!ul)ul=el('ul','',m);el('li',l.slice(2),ul);return}ul=null;el(l.startsWith('## ')?'h2':'p',l.replace(/^## /,''),m)})}
const rpc=(f,body,at)=>fetch(S.url+'/rest/v1/rpc/'+f,{method:'POST',headers:{apikey:S.key,Authorization:'Bearer '+at,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
const token=()=>{const A=get('aq_auth',null);return A&&A.at};
const close=()=>{if(box)box.remove();box=null;shown=''};
function ask(v){const t=v.need_terms,p=v.need_privacy,key=[token(),v.terms,v.privacy,t,p].join('|');if(shown===key)return;close();shown=key;
 const what=t&&p?'Terms of Service and Privacy Policy':t?'Terms of Service':'Privacy Policy',name=(v.first?'':'updated ')+what;
 box=el('div','',document.body);box.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(30,20,15,.75);display:flex;align-items:center;justify-content:center;padding:16px';
 const c=el('div','',box);c.setAttribute('role','dialog');c.setAttribute('aria-modal','true');c.style.cssText='background:#fff;color:#30251F;border-radius:20px;padding:24px;max-width:440px;width:100%;font:15px/1.6 Inter,system-ui,sans-serif';
 const h=el('h2',(v.first?'':'Updated ')+what,c);h.style.cssText='margin:0 0 10px;font-size:20px;color:#30251F';
 [[t,'index7.html?read=1','Read the Terms of Service'],[p,'index6.html?read=1','Read the Privacy Policy']].forEach(x=>{if(!x[0])return;const a=el('a',x[2],el('p','',c));a.href=x[1];a.target='_blank';a.style.color='#BD5528'});
 const lb=el('label','',c);lb.style.cssText='display:flex;gap:10px;align-items:flex-start;margin:14px 0';const ck=el('input','',lb);ck.type='checkbox';ck.style.cssText='width:20px;height:20px;flex:none';el('span','I agree to the '+name+'.',lb);
 const b=el('button','Continue',c);b.style.cssText='width:100%;padding:13px;border:0;border-radius:12px;background:#30251F;color:#fff;font:inherit;font-weight:600;opacity:.45';b.disabled=true;ck.onchange=()=>{b.disabled=!ck.checked;b.style.opacity=ck.checked?1:.45};
 const er=el('p','',c);b.onclick=async()=>{b.disabled=true;try{const r=await rpc('accept_legal',{p_terms:v.terms,p_privacy:v.privacy,p_visitor:''},token());if(!r.ok)throw 0;close()}catch(e){er.textContent='Could not save. Please try again.';b.disabled=false;shown='';check()}}}
async function check(){if(page){try{const r=await fetch(S.url+'/rest/v1/legal_docs?select=*&doc=eq.'+page,{headers:{apikey:S.key},cache:'no-store'});if(!r.ok)throw 0;paint((await r.json())[0])}catch(e){const l=document.getElementById('lg');if(l)l.textContent='The latest version could not be loaded. Check your internet and reload.'}}
 const at=token();if(reading||!at)return close();
 try{const r=await rpc('my_legal',{},at);if(!r.ok)return;const v=await r.json();if(token()!==at)return;if(v&&(v.need_terms||v.need_privacy))ask(v);else close()}catch(e){}}
window.aqCheck=()=>{shown='';if(box){box.remove();box=null}check()};
check();setInterval(()=>{if(!document.hidden)check()},5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});window.addEventListener('storage',check);})();
