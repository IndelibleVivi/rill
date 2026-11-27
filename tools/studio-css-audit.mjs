/** Small auditable parser for the fixed-position Studio layout contract.
 * This intentionally does not pretend to implement a browser's intrinsic layout.
 */
function declarations(text){
  const out={};for(const item of text.split(';')){const i=item.indexOf(':');if(i>0)out[item.slice(0,i).trim()]=item.slice(i+1).trim();}return out;
}
export function parseCSS(source){
  const rules=[];
  source=source.replace(/\/\*[\s\S]*?\*\//g,'').replace(/@charset\s+[^;]+;/g,'');
  function walk(text,media=[]){
    let start=0;
    while(start<text.length){const open=text.indexOf('{',start);if(open<0)break;const selector=text.slice(start,open).trim();let i=open+1,depth=1,quote=null;
      for(;i<text.length&&depth;i++){const c=text[i];if(quote){if(c===quote&&text[i-1]!=='\\')quote=null;continue;}if(c==='"'||c==="'"){quote=c;continue;}if(c==='{')depth++;if(c==='}')depth--;}
      if(depth)throw Error('Unbalanced CSS block');const body=text.slice(open+1,i-1);
      if(selector.startsWith('@media'))walk(body,[...media,selector.slice(6).trim()]);
      else if(!selector.startsWith('@'))rules.push({selectors:selector.split(',').map(s=>s.trim()),declarations:declarations(body),media});
      start=i;
    }
  }
  walk(source);return rules;
}
function accepts(media,width,height){
  for(const query of media){
    if(query.includes('prefers-reduced-motion'))return false;
    for(const [,bound,axis,value]of query.matchAll(/\((min|max)-(width|height)\s*:\s*(\d+)px\)/g)){
      const actual=axis==='width'?width:height;
      if(bound==='min'&&actual<+value||bound==='max'&&actual>+value)return false;
    }
  }
  return true;
}
export function styleFor(rules,selector,width,height){
  const out={};for(const rule of rules)if(rule.selectors.includes(selector)&&accepts(rule.media,width,height))Object.assign(out,rule.declarations);return out;
}
export function cssPixels(value,variables,base){
  if(value==null)return null;
  const resolved=value.replace(/var\((--[\w-]+)\)/g,(_,name)=>variables[name]??'NaN').replace(/\s*!important$/,'').trim();
  if(/^-?[\d.]+px$/.test(resolved))return parseFloat(resolved);
  if(/^-?[\d.]+%$/.test(resolved))return parseFloat(resolved)/100*base;
  if(resolved==='0')return 0;
  throw Error(`Unresolved fixed-position CSS length: ${value} → ${resolved}`);
}
export function fixedRect(style,width,height,variables,intrinsic={}){
  const x=n=>cssPixels(style[n],variables,width),y=n=>cssPixels(style[n],variables,height);
  const left=x('left'),right=x('right'),top=y('top'),bottom=y('bottom');
  const w=x('width')??(left!=null&&right!=null?width-left-right:intrinsic.width),h=y('height')??(top!=null&&bottom!=null?height-top-bottom:intrinsic.height);
  if(!Number.isFinite(w)||!Number.isFinite(h))throw Error('Intrinsic extent requires an explicit conservative bound');
  let px=left??width-right-w,py=top??height-bottom-h;
  if(style.transform==='translateX(-50%)')px-=w/2;
  return{x:px,y:py,width:w,height:h};
}

