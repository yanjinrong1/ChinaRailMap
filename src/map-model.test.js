import {test}from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {stationPriorities,stationWorldPoint,selectionTransition,selectedPaths,visibleStations,stationSpacing,stationMarkerDimensions}from './map-model.js';
import {reachable}from './network.js';
const d=JSON.parse(fs.readFileSync(new URL('../public/timetable/data.json',import.meta.url)));
test('two picks select a destination; removing origin promotes destination and recalculates direction',()=>{
 const origin=d.stations.find(s=>s.name==='珠海').id,result=reachable(d,origin,d.metadata.updatedAt);const dest=[...result.destinations.keys()][0];
 let state=selectionTransition({origin:null,destination:null},{type:'pick',id:origin});assert.equal(state.origin,origin);
 state=selectionTransition(state,{type:'pick',id:dest},new Set(result.destinations.keys()));assert.deepEqual(state,{origin,destination:dest});
 assert.ok(selectedPaths(result,dest).every(t=>t.path[0]===origin&&t.path.at(-1)===dest));
 state=selectionTransition(state,{type:'remove-origin'});assert.deepEqual(state,{origin:dest,destination:null});
 const promoted=reachable(d,state.origin,d.metadata.updatedAt);assert.ok(promoted.services.every(t=>t.path[0]===dest));
 assert.deepEqual(selectionTransition(state,{type:'remove-origin'}),{origin:null,destination:null});
});
test('removing destination retains origin; unreachable picks never infer transfers',()=>{
 const s={origin:'A',destination:'B'};assert.deepEqual(selectionTransition(s,{type:'remove-destination'}),{origin:'A',destination:null});
 assert.equal(selectionTransition(s,{type:'pick',id:'C'},new Set(['B'])),s);
 assert.deepEqual(selectedPaths(null,null),[]);assert.deepEqual(selectedPaths({services:[1],destinations:new Map()},'missing'),[]);
});
test('frequency drives size, colors, and zoom visibility; low zoom stays sparse',()=>{
 const ranked=stationPriorities(d,d.metadata.updatedAt);assert.ok(ranked[0].frequency>ranked.at(-1).frequency);assert.ok(ranked[0].radius>ranked.at(-1).radius);assert.equal(ranked[0].tier,'major');
 const visible=visibleStations(ranked,{zoom:4,contains:()=>true,origin:null,destination:null,reachableIds:new Set(),project:s=>({x:s.lng*10,y:s.lat*10})});
 assert.ok(visible.length<=100);assert.ok(visible.every(s=>s.minZoom<=4));
 const low=ranked.find(s=>s.minZoom>=8);assert.ok(!visible.some(s=>s.id===low.id));
 // A low-frequency reachable station must still be available as a destination at low zoom.
 const selected=visibleStations(ranked,{zoom:4,contains:()=>true,origin:ranked[0].id,destination:null,reachableIds:new Set([low.id]),project:s=>({x:s.id===low.id?100:0,y:0})});
 assert.ok(selected.some(s=>s.id===low.id));
});
test('viewport culling and collision avoidance never remove selected endpoints',()=>{
 const s=[{id:'A',minZoom:3},{id:'B',minZoom:3}];
 const normal=visibleStations(s,{zoom:4,contains:()=>true,origin:null,destination:null,reachableIds:new Set(),project:()=>({x:1,y:1})});assert.equal(normal.length,1);
 const endpoints=visibleStations(s,{zoom:3,contains:()=>false,origin:'A',destination:'B',reachableIds:new Set(),project:()=>({x:1,y:1})});assert.equal(endpoints.length,2);
});

test('regional hubs appear early without inflating their actual-frequency symbols',()=>{
 const ranked=stationPriorities(d,d.metadata.updatedAt),byName=new Map(ranked.map(s=>[s.name,s]));
 for(const name of ['乌鲁木齐','喀什','拉萨','哈密','和田']){
  const s=byName.get(name);assert.ok(s.frequency>0);assert.ok(s.minZoom<=4,`${name}: ${s.minZoom}`);assert.ok(s.regionalRepresentative);
 }
 assert.ok(byName.get('西宁').minZoom<=5);
 assert.ok(byName.get('乌鲁木齐南').minZoom>byName.get('乌鲁木齐').minZoom);
 assert.ok(byName.get('拉萨').radius<byName.get('上海虹桥').radius);
 for(const s of ranked)assert.equal(s.radius,Math.min(7,2.3+Math.log2(1+s.frequency)*.48));
 const nationwide=visibleStations(ranked,{zoom:4,contains:()=>true,origin:null,destination:null,reachableIds:new Set(),project:s=>stationWorldPoint(s,4)});
 assert.ok(nationwide.length>30&&nationwide.length<100);
 for(let i=0;i<nationwide.length;i++)for(let j=0;j<i;j++){
  const a=stationWorldPoint(nationwide[i],4),b=stationWorldPoint(nationwide[j],4);assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=7-1e-8);
 }
});
test('world-based membership stays stable while panning and grows with zoom',()=>{
 const ranked=stationPriorities(d,d.metadata.updatedAt);
 const view=(zoom,dx=0)=>visibleStations(ranked,{zoom,contains:()=>true,origin:null,destination:null,reachableIds:new Set(),project:s=>{const p=stationWorldPoint(s,zoom);return {x:p.x+dx,y:p.y+dx};}});
 assert.deepEqual(view(4).map(s=>s.id),view(4,137).map(s=>s.id));
 const at5=new Set(view(5).map(s=>s.id));assert.ok(view(4).every(s=>at5.has(s.id)));
 const clipped=visibleStations(ranked,{zoom:4,contains:s=>s.lng<100,origin:null,destination:null,reachableIds:new Set(),project:s=>stationWorldPoint(s,4)});
 assert.deepEqual(clipped.map(s=>s.id),view(4).filter(s=>s.lng<100).map(s=>s.id));
 assert.ok(view(13).every(s=>s.frequency>0));
});
test('regional weighting does not invent activity or depend on source station order',()=>{
 const station=(id,lat,lng)=>({id,name:id,lat,lng});
 const data={stations:[station('busy',30,120),station('west',40,80),station('empty',32,90),station('nearby',40.01,80.01)],trains:[...Array.from({length:100},(_,i)=>({id:`E${i}`,stops:['busy']})),...Array.from({length:12},(_,i)=>({id:`W${i}`,stops:['west']})),{id:'local',stops:['nearby']}]};
 const a=stationPriorities(data),b=stationPriorities({...data,stations:[...data.stations].reverse()});
 assert.deepEqual(a.map(s=>[s.id,s.minZoom]),b.map(s=>[s.id,s.minZoom]));assert.equal(a.find(s=>s.id==='empty').minZoom,Infinity);
 assert.ok(a.find(s=>s.id==='west').minZoom<a.find(s=>s.id==='nearby').minZoom);
});

