import {EPS,roofPolygon,polygonArea,panelContained,validateObstructions,panelObstructionConflict,type Obstruction,type Point} from './polygon.ts';
export type Roof={width:number;height:number;setback:number;vertices?:Point[]};
export type Spec={width:number;height:number;watts:number};
export type Panel=Spec&{id:string;x:number;y:number;rotation:0|90};
export type Design={roof:Roof;spec:Spec;gap:number;panels:Panel[];obstructions?:Obstruction[]};
export const initial:Design={roof:{width:6,height:4,setback:.2},spec:{width:1,height:1.7,watts:400},gap:.02,panels:[]};

// Preserve existing spacing semantics: panel-to-panel touching is allowed
// at zero gap; physical roof-edge touching is a separate, stricter rule.
export function overlaps(a:Panel,b:Panel,gap=0){
  return a.x<b.x+b.width+gap-EPS&&b.x<a.x+a.width+gap-EPS&&
    a.y<b.y+b.height+gap-EPS&&b.y<a.y+a.height+gap-EPS;
}
export function rotate(p:Panel):Panel{
  return {...p,x:p.x+(p.width-p.height)/2,y:p.y+(p.height-p.width)/2,
    width:p.height,height:p.width,rotation:p.rotation===0?90:0};
}
export function inspect(d:Design){
  const {roof:r,panels:ps,gap}=d;
  const invalid=new Set<string>();
  let poly:Point[], obstacles:Obstruction[];
  try{poly=roofPolygon(r);obstacles=validateObstructions(d.obstructions,r,poly);}
  catch(error){
    // A malformed roof should never appear as a valid empty layout.
    ps.forEach(p=>invalid.add(p.id));
    return {invalid,area:0,usable:null,capacity:null,coverage:null,
      roofError:error instanceof Error?error.message:'Invalid roof'};
  }
  for(let i=0;i<ps.length;i++){
    const p=ps[i];
    if(!panelContained(p,poly,r.setback)||panelObstructionConflict(p,obstacles))invalid.add(p.id);
    for(let j=i+1;j<ps.length;j++){
      if(overlaps(p,ps[j],gap)){invalid.add(p.id);invalid.add(ps[j].id);}
    }
  }
  const area=polygonArea(poly);
  // The exact area of a concave polygon offset is not implemented.
  const usable=r.vertices===undefined?
    Math.max(0,r.width-2*r.setback)*Math.max(0,r.height-2*r.setback):
    r.setback===0?area:null;
  return {invalid,area,usable:obstacles.length?null:usable,capacity:invalid.size?null:ps.reduce((n,p)=>n+p.watts,0)/1000,
    coverage:invalid.size?null:100*ps.reduce((n,p)=>n+p.width*p.height,0)/area,roofError:null};
}
