/**
 * A small Canvas2D recorder for deterministic, dependency-free SVG inspection.
 * It runs the production renderer, not a parallel drawing implementation.
 * Text measurements are deliberately conservative estimates; this is a static
 * frame audit, never a substitute claim for a browser screenshot or FPS test.
 */
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const clean = value => Number.isFinite(value) ? +value.toFixed(4) : 0;
const matrix = (a,b) => [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];

export class CanvasRecorder {
  constructor(width, height) {
    this.canvas = {width, height};
    this.width = width; this.height = height; this.elements = []; this.path = []; this.stack = [];
    this.transform = [1,0,0,1,0,0]; this.pathTransform = this.transform.slice();
    this.fillStyle = '#000'; this.strokeStyle = '#000'; this.lineWidth = 1; this.lineCap = 'butt'; this.lineJoin = 'miter';
    this.globalAlpha = 1; this.font = '10px sans-serif'; this.textAlign = 'start'; this.textBaseline = 'alphabetic'; this.dash = [];
    this.operations = Object.create(null);
  }
  count(name) { this.operations[name] = (this.operations[name] || 0) + 1; }
  save() {
    const state = {};
    for (const key of ['transform','fillStyle','strokeStyle','lineWidth','lineCap','lineJoin','globalAlpha','font','textAlign','textBaseline','dash']) state[key] = Array.isArray(this[key]) ? this[key].slice() : this[key];
    this.stack.push(state);
  }
  restore() { const state = this.stack.pop(); if (!state) throw new Error('Unbalanced Canvas restore'); Object.assign(this,state); }
  translate(x,y) { this.transform = matrix(this.transform,[1,0,0,1,x,y]); }
  scale(x,y) { this.transform = matrix(this.transform,[x,0,0,y,0,0]); }
  rotate(r) { const c=Math.cos(r),s=Math.sin(r); this.transform = matrix(this.transform,[c,s,-s,c,0,0]); }
  setTransform(a,b,c,d,e,f) { this.transform = [a,b,c,d,e,f]; }
  resetTransform() { this.transform = [1,0,0,1,0,0]; }
  setLineDash(dash) { this.dash = [...dash]; }
  getLineDash() { return [...this.dash]; }
  beginPath() { this.path=[]; this.pathTransform=this.transform.slice(); }
  moveTo(x,y) { this.path.push(`M${clean(x)} ${clean(y)}`); }
  lineTo(x,y) { this.path.push(`L${clean(x)} ${clean(y)}`); }
  bezierCurveTo(a,b,c,d,e,f) { this.path.push(`C${[a,b,c,d,e,f].map(clean).join(' ')}`); }
  quadraticCurveTo(a,b,c,d) { this.path.push(`Q${[a,b,c,d].map(clean).join(' ')}`); }
  closePath() { this.path.push('Z'); }
  rect(x,y,w,h) { this.path.push(`M${clean(x)} ${clean(y)}h${clean(w)}v${clean(h)}h${clean(-w)}Z`); }
  roundRect(x,y,w,h,r) {
    const radius = Math.min(Array.isArray(r) ? r[0] : r,w/2,h/2);
    this.moveTo(x+radius,y); this.lineTo(x+w-radius,y); this.quadraticCurveTo(x+w,y,x+w,y+radius);
    this.lineTo(x+w,y+h-radius); this.quadraticCurveTo(x+w,y+h,x+w-radius,y+h);
    this.lineTo(x+radius,y+h); this.quadraticCurveTo(x,y+h,x,y+h-radius);
    this.lineTo(x,y+radius); this.quadraticCurveTo(x,y,x+radius,y); this.closePath();
  }
  arc(x,y,r,start,end,anticlockwise=false) {
    if (!Number.isFinite(r) || r<0) throw new Error('Invalid arc radius');
    let delta = end-start;
    if (!anticlockwise && delta<0) delta=((delta%(Math.PI*2))+Math.PI*2)%(Math.PI*2);
    if (anticlockwise && delta>0) delta=-(((-delta%(Math.PI*2))+Math.PI*2)%(Math.PI*2));
    const full=Math.abs(end-start)>=Math.PI*2-1e-8;
    if (full) delta=anticlockwise ? -Math.PI*2 : Math.PI*2;
    const point=a=>[clean(x+r*Math.cos(a)),clean(y+r*Math.sin(a))];
    const first=point(start);
    this.path.push(`${this.path.length?'L':'M'}${first.join(' ')}`);
    const parts=full?2:1;
    for(let i=1;i<=parts;i++) {
      const p=point(start+delta*i/parts),large=Math.abs(delta/parts)>Math.PI?1:0;
      this.path.push(`A${clean(r)} ${clean(r)} 0 ${large} ${anticlockwise?0:1} ${p.join(' ')}`);
    }
  }
  attr(transform=this.transform) { return `transform="matrix(${transform.map(clean).join(' ')})" opacity="${clean(this.globalAlpha)}"`; }
  paint(kind) {
    this.count(kind);
    if(!this.path.length) return;
    const style=kind==='fill'?`fill="${esc(this.fillStyle)}" stroke="none"`:`fill="none" stroke="${esc(this.strokeStyle)}" stroke-width="${clean(this.lineWidth)}" stroke-linecap="${esc(this.lineCap)}" stroke-linejoin="${esc(this.lineJoin)}"${this.dash.length?` stroke-dasharray="${this.dash.map(clean).join(' ')}"`:''}`;
    this.elements.push(`<path d="${this.path.join(' ')}" ${this.attr(this.pathTransform)} ${style}/>`);
  }
  fill() { this.paint('fill'); }
  stroke() { this.paint('stroke'); }
  fillRect(x,y,w,h) { this.count('fillRect'); this.elements.push(`<rect x="${clean(x)}" y="${clean(y)}" width="${clean(w)}" height="${clean(h)}" ${this.attr()} fill="${esc(this.fillStyle)}"/>`); }
  strokeRect(x,y,w,h) { this.count('strokeRect'); this.elements.push(`<rect x="${clean(x)}" y="${clean(y)}" width="${clean(w)}" height="${clean(h)}" ${this.attr()} fill="none" stroke="${esc(this.strokeStyle)}" stroke-width="${clean(this.lineWidth)}"${this.dash.length?` stroke-dasharray="${this.dash.map(clean).join(' ')}"`:''}/>`); }
  clearRect(x,y,w,h) { this.count('clearRect'); if (x===0&&y===0&&w>=this.width&&h>=this.height) this.elements=[]; }
  measureText(text) {
    const size=+(this.font.match(/([\d.]+)px/)?.[1]||10),width=[...String(text)].reduce((n,c)=>n+size*(c.codePointAt(0)>255?1:.62),0);
    return {width,actualBoundingBoxAscent:size*.8,actualBoundingBoxDescent:size*.2};
  }
  fillText(text,x,y) {
    this.count('fillText');
    const anchor={center:'middle',right:'end',end:'end'}[this.textAlign]||'start';
    const baseline={middle:'central',top:'hanging',bottom:'text-after-edge'}[this.textBaseline]||'alphabetic';
    this.elements.push(`<text x="${clean(x)}" y="${clean(y)}" ${this.attr()} fill="${esc(this.fillStyle)}" style="font:${esc(this.font)}" text-anchor="${anchor}" dominant-baseline="${baseline}">${esc(text)}</text>`);
  }
  toSVG(title='RILL — production Canvas renderer, static frame') {
    if (this.stack.length) throw new Error(`Unbalanced Canvas saves: ${this.stack.length}`);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.width}" height="${this.height}" viewBox="0 0 ${this.width} ${this.height}"><title>${esc(title)}</title><desc>Production renderer executed against deterministic engine state. This is a static SVG, not a browser screenshot.</desc>${this.elements.join('')}</svg>\n`;
  }
}