test('reachable stations respect real pixel spacing across bucket edges, with endpoints always kept',()=>{
 const stations=[{id:'origin',x:-100,frequency:1,minZoom:3},...Array.from({length:100},(_,i)=>({id:'s'+i,x:i*4,minZoom:3,frequency:100-i}))],reachableIds=new Set(stations.slice(1).map(s=>s.id));
 const options={zoom:4,contains:()=>true,origin:'origin',destination:null,reachableIds,project:s=>({x:s.x,y:0})};
 const visible=visibleStations(stations,options);assert.ok(visible.length<75);
 for(let i=0;i<visible.length;i++)for(let j=0;j<i;j++)assert.ok(Math.abs(visible[i].x-visible[j].x)>=7);
 const close=[{id:'A',x:27.9,minZoom:3},{id:'B',x:28.1,minZoom:3}];assert.equal(visibleStations(close,{...options,origin:null,project:s=>({x:s.x,y:0})}).length,1);
 assert.equal(reachableIds.size,100);assert.equal(stations.length,101);
 const fixed=visibleStations(close,{...options,contains:()=>false,origin:'A',destination:'B',project:s=>({x:s.x,y:0})});assert.equal(fixed.length,2);
});
test('focused stops are thinned at small zoom while passing stations appear later',()=>{
 const stations=[{id:'A',x:0,minZoom:10},{id:'B',x:5,minZoom:10},{id:'P',x:60,minZoom:10},{id:'C',x:100,minZoom:10}],viaIds=new Set(['A','B','P','C']);
 const options={contains:()=>true,origin:'A',destination:'C',reachableIds:new Set(['B','C']),viaIds,passIds:new Set(['P']),project:s=>({x:s.x,y:0})};
 assert.deepEqual(new Set(visibleStations(stations,{...options,zoom:4}).map(s=>s.id)),new Set(['A','C']));
 const detailed=visibleStations(stations,{...options,zoom:10,project:s=>({x:s.x*10,y:0})});assert.equal(detailed.length,4);
});
test('decluttering is stable under panning and viewport clipping; sparse regional stations survive',()=>{
 const stations=Array.from({length:30},(_,i)=>({id:'s'+i,x:i*6,minZoom:3,frequency:100-i}));stations.push({id:'west',x:1000,minZoom:4,frequency:2,regionalRepresentative:true,displayPriority:.8});
 const options={zoom:4,contains:()=>true,origin:'s0',destination:null,reachableIds:new Set(stations.map(s=>s.id)),project:s=>({x:s.x,y:0})};
 const a=visibleStations(stations,options);assert.ok(a.some(s=>s.id==='west'));assert.deepEqual(visibleStations(stations,{...options,project:s=>({x:s.x+137,y:42})}).map(s=>s.id),a.map(s=>s.id));
 assert.deepEqual(visibleStations(stations,{...options,contains:s=>s.x>50}).map(s=>s.id),a.filter(s=>s.x>50||s.id==='s0').map(s=>s.id));
});
test('zoom gradually restores density and low-zoom symbols use smaller radius and outlines',()=>{
 assert.equal(stationSpacing(4),7);assert.equal(stationSpacing(13),7);
 const small=stationMarkerDimensions({radius:7},{zoom:4}),large=stationMarkerDimensions({radius:7},{zoom:12});assert.ok(small.radius<large.radius);assert.ok(small.weight<large.weight);
 assert.deepEqual(stationMarkerDimensions({radius:3},{zoom:4,selected:true}),{radius:8,weight:2.5});
});

test('separate operator companions use their actual offset positions and still obey the density filter',()=>{
 const stations=[{id:'CR',minZoom:9,x:0},{id:'GDIC',minZoom:13,x:32},{id:'nearby',minZoom:9,x:34}],companions=new Set(['CR','GDIC']);
 const result=visibleStations(stations,{zoom:9,contains:()=>true,origin:null,destination:null,companionIds:companions,project:s=>({x:s.x,y:0})});
 assert.deepEqual(new Set(result.map(s=>s.id)),companions);
});
