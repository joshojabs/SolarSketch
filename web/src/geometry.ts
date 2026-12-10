export type Roof={width:number;height:number;setback:number};
export type Spec={width:number;height:number;watts:number};
export type Panel=Spec&{id:string;x:number;y:number;rotation:0|90};
export type Design={roof:Roof;spec:Spec;gap:number;panels:Panel[]};
export const initial:Design={roof:{width:6,height:4,setback:.2},spec:{width:1,height:1.7,watts:400},gap:.02,panels:[]};
const e=1e-8;
export function overlaps(a:Panel,b:Panel,gap=0){return a.x<b.x+b.width+gap-e&&b.x<a.x+a.width+gap-e&&a.y<b.y+b.height+gap-e&&b.y<a.y+a.height+gap-e;}
export function rotate(p:Panel):Panel{return {...p,x:p.x+(p.width-p.height)/2,y:p.y+(p.height-p.width)/2,width:p.height,height:p.width,rotation:p.rotation===0?90:0};}
export function inspect(d:Design){const {roof:r,panels:ps,gap}=d;const invalid=new Set<string>();ps.forEach((p,i)=>{if(p.x<r.setback-e||p.y<r.setback-e||p.x+p.width>r.width-r.setback+e||p.y+p.height>r.height-r.setback+e)invalid.add(p.id);for(const q of ps.slice(i+1))if(overlaps(p,q,gap)){invalid.add(p.id);invalid.add(q.id);}});const area=r.width*r.height;return {invalid,area,usable:Math.max(0,r.width-2*r.setback)*Math.max(0,r.height-2*r.setback),capacity:invalid.size?null:ps.reduce((n,p)=>n+p.watts,0)/1000,coverage:invalid.size?null:100*ps.reduce((n,p)=>n+p.width*p.height,0)/area};}
