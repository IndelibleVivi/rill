/** sRGB contrast math for actual foreground/background colours.
 * Alpha is composited before luminance is measured; transparent shadows do not
 * become imaginary opaque text colours in the audit.
 */
export function parseColour(value) {
  value=String(value).trim();
  if(value==='transparent')return[0,0,0,0];
  if(/^#[a-f\d]{3,8}$/i.test(value)){
    let h=value.slice(1);if(h.length===3||h.length===4)h=[...h].map(c=>c+c).join('');
    if(h.length!==6&&h.length!==8)throw new Error(`Unsupported hex colour: ${value}`);
    return[h.slice(0,2),h.slice(2,4),h.slice(4,6)].map(x=>parseInt(x,16)/255).concat(h.length===8?parseInt(h.slice(6,8),16)/255:1);
  }
  const m=value.match(/^rgba?\(([^)]+)\)$/i);
  if(m){const channels=m[1].replaceAll(',',' ').replace('/',' ').trim().split(/\s+/);if(channels.length<3||channels.length>4)throw new Error(`Unsupported RGB colour: ${value}`);return channels.map((v,i)=>i===3?(v.endsWith('%')?parseFloat(v)/100:+v):(v.endsWith('%')?parseFloat(v)/100:+v/255)).concat(channels.length===3?[1]:[]);}
  throw new Error(`Unsupported colour: ${value}`);
}
export function composite(foreground,background){
  const a=Array.isArray(foreground)?foreground:parseColour(foreground),b=Array.isArray(background)?background:parseColour(background),alpha=a[3]+b[3]*(1-a[3]);
  if(alpha===0)return[0,0,0,0];
  return[0,1,2].map(i=>(a[i]*a[3]+b[i]*b[3]*(1-a[3]))/alpha).concat(alpha);
}
export function luminance(colour){
  const c=Array.isArray(colour)?colour:parseColour(colour);
  const linear=c.slice(0,3).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];
}
export function contrast(foreground,background){
  const b=typeof background==='string'?parseColour(background):background,fg=composite(foreground,b),a=luminance(fg),z=luminance(b);
  return(Math.max(a,z)+.05)/(Math.min(a,z)+.05);
}
