import { phaseReading } from './phase.mjs';
import { t } from './locale.mjs';

const TAU = 2 * Math.PI;
const NORTH = -Math.PI / 2;
const MONO = '"SFMono-Regular", Consolas, "Liberation Mono", "PingFang SC", monospace';
const mod = (n, period) => ((n % period) + period) % period;
const radial = (x, y, r, angle) => [x + r * Math.cos(angle), y + r * Math.sin(angle)];

function arc(ctx, x, y, radius, fill = false) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  if (fill) ctx.fill();
  else ctx.stroke();
}

function stroke(ctx, from, to) {
  ctx.beginPath();
  ctx.moveTo(...from);
  ctx.lineTo(...to);
  ctx.stroke();
}

function text(ctx, value, x, y, width, pigment, size, align = 'left') {
  if (width <= 0) return;
  ctx.font = `${size}px ${MONO}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pigment;
  ctx.fillText(value, x, y, width);
}

function layout(rect, comparison, count, compact) {
  const {x,y,width,height} = rect;
  const pad = width >= 220 ? 8 : 5;
  const title = height >= 49 ? compact ? 18 : 23 : 0;
  const side = width >= 265 && height < 280;
  const body = height - title;
  const target = compact ? 180 : 280;
  const regularRow = comparison ? 26 : 19;
  const dense = compact && !side && height >= 190 && body - count * regularRow - 6 - pad < 150;
  const rowSpace = dense ? 14 : regularRow;
  const railHeight = Math.min(count * rowSpace + 6, Math.max(0, body - 32));
  const diameter = Math.floor(Math.max(0, side
    ? Math.min(target, width - 110 - 2 * pad, body - pad)
    : Math.min(target, width - 2 * pad, body - railHeight - pad)));
  const dial = diameter >= 56 ? {
    x: x + (side ? pad + diameter / 2 : width / 2),
    y: y + title + (side ? body / 2 : pad + diameter / 2),
    diameter,
  } : null;
  const start = side && dial ? x + diameter + 2 * pad : x + pad;
  const top = dial && !side ? y + title + diameter + pad : y + title;
  return {dial, title, pad, side, dense, rail:{x:start,y:top,width:x+width-pad-start,height:y+height-top}};
}

function scales(ctx, dial, channels, pigment) {
  const {x,y,diameter} = dial;
  const period = channels[0]?.period;
  const divisions = period ? Math.min(period, 24) : 12;
  const outer = diameter * .405;
  const radii = [outer, outer * .76, outer * .52];
  ctx.lineWidth = .8;
  ctx.strokeStyle = pigment.outline;
  ctx.globalAlpha = .58;
  arc(ctx,x,y,diameter/2-.5);
  ctx.globalAlpha = 1;
  const scaleTicks = [];
  for (const [index,radius] of radii.entries()) {
    ctx.strokeStyle = pigment.grid;
    arc(ctx,x,y,radius);
    for (let division=0;division<divisions;division++) {
      const tick = period ? Math.floor(division * period / divisions) : division;
      const angle = NORTH + tick / (period || divisions) * TAU;
      const major = division === 0 || divisions >= 8 && division % 4 === 0;
      ctx.strokeStyle = major ? pigment.outline : pigment.grid;
      const length = Math.min(diameter * (major ? .034 : .018), major ? 7 : 4);
      const from = radial(x,y,radius+1,angle);
      const to = radial(x,y,radius+length+1,angle);
      stroke(ctx,from,to);
      scaleTicks.push({ring:index,tick,major,from,to});
    }
  }
  const size = diameter >= 190 ? 10 : 8;
  text(ctx,'0',x,y-outer-(diameter*.473-outer)*.85,diameter*.09,pigment.muted,size,'center');
  const center = diameter >= 95 ? period ? `${period}T` : '—' : '·';
  text(ctx,center,x,y,diameter*.32,pigment.muted,diameter>=190 ? 13 : 9,'center');
  return {radii,scaleTicks};
}

function arrivals(channels, dial, radii, frontier) {
  const points = [];
  for (const [index,channel] of channels.entries()) {
    const {period,phaseOrigin,a,b} = channel;
    const separation = b ? Math.min(3.1,dial.diameter*.019) : 0;
    const trail = Math.max(24,Math.min(160,(period ?? 12)*9));
    for (const [side,branch] of [['a',a],['b',b]]) {
      if (!branch) continue;
      const radius = radii[index]+(side==='a'?-separation:separation);
      for (let i=branch.events.length-1;i>=0 && branch.events.length-i<=48;i--) {
        const event=branch.events[i], latest=i===branch.events.length-1;
        const age=Math.max(0,frontier-event.tick);
        if (!latest && age>trail) break;
        const tick=period ? mod(event.tick-phaseOrigin,period) : 0;
        const angle=NORTH+(period ? tick/period*TAU : 0);
        const [x,y]=radial(dial.x,dial.y,radius,angle);
        const intensity=latest ? .52+.48*Math.exp(-age/(trail*.36)) : .20+.52*Math.exp(-age/(trail*.5));
        points.push({channel:index,side,tick:event.tick,phaseTick:tick,value:event.value,x,y,angle,latest,intensity});
      }
    }
  }
  return points;
}

function drawChords(ctx, points, frontier, period, pigment) {
  const chords = [];
  const near = Math.max(1,Math.min(2,Math.floor((period??8)/5)));
  const fresh = Math.max(24,Math.min(160,(period??12)*9));
  for (const [side,color] of [['a',pigment.red],['b',pigment.blue]]) {
    const recent = points.filter(p=>p.side===side && frontier-p.tick<=fresh);
    for (let channel=0;channel<2;channel++) {
      const starts = recent.filter(p=>p.channel===channel);
      for (let target=channel+1;target<3;target++) {
        const ends = recent.filter(p=>p.channel===target);
        const pairs = new Map();
        for (const from of starts) {
          for (const to of ends) {
            const gap = Math.abs(from.tick-to.tick);
            const tick = Math.min(from.tick,to.tick);
            if(gap>near)continue;
            const key=from.phaseTick+','+to.phaseTick;
            if(!pairs.has(key)||tick>pairs.get(key).tick)pairs.set(key,{side,from,to,gap,tick});
          }
        }
        for(const pair of pairs.values()){
          chords.push(pair);
          ctx.strokeStyle=color;
          ctx.lineWidth=pair.gap===0?1.2:.95;
          ctx.globalAlpha=.16+.53*Math.exp(-Math.max(0,frontier-pair.tick)/(fresh*.54));
          stroke(ctx,[pair.from.x,pair.from.y],[pair.to.x,pair.to.y]);
        }
      }
    }
  }
  ctx.globalAlpha = 1;
  return chords;
}

function drawSectors(ctx, dial, radii, channels, points, pigment) {
  const sectors = [];
  const {x,y,diameter}=dial;
  for (const [index,{period,phaseDelta}] of channels.entries()) {
    if (!period || phaseDelta==null) continue;
    const a=points.find(p=>p.channel===index && p.side==='a' && p.latest);
    const b=points.find(p=>p.channel===index && p.side==='b' && p.latest);
    if (!a || !b) continue;
    let phaseTicks=mod(phaseDelta,period);
    if (phaseTicks>period/2 || phaseTicks===period/2 && phaseDelta<0) phaseTicks-=period;
    const start=b.angle,end=start+phaseTicks/period*TAU;
    const band=Math.max(1.5,diameter*.015);
    const radius=radii[index]-diameter*.04;
    ctx.fillStyle=ctx.strokeStyle=phaseTicks<0 ? pigment.blue : pigment.red;
    ctx.globalAlpha=.27;
    ctx.lineWidth=1;
    if (phaseTicks) {
      ctx.beginPath();
      ctx.arc(x,y,radius+band,start,end,phaseTicks<0);
      ctx.arc(x,y,radius-band,end,start,phaseTicks>0);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha=.65;
      ctx.beginPath();
      ctx.arc(x,y,radius+band,start,end,phaseTicks<0);
      ctx.stroke();
    } else {
      ctx.strokeStyle=pigment.outline;
      ctx.globalAlpha=.8;
      stroke(ctx,radial(x,y,radius-band,start),radial(x,y,radii[index]+band,start));
    }
    sectors.push({channel:index,delta:phaseDelta,phaseTicks,start,end,radius});
  }
  ctx.globalAlpha=1;
  return sectors;
}

function drawArrivals(ctx, dial, points, pigment) {
  const size=Math.max(1.4,Math.min(3.6,dial.diameter*.015));
  for (const point of [...points].reverse()) {
    const {side,x,y,latest,intensity}=point;
    ctx.strokeStyle=ctx.fillStyle=side==='a' ? pigment.red : pigment.blue;
    if (latest) {
      ctx.globalAlpha=.23*intensity;
      arc(ctx,x,y,size*2.15,true);
    }
    ctx.globalAlpha=intensity;
    const radius=latest ? size : size*.64;
    if (side==='a') arc(ctx,x,y,radius,true);
    else {
      ctx.lineWidth=latest ? 1.4 : .9;
      ctx.beginPath();
      ctx.moveTo(x,y-radius);
      ctx.lineTo(x+radius,y);
      ctx.lineTo(x,y+radius);
      ctx.lineTo(x-radius,y);
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
}

function drawReadings(ctx, area, channels, pigment, side, compact, dense) {
  const rowHeight=Math.min(dense ? 14 : compact ? 25 : 33,area.height/channels.length);
  const maxSize=side ? 10 : 11;
  const size=Math.max(7,Math.min(maxSize,Math.floor(rowHeight*.41)));
  const read=[];
  const format=(label,branch)=>{
    const range=branch.intervalRange;
    const varying=range && range[0]!==range[1];
    const interval=branch.interval==null ? '—' : `${branch.interval}T`;
    const detail=varying ? ` [${range[0]}–${range[1]}]` : branch.latest ? ` @T${branch.latest.tick}` : '';
    return `${label} ${interval}${detail}${branch.truncated ? ' *' : ''}`;
  };
  for (const [index,{binding,a,b,phaseDelta}] of channels.entries()) {
    const {x,width}=area, y=area.y+index*rowHeight;
    const name=binding.port ?? `P ${binding.x},${binding.y}`;
    const aText=format('A',a), bText=b ? format('B',b) : '';
    const delta=b && phaseDelta!=null ? `Δ ${phaseDelta>0 ? '+' : ''}${phaseDelta}T` : '';
    read.push({channel:index,name,a:aText,b:bText,delta,x,y,width,height:rowHeight});
    if(width>=150 && rowHeight>=16 && !b){
      const baseline=y+rowHeight*.5;
      text(ctx,name,x,baseline,width*.37,pigment.ink,11);
      text(ctx,aText,x+width,baseline,width*.61,pigment.red,11,'right');
      continue;
    }
    const short=(branch,unit='')=>{
      const value=branch.interval==null ? branch.latest ? `@${branch.latest.tick}` : '—'
        : `${branch.interval}${unit}${branch.intervalRange?.[0]!==branch.intervalRange?.[1] ? '~' : ''}`;
      return `${value}${branch.truncated ? '*' : ''}`;
    };
    if (dense) {
      const baseline=y+rowHeight/2;
      const nameWidth=width*(b ? .35 : .54);
      const valueWidth=width*(b ? .205 : .46);
      text(ctx,name,x,baseline,nameWidth-3,pigment.ink,9);
      text(ctx,`A ${short(a,'T')}`,x+nameWidth,baseline,valueWidth-2,pigment.red,9);
      if (b) text(ctx,`B ${short(b,'T')}`,x+nameWidth+valueWidth,baseline,valueWidth-2,pigment.blue,9);
      if (delta) text(ctx,delta,x+width,baseline,width-nameWidth-valueWidth*2,pigment.muted,9,'right');
      continue;
    }
    if (rowHeight<17) {
      text(ctx,`${name} · A ${short(a)}${b ? ` / B ${short(b)}` : ''}`,x,y+rowHeight*.5,width,pigment.ink,Math.min(9,rowHeight-1));
      continue;
    }
    const top=y+Math.max(4,rowHeight*.24), bottom=y+rowHeight*.74;
    const deltaWidth=delta ? Math.min(width*.42,delta.length*size*.7+3) : 0;
    text(ctx,name,x,top,width-deltaWidth,pigment.ink,size);
    if (delta) text(ctx,delta,x+width,top,deltaWidth-3,pigment.muted,size,'right');
    if (b) {
      const half=(width-6)/2;
      text(ctx,aText,x,bottom,half,pigment.red,size);
      text(ctx,bText,x+half+6,bottom,half,pigment.blue,size);
    } else text(ctx,aText,x,bottom,width,pigment.red,size);
  }
  return read;
}

/** A projection of the current verified frontier in CSS pixels. */
export function drawPolar(ctx,m,p) {
  const rect=m.phaseRect;
  if (!m.instrument?.enabled || !rect || rect.width<12 || rect.height<12) return null;
  const channels=(m.phase??phaseReading(m.engine,m.referenceEngine,m.instrument.bindings??[],m.showComparison)).slice(0,3);
  const comparison=channels.some(({b})=>Boolean(b));
  const compact=rect.width<220;
  const {dial,title,pad,rail,side,dense}=layout(rect,comparison,channels.length,compact);
  const {x,y,width,height}=rect;
  const report={dial,points:[],chords:[],sectors:[],readings:[]};
  ctx.save();
  ctx.globalAlpha=1;
  ctx.setLineDash([]);
  ctx.fillStyle=p.plate;
  ctx.fillRect(x,y,width,height);
  ctx.lineWidth=.8;
  ctx.strokeStyle=p.outline;
  ctx.strokeRect(x+.5,y+.5,width-1,height-1);
  if (title) {
    const period=channels[0]?.period;
    const name=t('相位','Phase',m.english);
    text(ctx,period ? `${name} · ${period}T` : name,x+pad,y+11,width-pad*2,p.ink,11);
    ctx.strokeStyle=p.grid;
    stroke(ctx,[x+pad,y+title],[x+width-pad,y+title]);
  }
  if (dial) {
    const observedThrough=engine=>engine ? engine.tick-Number(!engine.halted) : -1;
    const frontier=Math.max(0,observedThrough(m.engine),comparison ? observedThrough(m.referenceEngine) : 0);
    const {radii,scaleTicks}=scales(ctx,dial,channels,p);
    const events=arrivals(channels,dial,radii,frontier), positions=new Map();
    for(const event of events){
      const key=event.channel+event.side+'/'+event.phaseTick;
      if(!positions.has(key))positions.set(key,event);
    }
    const points=[...positions.values()];
    dial.scaleTicks=scaleTicks;
    report.points=points;
    report.chords=drawChords(ctx,events,frontier,channels[0]?.period,p);
    report.sectors=drawSectors(ctx,dial,radii,channels,points,p);
    drawArrivals(ctx,dial,points,p);
  }
  if (channels.length) report.readings=drawReadings(ctx,rail,channels,p,side,compact,dense);
  else text(ctx,t('绑定出口或探针','Bind a sink or probe',m.english),rail.x,rail.y+rail.height*.5,rail.width,p.muted,10);
  ctx.restore();
  return report;
}
