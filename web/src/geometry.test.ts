import {test,expect} from 'vitest';import {initial,inspect,overlaps,rotate,type Panel} from './geometry';
const p:Panel={id:'a',x:1,y:1,width:1,height:1.7,watts:400,rotation:0};
test('rotation preserves centre',()=>{const q=rotate(p);expect(q.x+q.width/2).toBeCloseTo(1.5);expect(q.y+q.height/2).toBeCloseTo(1.85)});
test('edge touch and required spacing',()=>{const q={...p,x:2};expect(overlaps(p,q)).toBe(false);expect(overlaps(p,q,.02)).toBe(true)});
test('invalid boundary and withheld capacity',()=>{const s=inspect({...initial,panels:[{...p,x:0}]});expect(s.invalid.has('a')).toBe(true);expect(s.capacity).toBeNull()});
test('valid capacity',()=>expect(inspect({...initial,panels:[p]}).capacity).toBe(.4));
