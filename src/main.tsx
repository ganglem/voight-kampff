import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {tracker, type CameraMode} from './tracker'
import {monitor, type MonitorState} from './display'
import {optics} from './scope'
import {sfx} from './sound'
import {questions} from './questions'
import {pad} from './shared'
import './style.css'

declare global {
  interface Document { webkitFullscreenElement?: Element; webkitExitFullscreen?(): void }
  interface HTMLElement { webkitRequestFullscreen?(): void }
}
const TOTAL=10;
const statusLabels={off:'Auto gaze',starting:'Connecting',searching:'Face camera',tracking:'Head tracking',denied:'Camera blocked · Auto',error:'Camera unavailable · Auto'};
function shuffle(){
  const items=questions.slice();
  for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]]}
  return items.slice(0,TOTAL)
}
function Test(){
  const [deck,setDeck]=useState(shuffle), [index,setIndex]=useState(0), [picked,choose]=useState<number|null>(null), [points,setPoints]=useState(0);
  const [mode,setMode]=useState<CameraMode>('off'), [sound,audio]=useState(false), [full,setFull]=useState(false);
  const lock=useRef<number|undefined>(undefined), dialog=useRef<HTMLDialogElement>(null);
  const camera=['starting','searching','tracking'].includes(mode);
  const current=deck[index];
  function toggleCamera(){
    if(camera) tracker.stop();
    else tracker.start(optics.look,state=>{setMode(state);optics.follow(state==='tracking');if(state==='tracking')sfx.camera()});
  }
  async function fullscreen(){
    try{
      if(document.fullscreenElement) await document.exitFullscreen();
      else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
      else if(document.documentElement.webkitRequestFullscreen){
        if(document.webkitFullscreenElement)document.webkitExitFullscreen?.();else document.documentElement.webkitRequestFullscreen();
      }else setFull(!full)
    } catch {setFull(!full)}
  }
  function answer(i:number){
    if(lock.current!==undefined||!current||dialog.current?.open)return;
    choose(i);sfx.press();optics.react();
    lock.current=window.setTimeout(()=>{
      setPoints(p=>p+current.scores[i]);choose(null);setIndex(index+1);
      if(index+1===TOTAL){sfx.finish();tracker.stop()}else sfx.scan();
      lock.current=undefined;
    },480);
  }
  function reset(){
    clearTimeout(lock.current);lock.current=undefined;dialog.current?.close();
    const next=shuffle();
    if(next[0]===current)[next[1],next[0]]=[next[0],next[1]];
    setDeck(next);setIndex(0);setPoints(0);choose(null);sfx.scan();optics.react();
  }
  useEffect(()=>{
    function handle(e:KeyboardEvent){
      if(e.key==='Escape')setFull(false);
      if(e.repeat||e.metaKey||e.altKey||e.ctrlKey||dialog.current?.open)return;
      const key=e.key.toLowerCase();
      if(['1','2','3'].includes(key)&&current)answer(+key-1);
      else if(key==='enter'&&!current)reset();
      else if('scrfx'.includes(key))document.getElementById('cmd-'+key)?.click();
    }
    window.addEventListener('keydown',handle);
    return ()=>window.removeEventListener('keydown',handle)
  });
  useEffect(()=>{
    const change=()=>setFull(Boolean(document.fullscreenElement||document.webkitFullscreenElement));
    document.addEventListener('fullscreenchange',change);
    document.addEventListener('webkitfullscreenchange',change);
    return ()=>{tracker.stop();clearTimeout(lock.current);document.removeEventListener('fullscreenchange',change);document.removeEventListener('webkitfullscreenchange',change)}
  },[]);
  const result=points>=14?['Human','Your responses suggest a strong emotional connection to others.']:points>=9?['Inconclusive','Your responses fell between the human and replicant profiles.']:['Replicant','Your responses favor self-preservation over emotional attachment.'];
  const message=current?.text||result[0].toUpperCase()+'. '+result[1]+' Fictional result based on choices.';
  const commands:MonitorState['commands']={
    s:[sound?'Sound on':'Sound off',()=>{audio(sfx.setEnabled(!sound));if(!sound)sfx.scan()}],
    c:[camera?'Camera on':'Camera off',toggleCamera],
    f:[full?'Window':'Full',fullscreen],
    r:['Reset',()=>{if(index&&current)dialog.current?.showModal();else reset()}]
  };
  if(mode==='tracking')commands.x=['Center',()=>{tracker.center();sfx.press()}];
  useEffect(()=>optics.mount(),[]);
  useEffect(()=>{monitor.update({message,options:current?.options||['New test'],index,points,picked,mode:statusLabels[mode],commands,camera,full,sound})});
  return <main className="terminal" aria-label="Voight-Kampff empathy test">
    <canvas id="tube" aria-hidden="true"/>
    <section id="engine">
      <canvas id="eye"/><canvas id="hud"/><canvas id="dust"/>
      <span role="status">{statusLabels[mode]}</span><span id="coords"/>
      {['Heart rate','Respiration','Pupil dilation'].map(label=><div key={label} className="metric" aria-label={label+' (simulated)'}><strong/><canvas className="trace"/></div>)}
      <section className="screenText" aria-live="polite">
        <h2>{current?'Question '+pad(index+1)+' of 10':'Test complete'}</h2>
        <p className="prompt">{message}</p>
        {current?current.options.map((a,i)=><button id={'cmd-'+(i+1)} className="answer" key={i} onClick={()=>answer(i)}>{i+1} {a}</button>):
        <button id="cmd-enter" className="answer restart" onClick={reset}>New test</button>}
      </section>
      {Object.entries(commands).map(([id,[label,command]])=><button key={id} id={'cmd-'+id} onClick={command}>{label}</button>)}
    </section>
    <dialog ref={dialog} aria-label="Restart test"><h2>Restart test?</h2><p>Your answers will be cleared.</p>
      <div><button className="control" onClick={()=>dialog.current?.close()}>Cancel</button><button className="control" onClick={reset}>Restart</button></div>
    </dialog>
  </main>
}
createRoot(document.getElementById('root')!).render(<Test/>);
