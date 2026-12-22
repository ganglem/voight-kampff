import { monitor } from './display';
import { pad } from './shared';
import { sfx } from './sound';

type EyeRenderer = (x: number, y: number, time: number, iris: number, blink: number, shock: number) => void;

export const optics = (() => {
  const TAU=Math.PI*2;
  let gx=0,gy=0,tracking=false,stimulus=-100;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const frag=`
  precision highp float;
  uniform sampler2D photo;
  uniform vec2 size;
  uniform vec2 gaze;
  uniform float t,iris,blink,shock;
  float noise(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){
    vec2 uv=gl_FragCoord.xy/size;
    uv.y=1.-uv.y;
    vec2 q=uv-.5;
    float scan=fract(t*.152);
    float line=exp(-abs(uv.y-scan)*39.);
    float grain=noise(gl_FragCoord.xy+fract(t)*341.3);
    float drift=noise(vec2(floor(uv.y*170.),floor(t*25.)))-.5;
    float tear=exp(-abs(fract(uv.y-t*.09)-.5)*82.)*(.25+.75*pow(abs(sin(t*1.03)),5.));
    float jump=noise(vec2(1.,floor(21.*t)))-.5;
    q.x+=drift*(.0038+shock*.054)+.004*line+.0025*jump+.021*tear;
    q.y+=.003*jump+.004*shock;
    q.x+=.0018*sin(uv.y*13.+t*9.);
    
    vec2 p=q*vec2(1.,size.y/size.x);
    p*=.864+.499*dot(q,q);
    p/=max(1.,size.y/size.x*1.6);
    // Rotate the gaze on a sphere behind the lids. All radii are
    // normalized to the macro lens width.
    float top=-.221+.94*p.x*p.x+.063*p.x;
    float lower=.262-.93*p.x*p.x+.051*p.x;
    float upper=mix(top,lower,blink);
    float opening=smoothstep(upper-.016,upper+.027,p.y)*(1.-smoothstep(lower-.04,lower+.01,p.y));
    vec2 surface=p;
    surface.y-=max(0.,upper-top)*smoothstep(top-.13,upper,p.y)*(1.-smoothstep(upper,max(upper+.01,lower+.12),p.y));
    float z=sqrt(max(.0,.175-dot(p,p)));
    vec3 n=vec3(p,z);
    vec2 a=asin(gaze/.41833);
    vec3 co=vec3(cos(a),0.);
    vec3 si=vec3(sin(a),0.);
    n.xz=mat2(co.x,si.x,-si.x,co.x)*n.xz;
    n.yz=mat2(co.y,si.y,-si.y,co.y)*n.yz;
    vec2 lens=mix(surface,n.xy,opening*(1.-smoothstep(.275,.385,length(n.xy))));
    lens*=1.-(iris-4.2)*.14*(1.-smoothstep(.04,.185,length(lens)));
    vec2 st=lens*vec2(1.,1.5)+vec2(.497,.468);
    float l=texture2D(photo,st).r;
    float ghost=texture2D(photo,st+vec2(.011+.012*tear,.0)).r;
    float fringe=texture2D(photo,st-vec2(.005,.0)).r;
    float halo=texture2D(photo,st+vec2(.005,.004)).r+texture2D(photo,st-vec2(.005,.004)).r;
    l=clamp(l*.62+halo*.155+ghost*.07,0.,1.);
    float vig=1.-smoothstep(.058,.54,dot(q,q)*1.24);
    l=pow(max(0.,l-.035),1.08)*vig*(1.-.77*blink);
    // Warm phosphor response, burn-in, line drift, and a rolling refresh band.
    float skin=1.-smoothstep(-.075,.055,min(p.y-top,lower-p.y))*(1.-smoothstep(.32,.43,abs(p.x)));
    float radial=length(lens);
    float ring=1.-smoothstep(.235,.285,radial);
    float hazel=1.-smoothstep(.07,.184,radial);
    vec3 cold=vec3(.81,1.01,1.02);
    vec3 olive=mix(vec3(.64,.93,.95),vec3(1.,.96,.73),hazel);
    vec3 tint=mix(mix(cold,olive,ring),vec3(1.13,.91,.85),skin);
    l*=1.08+.085*sin(t*4.3)+.053*jump;
    l+=.084*line+.10*shock+.16*(grain-.5)+.055*drift+.018*sin(45.*t)+.19*tear;
    vec3 c=vec3(.006,.068,.083)+l*tint;
    c.r+=.29*(fringe-ghost)*vig;
    c.b-=.23*(fringe-ghost)*vig;
    c.g+=.09*l*l;
    c=mix(c,vec3(.86,.99,.97),smoothstep(.84,1.,l)*.64);
    c*=.94+.10*cos(gl_FragCoord.y*3.14);
    gl_FragColor=vec4(c,1.);
  }`;
  function renderer(canvas: HTMLCanvasElement, image: HTMLImageElement): EyeRenderer {
    const gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true});
    if(!gl){
      const ctx=canvas.getContext('2d')!;
      return (x,y,_t,_d,b)=>{
        const w=canvas.width,h=canvas.height,s=Math.max(w,h*1.62)*1.12;
        ctx.filter='sepia(40%) hue-rotate(135deg) saturate(135%) contrast(115%)';
        ctx.drawImage(image,(w-s)/2+s*x,h/2-s*.312+s*y,s,s*2/3);
        ctx.fillStyle='rgba(12,5,0,'+b+')';ctx.fillRect(0,0,w,h);
      };
    }
    const prog=gl.createProgram();
    if (!prog) throw Error("Unable to create eye renderer");
    const shader = (type: number, source: string) => {
      const s=gl.createShader(type);
      if (!s) throw Error("Unable to create eye shader");
      gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s) || "Invalid eye shader");
      gl.attachShader(prog,s)
    }
    shader(gl.VERTEX_SHADER,'attribute vec2 pos;void main(){gl_Position=vec4(pos,0.,1.);}');
    shader(gl.FRAGMENT_SHADER,frag);
    gl.linkProgram(prog);gl.useProgram(prog);
    const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    const pos=gl.getAttribLocation(prog,'pos');
    gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(pos);
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
    for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    const u: Record<string, WebGLUniformLocation | null> = {};
    for(const name of ['gaze','size','t','iris','blink','shock'])u[name]=gl.getUniformLocation(prog,name);
    return (x,y,t,d,b,shock)=>{
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(u.size,canvas.width,canvas.height);gl.uniform2f(u.gaze,x,y);
      gl.uniform1f(u.t,t);gl.uniform1f(u.iris,d);gl.uniform1f(u.blink,b);gl.uniform1f(u.shock,shock);
      gl.drawArrays(gl.TRIANGLES,0,3)
    }
  }

  function reticle(c: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, t: number, d: number) {
    const R=Math.min(w*.181,h*.344);
    c.clearRect(0,0,w,h);c.save();
    const cx=w/2+x*w*.56,cy=h/2+y*w*.56;
    c.translate(cx,cy);
    c.lineWidth=1;
    c.strokeStyle='#c4f6e8';c.fillStyle='#d8f6e7';
    function line(x1: number, y1: number, x2: number, y2: number){c.moveTo(x1,y1);c.lineTo(x2,y2)}
    function circle(r: number,a=0,b=TAU){c.beginPath();c.arc(0,0,r,a,b);c.stroke()}
    c.globalAlpha=.58;
    c.beginPath();
    for(let i=0;i<4;i++){c.rotate(TAU/4);line(R*.66,0,i%2?h:w,0)}
    c.stroke();
    c.globalAlpha=.9;circle(R*.94);
    c.globalAlpha=.55;circle(R*.55*(1+(d-4.2)*.1));
    c.globalAlpha=.74;c.beginPath();line(-8,0,8,0);line(0,-8,0,8);c.stroke();
    c.save();c.rotate(.057*Math.sin(t*.68));
    c.beginPath();
    for(let i=0;i<120;i++){
      const len=i%10===0?.098:i%5===0?.067:.033;
      line(R,0,R*(1+len),0);c.rotate(TAU/120)
    }
    c.stroke();c.restore();
    for(let i=0;i<4;i++){
      c.rotate(TAU/4);c.lineWidth=2;c.strokeStyle='#91eada';
      circle(R*1.135,.19,.56);circle(R*1.135,1.01,1.38);
      c.globalAlpha=1;c.beginPath();c.moveTo(R*.81,0);c.lineTo(R*.94,4.5);c.lineTo(R*.94,-4.5);c.fill();
    }
    c.restore();c.save();
    c.strokeStyle='#b6e2de';c.lineWidth=1;c.globalAlpha=.74;
    for(const sign of [-1,1]){
      c.save();c.translate(w/2+sign*w*.448,h*.5);c.scale(-sign,1);c.beginPath();
      for(let j=-10;j<=10;j++){let v=j*h*.023;line(0,v,j%5===0?13:5,v)}
      c.stroke();c.restore()
    }
    c.restore()
  }

  function graph(c: CanvasRenderingContext2D, w: number, h: number, i: number, phase: number) {
    c.clearRect(0,0,w,h);
    c.strokeStyle='rgba(106,234,203,.105)';c.lineWidth=.8;
    c.beginPath();
    for(let x=.5;x<w;x+=16){c.moveTo(x,0);c.lineTo(x,h)}
    for(let y=(h*.5)%14;y<h;y+=14){c.moveTo(0,y);c.lineTo(w,y)}
    c.stroke();
    const M=Math.min(1,w/290), count=[5.55,3.8,4][i]*Math.max(.5,M);
    let ypos=0;
    const bell=(v: number, a: number, b: number)=>Math.exp(-((v-a)**2)/(b*b));
    const wave=(x: number)=>Math.sin(TAU*x);
    c.beginPath();
    for(let x=0;x<=w;x++){
      const a=phase+count*(x/w-1),k=a-Math.floor(a);
      let v=0;
      if(i===0)v=.12*bell(k,.19,.046)-.15*bell(k,.32,.022)+.95*bell(k,.373,.02)-.34*bell(k,.415,.025)+.21*bell(k,.65,.074)+.022*wave(a*8)+.018*wave(a*21)+.026*wave(a*.65);
      if(i===1)v=.58*wave(a)+.11*wave(a*2-.21)+.062*wave(a*.45)+.013*wave(a*16)+.028*wave(a*4.8);
      if(i===2)v=.32*wave(a*.82)+.23*wave(a*1.43)+.13*wave(a*3.1)+.09*wave(a*7.7)+.042*wave(a*21)+.08*wave(a*12.01)+.036*wave(a*32);
      ypos=h*(i===0?.63:.5)-v*h*(i===0?.585:.5);
      if(x===0)c.moveTo(x,ypos);else c.lineTo(x,ypos)
    }
    c.shadowColor='#4bded9';c.shadowBlur=5;c.strokeStyle='#8fe4e2';c.lineWidth=1.6;c.lineJoin='round';c.stroke();
    c.fillStyle='#c4fffe';c.beginPath();c.arc(w-2,ypos,2.1,0,TAU);c.fill();c.shadowBlur=0
  }

  function mount(){
    let frame: number, last=0,blinkAt=performance.now()/1000+5,next=0,dx=0,dy=0,x=0,y=0;
    let rate=73,breath=16,heartPhase=.13,lungPhase=.45,prev=0;
    const canvas=document.querySelector<HTMLCanvasElement>('#eye')!;
    const hud=document.querySelector<HTMLCanvasElement>('#hud')!;
    const ctx=hud.getContext('2d')!;
    const dust=document.querySelector<HTMLCanvasElement>('#dust')!;
    const dctx=dust.getContext('2d')!;
    const graphs=Array.from(document.querySelectorAll<HTMLCanvasElement>('.trace'),el=>el.getContext('2d')!);
    const numbers=document.querySelectorAll('.metric strong');
    const image=new Image();
    let renderEye: EyeRenderer | null = null;
    const initEye=()=>{renderEye=renderer(canvas,image);paint(performance.now(),true)};
    image.onload=initEye;
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();renderEye=null});
    canvas.addEventListener('webglcontextrestored',initEye);
    image.src='eye.jpg';
    const crt=monitor.connect(canvas,hud,dust,graphs);
    const resize=()=>{
      crt.resize();
      const ratio=Math.min(2,window.devicePixelRatio||1);
      for(const el of [canvas,hud,dust,...graphs.map(g=>g.canvas)]){
        const factor=el===canvas?Math.min(.68,248/el.clientWidth):ratio;
        el.width=Math.round(el.clientWidth*factor);el.height=Math.round(el.clientHeight*factor);
        if(el!==canvas)el.getContext('2d')!.scale(ratio,ratio)
      }
      paint(performance.now(),true);
    };
    const observer=new ResizeObserver(resize);
    observer.observe(document.getElementById("tube")!);
    resize();
    function paint(now: number,force=false){
      if(!force)frame=requestAnimationFrame(paint);
      if(!force&&now-last<(motion.matches&&!tracking?190:30))return;
      const dt=Math.min(.18,(now-last)/1000);last=now;
      const time=now/1000,t=motion.matches?0:time,age=time-stimulus;
      const spike=Math.exp(-age*.64);
      if(time>next){
        next=time+.55+Math.random()*1.85;
        dx=(Math.random()-.5)*.064;dy=(Math.random()-.5)*.033;
      }
      const tx=tracking?gx*.062:motion.matches?0:dx,ty=tracking?gy*.035:motion.matches?0:dy;
      x+=(tx+.0015*Math.sin(t*5)-x)*(1-Math.exp(-dt*12));
      y+=(ty+.001*Math.sin(t*3)-y)*(1-Math.exp(-dt*12));
      if(time>blinkAt+.24)blinkAt=time+4+Math.random()*6;
      const blink=time>blinkAt&&!motion.matches?Math.sin((time-blinkAt)*Math.PI/.24)**2:0;
      const iris=4.2+.22*Math.sin(t*1.3)+.09*Math.sin(t*3.7)+.62*spike;
      if(renderEye)renderEye(x,y,t,iris,blink,motion.matches?0:Math.exp(-age*10));
      reticle(ctx,hud.clientWidth,hud.clientHeight,x,y,t,iris);
      if(!motion.matches&&Math.floor(time*18)!==Math.floor((time-dt)*18)){
        const w=dust.clientWidth,h=dust.clientHeight;
        dctx.clearRect(0,0,w,h);
        for(let i=0;i<Math.floor(w*.10);i++){
          const sx=Math.random()*w,sy=Math.random()*h;
          const len=.34+Math.pow(Math.random(),6)*2.1;
          dctx.fillStyle=Math.random()>.4?'rgba(230,255,248,.51)':'rgba(0,18,19,.65)';
          dctx.beginPath();dctx.ellipse(sx,sy,len*.54,len,Math.random()*3,0,TAU);dctx.fill();
        }
        if(Math.random()<.30){
          dctx.beginPath();const a=Math.random()*w;
          dctx.moveTo(a,0);dctx.lineTo(a+Math.random()*4-2,h);
          dctx.strokeStyle='rgba(200,254,248,.22)';dctx.lineWidth=.85;dctx.stroke();
        }
        if(Math.random()<.4){
          dctx.fillStyle='rgba(216,255,251,.24)';dctx.fillRect(Math.random()*w,Math.random()*h,Math.random()*w*.42,1.4);
        }
      }
      rate=72+2.42*Math.sin(time*.49)+1.4*Math.cos(time*.91)+spike*11;
      breath=16+1.09*Math.sin(time*.36)+spike*2.7;
      heartPhase+=dt*rate/60;lungPhase+=dt*breath/60;
      const beat=Math.floor(heartPhase-.373);
      if(beat!==prev){sfx.pulse();prev=beat}
      if(force||now%340<dt*1000){
        numbers[0].textContent=String(Math.round(rate));numbers[1].textContent=String(Math.round(breath));numbers[2].textContent=iris.toFixed(1);
        const coord=document.getElementById('coords');
        if(coord)coord.textContent='X '+(x>=0?'+':'−')+pad(Math.round(Math.abs(x)*900))+'  Y '+(y>=0?'+':'−')+pad(Math.round(Math.abs(y)*900));
      }
      graphs.forEach((g,i)=>graph(g,g.canvas.clientWidth,g.canvas.clientHeight,i,motion.matches ? .13 : [heartPhase,lungPhase,time*.35][i]));
      crt.draw(now,t,Math.exp(-age*8));
    }
    frame=requestAnimationFrame(paint);
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();crt.close()}
  }
  return {mount,look:(x: number,y: number)=>{gx=x;gy=y},follow:(b: boolean)=>tracking=b,react:()=>{stimulus=performance.now()/1000}};
})();
