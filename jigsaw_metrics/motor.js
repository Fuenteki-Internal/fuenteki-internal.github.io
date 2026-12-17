/* Motor de KPI de Jigsaw Jab. Entrada: CSV de eventos exportado desde Talo. Sin dependencias. */
const Motor=(()=>{
const TIPOS=['light-blue','yellow','dark-green','purple'];
const TNOM={'light-blue':'Lancer celeste','yellow':'Archer amarillo','dark-green':'Bomber verde','purple':'Artificer violeta'};
const PNOM={'light-blue':'Celeste','yellow':'Amarillo','dark-green':'Verde oscuro','purple':'Violeta'}; // Power-ups

/* ---------- 1. Lectura del CSV ---------- */
// Talo no pone comillas en encabezados como "props.(1.0, 10.0)": esa coma corre todas las columnas siguientes.
function encabezado(linea){
  const cols=linea.match(/props\.\([^)]*\)|"(?:[^"]|"")*"|[^,]+/g)||[];
  return {cols:cols.map(c=>c.replace(/^"|"$/g,'')),reparadas:linea.split(',').length-cols.length};
}
function leerCSV(txt){
  if(txt.charCodeAt(0)===0xFEFF)txt=txt.slice(1);
  const nl=txt.indexOf('\n'),{cols,reparadas}=encabezado(txt.slice(0,nl).replace(/\r$/,''));
  const ix=c=>cols.indexOf(c),iN=ix('name'),iS=ix('playerAlias.service'),iP=ix('playerAlias.identifier'),iT=ix('createdAt'),iU=ix('updatedAt');
  if(iN<0||iT<0||iP<0)throw new Error('No parece un CSV de eventos de Talo: faltan las columnas name, createdAt o playerAlias.identifier.');
  const prop=cols.map(c=>c.startsWith('props.')&&!c.startsWith('props.META_')?c.slice(6).trim().replace(/:$/,''):null);
  const recs=[];let i=nl+1,n=txt.length,malas=0;
  while(i<n){
    const f=[];let fin=false;
    while(!fin){
      if(txt[i]==='"'){
        let s='',j=i+1;
        for(;;){const q=txt.indexOf('"',j);if(q<0){s+=txt.slice(j);j=n;break}s+=txt.slice(j,q);if(txt[q+1]==='"'){s+='"';j=q+2}else{j=q+1;break}}
        f.push(s);i=j;
      }else{let j=i;while(j<n){const k=txt.charCodeAt(j);if(k===44||k===10||k===13)break;j++}f.push(txt.slice(i,j));i=j}
      if(txt[i]===',')i++;else{if(txt[i]==='\r')i++;if(txt[i]==='\n')i++;fin=true;if(i>=n)fin=true}
    }
    if(f.length<2)continue;
    if(f.length!==cols.length)malas++;
    const a={};for(let c=0;c<f.length;c++)if(f[c]!==''&&prop[c])a[prop[c]]=f[c];
    recs.push({n:f[iN],s:f[iS]||'(sin servicio)',p:f[iP],t:Date.parse(f[iT]),u:iU<0?Date.parse(f[iT]):Date.parse(f[iU])||Date.parse(f[iT]),a});
  }
  return {recs,info:{reparadas,malas}};
}

/* ---------- 2. Limpieza y reconstrucción de intentos ---------- */
const num=(s,re)=>{if(s==null)return null;const m=re?s.match(re):s.match(/-?\d+(\.\d+)?/);return m?parseFloat(re?m[1]:m[0]):null};
const seg=s=>{if(!s)return null;const p=s.split(':').map(Number);return p.length===3?p[0]*3600+p[1]*60+p[2]:p[0]*60+p[1]};
const tras=(s,et)=>{if(s==null)return null;const m=s.match(new RegExp('(?:^|\\n)\\s*'+et+':\\s*([^\\n]+)'));return m?m[1].trim():null};
const suma=(o,w,t,v)=>{(o[w]=o[w]||{})[t]=((o[w])[t]||0)+v};

