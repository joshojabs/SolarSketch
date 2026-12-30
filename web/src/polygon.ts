// Metre-based polygon routines, mirrored by engine/polygon.py.
export type Point = {x:number;y:number};
export const EPS = 1e-8;
export const MAX_VERTICES = 64;
type RoofBounds = {width:number;height:number;vertices?:Point[]};
type PanelBounds = {x:number;y:number;width:number;height:number};

function distance(a:Point,b:Point):number {
  return Math.hypot(a.x-b.x,a.y-b.y);
}
function edges(poly:Point[]):[Point,Point][] {
  return poly.map((a,i)=>[a,poly[(i+1)%poly.length]]);
}
function pointSegmentDistance(p:Point,a:Point,b:Point):number {
  const dx=b.x-a.x,dy=b.y-a.y,length2=dx*dx+dy*dy;
  if(length2<=EPS*EPS)return distance(p,a);
  // Clamp the projection so distances are to the finite segment, not its line.
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/length2));
  return distance(p,{x:a.x+t*dx,y:a.y+t*dy});
}
function side(a:Point,b:Point,c:Point):number {
  const length=distance(a,b);
  return length<=EPS?0:((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/length;
}
export function segmentsIntersect(a:Point,b:Point,c:Point,d:Point):boolean {
  // First catch contact or collinear overlap, then proper edge crossings.
  if(Math.min(pointSegmentDistance(a,c,d),pointSegmentDistance(b,c,d),
    pointSegmentDistance(c,a,b),pointSegmentDistance(d,a,b))<=EPS)return true;
  return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
}
function segmentDistance(a:Point,b:Point,c:Point,d:Point):number {
  if(segmentsIntersect(a,b,c,d))return 0;
  return Math.min(pointSegmentDistance(a,c,d),pointSegmentDistance(b,c,d),
    pointSegmentDistance(c,a,b),pointSegmentDistance(d,a,b));
}
export function polygonArea(poly:Point[]):number {
  // Shoelace formula works in either clockwise or anticlockwise order.
  return Math.abs(edges(poly).reduce((sum,[a,b])=>sum+a.x*b.y-a.y*b.x,0))/2;
}
export function roofPolygon(roof:RoofBounds):Point[] {
  const {width:w,height:h,vertices:raw}=roof;
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error('Invalid roof dimensions');
  if(raw===undefined)return [{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
  if(!Array.isArray(raw)||raw.length<3||raw.length>MAX_VERTICES)throw Error('Roof needs 3–64 vertices');
  for(const p of raw){
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('Roof vertices must have finite x and y coordinates');
    if(p.x<0||p.x>w||p.y<0||p.y>h)throw Error('Roof vertices must lie within the drawing dimensions');
  }
  const n=raw.length;
  for(let i=0;i<n;i++){
    const a=raw[i],b=raw[(i+1)%n],c=raw[(i+2)%n];
    if(distance(a,b)<=EPS)throw Error('Roof contains a duplicate vertex or zero-length edge');
    // Adjacent edges can share a vertex, but may not double back.
    if(pointSegmentDistance(c,a,b)<=EPS||pointSegmentDistance(a,b,c)<=EPS)
      throw Error('Roof contains overlapping adjacent edges');
    for(let j=i+1;j<n;j++){
      if(j===i+1||(i===0&&j===n-1))continue;
      if(segmentsIntersect(a,b,raw[j],raw[(j+1)%n]))
        throw Error('Roof boundaries must not intersect themselves');
    }
  }
  if(polygonArea(raw)<=EPS)throw Error('Roof must enclose a non-zero area');
  return raw;
}
export function strictlyInside(p:Point,poly:Point[]):boolean {
  let inside=false;
  for(const [a,b] of edges(poly)){
    // Ray casting alone is ambiguous on a boundary. Explicitly reject contact.
    if(pointSegmentDistance(p,a,b)<=EPS)return false;
    if((a.y>p.y)!==(b.y>p.y)){
      const crossingX=a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y);
      if(p.x<crossingX)inside=!inside;
    }
  }
  return inside;
}
export function panelContained(panel:PanelBounds,poly:Point[],setback=0):boolean {
  const {x,y,width:w,height:h}=panel;
  if(![x,y,w,h,setback].every(Number.isFinite)||w<=0||h<=0||setback<0)return false;
  // The existing rotate() swaps dimensions at 90°; the rectangle here is
  // therefore the actual rotated footprint, not its original shape.
  const corners=[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
  if(!corners.every(c=>strictlyInside(c,poly)))return false;
  // All corners can be inside a concave polygon while an edge crosses a notch.
  // Check each panel/roof edge pair for actual contact AND required clearance.
  for(const [a,b] of edges(corners)){
    for(const [c,d] of edges(poly)){
      const separation=segmentDistance(a,b,c,d);
      if(separation<=EPS||separation<setback-EPS)return false;
    }
  }
  return true;
}

// Keep-out regions use the same finite-segment distances as roof containment.
export type Obstruction={id:string;label:string;vertices:Point[];clearance:number};
export function polygonContained(inner:Point[],outer:Point[],setback=0):boolean {
  return inner.every(p=>strictlyInside(p,outer)) &&
    edges(inner).every(([a,b])=>edges(outer).every(([c,d])=>{
      const sep=segmentDistance(a,b,c,d);
      return sep>EPS&&sep>=setback-EPS;
    }));
}
export function polygonConflict(a:Point[],b:Point[],clearance=0):boolean {
  const bounds=(p:Point[])=>[Math.min(...p.map(q=>q.x)),Math.min(...p.map(q=>q.y)),Math.max(...p.map(q=>q.x)),Math.max(...p.map(q=>q.y))];
  const [ax,ay,ar,ab]=bounds(a),[bx,by,br,bb]=bounds(b);
  if(ar+clearance+EPS<bx||br+clearance+EPS<ax||ab+clearance+EPS<by||bb+clearance+EPS<ay)return false;
  // Edge crossings alone miss complete enclosure, so check both directions.
  if(strictlyInside(a[0],b)||strictlyInside(b[0],a))return true;
  return edges(a).some(([p,q])=>edges(b).some(([r,s])=>{
    const delta=segmentDistance(p,q,r,s);
    return delta<=EPS||delta<clearance-EPS;
  }));
}
export function validateObstructions(raw:unknown,roof:RoofBounds,outline:Point[]):Obstruction[]{
  if(raw===undefined)return [];
  if(!Array.isArray(raw)||raw.length>32)throw Error('Maximum 32 obstruction areas');
  const ids=new Set<string>();
  for(const ob of raw){
    if(!ob||typeof ob.id!=='string'||!ob.id||ids.has(ob.id))throw Error('Unique obstruction IDs required');
    if(typeof ob.label!=='string'||!ob.label.trim()||ob.label.length>60)throw Error('Obstruction label must contain 1–60 characters');
    if(!Number.isFinite(ob.clearance)||ob.clearance<0||ob.clearance>10)throw Error('Obstruction clearance must be 0–10 metres');
    if(!Array.isArray(ob.vertices))throw Error('Obstruction vertices required');
    const poly=roofPolygon({...roof,vertices:ob.vertices});
    // Allow roof-edge and partially outside keep-out areas if they affect the roof.
    if(!polygonConflict(poly,outline,ob.clearance))throw Error('Obstruction must intersect the roof or its clearance range');
    ids.add(ob.id);
  }
  return raw;
}
export function panelObstructionConflict(p:PanelBounds,obstructions:Obstruction[]):boolean{
  const {x,y,width:w,height:h}=p;
  const footprint=[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
  return obstructions.some(ob=>polygonConflict(footprint,ob.vertices,ob.clearance));
}
