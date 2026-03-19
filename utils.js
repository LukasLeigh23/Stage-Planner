// ── GEOMETRY & CABLE ROUTING UTILITIES ───────────────────────────────────────

function getPortPos(instance, port, gearList) {
  var gear = gearList.find(function(g){ return g.id === instance.gearId; });
  if (!gear) return { x: instance.xMM, y: instance.yMM };
  var xMM = instance.xMM, yMM = instance.yMM;
  var pos;
  switch (port.edge) {
    case "back":  pos = { x: xMM + port.frac * gear.wMM, y: yMM }; break;
    case "front": pos = { x: xMM + port.frac * gear.wMM, y: yMM + gear.dMM }; break;
    case "left":  pos = { x: xMM,                        y: yMM + port.frac * gear.dMM }; break;
    case "right": pos = { x: xMM + gear.wMM,             y: yMM + port.frac * gear.dMM }; break;
    default:      pos = { x: xMM, y: yMM }; break;
  }
  var rot = instance.rotation || 0;
  if (!rot) return pos;
  var cx = xMM + gear.wMM * 0.5, cy = yMM + gear.dMM * 0.5;
  var rad = rot * Math.PI / 180;
  var cos = Math.cos(rad), sin = Math.sin(rad);
  var dx = pos.x - cx, dy = pos.y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

function segIntersectsSeg(ax,ay,bx,by,cx,cy,dx,dy) {
  var d=(bx-ax)*(dy-cy)-(by-ay)*(dx-cx);
  if(Math.abs(d)<1e-8) return false;
  var t=((cx-ax)*(dy-cy)-(cy-ay)*(dx-cx))/d;
  var u=((cx-ax)*(by-ay)-(cy-ay)*(bx-ax))/d;
  return t>0.01&&t<0.99&&u>0.01&&u<0.99;
}
function lineHitsRect(x1,y1,x2,y2,rx,ry,rw,rh) {
  var inside=function(px,py){return px>rx&&px<rx+rw&&py>ry&&py<ry+rh;};
  if(inside(x1,y1)||inside(x2,y2)) return true;
  return(
    segIntersectsSeg(x1,y1,x2,y2,rx,ry,rx+rw,ry)||
    segIntersectsSeg(x1,y1,x2,y2,rx+rw,ry,rx+rw,ry+rh)||
    segIntersectsSeg(x1,y1,x2,y2,rx,ry+rh,rx+rw,ry+rh)||
    segIntersectsSeg(x1,y1,x2,y2,rx,ry,rx,ry+rh)
  );
}
function allSegsClear(pts,obstacles,pad) {
  for(var i=1;i<pts.length;i++){
    var p=pts[i-1],q=pts[i];
    if(obstacles.some(function(o){return lineHitsRect(p.x,p.y,q.x,q.y,o.x-pad,o.y-pad,o.w+pad*2,o.h+pad*2);})) return false;
  }
  return true;
}
function exitPt(x,y,edge,stem){
  switch(edge){
    case"back":  return{x:x,y:y-stem};
    case"front": return{x:x,y:y+stem};
    case"left":  return{x:x-stem,y:y};
    case"right": return{x:x+stem,y:y};
    default:     return{x:x,y:y-stem};
  }
}
function orthoRoute(sx,sy,srcEdge,dx,dy,dstEdge,obstacles){
  var STEM=22,PAD=20;
  var ep=exitPt(sx,sy,srcEdge,STEM);
  var np=exitPt(dx,dy,dstEdge,STEM);
  var candidates=[
    [{x:np.x,y:ep.y}],
    [{x:ep.x,y:np.y}],
    [{x:(ep.x+np.x)/2,y:ep.y},{x:(ep.x+np.x)/2,y:np.y}],
    [{x:ep.x,y:(ep.y+np.y)/2},{x:np.x,y:(ep.y+np.y)/2}],
  ];
  for(var ci=0;ci<candidates.length;ci++){
    var mids=candidates[ci];
    var pts=[ep].concat(mids).concat([np]);
    if(allSegsClear(pts,obstacles,PAD)) return [{x:sx,y:sy},ep].concat(mids).concat([np,{x:dx,y:dy}]);
  }
  var blocking=obstacles.filter(function(o){
    return !allSegsClear([ep,{x:np.x,y:ep.y},np],[o],PAD)&&
           !allSegsClear([ep,{x:ep.x,y:np.y},np],[o],PAD);
  });
  if(!blocking.length) return [{x:sx,y:sy},ep,{x:np.x,y:ep.y},np,{x:dx,y:dy}];
  var margin=PAD+STEM;
  var minY=Math.min.apply(null,blocking.map(function(o){return o.y;}))-margin;
  var maxY=Math.max.apply(null,blocking.map(function(o){return o.y+o.h;}))+margin;
  var minX=Math.min.apply(null,blocking.map(function(o){return o.x;}))-margin;
  var maxX=Math.max.apply(null,blocking.map(function(o){return o.x+o.w;}))+margin;
  var detours=[
    [{x:ep.x,y:minY},{x:np.x,y:minY}],
    [{x:ep.x,y:maxY},{x:np.x,y:maxY}],
    [{x:minX,y:ep.y},{x:minX,y:np.y}],
    [{x:maxX,y:ep.y},{x:maxX,y:np.y}],
  ];
  for(var di=0;di<detours.length;di++){
    var dmids=detours[di];
    var dpts=[ep].concat(dmids).concat([np]);
    if(allSegsClear(dpts,obstacles,PAD)) return [{x:sx,y:sy},ep].concat(dmids).concat([np,{x:dx,y:dy}]);
  }
  return [{x:sx,y:sy},ep,{x:np.x,y:ep.y},np,{x:dx,y:dy}];
}
function makePathCmds(pts,r){
  r=r||10;
  if(!pts.length) return[];
  var cmds=[{t:'M',pts:[pts[0]]}];
  for(var i=1;i<pts.length;i++){
    var prev=pts[i-1],curr=pts[i],next=pts[i+1];
    if(!next){cmds.push({t:'L',pts:[curr]});continue;}
    var pv={x:curr.x-prev.x,y:curr.y-prev.y};
    var nv={x:next.x-curr.x,y:next.y-curr.y};
    var pl=Math.hypot(pv.x,pv.y),nl=Math.hypot(nv.x,nv.y);
    if(pl<0.01||nl<0.01){cmds.push({t:'L',pts:[curr]});continue;}
    var rr=Math.min(r,pl/2,nl/2);
    var before={x:curr.x-(pv.x/pl)*rr,y:curr.y-(pv.y/pl)*rr};
    var after={x:curr.x+(nv.x/nl)*rr,y:curr.y+(nv.y/nl)*rr};
    cmds.push({t:'L',pts:[before]});
    cmds.push({t:'Q',pts:[curr,after]});
  }
  return cmds;
}
function cmdsToSVG(cmds,tx,ty){
  tx=tx||function(x){return x;};
  ty=ty||function(y){return y;};
  return cmds.map(function(c){
    if(c.t==='M') return'M'+tx(c.pts[0].x)+','+ty(c.pts[0].y);
    if(c.t==='L') return'L'+tx(c.pts[0].x)+','+ty(c.pts[0].y);
    if(c.t==='Q') return'Q'+tx(c.pts[0].x)+','+ty(c.pts[0].y)+' '+tx(c.pts[1].x)+','+ty(c.pts[1].y);
    return'';
  }).join(' ');
}
function drawCmds(ctx,cmds){
  ctx.beginPath();
  cmds.forEach(function(c){
    if(c.t==='M') ctx.moveTo(c.pts[0].x,c.pts[0].y);
    if(c.t==='L') ctx.lineTo(c.pts[0].x,c.pts[0].y);
    if(c.t==='Q') ctx.quadraticCurveTo(c.pts[0].x,c.pts[0].y,c.pts[1].x,c.pts[1].y);
  });
  ctx.stroke();
}
function isCompatible(a,b){
  if(a.startsWith("custom_")||b.startsWith("custom_")) return a===b;
  var audio=function(t){return t.startsWith("audio");};
  var midi=function(t){return t.startsWith("midi");};
  if(audio(a)!==audio(b)) return false;
  if(midi(a)!==midi(b)) return false;
  if(a==="midi-thru") return b==="midi-in";
  if(b==="midi-thru") return a==="midi-in";
  var out=function(t){return t.endsWith("-out");};
  var inn=function(t){return t.endsWith("-in");};
  return(out(a)&&inn(b))||(inn(a)&&out(b));
}
function connType(t){
  if(t.startsWith("custom_")) return t;
  return t.startsWith("audio")?"audio":t.startsWith("cv")?"cv":"midi";
}
function inferEdge(sx,sy,dx,dy){
  var ex=dx-sx,ey=dy-sy;
  if(Math.abs(ex)>Math.abs(ey)) return ex>0?"left":"right";
  return ey>0?"back":"front";
}

// ── RACK HELPERS ──────────────────────────────────────────────────────────────
function findFreeRackSlot(rackPg, rackDef, placedList, allGearList, neededU, excludeId){
  var occupied={};
  placedList.forEach(function(pg){
    if(!pg.mountedIn||pg.mountedIn.rackId!==rackPg.instanceId) return;
    if(pg.instanceId===excludeId) return;
    var d=allGearList.find(function(g){return g.id===pg.gearId;});
    var u=d&&d.rackU?d.rackU:1;
    for(var i=0;i<u;i++) occupied[pg.mountedIn.slot+i]=true;
  });
  for(var s=0;s<=rackDef.totalU-neededU;s++){
    var clear=true;
    for(var u2=0;u2<neededU;u2++){if(occupied[s+u2]){clear=false;break;}}
    if(clear) return s;
  }
  return -1;
}
function snapToRack(dropXMM,dropYMM,gearDef,placedList,allGearList,excludeId){
  if(!gearDef||!gearDef.rackU) return null;
  var neededU=gearDef.rackU;
  var PAD=80;
  for(var ri=0;ri<placedList.length;ri++){
    var rackPg=placedList[ri];
    if(rackPg.instanceId===excludeId) continue;
    var rackDef=allGearList.find(function(g){return g.id===rackPg.gearId;});
    if(!rackDef||!rackDef.isRack) continue;
    if(dropXMM<rackPg.xMM-PAD||dropXMM>rackPg.xMM+rackDef.wMM+PAD) continue;
    if(dropYMM<rackPg.yMM-PAD||dropYMM>rackPg.yMM+rackDef.dMM+PAD) continue;
    var slot=findFreeRackSlot(rackPg,rackDef,placedList,allGearList,neededU,excludeId);
    if(slot<0) continue;
    return{rackId:rackPg.instanceId,slot:slot,
      xMM:rackPg.xMM,
      yMM:rackPg.yMM+RACK_TOP_MM+slot*RACK_U};
  }
  return null;
}

// ── LAYOUT SUGGESTIONS ────────────────────────────────────────────────────────
function generateSuggestions(placedGear,connections,allGear){
  var out=[];
  var byId=function(id){return placedGear.find(function(pg){return pg.instanceId===id;});};
  var byGear=function(gid){return placedGear.find(function(pg){return pg.gearId===gid;});};
  var synths=["prophet6","deckardsDream","nordLead4R","superBassStation","xStation25"];
  var oxi=byGear("oxiOne"),helix=byGear("helix"),bigSky=byGear("bigSky");
  var mixers=placedGear.filter(function(pg){return pg.gearId==="mixer"||pg.gearId==="mixer12";});
  if(oxi){
    var synthsOnStage=placedGear.filter(function(g){return synths.includes(g.gearId);});
    var oxiConns=connections.filter(function(c){return (c.srcInstance===oxi.instanceId||c.dstInstance===oxi.instanceId)&&c.type==="midi";});
    if(synthsOnStage.length>0&&oxiConns.length<synthsOnStage.length)
      out.push("⚡ OXI One has "+oxiConns.length+" MIDI connections but "+synthsOnStage.length+" synth(s) on stage.");
    if(placedGear.length>2){
      var avgX=placedGear.reduce(function(s,g){return s+g.xMM;},0)/placedGear.length;
      var avgY=placedGear.reduce(function(s,g){return s+g.yMM;},0)/placedGear.length;
      if(Math.hypot(oxi.xMM-avgX,oxi.yMM-avgY)>600)
        out.push("📐 OXI One is far from stage centre — move it centrally to minimise MIDI cable runs.");
    }
  }
  if(oxi&&helix){
    var clocked=connections.some(function(c){return ((c.srcInstance===oxi.instanceId&&c.dstInstance===helix.instanceId)||(c.srcInstance===helix.instanceId&&c.dstInstance===oxi.instanceId))&&c.type==="midi";});
    if(!clocked) out.push("🕐 No MIDI clock OXI → Helix. Time-based effects won't sync to your sequence.");
  }
  mixers.forEach(function(mixer){
    if(helix){var onAux=connections.some(function(c){return (c.srcInstance===mixer.instanceId&&["as1","as2"].includes(c.srcPort))||(c.dstInstance===mixer.instanceId&&["as1","as2"].includes(c.dstPort));});if(!onAux)out.push("🎛 Consider routing the Helix through the mixer's Aux Send/Return.");}
    if(bigSky){var onAux2=connections.some(function(c){return (c.srcInstance===mixer.instanceId&&["as1","as2"].includes(c.srcPort))||(c.dstInstance===mixer.instanceId&&["as1","as2"].includes(c.dstPort));});if(!onAux2)out.push("🌌 BigSky on an Aux Send gives independent reverb depth per channel.");}
  });
  placedGear.filter(function(g){return synths.includes(g.gearId);}).forEach(function(pg){
    var def=allGear.find(function(d){return d.id===pg.gearId;});
    if(!connections.some(function(c){return c.srcInstance===pg.instanceId&&c.type==="audio";}))
      out.push("🔈 "+(def?def.name:"?")+" has no audio output connected.");
  });
  var cableM=0;
  connections.forEach(function(c){
    var si=byId(c.srcInstance),di=byId(c.dstInstance);if(!si||!di)return;
    var sd=allGear.find(function(g){return g.id===si.gearId;}),dd=allGear.find(function(g){return g.id===di.gearId;});if(!sd||!dd)return;
    var sp=sd.ports.find(function(p){return p.id===c.srcPort;}),dp2=dd.ports.find(function(p){return p.id===c.dstPort;});if(!sp||!dp2)return;
    var a=getPortPos(si,sp,allGear),b=getPortPos(di,dp2,allGear);
    cableM+=Math.hypot(a.x-b.x,a.y-b.y);
  });
  if(cableM>0) out.push("📏 Estimated cable run: ~"+(cableM/1000).toFixed(1)+"m across "+connections.length+" connection(s).");
  if(!out.length) out.push("✅ Layout looks well-optimised — all key connections accounted for.");
  return out;
}