function construir(recs,op={}){
  const o={dedup:true,slam:true,corte:30,pausa:5,vidaMax:120,fecha:'creado',desde:Date.parse('2026-12-12T20:00:00-03:00'),hasta:Infinity,servicios:['eventodic2026','finalmetricas'],soloActivos:true,...op};
  const cal={total:recs.length,duplicados:0,slamCorregidos:0,sinNivel:0,implicitos:0,respiteRepetidos:0,respiteVacios:0,golpesMayores:0,vidasPausa:0,fueraFecha:0,fueraInactivos:0,iniciadas:0,usados:0,tMin:Infinity,tMax:-Infinity,puVacios:0,puSinOleada:0};
  // pruebas con el formato actual: sus eventos traen level_id
  const svc={};
  for(const r of recs){const v=svc[r.s]=svc[r.s]||{n:0,jug:new Set(),nuevo:false,a:Infinity,b:-Infinity,juego:0};v.n++;v.jug.add(r.p);if(r.a.level_id!=null)v.nuevo=true;if(!/^Session/i.test(r.n))v.juego++;v.a=Math.min(v.a,r.t);v.b=Math.max(v.b,r.t)}
  // quiénes cuentan: servicio, primer evento desde la fecha elegida y algún evento además de Session started
  const lista=o.servicios.map(x=>x.trim().toLowerCase()).filter(Boolean);for(const k in svc)svc[k].entra=svc[k].nuevo&&(!lista.length||lista.includes(k.toLowerCase()));
  const tf=r=>o.fecha==='actualizado'?r.u:r.t,dentro=r=>tf(r)>=o.desde&&tf(r)<=o.hasta;
  const pri={};for(const r of recs){const q=pri[r.p]=pri[r.p]||{t:Infinity,otros:0,hay:0,s:new Set()};if(tf(r)<q.t)q.t=tf(r);if(dentro(r)){q.hay++;if(num(r.a.level_id)>0||r.n==='Memory assembly opened')q.otros++}if(svc[r.s].entra)q.s.add(r.s)}
  const cuenta=p=>pri[p].t>=o.desde&&pri[p].hay>0&&(!o.soloActivos||pri[p].otros>0);for(const p in pri)if(pri[p].s.size){if(pri[p].t<o.desde||!pri[p].hay)cal.fueraFecha++;else if(!cuenta(p))cal.fueraInactivos++}
  const porJug=new Map();
  for(const r of recs){if(!svc[r.s].entra||!dentro(r)||!cuenta(r.p))continue;cal.usados++;cal.tMin=Math.min(cal.tMin,r.t);cal.tMax=Math.max(cal.tMax,r.t);const k=r.s+'|'+r.p;(porJug.get(k)||porJug.set(k,[]).get(k)).push(r)}
  const intentos=[],sesiones=[],memorias=[];const jugadores=new Map();
  for(const ev0 of porJug.values()){
    const ev=ev0.map((r,i)=>[r,i]).sort((x,y)=>x[0].t-y[0].t||x[1]-y[1]).map(x=>x[0]);
    const vistos=new Set();let cur=null,ses=null;const mios=[];
    const nuevo=(r,M,L,A,ini,imp)=>{const x={s:r.s,p:r.p,M,L,A,ini,t:r.t,imp,maxW:0,spawn:{},ataq:{},golpes:{},dano:{},vida:[],vidaPU:[],slam:{},rot:0,pu:{},act:{},muertes:[],falla:null,gana:null,resp:{}};mios.push(x);intentos.push(x);return x};
    for(const r of ev){
      const a=r.a;
      if(o.dedup){const k=r.t+'|'+r.n+'|'+JSON.stringify(a);if(vistos.has(k)){cal.duplicados++;continue}vistos.add(k)}
      jugadores.set(r.s+'|'+r.p,{s:r.s,p:r.p});if(r.n==='Session started')cal.iniciadas++;
      /* sesiones: corte por "Session started" o por inactividad */
      const esSes=/^Session/i.test(r.n);
      if(!ses||r.n==='Session started'||r.t-ses.b>o.corte*6e4){ses={s:r.s,p:r.p,a:r.t,b:r.t,activo:0,n:0,niveles:0,fin:null};sesiones.push(ses)}
      const gap=r.t-ses.b;if(gap<=o.pausa*6e4)ses.activo+=gap;ses.b=r.t;if(!esSes)ses.n++;
      if(r.n==='Session ended'){ses.fin=seg(a['Session duration']);continue}
      if(esSes)continue;
      if(r.n==='Memory assembly opened'){
        const u=a['Last level completed']||'';memorias.push({s:r.s,p:r.p,t:r.t,mem:a['Memory id'],desde:a['Entry point'],uM:num(u,/Memory:\s*([\d.]+)/)||0,uL:num(u,/Level:\s*([\d.]+)/)||0});continue}
      const M=num(a.memory_id),L=num(a.level_id),A=num(a.level_attempt);
      if(M==null)continue;
      if(r.n==='Level Started'){cur=nuevo(r,M,L,A,num(a.initial_time),false);continue}
      let x=null;
      if(r.n==='Slam execution'&&o.slam){ // llega con el nivel anterior en la primera oleada: se asigna al intento en curso
        x=cur;if(x&&(x.M!==M||x.L!==L||x.A!==A))cal.slamCorregidos++;
      }else if(cur&&cur.M===M&&cur.L===L&&(cur.A===A||r.n!=='Slam execution'))x=cur;
      else if(L>0){for(let i=mios.length-1;i>=0&&!x;i--)if(mios[i].M===M&&mios[i].L===L)x=mios[i];if(!x){x=nuevo(r,M,L,A,null,true);cal.implicitos++}}
      if(!x){cal.sinNivel++;continue}
      let w=num(a.wave_id);const ver=v=>{if(v>x.maxW)x.maxW=v};
      switch(r.n){
        case 'Enemy Spawned':for(const t of TIPOS){const v=num(a[t],/(\d+)\s*$/);if(v){suma(x.spawn,w||0,t,v);ver(w||0)}}break;
        case 'Enemy Hit Rate':for(const t of TIPOS){const v=num(a[t],/:\s*([\d.]+)/);if(v)suma(x.ataq,w||0,t,v)}break;
        case 'Enemy identification':for(const t of TIPOS){if(!a[t])continue;const h=(num(a[t],/(?:^|\n)Hits:\s*(\d+)/)||0)+(num(a[t],/under power up:\s*(\d+)/)||0);suma(x.golpes,w||0,t,h);suma(x.dano,w||0,t,num(a[t],/dealt:\s*([\d.]+)/)||0)}break;
        case 'Enemy lifetime':case 'Enemy Life Time with Power-Ups':for(const k in a){const m=k.match(/^(light-blue|yellow|dark-green|purple)_\d+$/);if(!m)continue;const v=seg(tras(a[k],'Lifetime'));if(v==null)continue;if(v>o.vidaMax){cal.vidasPausa++;continue}if(r.n==='Enemy lifetime')x.vida.push({t:m[1],v});else x.vidaPU.push({t:m[1],v,pu:tras(a[k],'Power up')})}break;
        case 'Slam execution':{const s=a['Slam executions'];w=num(s,/Wave:\s*(\d+)/)||0;const q=x.slam[w]=x.slam[w]||{h:0,n:0};q.h+=num(s,/hit:\s*(-?\d+)/)||0;q.n++;break}
        case 'Rotate pieces':x.rot+=num(a['Pieces rotated'],/rotated:\s*(\d+)/)||0;break;
        case 'Power-up Spawned':w=num(a.Wave);if(!TIPOS.some(t=>num(a[t+' spawned']))){cal.puVacios++;break}if(w==null){w=x.maxW;cal.puSinOleada++}for(const t of TIPOS){const v=num(a[t+' spawned']);if(v)suma(x.pu,w||0,t,v)}break;
        case 'Power-up Activated':for(const k in a){const m=k.match(/^(light-blue|yellow|dark-green|purple)_\d+$/);if(m)suma(x.act,num(a[k])||0,m[1],1)}break;
        case 'Death in wave':x.muertes.push({w,por:a.enemy_type});ver(w||0);break;
        case 'Level failed':{const s=a['Level failed'];x.falla={w:num(s,/Wave:\s*(\d+)/),por:/Time/i.test(tras(s,'Failure reason')||'')?'tiempo':'vida'};ver(x.falla.w||0);break}
        case 'Level completed with time left':{const s=a['Level completed with time left'];if(!x.gana){x.gana={ini:s?seg(tras(s,'Initial time')):null,rest:s?seg(tras(s,'Remaining time')):null};ses.niveles++}break}
        case 'Respite ended by pieces':case 'Respite ended by time':{const s=a[r.n];if(!s){cal.respiteVacios++;break}w=num(s,/Wave:\s*(\d+)/);ver(w||0);if(x.resp[w]){cal.respiteRepetidos++;break}x.resp[w]=r.n.endsWith('pieces')?'piezas':'tiempo';break}
      }
    }
  }
  for(const x of intentos)for(const w in x.golpes)for(const t in x.golpes[w])if(x.golpes[w][t]>((x.ataq[w]||{})[t]||0))cal.golpesMayores++;
  // nombre de memoria -> número, según el último nivel completado al entrar desde un nivel
  const voto={};for(const m of memorias)if(m.uM&&/level/i.test(m.desde||'')){const v=voto[m.mem]=voto[m.mem]||{};v[m.uM]=(v[m.uM]||0)+1}
  const numMem={};for(const k in voto)numMem[k]=+Object.entries(voto[k]).sort((a,b)=>b[1]-a[1])[0][0];
  const nomMem={};for(const k in numMem)nomMem[numMem[k]]=k;
  for(const m of memorias)m.M=numMem[m.mem]||0;
  cal.corte=o.corte;cal.sesiones=sesiones.length;cal.sesionesConFin=sesiones.filter(s=>s.fin!=null).length;
  return {intentos,sesiones,memorias,nomMem,cal,svc:Object.entries(svc).map(([k,v])=>({k,n:v.n,jug:[...jugadores.values()].filter(x=>x.s===k).length,entra:v.entra,nuevo:v.nuevo,juego:v.juego,a:v.a,b:v.b})),jugadores:[...new Set([...jugadores.values()].map(x=>x.p))],jugs:[...jugadores.values()]};
}

