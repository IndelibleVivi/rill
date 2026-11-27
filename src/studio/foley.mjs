/** Event foley and a separately identified ambient air layer. No audio assets. */
export function createFoley({muted=false,atmosphereEnabled=true,AudioContextClass,now=()=>globalThis.performance?.now?.()??Date.now()}={}){
  let context=null,master=null,closed=false,lastSound=-Infinity,active=0;
  let emitted=0,suppressed=0,enabled=!muted,airEnabled=Boolean(atmosphereEnabled),air=null,airStarts=0;
  const voices=new Set(),seen=new WeakMap();
  const makeContext=()=>{
    const C=AudioContextClass||globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!C||closed)return null;
    if(!context){context=new C();master=context.createGain();master.gain.value=.04;master.connect(context.destination);}
    return context;
  };
  function airLevel(){return enabled&&airEnabled ? 1 : 0;}
  function updateAir(){
    if(!air||!context)return;
    const t=context.currentTime;air.gate.gain.cancelScheduledValues(t);air.gate.gain.setTargetAtTime(airLevel(),t,.18);
  }
  function startAir(){
    if(air||!enabled||!airEnabled||!context||context.state!=='running'||closed)return;
    // Small audio test shims may omit buffer/filter support. Event foley still works.
    if(!context.createBuffer||!context.createBufferSource||!context.createBiquadFilter)return;
    const frames=Math.floor(context.sampleRate*12),buffer=context.createBuffer(1,frames,context.sampleRate),channel=buffer.getChannelData(0);
    let seed=0x71517,low=0;
    for(let i=0;i<frames;i++){seed=(1664525*seed+1013904223)>>>0;const white=seed/2147483648-1;low=.985*low+.015*white;channel[i]=white*.52+low*1.4;}
    // Wrap a short crossfade into the periodic buffer so its seam cannot click.
    const fade=Math.min(1024,Math.floor(frames/8));
    for(let i=0;i<fade;i++){const t=i/fade;channel[i]=channel[frames-fade+i]*(1-t)+channel[i]*t;}
    const source=context.createBufferSource(),high=context.createBiquadFilter(),lowpass=context.createBiquadFilter(),gain=context.createGain(),gate=context.createGain();
    source.buffer=buffer;source.loop=true;high.type='highpass';high.frequency.value=130;high.Q.value=.25;
    lowpass.type='lowpass';lowpass.frequency.value=820;lowpass.Q.value=.40;gain.gain.value=.052;gate.gain.value=0;
    source.connect(high);high.connect(lowpass);lowpass.connect(gain);gain.connect(gate);gate.connect(master);
    const breath=context.createOscillator(),breathGain=context.createGain(),leaves=context.createOscillator(),leavesGain=context.createGain();
    breath.type='sine';breath.frequency.value=.047;breathGain.gain.value=.014;breath.connect(breathGain);breathGain.connect(gain.gain);
    leaves.type='sine';leaves.frequency.value=.029;leavesGain.gain.value=190;leaves.connect(leavesGain);leavesGain.connect(lowpass.frequency);
    source.start();breath.start();leaves.start();air={source,high,lowpass,gain,gate,breath,breathGain,leaves,leavesGain};airStarts++;updateAir();
  }
  async function unlock(){
    if(!enabled||closed)return false;
    try{const c=makeContext();if(!c)return false;if(c.state==='suspended')await c.resume();startAir();return c.state==='running';}catch{return false;}
  }
  function tone(frequency,duration,level,{delay=0,type='sine',detune=0,bend=1}={}){
    if(!enabled||!context||context.state!=='running'||active>=8||closed){suppressed++;return;}
    const start=context.currentTime+delay,osc=context.createOscillator(),gain=context.createGain();
    osc.type=type;osc.frequency.setValueAtTime(frequency,start);osc.frequency.exponentialRampToValueAtTime(Math.max(20,frequency*bend),start+duration);
    osc.detune.value=detune;gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(level,start+.0025);gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    osc.connect(gain);gain.connect(master);active++;emitted++;voices.add(osc);
    osc.onended=()=>{if(voices.delete(osc))active--;try{osc.disconnect();gain.disconnect();}catch{}};
    osc.start(start);osc.stop(start+duration+.012);
  }
  function consume({engine,events,speed=24,running=true}={}){
    if(!engine)return;
    const last=seen.get(engine)||0,fresh=(events||[]).filter(e=>Number.isSafeInteger(e.id)&&e.id>last);
    if(fresh.length)seen.set(engine,Math.max(last,...fresh.map(e=>e.id)));
    if(!fresh.length)return;
    if(!enabled||speed>30&&running||now()-lastSound<85){suppressed+=fresh.length;return;}
    const release=fresh.find(e=>e.kind==='emit'&&e.type==='hold'),merge=fresh.find(e=>e.kind==='emit'&&['fuse','clash'].includes(e.type)),capture=fresh.find(e=>e.kind==='capture');
    const event=release||merge||capture||fresh.find(e=>e.kind==='emit');if(!event||!context||context.state!=='running')return;
    lastSound=now();
    // Sparse, inharmonic partials suggest ceramic, stone and glass without samples.
    if(release){tone(1210,.16,.11,{bend:.985});tone(2018,.075,.026,{delay:.005,bend:.99});}
    else if(merge){tone(event.type==='clash'?470:690,.105,.10,{bend:.91});tone(1438,.042,.020,{bend:.97});}
    else if(capture){tone(940,.13,.085,{bend:.99});tone(1597,.065,.020,{delay:.004});}
    else tone(520+((event.x*17+event.y*11)%5)*57,.043,.065,{bend:.92});
  }
  function divergence(){if(!enabled||now()-lastSound<120)return;lastSound=now();tone(174,.38,.13);tone(180,.40,.095,{delay:.018});}
  function success(){if(!enabled)return;lastSound=now();[440,550,660].forEach((hz,i)=>tone(hz,.44,.095,{delay:i*.035}));}
  function setMuted(value){
    enabled=!value;
    if(master&&context){master.gain.cancelScheduledValues(context.currentTime);master.gain.setTargetAtTime(enabled?.04:0,context.currentTime,.025);}
    if(enabled)startAir();updateAir();
  }
  function setAtmosphereEnabled(value){airEnabled=Boolean(value);if(airEnabled)startAir();updateAir();}
  function dispose(){
    closed=true;for(const voice of voices)try{voice.stop();}catch{};voices.clear();active=0;
    if(air){for(const node of[air.source,air.breath,air.leaves])try{node.stop();}catch{};for(const node of Object.values(air))try{node.disconnect();}catch{};air=null;}
    try{context?.close();}catch{}
  }
  function stats(){return {enabled,unlocked:context?.state==='running',activeVoices:active,emitted,suppressed,maxVoices:8,limitHz:30,ambientEnabled:airEnabled,ambientStarted:Boolean(air),ambientAudible:Boolean(enabled&&airEnabled&&air),ambientStarts:airStarts,ambientBufferCount:air?1:0,ambientSource:'independent procedural filtered air; not an engine event',eventSource:'real engine journal IDs'};}
  return {unlock,setMuted,setAtmosphereEnabled,consume,divergence,success,dispose,stats};
}
