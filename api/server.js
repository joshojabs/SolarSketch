import express from 'express';
import mysql from 'mysql2/promise';
import {randomUUID} from 'node:crypto';
import {estimateEnergy,estimateManualYield} from './energy.js';
const app=express(); app.use(express.json({limit:'256kb'}));
const pool=mysql.createPool({host:process.env.DB_HOST||'127.0.0.1',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'solar',password:process.env.DB_PASSWORD,database:process.env.DB_NAME||'solarsketch',connectionLimit:5});
const engine=process.env.ENGINE_URL||'http://127.0.0.1:8000';
async function calculate(path,body){const r=await fetch(engine+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});const data=await r.json();if(!r.ok){const e=new Error(typeof data.detail==='string'?data.detail:'Invalid design');e.status=r.status;throw e;}return data;}
app.get('/api/health',async(req,res)=>{await pool.query('SELECT 1');const r=await fetch(engine+'/health',{signal:AbortSignal.timeout(3000)});if(!r.ok)throw new Error('Calculation service unavailable');res.json({ok:true});});
app.post('/api/optimise',async(req,res)=>res.json(await calculate('/optimise',req.body)));
app.post('/api/validate',async(req,res)=>res.json(await calculate('/validate',req.body)));
app.post('/api/energy',async(req,res)=>res.json(await (req.body?.manual!==undefined?estimateManualYield(req.body?.design,req.body?.site,req.body?.manual,d=>calculate('/validate',d)):estimateEnergy(req.body?.design,req.body?.site,d=>calculate('/validate',d)))));
app.get('/api/designs',async(req,res)=>{const [rows]=await pool.execute('SELECT id,name,updated_at FROM designs ORDER BY updated_at DESC LIMIT 100');res.json(rows);});
app.get('/api/designs/:id',async(req,res)=>{const [rows]=await pool.execute('SELECT id,name,design FROM designs WHERE id=?',[req.params.id]);if(!rows.length)return res.status(404).json({error:'Design not found'});const row=rows[0];res.json({...row,design:typeof row.design==='string'?JSON.parse(row.design):row.design});});
app.post('/api/designs',async(req,res)=>{const {name,design}=req.body;if(typeof name!=='string'||!name.trim()||name.length>100)return res.status(400).json({error:'Name must contain 1–100 characters'});await calculate('/validate',design);const id=randomUUID();await pool.execute('INSERT INTO designs(id,name,design) VALUES (?,?,?)',[id,name.trim(),JSON.stringify(design)]);res.status(201).json({id});});
app.delete('/api/designs/:id',async(req,res)=>{await pool.execute('DELETE FROM designs WHERE id=?',[req.params.id]);res.status(204).end();});
app.use((err,req,res,next)=>{console.error(err.message);const exposed=err.status>=400&&err.status<500||err.status===502;res.status(exposed?err.status:503).json({error:exposed?err.message:'Service unavailable; check API, engine and database'});});
app.listen(Number(process.env.PORT||3001),process.env.HOST||'127.0.0.1',()=>console.log('SolarSketch API listening'));