/* ---------- 3. Plan de métricas: objetivos, rangos por defecto e interpretación ---------- */
// Cada banda va desde el corte anterior (sin incluirlo) hasta su propio corte (incluido). La última no tiene tope.
// tonos: ok | aviso | mal | bajo
const b=(txt,tono,que)=>({txt,tono,que});
const uno=c=>[{id:'todos',n:'Todos',c}];
const PLAN={
ADPL:{u:'muertes de cada jugador en el nivel',paso:1,entero:true,q:'casos',pan:'Cuántas veces debería morir <b>una persona</b> en el nivel, sumando sus reintentos. Se compara a cada jugador por separado. El número junto a cada rango es la cantidad de casos: un caso es un jugador en un nivel.',caso:{tip:'El jugador típico',u:'niveles',mas:'Niveles con más jugadores por encima de lo esperado',pie:'',personas:true},obj:'Determinar cuántas veces mueren los jugadores, en promedio, durante un nivel específico.',dec:'Modificar cantidad de enemigos, daño, velocidad, frecuencia de ataque, composición de oleadas y vida del jugador.',
 bandas:[b('Muy baja','bajo','Hay menos muertes de las esperadas: los enemigos pueden ser una amenaza insuficiente.'),b('Esperada','ok','La cantidad de muertes está dentro de lo previsto.'),b('Elevada','aviso','La dificultad puede superar el diseño: conviene revisar estadísticas y distribución de enemigos.'),b('Muy elevada','mal','La dificultad supera mucho lo previsto y puede frustrar o impedir el avance.')],
 grupos:[{id:'n1',n:'Memoria 1, nivel 1',c:[0,1,3]},{id:'n2',n:'Memoria 1, nivel 2',c:[0,2,5]},{id:'n3',n:'Memoria 1, nivel 3',c:[0,5,10]},{id:'m1',n:'Memoria 1, nivel 4 en adelante',c:[null,null,null],nota:'El documento no lo define: completalo a mano.'},{id:'m2',n:'Memoria 2, todos los niveles',c:[null,null,null],nota:'El documento no lo define: completalo a mano.'},...[[1,4,16],[2,1,14]].flatMap(([M,a,z])=>Array.from({length:z-a+1},(_,i)=>({id:`${M}_${a+i}`,n:`M${M}·N${a+i}`,suelto:true,c:[null,null,null],nota:'Solo si este nivel necesita un rango propio. Vacío, usa el de su memoria.'})))],vacio:'El documento solo da rangos para los niveles 1 a 3 de la Memoria 1.'},
ADPW:{u:'muertes por jugador que llegó',paso:.05,q:'oleadas',obj:'Identificar qué oleadas representan los mayores desafíos y evaluar la progresión de dificultad entre oleadas.',dec:'Revisar la composición, cantidad y estadísticas de los enemigos en las oleadas problemáticas.',
 bandas:[b('Sin muertes','bajo','Dificultad muy baja o desafío correctamente superado.'),b('Baja','bajo','Las muertes son poco frecuentes.'),b('Moderada','ok','La oleada tiene una dificultad moderada.'),b('Elevada','aviso','Una proporción considerable de jugadores necesita repetir la oleada.'),b('Muy elevada','mal','Se muere repetidamente: la oleada puede ser excesivamente difícil.')],grupos:uno([0,.25,.75,1.5])},
EHD:{u:'% de los impactos',paso:1,q:'pares enemigo y nivel',tope:100,obj:'Identificar qué tipos de enemigos golpean al jugador con mayor frecuencia durante cada nivel.',dec:'Revisar daño, frecuencia de ataque, velocidad, rango, comportamiento y cantidad de apariciones del enemigo.',
 bandas:[b('Sin impactos','bajo','El enemigo no consiguió golpear al jugador.'),b('Baja','bajo','Participación reducida en los impactos.'),b('Moderada','ok','Participación moderada en los impactos.'),b('Elevada','aviso','El enemigo concentra una proporción elevada de los impactos.'),b('Muy elevada','mal','El enemigo domina los impactos que recibe el jugador.')],grupos:uno([0,20,40,60])},
ADRE:{u:'puntos de vida por jugador',paso:1,q:'pares enemigo y nivel',obj:'Determinar cuánto daño produce, en promedio, cada tipo de enemigo sobre los jugadores durante un nivel.',dec:'Modificar el daño individual, la frecuencia de ataque, la cantidad de enemigos o las oportunidades para esquivar.',
 bandas:[b('Debajo del mínimo','bajo','Enemigo posiblemente demasiado débil.'),b('Dentro del rango','ok','Comportamiento esperado.'),b('Encima del máximo','mal','Enemigo potencialmente demasiado peligroso.')],
 grupos:TIPOS.map(t=>({id:t,n:TNOM[t],c:[null,null]}))},
SEH:{u:'% de ataques que impactan',paso:1,q:'pares enemigo y nivel',tope:100,obj:'Identificar qué porcentaje de los ataques de cada enemigo consigue impactar durante un nivel.',dec:'Revisar daño, frecuencia de ataque, velocidad, rango, comportamiento y cantidad de apariciones del enemigo.',
 bandas:[b('Nunca golpeó','mal','No es aceptable: el enemigo no presenta una amenaza.'),b('Baja','ok','Probabilidad baja de golpear, dentro de los valores aceptables.'),b('Moderada','ok','Probabilidad moderada de golpear, dentro de los valores aceptables.'),b('Alta','aviso','Amenaza y dificultad elevadas.'),b('Casi siempre golpea','mal','Puede ser un problema para la dificultad de los niveles donde aparece.')],grupos:uno([0,25,50,75])},
AEL:{u:'segundos',paso:.1,q:'pares enemigo y nivel',obj:'Determinar cuánto vive, en promedio, cada tipo de enemigo en un nivel.',dec:'Modificar la vida de los enemigos, la cantidad por oleada y la distribución de tipos en los niveles.',
 bandas:[b('Casi no existió','bajo','Vive tan poco que no llega a atacar.'),b('Duró poco','bajo','Pudo golpear alguna vez, pero no llega a ser una amenaza.'),b('Dura lo suficiente','ok','El jugador tiene un encuentro significativo con el enemigo.'),b('Dura mucho','aviso','En cantidad puede ser muy difícil de combatir y parecer injusto.'),b('Dura demasiado','mal','Es muy probable que el jugador muera.')],grupos:uno([2,3,5,8])},
AELWPU:{u:'segundos',paso:.1,q:'pares enemigo y nivel',obj:'Determinar cuánto vive cada tipo de enemigo mientras el jugador usa un Power-up.',dec:'Cambiar las estadísticas de los Power-ups y, en última instancia, la vida de los enemigos.',
 bandas:[b('Casi no existió','bajo','El enemigo no dura casi nada. No es necesariamente un problema.'),b('Duró poco','ok','El Power-up acorta el combate sin ser exageradamente poderoso.'),b('Dura bastante','aviso','El Power-up puede no estar siendo tan útil.'),b('Dura demasiado','mal','El combate no se acortó usando Power-ups: hay que balancear.')],grupos:uno([1,3,5])},
ATL:{u:'% del tiempo inicial',paso:1,q:'niveles',tope:100,obj:'Determinar cuánto tiempo le sobra al jugador, en promedio, cuando completa exitosamente un nivel.',dec:'Modificar el tiempo inicial, la cantidad de enemigos, la duración de Respite o la dificultad de colocar las piezas.',
 bandas:[b('Muy ajustado','mal','Se completa casi sin tiempo sobrante: puede ser insuficiente.'),b('Ajustado','aviso','Hay poca tolerancia a errores y mucha presión temporal.'),b('Esperado','ok','Sobra una cantidad razonable y se mantiene la presión.'),b('Holgado','aviso','Puede haber tiempo disponible innecesario.'),b('Excesivo','mal','El nivel puede ser demasiado permisivo en tiempo.')],grupos:uno([5,10,30,50])},
TFR:{u:'% de los intentos',paso:1,q:'niveles',tope:100,obj:'Determinar qué porcentaje de intentos se pierde por agotamiento del tiempo.',dec:'Revisar tiempo inicial, tiempo de Respite, duración de las oleadas y cantidad de piezas necesarias.',
 bandas:[b('Ninguno','bajo','Nadie perdió por tiempo. Puede ser correcto si la dificultad temporal es baja.'),b('Bajo','ok','Las derrotas por tiempo son poco frecuentes, como se esperaba.'),b('Moderado','aviso','Existe una presión temporal considerable.'),b('Elevado','aviso','El tiempo puede generar más dificultad de la prevista.'),b('Muy elevado','mal','El tiempo probablemente es un obstáculo excesivo.')],grupos:uno([0,10,20,30])},
ADWT:{u:'% del recorrido del nivel',paso:5,q:'niveles',tope:100,obj:'Identificar en qué momento del nivel se producen las derrotas por agotamiento del tiempo.',dec:'Revisar la duración de cada fase y si alcanza el tiempo para combatir y resolver el puzle.',
 bandas:[b('Primeras oleadas','aviso','Posible insuficiencia del tiempo inicial o problemas de ritmo.'),b('Zona media','bajo','Posible problema general de duración o de ritmo de juego.'),b('Últimas oleadas','aviso','Posible acumulación excesiva de tiempo consumido durante el nivel.')],vacio:'El documento describe primeras y últimas oleadas sin dar números. Completá los cortes, en % de las oleadas del nivel, para ver la conclusión.',grupos:uno([null,null])},
RCR:{u:'% de los Respites',paso:1,q:'niveles',tope:100,obj:'Determinar qué porcentaje de los Respites termina con todas las piezas colocadas antes del vencimiento del tiempo.',dec:'Modificar duración de Respite, cantidad de piezas, complejidad de colocación y velocidad de manipulación.',
 bandas:[b('Muy bajo','mal','Casi nadie coloca todas las piezas: el tiempo podría ser insuficiente.'),b('Bajo','aviso','Pocos jugadores completan el puzle durante el descanso.'),b('Esperado','ok','Algunos completan las piezas y otros necesitan más tiempo.'),b('Elevado','aviso','La mayoría consigue completar el puzle.'),b('Muy elevado','mal','Casi todos completan las piezas: el tiempo podría ser demasiado permisivo.')],grupos:uno([10,25,60,85])},
AEHPS:{u:'impactos cada 100 enemigos',paso:.1,q:'oleadas por impactos',obj:'Determinar cuántos enemigos impacta, en promedio, cada ejecución de Slam.',dec:'Modificar el área de impacto, el rango, la frecuencia de aparición de enemigos y las propiedades del ataque.',
 bandas:[b('Sin efectividad','mal','Los Slams no consiguieron impactar enemigos.'),b('Baja','aviso','La mayoría de los Slams alcanza muy pocos enemigos.'),b('Moderada','aviso','Cumple una función de daño, pero puede no aprovechar toda su área.'),b('Esperada','ok','Efectividad acorde con su función de daño en área.'),b('Elevada','aviso','Comprobar si se debe a la cantidad de enemigos o a un área demasiado amplia.')],grupos:uno([0,.99,1.99,3])},
APRL:{u:'rotaciones de una persona en un intento',paso:1,entero:true,q:'intentos',pan:'Cuántas piezas debería rotar <b>una persona</b> en un intento del nivel. Se compara cada intento por separado. El número junto a cada rango es la cantidad de intentos.',caso:{tip:'El intento típico',u:'niveles',mas:'Más intentos por encima de lo esperado',pie:''},obj:'Determinar cuántas veces utiliza el jugador la rotación de piezas durante cada nivel.',dec:'Revisar las piezas, su orientación inicial, la claridad de los controles y la necesidad de rotar para completar los puzles.',
 bandas:[b('Sin utilización','bajo','Nadie usó la rotación: puede no hacer falta o no haberse comprendido.'),b('Muy baja','bajo','La mecánica tiene una utilización muy reducida.'),b('Baja','bajo','La mecánica se usa ocasionalmente.'),b('Esperada','ok','Existe una utilización frecuente.'),b('Elevada','aviso','Puede ser normal si las piezas lo exigen, o indicar dificultades de orientación.')],grupos:uno([0,1,3,8])},
PSD:{u:'Power-ups en una oleada jugada',paso:1,entero:true,q:'oleadas jugadas',pan:'Cuántos Power-ups deberían aparecer en una oleada, dentro de <b>un intento</b>. Se compara cada oleada jugada por separado. El número junto a cada rango es la cantidad de oleadas jugadas.',caso:{tip:'El intento típico',u:'oleadas',mas:'Más casos por encima de lo esperado',pie:'',sinCero:true},obj:'Determinar en qué oleadas se generan los Power-ups y si aparecen cuando pueden beneficiar al jugador. Un Power-up aparece cuando el jugador completa un área de color del puzle.',dec:'Modificar el tamaño y la cantidad de áreas de color, qué piezas llegan en cada oleada y cuántas hay que rotar.',
 bandas:[b('Sin Power-ups','bajo','Nadie completó un área de color en esa oleada.'),b('Esperado','ok','Aparece la cantidad prevista de Power-ups.'),b('Excesivo','aviso','Aparecen más Power-ups de los previstos en la misma oleada.')],grupos:uno([0,1])},
ASD:{u:'minutos por sesión',paso:1,q:'sesiones',obj:'Determinar cuánto dura, en promedio, una sesión de juego.',dec:'Revisar duración de niveles, ritmo de progresión, recompensas y actividades disponibles.',
 bandas:[b('Muy baja','mal','Los jugadores abandonan rápido o juegan sesiones muy breves.'),b('Baja','aviso','Permanencia reducida.'),b('Esperada','ok','Duración esperada para una sesión inicial de juego.'),b('Elevada','aviso','Permanencia elevada, posiblemente por repetir niveles o actividades adicionales.'),b('Muy elevada','aviso','Puede representar interés sostenido o repetición excesiva.')],grupos:uno([5,10,25,40])},
ALCPS:{u:'niveles por sesión',paso:.1,q:'sesiones',obj:'Determinar cuántos niveles completa un jugador durante una sesión.',dec:'Revisar dificultad, duración de niveles, puntos de progresión y recompensas por completar niveles.',
 bandas:[b('Sin progresión','mal','No se completó ningún nivel.'),b('Muy baja','mal','La mayoría de las sesiones termina sin completar un nivel.'),b('Baja','aviso','Se completa aproximadamente un nivel por sesión.'),b('Esperada','ok','Los jugadores avanzan considerablemente en cada sesión.'),b('Más de lo previsto','bajo','El documento lo marca como no aplicable: supone solo tres niveles y el juego ya tiene más.')],grupos:uno([0,.99,1.99,3])},
MAPR:{u:'% de jugadores',paso:1,q:'memorias',tope:100,obj:'Determinar qué porcentaje de jugadores decide ingresar al armado de memoria.',dec:'Revisar accesibilidad, presentación, recompensas, ubicación de la actividad y satisfacción de la mecánica.',
 bandas:[b('Muy baja','mal','La actividad tiene muy poco interés o visibilidad.'),b('Baja','aviso','Pocos jugadores deciden participar.'),b('Moderada','aviso','Existe un interés moderado.'),b('Esperada','ok','La mayoría de los jugadores decide ingresar.'),b('Elevada','ok','Existe un interés elevado por la actividad.')],grupos:uno([10,30,60,80])},
AMEPP:{u:'ingresos por jugador',paso:.1,q:'memorias',obj:'Determinar cuántas veces ingresa un jugador al armado de memoria.',dec:'Evaluar si la actividad funciona como complemento o requiere cambios en recompensas, dificultad o presentación.',
 bandas:[b('Sin participación','mal','Ningún jugador ingresó a la actividad.'),b('Muy baja','mal','Muy pocos jugadores decidieron participar.'),b('Ocasional','aviso','La mayoría ingresa una sola vez o participa poco.'),b('Recurrente','ok','Hay jugadores que vuelven a ingresar.'),b('Elevada','ok','La actividad se repite con mucha frecuencia.')],grupos:uno([0,.5,1,2])},
MAEP:{u:'% de los ingresos',paso:1,q:'niveles de origen',tope:100,obj:'Identificar después de qué nivel los jugadores deciden ingresar al armado de memoria.',dec:'Modificar el momento en que se presenta la actividad, su disponibilidad y la comunicación de sus recompensas.',
 bandas:[b('Nadie ingresó','bajo','Ningún jugador ingresó después de ese nivel.'),b('Reducida','bajo','Participación reducida después de ese nivel.'),b('Moderada','ok','Participación moderada después de ese nivel.'),b('Elevada','aviso','Participación elevada después de ese nivel.'),b('Muy concentrada','mal','Concentración muy elevada de ingresos después de ese nivel.')],grupos:uno([0,20,40,60])},
MAESD:{u:'% de los ingresos',paso:1,q:'fuentes',tope:100,obj:'Determinar desde qué interfaz ingresan los jugadores al armado de memoria.',dec:'Revisar la ubicación, visibilidad y accesibilidad de los puntos de entrada al armado.',
 bandas:[b('No utilizada','bajo','El acceso puede no ser visible o no resultar conveniente.'),b('Baja','bajo','La fuente se usa poco.'),b('Moderada','ok','La fuente tiene un uso moderado.'),b('Equilibrada','ok','Las fuentes se usan de forma equilibrada.'),b('Elevada','aviso','La fuente concentra buena parte de los ingresos.'),b('Predominante','mal','Casi todos los ingresos llegan por esta fuente.')],grupos:uno([0,20,40,60,80])},
};
/* ADRE: rango de daño esperado por nivel, precalculado con la cantidad de enemigos que aparecen.
   Por intento: enemigos del tipo × daño por golpe × % de enemigos que conectan un golpe (mínimo y máximo).
   Si los máximos del nivel suman más que la vida del jugador, todos se achican en la misma proporción.
   Después se multiplica por los intentos por jugador, porque ADRE suma todos los intentos. */
