/* Gráficos en SVG. Cada función devuelve un <svg> con tamaño lógico w × alto. */
const G=(()=>{
const {TIPOS,TNOM}=Motor;
const PAL={claro:{bg:'#ffffff',ink:'#15202b',sua:'#50606e',lin:'#dde4e9',base:'#1e7fb5',zona:'#dff3e1',e:{'light-blue':'#1e9bd7',yellow:'#c98500','dark-green':'#146b43',purple:'#8b55d9'},ok:'#0a9420',aviso:'#f2a600',mal:'#dc3c3d',bajo:'#93a1ad',nd:'#c5ced5',top:['#dc3c3d','#f07c12','#f7cf00'],topT:['#ffffff','#15202b','#15202b'],r0:[226,241,249],r1:[10,84,124]},
 noche:{bg:'#15171c',ink:'#eef2f5',sua:'#a3b0bb',lin:'#2e353e',base:'#4db3e6',zona:'#17301c',e:{'light-blue':'#3aa0d6',yellow:'#c99312','dark-green':'#2b8a5c',purple:'#b07cf0'},ok:'#0aac23',aviso:'#fbb315',mal:'#e8595a',bajo:'#71808c',nd:'#48525c',top:['#e8595a','#f58a2a','#ffd928'],topT:['#15202b','#15202b','#15202b'],r0:[31,45,54],r1:[120,205,242]}};
const S={C:PAL.claro,nom:{}};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f=(v,d=1)=>v==null||!isFinite(v)?'–':v.toLocaleString('es-AR',{minimumFractionDigits:0,maximumFractionDigits:d});
const col=t=>S.C[t]||S.C.nd,tono=r=>col(r.tono);
const glifo=(t,x,y,s=6)=>{const c=col(t);return t==='ok'?`<circle cx="${x}" cy="${y}" r="${s*.85}" fill="${c}"/>`:t==='aviso'?`<path d="M${x} ${y-s}L${x+s} ${y+s*.8}H${x-s}Z" fill="${c}"/>`:t==='mal'?`<path d="M${x} ${y-s}L${x+s} ${y}L${x} ${y+s}L${x-s} ${y}Z" fill="${c}"/>`:t==='bajo'?`<path d="M${x} ${y+s*.8}L${x+s} ${y-s*.8}H${x-s}Z" fill="${c}"/>`:`<rect x="${x-s*.8}" y="${y-s*.3}" width="${s*1.6}" height="${s*.6}" fill="${c}"/>`};
const ico=t=>`<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">${glifo(t,7,7)}</svg>`;
const txt=(x,y,s,o={})=>`<text x="${x}" y="${y}" font-size="${o.t||12}" font-weight="${o.p||400}" text-anchor="${o.a||'start'}" fill="${o.c||S.C.sua}" font-family="${o.f||'Nunito Sans'},Arial,sans-serif">${esc(s)}</text>`;
const lindo=m=>{if(!(m>0))return 1;const p=10**Math.floor(Math.log10(m));for(const k of[1,1.5,2,2.5,3,4,5,6,8,10])if(k*p>=m*.999)return k*p};
const zona=(x,y,w,h,tip)=>`<rect x="${x}" y="${y}" width="${Math.max(0,w)}" height="${Math.max(0,h)}" fill="transparent" data-tip="${esc(tip)}"/>`;
const svg=(w,h,s,l)=>`<svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="${esc(l)}">${s}</svg>`;
const barra=(x,y,w,h,c)=>{const r=Math.min(4,w/2,h);return h>0?`<path d="M${x} ${y+h}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+w-r}Q${x+w} ${y} ${x+w} ${y+r}V${y+h}Z" fill="${c}"/>`:''};
const vacio=w=>svg(w,60,txt(w/2,34,'Sin datos con este filtro',{a:'middle',t:14}),'Sin datos');
const I=46;
function eje(N,w){const gap=14,Ms=[...new Set(N.map(n=>n.M))],an=(w-I-4-gap*(Ms.length-1))/Math.max(N.length,1),p={};let x=I,m=N[0]&&N[0].M;for(const n of N){if(n.M!==m){x+=gap;m=n.M}p[n.id]=x;x+=an}return{an:Math.min(an,90),p,Ms}}
function pieX(N,e,y){let s='';N.forEach(n=>{if(e.an<13&&n.L%2===0)return;s+=txt(e.p[n.id]+e.an/2,y+15,(e.an<24?'':'N')+n.L,{a:'middle'})});for(const M of e.Ms){const q=N.filter(n=>n.M===M),an=q.length*e.an,t=`Memoria ${M}${S.nom[M]?': '+S.nom[M]:''}`;s+=txt(e.p[q[0].id],y+34,t.length*7.2>an?'Memoria '+M:t,{t:13,p:700,c:S.C.ink})}return s}
const reja=(w,y,m,suf,n=[0,.5,1])=>n.map(g=>`<path d="M${I} ${y(m*g)}H${w}" stroke="${S.C.lin}"/>`+txt(I-8,y(m*g)+4,f(m*g,m<3?2:1)+suf,{a:'end'})).join('');
/* niveles en X */
function base(w,N,filas,o){const H=o.alto||230,e=eje(N,w),m=o.max||lindo(Math.max(0,...filas.map(r=>r.valor||0))),y=v=>H-Math.min(v,m)/m*(H-24);let z='';
  if(o.zona)for(const r of filas){const q=o.zona(r),x=e.p[r.id];if(!q||x==null||q[0]>=m)continue;const a=y(Math.min(q[1],m)),b=y(q[0]);z+=`<rect x="${x-.3}" y="${a}" width="${e.an+.6}" height="${b-a}" fill="${S.C.zona}"/>`}
  const L=[];if(o.zona)for(const r of filas){const q=o.zona(r),x=e.p[r.id];if(q&&x!=null)for(const v of q)if(v>0&&v<m)L.push(`M${(x-.3).toFixed(1)} ${y(v).toFixed(1)}h${(e.an+.6).toFixed(1)}`)}
  return{H,e,m,y,s:z+reja(w,y,m,o.suf||''),lim:L.length?`<path d="${L.join('')}" stroke="${S.C.ok}" stroke-width="1.5" fill="none"/><path d="${L.join('')}" stroke="${S.C.bg}" stroke-width=".6" fill="none"/>`:''}}
const marcaMax=(filas)=>{const t=Math.max(...filas.map(r=>r.valor||0));return t>0?filas.find(r=>r.valor===t):null};
/* etiquetas con el valor: la del máximo, o las que elija o.marcas; si dos se tocan, una sube */
const marcar=(filas,o,px,py,an)=>{if(o.todas&&an>=20)return filas.map(r=>txt(px(r),py(r)+1,f(r.valor,o.dec||0),{a:'middle',p:700,t:11,c:S.C.ink})).join('');const q=o.marcas?filas.filter(o.marcas):[marcaMax(filas)].filter(Boolean),p=[];return q.sort((a,b)=>a.valor-b.valor).map(r=>{const t=f(r.valor,o.dec??1)+(o.suf||''),x=px(r),a=t.length*4.2+2;let y=py(r);while(p.some(k=>Math.abs(k.x-x)<k.a+a&&Math.abs(k.y-y)<14))y-=3;p.push({x,y,a});return txt(x,y,t,{a:'middle',p:700,t:13,c:S.C.ink}).replace('<text ',`<text paint-order="stroke" stroke="${S.C.bg}" stroke-width="3" stroke-linejoin="round" `)}).join('')};
function columnas(w,N,filas,o={}){if(!filas.length)return vacio(w);const{H,e,y,lim,s:s0}=base(w,N,filas,o);let s=s0;
  for(const r of filas){const x=e.p[r.id];if(x==null)continue;const b=Math.max(5,Math.min(e.an-3,44)),bx=x+(e.an-b)/2,yy=y(r.valor||0),c=(o.color||tono)(r);
    s+=barra(bx,yy,b,H-yy,c);if(!r.valor)s+=`<rect x="${bx}" y="${H-2}" width="${b}" height="2" fill="${c}"/>`}
  s+=marcar(filas.filter(r=>e.p[r.id]!=null),o,r=>e.p[r.id]+e.an/2,r=>y(r.valor||0)-6,e.an);
  return svg(w,H+42,s+lim+filas.map(r=>e.p[r.id]==null?'':zona(e.p[r.id],0,e.an,H,o.tip(r))).join('')+pieX(N,e,H),'Columnas por nivel')}
function linea(w,N,filas,o={}){if(!filas.length)return vacio(w);const{H,e,y,s:s0}=base(w,N,filas,o);let s=s0;const px=r=>e.p[r.id]+e.an/2;
  for(const M of e.Ms){const q=filas.filter(r=>r.memoria===M);if(!q.length)continue;const d=q.map((r,i)=>(i?'L':'M')+px(r)+' '+y(r.valor||0)).join('');if(o.area)s+=`<path d="${d}L${px(q[q.length-1])} ${H}L${px(q[0])} ${H}Z" fill="${S.C.base}" opacity=".16"/>`;s+=`<path d="${d}" fill="none" stroke="${S.C.base}" stroke-width="2.5" stroke-linejoin="round"/>`}
  for(const r of filas){const c=(o.color||tono)(r);s+=`<circle cx="${px(r)}" cy="${y(r.valor||0)}" r="5.5" fill="${c}" stroke="${S.C.bg}" stroke-width="2"/>`;s+=zona(e.p[r.id],0,e.an,H,o.tip(r))}
  const ba=(r,i)=>{const v=j=>filas[j]&&filas[j].memoria===r.memoria?filas[j].valor:-1;return v(i-1)>r.valor&&v(i+1)>r.valor}; // en un pozo de la línea el número va debajo
  s+=marcar(filas,o,px,r=>y(r.valor||0)+(o.todas&&ba(r,filas.indexOf(r))?18:-11),e.an);
  return svg(w,H+42,s+pieX(N,e,H),'Línea por nivel')}
function puntos(w,N,filas,o={}){if(!filas.length)return vacio(w);const{H,e,y,s:s0}=base(w,N,filas,o);let s=s0;
  for(const r of filas){const x=e.p[r.id]+e.an/2,c=(o.color||tono)(r),yy=y(r.valor||0);s+=`<path d="M${x} ${H}V${yy}" stroke="${c}" stroke-width="2.5"/><circle cx="${x}" cy="${yy}" r="${Math.min(8,e.an*.36)}" fill="${c}"/>`;s+=zona(e.p[r.id],0,e.an,H,o.tip(r))}
  s+=marcar(filas,o,r=>e.p[r.id]+e.an/2,r=>y(r.valor||0)-13,e.an);
  return svg(w,H+42,s+pieX(N,e,H),'Puntos por nivel')}
/* un panel por enemigo */
function paneles(w,N,filas,o={}){if(!filas.length)return vacio(w);let s='',y0=0;const vis=TIPOS.filter(t=>filas.some(r=>r.enemigo===t)),m=o.max||lindo(Math.max(0,...filas.map(r=>r.valor||0))),e=eje(N,w),H=o.alto?Math.max(40,(o.alto-vis.length*38)/vis.length):76;
  for(const t of vis){const b0=y0+26+H,y=v=>b0-Math.min(v,m)/m*H;s+=`<circle cx="${I+6}" cy="${y0+12}" r="6" fill="${S.C.e[t]}"/>`+txt(I+18,y0+16,TNOM[t],{p:700,t:13,c:S.C.ink});const q=filas.filter(r=>r.enemigo===t);
    const z=!o.zonaR&&o.zona&&o.zona(q[0]);let lr='';if(o.zonaR)for(const r of q){const[a,c]=o.zonaR(r),x=e.p[r.id],A=y(Math.min(c,m)),B=y(Math.min(a,m));s+=`<rect x="${x}" y="${A}" width="${e.an}" height="${Math.max(0,B-A)}" fill="${S.C.zona}"/>`;for(const v of[a,c])if(v>0&&v<m)lr+=`M${x+1} ${y(v)}h${e.an-2}`}if(z&&z[0]<m)s+=`<rect x="${I}" y="${y(Math.min(z[1],m))}" width="${w-I}" height="${y(z[0])-y(Math.min(z[1],m))}" fill="${S.C.zona}"/>`;
    let lz=lr?`<path d="${lr}" stroke="${S.C.ok}" stroke-width="1.5" fill="none"/>`:'';if(z)for(const v of z)if(v>0&&v<m)lz+=`<path d="M${I} ${y(v)}H${w}" stroke="${S.C.ok}" stroke-width="1.5"/>`;
    for(const g of[0,1])s+=`<path d="M${I} ${b0-H*g}H${w}" stroke="${S.C.lin}"/>`+txt(I-8,b0-H*g+4,f(m*g,1)+(o.suf||''),{a:'end'});
    for(const r of q){const x=e.p[r.id],b=Math.max(5,Math.min(e.an-3,44));s+=barra(x+(e.an-b)/2,y(r.valor),b,b0-y(r.valor),(o.color||tono)(r))}s+=lz;for(const r of q)s+=zona(e.p[r.id],y0+20,e.an,H+6,o.tip(r));
    y0+=H+38}
  return svg(w,y0+36,s+pieX(N,e,y0-10),'Un panel por enemigo, columnas por nivel')}
function apiladas(w,N,filas,o){if(!filas.length)return vacio(w);const e=eje(N,w),H=o.alto||250,y=v=>H-v/100*(H-22);let s=reja(w,y,100,'%');
  for(const n of N){let a=0;const b=Math.max(5,Math.min(e.an-3,44)),x=e.p[n.id]+(e.an-b)/2,q=filas.filter(r=>r.id===n.id);for(const t of TIPOS){const r=q.find(r=>r.enemigo===t);if(!r||!r.valor)continue;const y1=y(a+r.valor),h=y(a)-y1;a+=r.valor;s+=`<rect x="${x}" y="${y1+1}" width="${b}" height="${Math.max(0,h-2)}" rx="1.5" fill="${S.C.e[t]}"/>`+zona(e.p[n.id],y1,e.an,h,o.tip(r))}
    const p=q.some(r=>r.tono==='mal')?'mal':q.some(r=>r.tono==='aviso')?'aviso':null;if(p)s+=glifo(p,e.p[n.id]+e.an/2,10,5)}
  return svg(w,H+42,s+pieX(N,e,H),'Distribución apilada por nivel')}
/* segmentos propios por nivel: r.seg=[{v,c,tip}], en % */
function segmentos(w,N,filas,o){if(!filas.length)return vacio(w);const e=eje(N,w),H=o.alto||250,y=v=>H-v/100*(H-22);let s=reja(w,y,100,'%');
  for(const r of filas){let a=0;const b=Math.max(5,Math.min(e.an-3,44)),x=e.p[r.id]+(e.an-b)/2;for(const q of r.seg){if(!q.v)continue;const y1=y(a+q.v),h=y(a)-y1;a+=q.v;s+=`<rect x="${x}" y="${y1+1}" width="${b}" height="${Math.max(0,h-2)}" rx="1.5" fill="${q.c}"/>`+zona(e.p[r.id],y1,e.an,h,q.tip)}}
  return svg(w,H+42,s+pieX(N,e,H),'Porcentaje de casos por rango en cada nivel')}
/* columnas apiladas al 100% sobre categorías sueltas: [{et,n,seg:[{v,c,tip}]}] */
function apiladasCat(w,it,o={}){if(!it.length)return vacio(w);const H=o.alto||250,y=v=>H-v/100*(H-22),an=Math.min(90,(w-I)/it.length),x0=I;let s=reja(w,y,100,'%');
  it.forEach((r,i)=>{let a=0;const b=Math.max(6,Math.min(an-6,54)),x=x0+i*an+(an-b)/2;for(const q of r.seg){if(!q.v)continue;const y1=y(a+q.v),h=y(a)-y1;a+=q.v;s+=`<rect x="${x}" y="${y1+1}" width="${b}" height="${Math.max(0,h-2)}" rx="1.5" fill="${q.c}"/>`;if(h>=17&&b>=30)s+=txt(x+b/2,y1+h/2+4,f(q.v,0)+'%',{a:'middle',t:11,p:700,c:q.t});s+=zona(x0+i*an,y1,an,h,q.tip)}s+=txt(x+b/2,H+16,r.et,{a:'middle'})+(an>=34?txt(x+b/2,H+31,r.n,{a:'middle',t:10}):'')});
  return svg(w,H+52,s+txt(x0,H+48,o.pie||'',{t:12}),o.nom||'Distribución por oleada')}
/* escala de impactos de Slam: 0 en gris y después un mismo color cada vez más intenso */
const escalaN=i=>i?`rgb(${mezcla([0,.28,.5,.75,1][i])})`:S.C.nd,sobreN=i=>{if(!i)return'#15202b';const q=mezcla([0,.28,.5,.75,1][i]);return q[0]*.3+q[1]*.59+q[2]*.11>140?'#15202b':'#ffffff'};
/* un círculo por cantidad, con el tamaño según cuántos jugadores hay: r.pts=[{v,n,c,tip}] */
function circulos(w,N,filas,o){if(!filas.length)return vacio(w);const H=o.alto||250,{e,y,s:s0}=base(w,N,filas,{...o,alto:H-14}),M=Math.max(...filas.flatMap(r=>r.pts.map(p=>p.n))),R=Math.min(12,Math.max(4,e.an/2-1));let s=s0;
  for(const r of filas)for(const p of r.pts){const x=e.p[r.id]+e.an/2,q=Math.max(3,R*Math.sqrt(p.n/M));s+=`<circle cx="${x}" cy="${y(p.v)}" r="${q.toFixed(1)}" fill="${p.c}" stroke="${S.C.bg}" stroke-width="1.5"/>`+zona(e.p[r.id],y(p.v)-10,e.an,20,p.tip)}
  return svg(w,H+42,s+pieX(N,e,H),(o.nom||'Valor de cada caso')+' por nivel')}
function lineasE(w,N,filas,o){if(!filas.length)return vacio(w);const{H,e,y,s:s0}=base(w,N,filas,{...o,zona:null});let s=s0;
  for(const t of TIPOS)for(const M of e.Ms){const q=filas.filter(r=>r.enemigo===t&&r.memoria===M);if(!q.length)continue;s+=`<path d="${q.map((r,i)=>(i?'L':'M')+(e.p[r.id]+e.an/2)+' '+y(r.valor)).join('')}" fill="none" stroke="${S.C.e[t]}" stroke-width="2.5" stroke-linejoin="round"/>`}
  for(const r of filas){const x=e.p[r.id]+e.an/2;s+=`<circle cx="${x}" cy="${y(r.valor)}" r="4.5" fill="${S.C.e[r.enemigo]}" stroke="${S.C.bg}" stroke-width="1.5"/>`+zona(x-8,y(r.valor)-8,16,16,o.tip(r))}
  return svg(w,H+42,s+pieX(N,e,H),'Una línea por enemigo')}
/* mapas: filas = oleadas o enemigos */
const mezcla=t=>S.C.r0.map((v,i)=>Math.round(v+(S.C.r1[i]-v)*t));
function calor(w,N,filas,o={}){if(!filas.length)return vacio(w);const en=!!filas[0].enemigo,vis=en?TIPOS.filter(t=>filas.some(r=>r.enemigo===t)):null,W=en?vis.length:Math.max(1,...filas.map(r=>r.oleada)),e=eje(N,w),a=o.alto?Math.min(en?90:60,o.alto/W):en?44:22,m=o.max||Math.max(...filas.map(r=>r.valor||0))||1;
  const fi=r=>en?vis.indexOf(r.enemigo):W-r.oleada;let s='';for(let i=0;i<W;i++)if(en||a>=13||i%2===0||W<4)s+=en?`<circle cx="${I-18}" cy="${i*a+a/2}" r="8" fill="${S.C.e[vis[i]]}"/>`:txt(I-8,(W-1-i)*a+a/2+4,i+1,{a:'end'});
  for(const r of filas){const x=e.p[r.id];if(x==null)continue;const y=fi(r)*a;let c,cl;
    if(o.tonos){c=tono(r);cl=r.tono==='aviso'||r.tono==='nd'}else{const q=mezcla(Math.sqrt(Math.min(1,(r.valor||0)/m)));c=`rgb(${q})`;cl=q[0]*.3+q[1]*.59+q[2]*.11>140}
    const al=a>=15&&!o.tonos&&(r.tono==='mal'||r.tono==='aviso');
    s+=o.burbuja?`<rect x="${x+1}" y="${y+1}" width="${e.an-2}" height="${a-2}" rx="3" fill="${S.C.lin}" opacity=".35"/>`+(r.valor?`<circle cx="${x+e.an/2}" cy="${y+a/2}" r="${Math.max(2,Math.sqrt(r.valor/m)*Math.min(e.an,a)*.48)}" fill="${o.tonoB===false?S.C.base:tono(r)}"/>`:''):`<rect x="${x+(al?2:1)}" y="${y+(al?2:1)}" width="${e.an-(al?4:2)}" height="${a-(al?4:2)}" rx="3" fill="${c}"${al?` stroke="${tono(r)}" stroke-width="2"`:''}/>`;
    if(!o.burbuja&&r.valor>0&&e.an>=20&&a>=14){const q=f(r.valor,r.valor>=10||(e.an<30&&r.valor>=1)?0:1);if(q!=='0')s+=txt(x+e.an/2,y+a/2+4,q,{a:'middle',t:11,p:600,c:cl?'#15202b':'#ffffff'})}
    s+=zona(x,y,e.an,a,o.tip(r))}
  return svg(w,W*a+42,s+pieX(N,e,W*a),en?'Mapa: enemigos por nivel':'Mapa: oleadas por nivel')}
/* categorías sueltas: [{et,valor,c,tip}] */
function cats(w,it,o={}){if(!it.length)return vacio(w);const H=o.alto||230,m=o.max||lindo(Math.max(...it.map(x=>x.valor))),y=v=>H-Math.min(v,m)/m*(H-24),an=Math.min(130,(w-I)/it.length),x0=I+Math.max(0,((w-I)-an*it.length)/2);let s=reja(w,y,m,o.suf||'');
  const cabe=Math.floor(an/6.6);it.forEach((r,i)=>{const b=Math.max(6,Math.min(an-6,70)),x=x0+i*an+(an-b)/2,yy=y(r.valor);s+=barra(x,yy,b,H-yy,r.c);if(an>26)s+=txt(x+b/2,yy-6,f(r.valor,o.dec??1)+(o.suf||''),{a:'middle',p:700,t:13,c:S.C.ink});
    const pal=String(r.et).split(' ');let l=[''];for(const p of pal){if((l[l.length-1]+' '+p).trim().length<=cabe||!l[l.length-1])l[l.length-1]=(l[l.length-1]+' '+p).trim();else l.push(p)}
    l.slice(0,3).forEach((t,q)=>s+=txt(x+b/2,H+16+q*14,t,{a:'middle',t:an<48?10:12}));s+=zona(x0+i*an,0,an,H,r.tip||r.et)});return svg(w,H+52,s,'Columnas')}
function barrasH(w,it,o={}){if(!it.length)return vacio(w);const a=o.alto?Math.min(96,(o.alto-(o.marca?22:0))/it.length):it.length>24?16:it.length>8?24:38,izq=Math.min(o.izq||200,w*.4),m=o.max||lindo(Math.max(...it.map(r=>r.valor)))||1,X=v=>izq+Math.min(v,m)/m*(w-izq-76),o0=o.marca?22:0;let s='';
  if(o.zona&&o.zona[0]<m)s+=`<rect x="${X(o.zona[0])}" y="${o0}" width="${X(Math.min(o.zona[1],m))-X(o.zona[0])}" height="${it.length*a}" fill="${S.C.zona}"/>`;
  if(o.marca)for(const v of o.marca)if(v!=null&&v<=m)s+=`<path d="M${X(v)} 16V${o0+it.length*a}" stroke="${S.C.sua}" opacity=".6"/>`+txt(X(v),12,f(v),{a:'middle'});
  it.forEach((r,i)=>{const y=o0+i*a,h=Math.max(5,a-(a>20?10:3)),L=r.valor?Math.max(6,X(r.valor)-izq):0,c=Math.floor(izq/7.4),et=r.et.length>c?r.et.slice(0,c-1)+'…':r.et;if(a>=12)s+=txt(izq-10,y+a/2+4,et,{a:'end',t:a>20?13:11,c:a>20?S.C.ink:S.C.sua});
    if(L)s+=`<path d="M${izq} ${y+(a-h)/2}h${L-3}q3 0 3 3v${h-6>0?h-6:0}q0 3 -3 3H${izq}Z" fill="${r.c}"/>`;if(a>20||i===0||i===it.length-1||r.eti)s+=txt(izq+L+8,y+a/2+4,f(r.valor,o.dec??1)+(o.suf||''),{p:700,t:13,c:S.C.ink});s+=zona(0,y,w,a,r.tip||r.et)});
  return svg(w,o0+it.length*a+6,s,'Barras horizontales')}
function torta(w,it,o={}){it=it.filter(x=>x.valor>0);if(!it.length)return vacio(w);const T=it.reduce((a,x)=>a+x.valor,0),H=o.alto?o.alto+30:Math.max(250,it.length*26+16),R=Math.min(H/2-8,w*.24),cx=Math.min(w*.3,R+30),cy=H/2,ag=o.llena?0:R*.56;let an=-Math.PI/2,s='';
  const P=(a,r)=>`${(cx+Math.cos(a)*r).toFixed(2)} ${(cy+Math.sin(a)*r).toFixed(2)}`;
  it.forEach(x=>{const d=Math.min(x.valor/T,.99999)*Math.PI*2,b=an+d,g=d>Math.PI?1:0;s+=`<path d="M${P(an,R)}A${R} ${R} 0 ${g} 1 ${P(b,R)}${ag?`L${P(b,ag)}A${ag} ${ag} 0 ${g} 0 ${P(an,ag)}Z`:`L${cx} ${cy}Z`}" fill="${x.c}" stroke="${S.C.bg}" stroke-width="2.5" data-tip="${esc(x.tip||x.et)}"/>`;if(d>.35){const c=an+d/2;s+=txt(cx+Math.cos(c)*(ag?(R+ag)/2:R*.68),cy+Math.sin(c)*(ag?(R+ag)/2:R*.68)+5,f(x.valor/T*100,0)+'%',{a:'middle',p:700,t:14,c:x.ct||'#ffffff'})}an=b});
  const lx=cx+R+36,a=Math.min(34,(H-10)/it.length),y0=cy-a*it.length/2,c=Math.floor((w-lx-24)/7.4);it.forEach((x,i)=>{const y=y0+i*a+a/2,t=`${x.et}: ${f(x.valor,o.dec??0)}${o.suf||''}`;s+=`<rect x="${lx}" y="${y-7}" width="14" height="14" rx="4" fill="${x.c}"/>`+txt(lx+22,y+5,t.length>c?t.slice(0,c-1)+'…':t,{t:14,c:S.C.ink})});
  return svg(w,H,s,'Gráfico de torta')}
/* el nivel de principio a fin: un círculo por oleada con Power-ups, según cuántos salieron, y la marca del promedio. r.pts=[{v,p}] */
function recorrido(w,it,o={}){if(!it.length)return vacio(w);const a=o.alto?Math.min(34,(o.alto-22)/it.length):22,izq=70,X=v=>izq+v/100*(w-izq-64),H=22+it.length*a;let s='';
  for(const g of[0,25,50,75,100])s+=`<path d="M${X(g)} 18V${H}" stroke="${S.C.lin}"/>`+txt(X(g),12,g+'%',{a:'middle'});
  it.forEach((r,i)=>{const y=22+i*a+a/2;s+=txt(izq-12,y+4,r.id,{a:'end',t:a>18?13:a>13?11:9,c:S.C.ink})+`<path d="M${X(0)} ${y}H${X(100)}" stroke="${S.C.lin}" stroke-width="2"/>`;for(const p of r.pts)s+=`<circle cx="${X(p.v)}" cy="${y}" r="${Math.max(2,Math.sqrt(p.p)*a*.46).toFixed(1)}" fill="${S.C.base}" opacity=".55"/>`;
    s+=`<path d="M${X(r.valor)} ${y-a*.42}V${y+a*.42}" stroke="${S.C.bg}" stroke-width="6"/><path d="M${X(r.valor)} ${y-a*.42}V${y+a*.42}" stroke="${S.C.ink}" stroke-width="3"/>`+txt(w-4,y+4,f(r.valor,0)+'%',{a:'end',p:700,t:a>18?13:a>13?11:9,c:S.C.ink})+zona(0,y-a/2,w,a,r.tip)});
  return svg(w,H+4,s,'Recorrido de cada nivel, con las oleadas en que aparecen los Power-ups')}
/* áreas proporcionales: [{et,valor,c,ct,tip}]; cada rectángulo ocupa su parte del total */
function areas(w,it,o={}){it=it.filter(x=>x.valor>0).sort((a,b)=>b.valor-a.valor);if(!it.length)return vacio(w);const H=o.alto||280,T=it.reduce((a,x)=>a+x.valor,0),k=w*H/T;let x=0,y=0,W=w,h=H,i=0,s='';
  const peor=(q,l)=>{const t=q.reduce((a,r)=>a+r.valor*k,0);return Math.max(...q.map(r=>{const a=r.valor*k;return Math.max(l*l*a/(t*t),t*t/(l*l*a))}))};
  while(i<it.length){const l=Math.min(W,h),q=[it[i++]];while(i<it.length&&peor([...q,it[i]],l)<=peor(q,l))q.push(it[i++]);const g=q.reduce((a,r)=>a+r.valor*k,0)/l;let d=0;
    for(const r of q){const z=r.valor*k/g,[a,b,A,B]=W>=h?[x,y+d,g,z]:[x+d,y,z,g],v=f(r.valor,o.dec??0)+(o.suf||''),t=Math.min(18,Math.max(11,A/6));d+=z;s+=`<rect x="${a+1}" y="${b+1}" width="${Math.max(0,A-2)}" height="${Math.max(0,B-2)}" rx="3" fill="${r.c}"/>`;
      if(A>r.et.length*t*.62+8&&B>t*2.5)s+=txt(a+A/2,b+B/2-2,r.et,{a:'middle',p:700,t,c:r.ct})+txt(a+A/2,b+B/2+t,v,{a:'middle',t,c:r.ct});else if(A>r.et.length*6.8+4&&B>14)s+=txt(a+A/2,b+B/2+4,r.et,{a:'middle',p:700,t:11,c:r.ct});s+=zona(a,b,A,B,r.tip||r.et)}
    if(W>=h){x+=g;W-=g}else{y+=g;h-=g}}
  return svg(w,H+4,s,'Áreas proporcionales al porcentaje de cada nivel')}
/* de mayor a menor, con la suma acumulada en la misma escala: [{et,valor,c,tip}] en % */
function acumulado(w,it,o={}){it=it.filter(x=>x.valor>0).sort((a,b)=>b.valor-a.valor);if(!it.length)return vacio(w);const H=o.alto||250,y=v=>H-v/100*(H-24),an=Math.min(90,(w-I)/it.length),px=i=>I+i*an+an/2;let s=reja(w,y,100,'%'),a=0,d='',c='',z='',m=-1;
  it.forEach((r,i)=>{a+=r.valor;const b=Math.max(5,Math.min(an-4,54));s+=barra(px(i)-b/2,y(r.valor),b,H-y(r.valor),r.c);const et=an<46?r.et.split('·'):[r.et];if(an>=24||i%2===0)et.forEach((t,j)=>s+=txt(px(i),H+16+j*13,t,{a:'middle',t:an<30?10:12}));
    d+=(i?'L':'M')+px(i)+' '+y(a);c+=`<circle cx="${px(i)}" cy="${y(a)}" r="3.5" fill="${S.C.sua}" stroke="${S.C.bg}" stroke-width="1.5"/>`;z+=zona(I+i*an,0,an,H,`${r.tip}\nAcumulado: ${f(a,1)}%`);if(m<0&&a>=50-1e-9){m=i;c+=`<circle cx="${px(i)}" cy="${y(a)}" r="6.5" fill="${S.C.ink}" stroke="${S.C.bg}" stroke-width="2"/>`+txt(px(i)+12,y(50)+18,`${i+1} ${i?'niveles suman':'nivel suma'} ${f(a,0)}%`,{p:700,t:13,c:S.C.ink})}});
  return svg(w,H+42,s+`<path d="${d}" fill="none" stroke="${S.C.sua}" stroke-width="2"/>`+c+z,'Porcentaje por nivel, de mayor a menor, con el acumulado')}
/* sesiones sobre una recta, con los rangos de fondo */
function franja(w,it,cortes,bandas,o={}){if(!it.length)return vacio(w);const H=o.alto||230,m=lindo(Math.max(...it.map(x=>x.valor),...(cortes||[]).filter(x=>x!=null))),X=v=>20+v/m*(w-40);let s='',a=0;
  if(cortes&&cortes.some(c=>c!=null))bandas.forEach((b,i)=>{const z=i<cortes.length?cortes[i]:m;if(z==null)return;const x1=X(Math.min(a,m)),x2=X(Math.min(z,m));if(x2>x1){s+=`<rect x="${x1}" y="0" width="${x2-x1}" height="${H}" fill="${col(b.tono)}" opacity=".16"/>`;if(x2-x1>b.txt.length*6.6)s+=txt((x1+x2)/2,16,b.txt,{a:'middle',p:700,c:S.C.ink})}a=z});
  s+=`<path d="M20 ${H}H${w-20}" stroke="${S.C.sua}"/>`;for(let i=0;i<=4;i++)s+=txt(X(m*i/4),H+16,f(m*i/4)+(i===4?(o.suf||''):''),{a:i===4?'end':'middle'});
  const pu=[];[...it].sort((a,b)=>a.valor-b.valor).forEach(r=>{const x=X(r.valor);let n=0;while(pu.some(p=>p.n===n&&Math.abs(p.x-x)<13))n++;pu.push({x,n});const y=H-12-n*14;s+=`<circle cx="${x}" cy="${y}" r="6" fill="${r.c}" stroke="${S.C.bg}" stroke-width="1.5"/>`+zona(x-7,y-7,14,14,r.tip)});
  return svg(w,H+24,s,'Cada punto es un caso')}
return {PAL,S,esc,f,col,tono,glifo,ico,txt,columnas,linea,puntos,paneles,apiladas,segmentos,circulos,apiladasCat,escalaN,sobreN,lineasE,calor,cats,barrasH,torta,recorrido,areas,acumulado,franja,lindo};
})();
