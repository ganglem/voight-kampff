import { sfx } from './sound'
import { pad } from './shared'

export type MonitorState = {
  message: string
  options: readonly string[]
  index: number
  points: number
  picked: number | null
  mode: string
  commands: Record<string, [string, () => void]>
  camera: boolean
  full: boolean
  sound: boolean
}

type Target = { x: number; y: number; w: number; h: number; key: string }
type Projection = (raster: HTMLCanvasElement, time: number, shock: number) => void

// One video signal for the entire instrument. The text, traces and eye pass
// through the same low-resolution raster and curved tube projection.
export const monitor=(()=>{
 let active: MonitorState | null = null;
 let changed = 0;
 let refresh: (() => void) | null = null;
 function update(state: MonitorState){
   if(active?.message!==state.message)changed=performance.now();
   active=state;refresh?.()
 }
 const fragment=`
 precision highp float;
 uniform sampler2D signalMap;
 uniform vec2 size;
 uniform float time,shock;
 float rand(vec2 u){return fract(sin(dot(mod(u,500.),vec2(12.9898,78.233)))*43758.5453);}
 void main(){
  vec2 uv=gl_FragCoord.xy/size;uv.y=1.-uv.y;
  vec2 p=uv-.5;
  vec2 s=p*(1.+.49*p.yx*p.yx+.054*p*p)+.5;
  float tick=floor(time*21.);
  float row=floor(s.y*420.);
  float r=rand(vec2(row,tick))-.5;
  float band=fract(s.y-time*.084);
  float sweep=exp(-abs(band-.46)*57.);
  float sync=exp(-abs(band-.473)*167.)*pow(abs(sin(time*.64)),4.);
  float grain=rand(floor(gl_FragCoord.xy*.66)+fract(time)*267.)-.5;
  s.x+=(rand(vec2(tick,5.))-.5)*.0011+.0005*sin(26.*p.y+time*5.)+.0055*sync+r*(.0011+.018*shock);
  s.y+=.0006*sin(time*18.)+.004*shock;
  vec2 dx=vec2(.0013+.0007*abs(p.x),0.);
  vec2 dy=vec2(0.,.002);
  vec3 c=texture2D(signalMap,s).rgb;
  vec3 l=texture2D(signalMap,s-dx).rgb;
  vec3 h=texture2D(signalMap,s+dx).rgb;
  vec3 a=texture2D(signalMap,s+dy).rgb;
  vec3 b=texture2D(signalMap,s-dy).rgb;
  vec3 bloom=(texture2D(signalMap,s-4.*dx).rgb+texture2D(signalMap,s+4.*dx).rgb
    +texture2D(signalMap,s+3.*dy).rgb+texture2D(signalMap,s-3.*dy).rgb)*.25;
  c=.72*c+.08*(l+h)+.06*(a+b);
  c+=vec3(.11*(h.r-l.r),0.,.12*(l.b-h.b));
  float lum=dot(c,vec3(.26,.65,.09));
  c=mix(vec3(lum)*vec3(.91,.995,.99),c,.28);
  c+=.205*bloom+.018*sync+.038*sweep;
  c+=vec3(.029,.039,.043)+.062*grain+.022*r;
  c*=.93+.105*cos(s.y*min(475.,size.y*.4)*6.28318)+.012*sin(31.*time);
  float edge=max(abs(s.x-.5),abs(s.y-.5));
  c*=1.-.56*smoothstep(.15,.55,dot(p,p));
  c*=1.-.97*smoothstep(.47,.507,edge);
  c+=vec3(.049,.058,.061)*exp(-abs(edge-.499)*530.);
  gl_FragColor=vec4(c,1.);
 }`;
 function projection(screen: HTMLCanvasElement): Projection {
   const gl=screen.getContext('webgl',{preserveDrawingBuffer:true,antialias:false,alpha:false});
   if(!gl){
     const c=screen.getContext('2d');
     if(!c)throw Error('Canvas 2D context unavailable');
     return (raster)=>{c.filter='grayscale(70%)';c.drawImage(raster,0,0,screen.width,screen.height)}
   }
   const program=gl.createProgram();
   if(!program)throw Error('Could not allocate WebGL program');
   for(const [type,src] of [[gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'],[gl.FRAGMENT_SHADER,fragment]] as const){
     const shader=gl.createShader(type);
     if(!shader)throw Error('Could not allocate WebGL shader');
     gl.shaderSource(shader,src);gl.compileShader(shader);
     if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed');
     gl.attachShader(program,shader)
   }
   gl.linkProgram(program);gl.useProgram(program);
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
   const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
   gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
   for(const name of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,name,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
   const [size,time,shock]=['size','time','shock'].map(name=>gl.getUniformLocation(program,name));
   return (raster,t,k)=>{
     gl.viewport(0,0,screen.width,screen.height);
     gl.uniform2f(size,screen.width,screen.height);gl.uniform1f(time,t);gl.uniform1f(shock,t?k:0);
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,raster);
     gl.drawArrays(gl.TRIANGLES,0,3)
   }
 }
 function connect(
   eye: HTMLCanvasElement,
   hud: HTMLCanvasElement,
   dust: HTMLCanvasElement,
   graphs: readonly CanvasRenderingContext2D[]
 ){
   const screen=document.querySelector<HTMLCanvasElement>('#tube');
   if (!screen) throw Error('Missing display canvas');
   const tube=screen;
   const raster=document.createElement('canvas');
   const context=raster.getContext('2d',{alpha:false});
   if (!context) throw Error('Canvas 2D context unavailable');
   const c=context;
   const readouts=document.querySelectorAll('.metric strong');
   let output=projection(tube);
   let width=0, height=0, portrait=false, ew=0, eh=0, top=0, gap=0;
   let gx=0, gw=0, gh=0, gy=0, bodyY=0, small=0;
   let hover='',hintUntil=performance.now()+7000;
   let targets: Target[]=[];
   let last: [number, number, number]=[0,0,0];
   const lost=(event: Event)=>event.preventDefault();
   const restored=()=>{output=projection(tube)};
   tube.addEventListener('webglcontextlost', lost);
   tube.addEventListener('webglcontextrestored', restored);
   function resize(){
     const w=tube.clientWidth||1,h=tube.clientHeight||1;
     const aspect=w/h;portrait=aspect<1.09;
     const scale=Math.min(1.38,1850/w,1540/h);
     tube.width=Math.round(w*scale);tube.height=Math.round(h*scale);
     width=raster.width=portrait?Math.min(670,Math.max(385,Math.round(810*aspect))):Math.max(763,Math.min(1096,Math.round(563*aspect)));
     height=raster.height=Math.round(width/aspect);
     small=portrait?Math.max(13,width*.026):Math.max(13,Math.min(17,height*.026));
     top=height*.049;gap=width*.058;
     bodyY=portrait?height*.511:height*.606;
     ew=portrait?width*.94:width*.61;
     eh=portrait?height*.313:bodyY-top;
     gx=portrait?gap:width*.655;
     gw=portrait?(width-gap*2)/3:width-gx-gap;
     gy=portrait?top+eh+height*.013:top+height*.012;
     gh=(bodyY-gy)/(portrait?1:3);
     function dimensions(el: HTMLCanvasElement,a: number,b: number){
       el.style.width=Math.max(2,Math.round(a))+'px';el.style.height=Math.max(2,Math.round(b))+'px'
     }
     for(const el of [eye,hud])dimensions(el,ew,eh);
     dimensions(dust,width,height);
     for(const g of graphs)dimensions(g.canvas,gw,gh*.54);
   }
   const pale='#dfefec',mid='#a8cdca',dim='#95b7b7';
   function text(value: string,x: number,y: number,size: number,color=pale,align: CanvasTextAlign='left',max=width,glow=1){
     c.font=size+'px Mono, monospace';c.textAlign=align;c.textBaseline='middle';
     c.shadowColor='rgba(158,240,240,'+(.78*glow)+')';c.shadowBlur=size*.47;
     c.fillStyle=color;c.fillText(value,x,y,max);
     c.shadowBlur=size*.16;c.globalAlpha=.54;c.fillText(value,x,y,max);
     c.shadowBlur=0;c.globalAlpha=1;
   }
   function line(x: number,y: number,x2: number,y2: number,alpha=.55){
     c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle='rgba(174,217,215,'+alpha+')';c.lineWidth=1;c.stroke()
   }
   function label(key: string,txt: string,x: number,y: number,w: number,h: number,sz: number,align: CanvasTextAlign='left',on=false){
     const selected=hover===key||document.activeElement?.id==='cmd-'+key;
     targets.push({x,y:y-h/2,w,h,key});
     text(txt,x+(align==='center'?w/2:0),y,sz,on||selected?'#ffffff':mid,align,w*.975,selected?1.25:.84);
     if(selected||on){
       const m=Math.min(w*.975,c.measureText(txt).width),start=x+(align==='center'?(w-m)/2:0);
       line(start,y+sz*.68,start+m,y+sz*.68,.87)
     }
   }
   function wrap(txt: string,sz: number,max: number){
     c.font=sz+'px Mono, monospace';let lines=[''];
     for(const word of txt.split(' ')){
       const line=lines[lines.length-1],s=line?line+' '+word:word;
       if(c.measureText(s).width>max)lines.push(word);else lines[lines.length-1]=s
     }
     return lines
   }
   function draw(now: number,t: number,k: number){
     if(!active||!width)return;
     last=[now,t,k];targets=[];
     const {index,points,message,options,commands,picked,mode,sound,camera}=active;
     const done=index===10,ex=portrait?width*.03:width*.028;
     c.fillStyle='#061011';c.fillRect(0,0,width,height);
     c.save();
     c.imageSmoothingEnabled=false;
     c.drawImage(eye,ex,top,ew,eh);
     c.imageSmoothingEnabled=true;
     const shade=c.createRadialGradient(ex+ew/2,top+eh/2,eh*.27,ex+ew/2,top+eh/2,ew*.57);
     shade.addColorStop(0,'rgba(4,12,13,0)');shade.addColorStop(1,'#03090a');
     c.fillStyle=shade;c.fillRect(ex,top,ew,eh);
     for(const horizontal of [false,true]){
       const grad=c.createLinearGradient(ex,top,ex+(horizontal?ew:0),top+(horizontal?0:eh));
       grad.addColorStop(0,'#061011');grad.addColorStop(.14,'#06101100');grad.addColorStop(.86,'#06101100');grad.addColorStop(1,'#061011');
       c.fillStyle=grad;c.fillRect(ex,top,ew,eh)
     }
     c.drawImage(hud,ex,top,ew,eh);
     c.restore();
     const inset=ex+.057*ew;
     text('■ OCULAR  04×',inset,top+eh*.074,small,mid);
     text(mode.toUpperCase(),inset,top+eh*.925,small,mid,'left',ew*.64);
     text(document.getElementById('coords')?.textContent||'',ex+ew*.944,top+eh*.925,small,mid,'right',ew*.3);
     if(!portrait)line(gx-width*.019,gy+4,gx-width*.019,bodyY-8,.4);
     for(let i=0;i<3;i++){
       const x=gx+(portrait?i*gw:0),y=gy+(portrait?0:i*gh);
       const value=readouts[i].textContent||['72','16','4.2'][i],unit=['BPM','RPM','MM'][i];
       const cap=portrait?['PULSE','RESP','PUPIL'][i]:['HEART RATE','RESPIRATION','PUPIL DIA.'][i];
       if(portrait){
         text(cap,x+gw/2,y+gh*.09,small,mid,'center');
         text(value+' '+unit,x+gw/2,y+gh*.335,Math.min(gh*.24,small*1.39),pale,'center',gw*.95);
         c.drawImage(graphs[i].canvas,x+gw*.05,y+gh*.5,gw*.9,gh*.42);
       }else{
         text(cap,x,y+gh*.185,small*1.08,mid);
         text(value,x+gw-small*2.15,y+gh*.175,Math.min(gh*.32,small*2.05),pale,'right');
         text(unit,x+gw,y+gh*.21,small,mid,'right');
         c.drawImage(graphs[i].canvas,x,y+gh*.386,gw,gh*.5);
       }
     }
     const left=width*.069,right=width-left,span=right-left;
     const row=bodyY+height*(portrait?.042:.052);
     line(left,bodyY+height*.004,right,bodyY+height*.004);
     const elapsed=Math.max(0,(now-changed)/1000);
     const timing=pad(Math.floor(elapsed/60))+':'+pad(Math.floor(elapsed%60))+'.'+Math.floor(elapsed*10)%10;
     text(done?'TEST COMPLETE':'QUESTION  '+pad(index+1)+' / 10',left,row,small*1.1,mid);
     text(done?'EMPATHY '+points*5+'%':timing,right,row,small*1.1,mid,'right');
     if(!portrait){
       const step=width*.016;
       for(let i=0;i<10;i++){c.fillStyle=i<=index?'#acd2cf':'#2f4040';c.fillRect(left+small*11.7+i*step,row-2,step*.76,4)}
     }
     const lineY=height*(portrait?.735:.852),help=height*.937;
     const begin=row+small*1.5;
     const end=lineY-height*(portrait?.014:.042);
     let sz=Math.min(portrait?width*.05:width*.0242,height*(portrait?.032:.041));
     let lines=wrap(message,sz,span-sz);
     while(lines.length*sz*1.22>end-begin&&sz>12){sz-=.5;lines=wrap(message,sz,span-sz)}
     const first=(begin+end)/2-(lines.length-1)*sz*.61;
     lines.forEach((v,i)=>{
       const y=first+i*sz*1.22;text(v,left,y,sz,pale);
       if(i===lines.length-1&&(!t||t%1.1<.66)){
         c.fillStyle='#b8e3db';c.shadowColor='#88dedb';c.shadowBlur=9;
         c.fillRect(left+c.measureText(v).width+sz*.27,y-sz*.44,sz*.44,sz*.86);c.shadowBlur=0
       }
     });
     const column=span/options.length;
     options.forEach((opt,i)=>{
       const id=done?'enter':String(i+1);
       const step=height*.058;
       const val=(done?'[ENTER]  ':'['+id+']  ')+opt.toUpperCase();
       label(id,val,left+(portrait?0:i*column),lineY+(portrait?step*i:0),portrait?span:column,portrait?step:height*.073,
         portrait?Math.min(width*.043,step*.58):Math.min(width*.0195,height*.034),'left',picked===i)
     });
     const items=Object.entries(commands);
     const reveal=now<hintUntil||!t||document.activeElement?.id?.startsWith('cmd-');
     const cell=span/items.length;
     const compact: Record<string,string> = {
       s:sound?'S ON':'S AUDIO', c:camera?'C ON':'C CAM', r:'R RESET', f:'F FULL', x:'X ZERO'
     };
     items.forEach(([key,[desc]],i)=>{
       if(!reveal&&innerWidth>800)return;
       const v=portrait?(compact[key] ?? desc.toUpperCase()):key.toUpperCase()+'  '+desc.toUpperCase();
       label(key,v,left+i*cell,help,cell,height*.062,small*(portrait?.96:1),'center',false);
     });
     c.globalAlpha=.84;c.drawImage(dust,0,0,width,height);c.globalAlpha=1;
     output(raster,t,k)
   }
   function target(e: MouseEvent){
     const r=tube.getBoundingClientRect(),px=(e.clientX-r.left)/r.width-.5,py=(e.clientY-r.top)/r.height-.5;
     const curved=tube.getContext('webgl')!==null;
     const x=width*(.5+px*(curved?1+.49*py*py+.054*px*px:1));
     const y=height*(.5+py*(curved?1+.49*px*px+.054*py*py:1));
     return targets.find(a=>x>=a.x&&x<a.x+a.w&&y>=a.y&&y<a.y+a.h)?.key||''
   }
   tube.onpointermove=e=>{hintUntil=performance.now()+4600;const key=target(e);if(hover!==key&&key)sfx.hover();hover=key;tube.style.cursor=hover?'pointer':''};
   tube.onpointerleave=()=>hover='';
   tube.onclick=e=>{hintUntil=performance.now()+6000;const id=target(e);if(id)document.getElementById('cmd-'+id)?.click()};
   refresh=()=>{hintUntil=performance.now()+4500;draw(performance.now(),last[1],last[2])};
   document.fonts.load('20px Mono').then(()=>refresh?.());
   return {resize,draw,close:()=>{
     refresh=null;
     tube.onclick=tube.onpointermove=tube.onpointerleave=null;
     tube.removeEventListener('webglcontextlost', lost);
     tube.removeEventListener('webglcontextrestored', restored);
   }}
 }
 return {update,connect}
})();