const ADRE_BASE=()=>({vida:100,t:{'light-blue':{d:10,a:15,b:50},yellow:{d:8,a:25,b:80},'dark-green':{d:25,a:15,b:45},purple:{d:20,a:5,b:20}},man:{}});
const ADRE_IDEA={'light-blue':'El más abundante y con la IA más compleja. Pelea cuerpo a cuerpo: le corresponde un buen margen del daño total.',yellow:'También abunda. Cuando se acumulan varios, la lluvia de flechas causa problemas.','dark-green':'Pega fuerte pero muere después de pegar: cada golpe tiene que doler.',purple:'Solo aparece en la Memoria 2, después del desafío del nivel 16: valores no tan altos.'};
function precalcular(md,c){const n={};for(const x of md.intentos){if(!(x.L>0))continue;const k=x.M+'.'+x.L,q=n[k]=n[k]||{i:0,s:{}};q.i++;for(const w in x.spawn)for(const t in x.spawn[w])q.s[t]=(q.s[t]||0)+x.spawn[w][t]}
  const o={};for(const k in n){const q=n[k],r=o[k]={};let S=0;for(const t of TIPOS){const e=(q.s[t]||0)/q.i,z=c.t[t];if(!e)continue;r[t]={n:e,min:e*z.d*z.a/100,max:e*z.d*z.b/100};S+=r[t].max}const f=S>c.vida?c.vida/S:1;for(const t in r){r[t].min*=f;r[t].max*=f}}return o}
