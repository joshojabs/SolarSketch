let roofW = 6, roofH = 4, setback = 0.2;
let panels = [];
const PANEL_W = 1, PANEL_H = 1.7, PANEL_WATTS = 400;
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const SCALE = 60;

function usable(){
  const uw = Math.max(0, roofW - 2*setback);
  const uh = Math.max(0, roofH - 2*setback);
  return {uw, uh, ox: setback, oy: setback};
}

function inBounds(p){
  const u = usable();
  return p.x >= u.ox && p.y >= u.oy && p.x + p.w <= u.ox + u.uw && p.y + p.h <= u.oy + u.uh;
}

function draw(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#ddd';
  ctx.fillRect(0,0,roofW*SCALE,roofH*SCALE);
  const u = usable();
  ctx.strokeStyle='#00a';
  ctx.lineWidth=2;
  ctx.strokeRect(u.ox*SCALE, u.oy*SCALE, u.uw*SCALE, u.uh*SCALE);
  panels.forEach(p=>{
    ctx.fillStyle = inBounds(p) ? '#8cf' : '#f88';
    ctx.fillRect(p.x*SCALE, p.y*SCALE, p.w*SCALE, p.h*SCALE);
    ctx.strokeRect(p.x*SCALE, p.y*SCALE, p.w*SCALE, p.h*SCALE);
  });
  let totalW = panels.reduce((s,p)=>s+PANEL_WATTS,0);
  document.getElementById('summary').innerText =
    `Panels: ${panels.length} | DC: ${(totalW/1000).toFixed(2)} kWp`;
}

function addPanel(){
  panels.push({x:setback, y:setback, w:PANEL_W, h:PANEL_H});
  draw();
}

function autoFill(){
  panels = [];
  const u = usable();
  let x = u.ox, y = u.oy;
  while(y + PANEL_H <= u.oy + u.uh){
    while(x + PANEL_W <= u.ox + u.uw){
      panels.push({x,y,w:PANEL_W,h:PANEL_H});
      x += PANEL_W;
    }
    x = u.ox;
    y += PANEL_H;
  }
  draw();
}

function clearAll(){ panels = []; draw(); }

document.querySelectorAll('input').forEach(i=>i.onchange=()=>{
  roofW = Number(document.getElementById('roofW').value);
  roofH = Number(document.getElementById('roofH').value);
  setback = Number(document.getElementById('setback').value);
  draw();
});

draw();
