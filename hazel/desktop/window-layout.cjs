'use strict';

// A screen rectangle has two independently rounded edges on Windows.
// Pick the nearest DIP span whose outward rounding has the same physical
// length at every integral origin. For a reduced n/d scale the safe
// fractional part is (d-1)/d.
// Bound the adjustment for uncommon custom scaling factors.
function stableSpan(ideal,scale){
  const size=Math.max(1,Math.round(ideal));
  if(Number.isInteger(scale))return size;
  let best=size,largest=0;
  for(let offset=0;offset<=5;offset++){
    for(const candidate of [size-offset,size+offset]){
      if(candidate<1)continue;
      const part=(candidate*scale)%1;
      if(part<.9999&&part>largest+.0001){
        largest=part;best=candidate;
      }
    }
  }
  return best;
}

// Avoid a coincident far edge on fractional scale factors. Depending on
// the screen origin, conversion back to DIP can round that edge up again.
function axis(origin,span,lo,hi,start,scale){
  const value=Math.max(lo,Math.min(Math.round(origin),hi));
  if(Number.isInteger(scale*2)||scale===1.25||scale===2.25)return value;
  const fraction=(span*scale)%1;
  for(let i=0;i<=4;i++){
    for(const at of [value-i,value+i]){
      if(at<lo||at>hi)continue;
      const offset=(at-start)*scale;
      const phase=offset-Math.floor(offset);
      if(phase+fraction>1.0002&&phase<.9998)return at;
    }
  }
  return value;
}

function place(display,zoom,left,top){
  const zone=display.workArea;
  const fit=Math.min(zoom,(zone.width-12)/316,(zone.height-12)/442);
  const scale=process.platform==='win32'?display.scaleFactor:1;
  const width=stableSpan(316*fit,scale),height=stableSpan(442*fit,scale);
  const right=zone.x+zone.width-width-1,bottom=zone.y+zone.height-height-1;
  const x=axis(left??right-23,width,zone.x,right,display.bounds.x,scale);
  const y=axis(top??bottom-13,height,zone.y,bottom,display.bounds.y,scale);
  return {x,y,width,height};
}

// Always derive both dimensions from zoom. Feeding getBounds() back into
// setPosition() can add another DIP at every fractional-DPI drag sample.
function moveDrag(win,anchor,p,display,zoom){
  const at=place(display,zoom,anchor.left+p.x-anchor.x,anchor.top+p.y-anchor.y);
  const prev=anchor.last;
  if(prev&&prev.x===at.x&&prev.y===at.y&&prev.width===at.width&&prev.height===at.height&&
      anchor.display===display.id)return;
  win.setBounds(at,false);
  anchor.last=at;anchor.display=display.id;
}

module.exports={place,moveDrag};