const cortesDoc=()=>Object.fromEntries(Object.entries(PLAN).map(([k,p])=>[k,Object.fromEntries(p.grupos.map(g=>[g.id,[...g.c]]))]));
// Un corte sin definir deja afuera la banda que cierra.
const juzgarCon=(cortes,k,g,v)=>{if(v==null||!isFinite(v))return null;const c=cortes[k][g||'todos'];if(!c||c.every(x=>x==null))return null;const q=Math.round(v*1e6)/1e6;let i=c.findIndex(x=>x!=null&&q<=x);
  if(i<0){i=c.length;while(i>0&&c[i-1]==null)i--}
  const z=PLAN[k].bandas[i];return{i,txt:z.txt,tono:z.tono,que:z.que}};
const grupoADPL=(M,L,c)=>{if(M===1&&L<=3)return'n'+L;const s=M+'_'+L;return c&&c.ADPL[s]&&c.ADPL[s].some(x=>x!=null)?s:M===1?'m1':'m2'};

/* ---------- 4. KPI ---------- */
const div=(a,b)=>b?a/b:null,pct=(a,b)=>b?a/b*100:null;
const NIVELES={1:16,2:14};
function calcular(md,f={},cortes=cortesDoc(),sup={slams:1,dur:'eventos',base:'fragmento',adre:ADRE_BASE()}){
  const juzgar=(k,v,g)=>juzgarCon(cortes,k,g,v);
  const pasa=x=>(!f.s||x.s===f.s)&&(!f.p||x.p===f.p);
  const I=md.intentos.filter(x=>pasa(x)&&(!f.M||x.M===f.M)&&x.L>0);
  const niv=new Map();
  for(const x of I){const k=x.M+'.'+x.L;if(!niv.has(k))niv.set(k,{M:x.M,L:x.L,id:`M${x.M}·N${x.L}`,I:[]});niv.get(k).I.push(x)}
  const N=[...niv.values()].sort((a,b)=>a.M-b.M||a.L-b.L);
  const acum=(n,campo,t)=>{let s=0;for(const x of n.I)for(const w in x[campo])s+=t?(x[campo][w][t]||0):Object.values(x[campo][w]).reduce((a,b)=>a+b,0);return s};
  const K={};const fila=(n,extra)=>({memoria:n.M,nivel:n.L,id:n.id,...extra});
  for(const n of N){n.jug=new Set(n.I.map(x=>x.p)).size;n.ini=n.I.filter(x=>!x.imp).length;n.W=Math.max(1,...n.I.map(x=>x.maxW));
    n.alc=w=>new Set(n.I.filter(x=>x.maxW>=w).map(x=>x.p)).size;n.ganadores=new Set(n.I.filter(x=>x.gana).map(x=>x.p)).size}
  const sum=(rs,k)=>rs.reduce((a,r)=>a+(r[k]||0),0);
  const arma=(id,filas,unidad,dec,rango)=>{for(const r of filas){const j=juzgar(id,r.vr??r.valor,rango?rango(r):'todos');r.veredicto=j?j.txt:'';r.tono=j?j.tono:'nd';r.bi=j?j.i:-1}return K[id]={id,filas,unidad,dec}};

  /* Categoría 1: combate */
  let k=arma('ADPL',N.map(n=>{const m=n.I.reduce((a,x)=>a+x.muertes.length,0);const P=new Map();for(const x of n.I)P.set(x.p,(P.get(x.p)||0)+x.muertes.length);const mj=[...P.values()].sort((a,b)=>a-b),med=mj[Math.ceil(mj.length/2)-1]; // jugador típico: al menos la mitad murió esa cantidad o menos
    return fila(n,{num:m,den:n.jug,valor:div(m,n.jug),vr:med,mediana:med,_mj:mj})}),'muertes/jugador',2,r=>grupoADPL(r.memoria,r.nivel,cortes));
  /* KPI que se juzgan caso por caso: _mj son los valores de cada caso, _bn cuántos caen en cada banda y vr el caso típico */
  const porCaso=(id,rango)=>{for(const r of K[id].filas){const g=rango?rango(r):'todos';r._bn=PLAN[id].bandas.map(()=>0);for(const v of r._mj){const j=juzgar(id,v,g);if(j)r._bn[j.i]++}r.enRango=r.bi<0?'':pct(PLAN[id].bandas.reduce((a,b,i)=>a+(b.tono==='ok'?r._bn[i]:0),0),r._mj.length)}};
  const casos=a=>{const mj=a.sort((p,q)=>p-q),m=mj[Math.ceil(mj.length/2)-1];return{vr:m,mediana:m,_mj:mj}};
  porCaso('ADPL',r=>grupoADPL(r.memoria,r.nivel,cortes));k.personas=new Set(N.flatMap(n=>n.I.map(x=>x.p))).size;
  k.global=div(sum(k.filas,'num'),sum(k.filas,'den'));
  const fw=[];for(const n of N)for(let w=1;w<=n.W;w++){const al=n.alc(w);if(!al)continue;const m=n.I.reduce((a,x)=>a+x.muertes.filter(z=>z.w===w).length,0);fw.push(fila(n,{oleada:w,num:m,den:al,valor:div(m,al)}))}
  k=arma('ADPW',fw,'muertes/jugador que llegó',2);k.global=div(sum(fw,'num'),sum(fw,'den'));
  k.niveles=N.map(n=>{const z=n.I.flatMap(x=>x.muertes.map(m=>m.w)).filter(w=>w>0).sort((a,b)=>a-b);if(!z.length)return null;const o={};z.forEach(w=>o[w]=(o[w]||0)+1);const s=z.reduce((a,b)=>a+b,0);return fila(n,{num:z.length,W:n.W,_ol:o,_w:z,valor:s/z.length,pico:Math.max(...Object.values(o)),tono:'nd'})}).filter(Boolean);
  const porTipo=(fn)=>{const o=[];for(const n of N)for(const t of TIPOS){const r=fn(n,t);if(r)o.push(fila(n,{enemigo:t,...r}))}return o};
  k=arma('EHD',porTipo((n,t)=>{const g=acum(n,'golpes',t),T=acum(n,'golpes'),sp=acum(n,'spawn',t);return sp||g?{num:g,den:T,valor:pct(g,T),aparecieron:sp}:null}),'% de impactos',1);
  k.tot=TIPOS.map(t=>({t,n:sum(k.filas.filter(r=>r.enemigo===t),'num')}));{const T=sum(k.tot,'n');k.tot.forEach(x=>{x.valor=pct(x.n,T);x.j=juzgar('EHD',x.valor)})}
  k=arma('ADRE',porTipo((n,t)=>{const sp=acum(n,'spawn',t),d=acum(n,'dano',t);return sp||d?{num:d,den:n.jug,valor:div(d,n.jug)}:null}),'puntos de vida/jugador',1,r=>r.enemigo);
  const pre=precalcular(md,sup.adre),band=(v,a,z)=>{const i=v<a?0:v<=z?1:2,q=PLAN.ADRE.bandas[i];return{i,txt:q.txt,tono:q.tono,que:q.que}};
  for(const r of k.filas){const n=N.find(n=>n.id===r.id),e=pre[r.memoria+'.'+r.nivel]?.[r.enemigo],m=sup.adre.man[r.enemigo+'|'+r.id],x=n.I.length/n.jug;r.porIntento=e?e.n:0;r.min=m?m[0]:e?e.min*x:0;r.max=m?m[1]:e?e.max*x:0;r.manual=!!m;r._jug=n.jug;const j=band(r.valor,r.min,r.max);r.veredicto=j.txt;r.tono=j.tono;r.bi=j.i}
  k.tot=TIPOS.map(t=>{const r=k.filas.filter(r=>r.enemigo===t),J=sum(N,'jug'),v=div(sum(r,'num'),J);return{t,n:sum(r,'num'),valor:v,j:r.length?band(v,r.reduce((a,x)=>a+x.min*x._jug,0)/J,r.reduce((a,x)=>a+x.max*x._jug,0)/J):null}});k.global=div(sum(k.filas,'num'),sum(N,'jug'));
  k=arma('SEH',porTipo((n,t)=>{const at=acum(n,'ataq',t),g=acum(n,'golpes',t);return at?{num:g,den:at,valor:pct(g,at)}:null}),'% de ataques que impactan',1);
  k.tot=TIPOS.map(t=>{const r=k.filas.filter(r=>r.enemigo===t);const v=pct(sum(r,'num'),sum(r,'den'));return{t,n:sum(r,'num'),d:sum(r,'den'),valor:v,j:juzgar('SEH',v)}});k.global=pct(sum(k.filas,'num'),sum(k.filas,'den'));
  const vida=(id,campo)=>{const k=arma(id,porTipo((n,t)=>{let s=0,c=0;for(const x of n.I)for(const z of x[campo])if(z.t===t){s+=z.v;c++}return c?{num:s,den:c,valor:s/c}:null}),'segundos',1);
    k.tot=TIPOS.map(t=>{const r=k.filas.filter(r=>r.enemigo===t);const v=div(sum(r,'num'),sum(r,'den'));return{t,n:sum(r,'den'),valor:v,j:juzgar(id,v)}});k.global=div(sum(k.filas,'num'),sum(k.filas,'den'));return k};
  vida('AEL','vida');k=vida('AELWPU','vidaPU');
  {const m={};for(const x of I)for(const z of x.vidaPU){const q=m[z.pu]=m[z.pu]||{s:0,n:0};q.s+=z.v;q.n++}k.porPU=Object.entries(m).map(([t,q])=>({t,n:q.n,valor:q.s/q.n}))}

  /* Categoría 1: puzzle y tiempo */
  k=arma('ATL',N.map(n=>{const g=n.I.filter(x=>x.gana&&x.gana.rest!=null&&x.gana.ini);if(!g.length)return null;const s=g.reduce((a,x)=>a+x.gana.rest,0),i=g.reduce((a,x)=>a+x.gana.ini,0);return fila(n,{num:s,den:g.length,segundos:s/g.length,inicial:i/g.length,_i:i,valor:pct(s,i)})}).filter(Boolean),'% del tiempo inicial',1);
  k.global=pct(sum(k.filas,'num'),sum(k.filas,'_i'));k.segundos=div(sum(k.filas,'num'),sum(k.filas,'den'));
  k=arma('TFR',N.filter(n=>n.ini).map(n=>{const m=n.I.filter(x=>x.falla&&x.falla.por==='tiempo').length;return fila(n,{num:m,den:n.ini,valor:pct(m,n.ini),porVida:n.I.filter(x=>x.falla&&x.falla.por==='vida').length})}),'% de intentos',1);k.global=pct(sum(k.filas,'num'),sum(k.filas,'den'));
  k=arma('ADWT',N.map(n=>{const z=n.I.filter(x=>x.falla&&x.falla.por==='tiempo').map(x=>x.falla.w);return z.length?fila(n,{num:z.reduce((a,b)=>a+b,0),den:z.length,valor:z.reduce((a,b)=>a+b,0)/z.length,vr:z.reduce((a,b)=>a+b,0)/z.length/n.W*100,deOleadas:n.W,oleadas:z.sort((a,b)=>a-b).join(' '),_w:z}):null}).filter(Boolean),'oleada promedio',1);k.global=div(sum(k.filas,'num'),sum(k.filas,'den'));
  const fr=[],fr2=[];for(const n of N){let p=0,T=0;for(let w=1;w<=n.W;w++){let a=0,b=0;for(const x of n.I){if(x.resp[w]){b++;if(x.resp[w]==='piezas')a++}}if(b)fr2.push(fila(n,{oleada:w,num:a,den:b,valor:pct(a,b)}));p+=a;T+=b}if(T)fr.push(fila(n,{num:p,den:T,valor:pct(p,T),rtr:100-pct(p,T)}))}
  k=arma('RCR',fr,'% de Respites',1);k.global=pct(sum(fr,'num'),sum(fr,'den'));fr2.forEach(r=>{const j=juzgar('RCR',r.valor);r.veredicto=j?j.txt:'';r.tono=j?j.tono:'nd'});k.oleadas=fr2;

  /* Categoría 2 */
  /* AEHPS: sin la cantidad de Slams ejecutados solo se mide el aprovechamiento, en impactos cada 100 enemigos aparecidos en las mismas oleadas */
  const fs=[],fs2=[],tramo=[[0,0],[0,0],[0,0]],vac=()=>({num:0,den:0,jugadas:0,conImpacto:0,_d:[0,0,0,0,0]}),cierra=q=>({...q,valor:pct(q.num,q.den),porOleada:div(q.num,q.jugadas),pctImpacto:pct(q.conImpacto,q.jugadas)});
  for(const n of N){const T=vac();for(let w=1;w<=n.W;w++){const q=vac();for(const x of n.I)if(x.slam[w]){const h=x.slam[w].h,ap=Object.values(x.spawn[w]||{}).reduce((a,b)=>a+b,0);q.num+=h;q.den+=ap;q.jugadas++;if(h>0)q.conImpacto++;q._d[Math.min(4,Math.max(0,h))]++}
      if(!q.jugadas)continue;for(const c of['num','den','jugadas','conImpacto'])T[c]+=q[c];q._d.forEach((v,i)=>T._d[i]+=v);const z=tramo[Math.min(2,Math.ceil(w/n.W*3)-1)];z[0]+=q.num;z[1]+=q.den;fs2.push({...fila(n,{oleada:w,...cierra(q)}),veredicto:'',tono:'nd',bi:-1})}
    if(T.jugadas)fs.push(fila(n,cierra(T)))}
  k=K.AEHPS={id:'AEHPS',filas:fs.map(r=>({...r,veredicto:'',tono:'nd',bi:-1})),unidad:'impactos cada 100 enemigos',dec:0,oleadas:fs2,detalle:fs2};k.global=pct(sum(fs,'num'),sum(fs,'den'));k.tramo=tramo.map(z=>z[1]?pct(z[0],z[1]):null);
  k=arma('APRL',N.map(n=>{const r=n.I.reduce((a,x)=>a+x.rot,0);return fila(n,{num:r,den:n.jug,valor:div(r,n.jug),...casos(n.I.map(x=>x.rot))})}),'rotaciones/jugador',1);porCaso('APRL');k.global=div(sum(k.filas,'num'),sum(k.filas,'den'));
  const fp=[];let nP=0,nA=0;for(const n of N){const T=acum(n,'pu');nP+=T;nA+=acum(n,'act');for(let w=1;w<=n.W;w++){let a=0;for(const x of n.I)if(x.pu[w])for(const t in x.pu[w])a+=x.pu[w][t];const q=n.I.filter(x=>x.maxW>=w).map(x=>Object.values(x.pu[w]||{}).reduce((s,v)=>s+v,0));if(T)fp.push(fila(n,{oleada:w,num:a,den:T,valor:pct(a,T),porIntento:div(a,q.length),...casos(q)}))}}
  k=arma('PSD',fp,'% de los Power-ups del nivel',1);porCaso('PSD');k.niveles=N.map(n=>{let s=0,c=0;const o={},j=new Map();for(const x of n.I)for(const w in x.pu)for(const t in x.pu[w]){const v=x.pu[w][t],q=j.get(x.p)||j.set(x.p,[0,0]).get(x.p);s+=v*w;c+=v;o[w]=(o[w]||0)+v;q[0]+=v*w;q[1]+=v}return c?fila(n,{num:c,W:n.W,jug:j.size,_ol:o,_jug:[...j.values()].map(q=>q[0]/q[1]/n.W*100),den:n.I.length,oleadaMedia:s/c,valor:s/c/n.W*100,tono:'nd'}):null}).filter(Boolean);{const c=sum(k.niveles,'num');k.momento=c?k.niveles.reduce((a,r)=>a+r.valor*r.num,0)/c:null;
    const R=[];for(const n of N){const q=[];for(const x of n.I){if(!x.gana)continue;let s=0,c=0;for(const w in x.pu)for(const t in x.pu[w]){s+=x.pu[w][t]*w;c+=x.pu[w][t]}if(c)q.push([x.rot,s/c/n.W])}if(q.length<5)continue;const m=i=>q.reduce((a,v)=>a+v[i],0)/q.length,a=m(0),b=m(1);q.forEach(v=>R.push([v[0]-a,v[1]-b]))}
    let xy=0,xx=0,yy=0;R.forEach(([a,b])=>{xy+=a*b;xx+=a*a;yy+=b*b});k.corr=R.length>=30&&xx&&yy?xy/Math.sqrt(xx*yy):null;k.corrN=R.length}k.generados=nP;k.activados=nA;k.global=pct(nA,nP);
  k.tot=TIPOS.map(t=>({t,n:N.reduce((a,n)=>a+acum(n,'pu',t),0),act:N.reduce((a,n)=>a+acum(n,'act',t),0)}));

  /* Categoría 3 (no se filtra por memoria: la sesión es una sola) */
  const S0=md.sesiones.filter(pasa),S=S0.filter(s=>s.n>0&&s.b>s.a),SD=sup.dur==='fin'?S0.filter(s=>s.fin!=null):S,largo=s=>(s.b-s.a)/6e4; // entre el primer y el último evento, con la hora que Talo guarda en cada uno
  k=arma('ASD',SD.map((s,i)=>({jugador:s.p,inicio:new Date(s.a).toISOString(),ultimo:new Date(s.b).toISOString(),num:largo(s),valor:sup.dur==='fin'?s.fin/60:sup.dur==='activo'?s.activo/6e4:largo(s),niveles:s.niveles})).sort((a,b)=>b.valor-a.valor),'minutos/sesión',1);
  k.global=div(sum(k.filas,'valor'),SD.length);k.bruto=div(sum(k.filas,'num'),SD.length);k.estimadas=S.length;k.sinPausas=div(sum(S,'activo')/6e4,S.length);{const q=S.filter(s=>s.fin!=null).map(s=>Math.abs(s.fin/60-largo(s)));k.control={n:q.length,dif:q.length?Math.max(...q):null}}const ord=k.filas.map(r=>r.valor).sort((a,b)=>a-b);k.mediana=ord.length?(ord[(ord.length-1)>>1]+ord[ord.length>>1])/2:null;k.descartadas=S0.length-S.length;
  k=arma('ALCPS',S.map(s=>({jugador:s.p,inicio:new Date(s.a).toISOString(),valor:s.niveles})).sort((a,b)=>b.valor-a.valor),'niveles/sesión',1);k.global=div(sum(k.filas,'valor'),S.length);k.embudo=N.map(n=>({id:n.id,M:n.M,L:n.L,llegan:n.jug,completan:n.ganadores}));
  const E=md.memorias.filter(m=>pasa(m)&&(!f.M||m.M===f.M));
  const Ms=[...new Set([...N.map(n=>n.M),...E.map(m=>m.M)])].filter(Boolean).sort();
  const fm=[],fe=[],fo=[];
  for(const M of Ms){const e0=E.filter(m=>m.M===M),des=new Set(sup.base==='todos'?md.jugs.filter(pasa).map(x=>x.p):I.filter(x=>x.M===M&&x.L===1&&x.gana).map(x=>x.p)),e=e0.filter(m=>des.has(m.p)),ent=new Set(e.map(m=>m.p));const nom=md.nomMem[M]||'Memoria '+M;
    fm.push({memoria:M,nombre:nom,num:ent.size,den:des.size,valor:pct(ent.size,des.size)});
    const c={};for(const p of des)c[p]=0;e.forEach(m=>c[m.p]++);fe.push({memoria:M,nombre:nom,num:e.length,den:des.size,valor:div(e.length,des.size),_dist:Object.values(c).sort((a,b)=>b-a)});
    if(!e0.length)continue;/* todos los niveles de la memoria, aunque nadie haya entrado desde ellos */const o={},ot={};for(let L=1,u=Math.max(NIVELES[M]||0,...md.intentos.filter(x=>x.M===M).map(x=>x.L));L<=u;L++)o[`M${M}·N${L}`]=0;e0.forEach(m=>{const n=`M${m.uM}·N${m.uL}`,k=!m.uL?'Sin dato':m.uM===M?n:'Otra memoria';o[k]=(o[k]||0)+1;if(k==='Otra memoria')ot[n]=(ot[n]||0)+1});const orden=k=>k==='Sin dato'?1e6:k==='Otra memoria'?1e5:+k.match(/N(\d+)/)[1];
    Object.keys(o).sort((a,b)=>orden(a)-orden(b)).forEach(k=>fo.push({memoria:M,nombre:nom,origen:k,...(k==='Otra memoria'?{_otras:ot}:{}),num:o[k],den:e0.length,valor:pct(o[k],e0.length)}))}
  k=arma('MAPR',fm,'% de jugadores',1);k.global=pct(sum(fm,'num'),sum(fm,'den'));
  k=arma('AMEPP',fe,'ingresos/jugador',2);k.global=div(sum(fe,'num'),sum(fe,'den'));
  k=arma('MAEP',fo,'% de ingresos',1);{fo.forEach(r=>{if(!/^M\d/.test(r.origen)){r.tono='nd';r.veredicto='';r.bi=-1}});k.sinDato=E.length-sum(fo.filter(r=>r.origen!=='Sin dato'),'num');k.otraMem=sum(fo.filter(r=>r.origen==='Otra memoria'),'num');k.global=null;k.total=E.length}
  const src={};E.forEach(m=>src[m.desde]=(src[m.desde]||0)+1);
  k=arma('MAESD',Object.entries(src).sort((a,b)=>b[1]-a[1]).map(([s,n])=>({fuente:/level/i.test(s)?'Desde el nivel (victory_screen)':/menu/i.test(s)?'Desde el menú (level_selector)':s,num:n,den:E.length,valor:pct(n,E.length)})),'% de ingresos',1);
  const jug=new Set((f.M?[...I,...E]:md.jugs.filter(pasa)).map(x=>x.p));
  K.ASD.filas.forEach(r=>r.jugador=r.jugador.replace('Windows_',''));K.ALCPS.filas.forEach(r=>r.jugador=r.jugador.replace('Windows_',''));
  const por={};I.forEach(x=>x.muertes.forEach(m=>por[m.por]=(por[m.por]||0)+1));
  for(const k in K){const x=K[k];x.j=['ADPL','APRL','AEHPS','ADRE','PSD','MAEP'].includes(k)?null:k==='EHD'?[...x.tot].sort((a,b)=>b.valor-a.valor)[0].j:k==='MAESD'?(x.filas[0]?juzgar(k,x.filas[0].valor):null):k==='ADWT'?(x.filas.length?juzgar(k,x.filas.reduce((a,r)=>a+r.vr*r.den,0)/sum(x.filas,'den')):null):juzgar(k,x.global)}
  return {K,N,resumen:{jugadores:jug.size,intentos:sum(N,'ini'),muertes:sum(K.ADPL.filas,'num'),porTiempo:sum(K.TFR.filas,'num'),porVida:sum(K.TFR.filas,'porVida'),victorias:I.filter(x=>x.gana).length,verdugos:TIPOS.map(t=>({t,n:por[t]||0}))}};
}
return {TIPOS,TNOM,PNOM,PLAN,ADRE_BASE,ADRE_IDEA,cortesDoc,juzgarCon,grupoADPL,leerCSV,construir,calcular};
})();
if(typeof module!=='undefined')module.exports=Motor;
