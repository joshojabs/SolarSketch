// Node 22.18+ dependency-free test runner, using the actual TypeScript geometry.
// Run from repo root: node --test tests/roof-boundaries.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initial,inspect,rotate,overlaps} from '../web/src/geometry.ts';
import {roofPolygon,strictlyInside} from '../web/src/polygon.ts';
const cases=JSON.parse(readFileSync(new URL('./roof-boundary-cases.json',import.meta.url),'utf8'));
for(const c of cases){
  test(`Case ${c.id}: ${c.description}`,()=>{
    const p=c.beforeRotation?rotate(c.beforeRotation):c.panel;
    if(c.beforeRotation){
      assert.equal(inspect({...initial,roof:c.roof,panels:[c.beforeRotation]}).invalid.size,0);
      for(const k of ['x','y','width','height'])assert.ok(Math.abs(p[k]-c.panel[k])<1e-8);
      assert.equal(p.rotation,90);
    }
    const s=inspect({...initial,roof:c.roof,panels:[p]});
    assert.equal(s.invalid.size===0,c.accepted);
    assert.equal(s.capacity,c.accepted?.4:null);
    assert.equal(s.coverage!==null,c.accepted);
  });
}
test('Notch contact and crossing fixtures have ALL corners inside',()=>{
  for(const i of [4,6]){
    const c=cases[i],{x,y,width:w,height:h}=c.panel;
    for(const p of [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}])
      assert.equal(strictlyInside(p,roofPolygon(c.roof)),true);
  }
});
test('Invalid polygons fail closed, including empty layouts',()=>{
  for(const vertices of [
    [[0,0],[6,4],[0,4],[6,0]],
    [[0,0],[6,0],[6,0],[0,4]],
    [[0,0],[4,0],[2,0],[0,4]],
    [[0,0],[2,0],[4,0]],
    [[0,0],[7,0],[0,4]],
  ]){
    const roof={width:6,height:4,setback:0,vertices:vertices.map(([x,y])=>({x,y}))};
    assert.throws(()=>roofPolygon(roof));
    const s=inspect({...initial,roof,panels:[]});
    assert.ok(s.roofError);assert.equal(s.capacity,null);
  }
});
test('Existing rotation and zero-gap panel contact',()=>{
  const p=cases[0].panel,q={...p,id:'two',x:p.x+p.width};
  assert.equal(overlaps(p,q),false);
  assert.equal(overlaps(p,q,.02),true);
  const r=rotate(p);
  assert.ok(Math.abs(p.x+p.width/2-r.x-r.width/2)<1e-8);
  assert.ok(Math.abs(p.y+p.height/2-r.y-r.height/2)<1e-8);
});
test('Polygon area and unavailable exact inset area',()=>{
  const roof=cases[5].roof,s=inspect({...initial,roof,panels:[]});
  assert.equal(s.area,28);assert.equal(s.usable,28);
  assert.equal(inspect({...initial,roof:{...roof,setback:.2},panels:[]}).usable,null);
});
test('Existing rectangular metrics',()=>{
  assert.equal(inspect(initial).area,24);
  assert.ok(Math.abs(inspect(initial).usable-20.16)<1e-8);
});
