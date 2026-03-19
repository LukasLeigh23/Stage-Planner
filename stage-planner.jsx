// ── MAIN APP ──────────────────────────────────────────────────────────────────
let idc=0;

function StagePlanner(){
  // ── Helpers for reading localStorage safely ──
  function lsGet(key){ try{ var v=localStorage.getItem(key); return v?JSON.parse(v):null; }catch(e){ return null; } }
  function lsSet(key,val){ try{ localStorage.setItem(key,JSON.stringify(val)); }catch(e){} }

  // Restore from last autosave on first load
  const _as = lsGet("sp_autosave") || {};

  const [placed,    setPlaced]    = useState(_as.placed    || []);
  const [conns,     setConns]     = useState(_as.conns     || []);
  const [customGear,setCustomGear]= useState(function(){ return lsGet("sp_customGear") || []; });
  const [pending,   setPending]   = useState(null);
  const [scale,     setScale]     = useState(0.28);
  const [pan,       setPan]       = useState({x:80,y:80});
  const [dragging,  setDragging]  = useState(null);
  const [tbDrag,    setTbDrag]    = useState(null);
  const [selected,  setSelected]  = useState(null);
  const [sugg,      setSugg]      = useState([]);
  const [showSugg,  setShowSugg]  = useState(false);
  const [showSearch,setShowSearch]= useState(false);
  const [showMySet, setShowMySet] = useState(false);
  const [showSets,  setShowSets]  = useState(false);
  const [tooltip,   setTooltip]   = useState(null);
  const [msg,       setMsg]       = useState(null);
  const [panState,      setPanState]     = useState(null);
  const [mixerDiagram, setMixerDiagram] = useState(null);
  const [mouse,     setMouse]     = useState({x:0,y:0});
  const [mySetIds,  setMySetIds]  = useState(function(){
    var stored=lsGet("sp_mySetIds");
    var dbIds=GEAR_DB.map(function(g){return g.id;});
    // Always include all GEAR_DB items so newly-added gear (e.g. Tascam) appears in toolbar
    return stored ? new Set(dbIds.concat(stored)) : new Set(dbIds);
  });
  const [savedSets,    setSavedSets]    = useState(function(){ return lsGet("sp_savedSets") || []; });
  const [curSetName,   setCurSetName]   = useState(_as.curSetName || "Set 1");
  const [lastAutoTs,   setLastAutoTs]   = useState(_as.ts || null);
  const [sizeOverrides,setSizeOverrides]= useState(function(){ return lsGet("sp_sizeOverrides") || {}; });
  const [notes,        setNotes]        = useState(function(){ return lsGet("sp_notes") || []; });
  const [noteDrag,     setNoteDrag]     = useState(null); // {noteId, offX, offY} screen-space
  const [showPacking,  setShowPacking]  = useState(false);
  const [showSignalFlow,setShowSignalFlow]=useState(false);

  const stageRef=useRef(null);
  // Tracks structural state at last autosave to detect meaningful changes
  const lastSavedShape=useRef({placedLen:placed.length, connsLen:conns.length});

  const [customPortTypes,setCustomPortTypes]=useState(function(){
    return lsGet("sp_customPortTypes")||[];
  });

  // ── Persist supporting state to localStorage on every change ──
  useEffect(function(){ lsSet("sp_savedSets",    savedSets);     }, [savedSets]);
  useEffect(function(){ lsSet("sp_customGear",   customGear);    }, [customGear]);
  useEffect(function(){ lsSet("sp_mySetIds",     [...mySetIds]); }, [mySetIds]);
  useEffect(function(){ lsSet("sp_sizeOverrides",sizeOverrides); }, [sizeOverrides]);
  useEffect(function(){ lsSet("sp_notes",notes); }, [notes]);
  useEffect(function(){ lsSet("sp_customPortTypes",customPortTypes); }, [customPortTypes]);

  // ── Sync custom port type colours into PORT_COLORS / CONN_COLORS on load or change ──
  useEffect(function(){
    customPortTypes.forEach(function(cpt){
      PORT_COLORS[cpt.type]=cpt.color;
      CONN_COLORS[cpt.type]=cpt.color;
    });
  },[customPortTypes]);

  const onAddCustomPortType=useCallback(function(cpt){
    PORT_COLORS[cpt.type]=cpt.color;
    CONN_COLORS[cpt.type]=cpt.color;
    setCustomPortTypes(function(prev){return prev.concat(cpt);});
  },[]);

  const onDeleteCustomPortType=useCallback(function(typeKey){
    setCustomPortTypes(function(prev){return prev.filter(function(c){return c.type!==typeKey;});});
  },[]);

  // ── Autosave: triggers only when placed count or conn count changes ──
  useEffect(function(){
    var pLen=placed.length, cLen=conns.length;
    var last=lastSavedShape.current;
    if(pLen===last.placedLen && cLen===last.connsLen) return; // positions changed but nothing added/removed — skip
    var timer=setTimeout(function(){
      var data={placed:placed,conns:conns,mySetIds:[...mySetIds],customGear:customGear,curSetName:curSetName,ts:Date.now()};
      lsSet("sp_autosave", data);
      lastSavedShape.current={placedLen:pLen, connsLen:cLen};
      setLastAutoTs(data.ts);
    }, 1500); // 1.5s debounce
    return function(){ clearTimeout(timer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[placed.length, conns.length]); // intentionally keyed on length only — ignores drag moves

  const allGear=useMemo(function(){
    return [...GEAR_DB,...GEAR_LIBRARY,...customGear].map(function(g){
      var ov=sizeOverrides[g.id];
      if(!ov) return g;
      var r=Object.assign({},g);
      if(ov.wMM) r.wMM=ov.wMM;
      if(ov.dMM) r.dMM=ov.dMM;
      if(ov.ports) r.ports=ov.ports;
      return r;
    });
  },[customGear,sizeOverrides]);
  const toolbarGear=useMemo(()=>allGear.filter(g=>mySetIds.has(g.id)),[allGear,mySetIds]);

  const toMM=useCallback((sx,sy)=>({x:(sx-pan.x)/scale,y:(sy-pan.y)/scale}),[pan,scale]);

  const getObstacles=useCallback((excludeIds=[])=>{
    const ex=Array.isArray(excludeIds)?excludeIds:[excludeIds];
    return placed.filter(pg=>!ex.includes(pg.instanceId)).map(pg=>{
      const def=allGear.find(g=>g.id===pg.gearId);
      return def?{x:pg.xMM,y:pg.yMM,w:def.wMM,h:def.dMM}:null;
    }).filter(Boolean);
  },[placed,allGear]);

  // Zoom
  useEffect(()=>{
    const el=stageRef.current; if(!el) return;
    const onWheel=e=>{
      e.preventDefault();
      const factor=e.deltaY<0?1.06:0.943;
      const ns=Math.max(0.08,Math.min(1.8,scale*factor));
      const rect=el.getBoundingClientRect();
      const mx=e.clientX-rect.left,my=e.clientY-rect.top;
      setPan(p=>({x:mx-(mx-p.x)*(ns/scale),y:my-(my-p.y)*(ns/scale)}));
      setScale(ns);
    };
    el.addEventListener("wheel",onWheel,{passive:false});
    return()=>el.removeEventListener("wheel",onWheel);
  },[scale]);

  // Ref always points to latest selected + deleteSelected so the keydown handler never goes stale
  const selectedRef=useRef(selected);
  const deleteSelectedRef=useRef(null);
  useEffect(()=>{ selectedRef.current=selected; },[selected]);

  useEffect(()=>{
    const h=e=>{
      if(e.key==="Escape"){setPending(null);setShowSearch(false);setShowMySet(false);setShowSets(false);setShowPacking(false);setShowSignalFlow(false);}
      if(e.key==="Backspace"&&selectedRef.current&&deleteSelectedRef.current){
        // Don't fire if user is typing in an input/textarea
        if(document.activeElement.tagName==="INPUT"||document.activeElement.tagName==="TEXTAREA") return;
        deleteSelectedRef.current();
      }
    };
    window.addEventListener("keydown",h);
    return()=>window.removeEventListener("keydown",h);
  },[]);

  const flash=m=>{setMsg(m);setTimeout(()=>setMsg(null),3000);};

  const onStageMDown=useCallback(e=>{
    if(e.button===0||e.button===1){
      setPanState({startX:e.clientX,startY:e.clientY,startPanX:pan.x,startPanY:pan.y,moved:false});
      e.preventDefault();
    }
  },[pan]);

  const onMouseMove=useCallback(e=>{
    if(noteDrag){
      setNotes(function(prev){ return prev.map(function(n){
        if(n.id!==noteDrag.noteId) return n;
        var rect=stageRef.current?stageRef.current.getBoundingClientRect():{left:0,top:0};
        var sx=e.clientX-rect.left-noteDrag.offX;
        var sy=e.clientY-rect.top-noteDrag.offY;
        return {...n,xMM:(sx-pan.x)/scale,yMM:(sy-pan.y)/scale};
      }); });
      return;
    }
    if(panState){
      const dx=e.clientX-panState.startX,dy=e.clientY-panState.startY;
      if(panState.moved||Math.hypot(dx,dy)>4){
        setPan({x:panState.startPanX+dx,y:panState.startPanY+dy});
        if(!panState.moved) setPanState(s=>({...s,moved:true}));
      }
      return;
    }
    const mm=toMM(e.clientX,e.clientY);
    setMouse(mm);
    if(dragging){
      const newX=mm.x-dragging.offX, newY=mm.y-dragging.offY;
      setPlaced(function(prev){
        const cur=prev.find(function(pg){return pg.instanceId===dragging.instanceId;});
        const dxMM=cur?newX-cur.xMM:0, dyMM=cur?newY-cur.yMM:0;
        return prev.map(function(pg){
          if(pg.instanceId===dragging.instanceId) return {...pg,xMM:newX,yMM:newY};
          if(dragging.isRack&&pg.mountedIn&&pg.mountedIn.rackId===dragging.instanceId)
            return {...pg,xMM:pg.xMM+dxMM,yMM:pg.yMM+dyMM};
          return pg;
        });
      });
    }
    if(tbDrag) setTbDrag(t=>({...t,screenX:e.clientX,screenY:e.clientY}));
  },[panState,dragging,tbDrag,toMM,noteDrag,pan,scale]);

  const onMouseUp=useCallback(e=>{
    if(noteDrag){setNoteDrag(null);return;}
    if(panState&&!panState.moved){setSelected(null);setPending(null);}
    setPanState(null);
    if(dragging){
      // Snap rack-mountable gear to a rack on release
      setPlaced(function(prev){
        var inst=prev.find(function(pg){return pg.instanceId===dragging.instanceId;});
        if(!inst) return prev;
        var def=allGear.find(function(g){return g.id===inst.gearId;});
        if(!def||!def.rackU) return prev;
        var snap=snapToRack(inst.xMM+def.wMM/2,inst.yMM,def,prev,allGear,dragging.instanceId);
        if(snap){
          return prev.map(function(pg){
            return pg.instanceId===dragging.instanceId
              ?{...pg,xMM:snap.xMM,yMM:snap.yMM,mountedIn:{rackId:snap.rackId,slot:snap.slot}}
              :pg;
          });
        }
        return prev;
      });
      setDragging(null);
    }
    if(tbDrag){
      const stageRect=stageRef.current?stageRef.current.getBoundingClientRect():null;
      if(stageRect&&e.clientY<stageRect.bottom-140){
        const mm=toMM(e.clientX,e.clientY);
        const def=allGear.find(g=>g.id===tbDrag.gearId);
        if(def){
          setPlaced(function(prev){
            var newInst={
              instanceId:tbDrag.gearId+"_"+(++idc),
              gearId:tbDrag.gearId,
              xMM:mm.x-def.wMM/2, yMM:mm.y-def.dMM/2,
            };
            if(def.rackU){
              var snap=snapToRack(mm.x,mm.y,def,prev,allGear,null);
              if(snap){
                newInst.xMM=snap.xMM; newInst.yMM=snap.yMM;
                newInst.mountedIn={rackId:snap.rackId,slot:snap.slot};
              }
            }
            return [...prev,newInst];
          });
        }
      }
      setTbDrag(null);
    }
  },[dragging,tbDrag,toMM,panState,allGear,noteDrag]);

  const onGearDown=useCallback((e,instanceId)=>{
    if(e.button!==0) return;
    e.stopPropagation();
    const mm=toMM(e.clientX,e.clientY);
    const inst=placed.find(pg=>pg.instanceId===instanceId);
    if(inst){
      const def=allGear.find(g=>g.id===inst.gearId);
      // Eject from rack when picked up — clears mountedIn so it can be re-placed freely
      if(inst.mountedIn){
        setPlaced(prev=>prev.map(pg=>pg.instanceId===instanceId?{...pg,mountedIn:undefined}:pg));
      }
      setDragging({instanceId,offX:mm.x-inst.xMM,offY:mm.y-inst.yMM,isRack:!!(def&&def.isRack)});
      setSelected(instanceId);
    }
  },[placed,toMM,allGear]);

  const onPortClick=useCallback((e,instanceId,portId,portType)=>{
    e.stopPropagation();
    if(!pending){
      const inst=placed.find(pg=>pg.instanceId===instanceId);
      const def=inst?allGear.find(g=>g.id===inst.gearId):null;
      const port=def?def.ports.find(p=>p.id===portId):null;
      if(inst&&port){
        const pos=getPortPos(inst,port,allGear);
        setPending({instanceId,portId,portType,portEdge:port.edge,xMM:pos.x,yMM:pos.y});
      }
    } else {
      if(pending.instanceId===instanceId&&pending.portId===portId){setPending(null);return;}
      const exists=conns.some(c=>
        (c.srcInstance===pending.instanceId&&c.srcPort===pending.portId&&c.dstInstance===instanceId&&c.dstPort===portId)||
        (c.srcInstance===instanceId&&c.srcPort===portId&&c.dstInstance===pending.instanceId&&c.dstPort===pending.portId)
      );
      if(exists){flash("⚠️ Already connected.");setPending(null);return;}
      setConns(prev=>[...prev,{
        id:`c${Date.now()}`,
        srcInstance:pending.instanceId,srcPort:pending.portId,
        dstInstance:instanceId,dstPort:portId,
        type:connType(portType),
      }]);
      setPending(null);
    }
  },[pending,placed,conns,allGear]);

  const onConnClick=useCallback((e,id)=>{
    e.stopPropagation();
    if(window.confirm("Remove this connection?")) setConns(p=>p.filter(c=>c.id!==id));
  },[]);

  const deleteSelected=useCallback(()=>{
    if(!selected) return;
    const selInst=placed.find(pg=>pg.instanceId===selected);
    const selDef=selInst?allGear.find(g=>g.id===selInst.gearId):null;
    setPlaced(function(prev){
      var next=prev.filter(function(pg){return pg.instanceId!==selected;});
      // If deleting a rack, eject its contents (keep them on stage, clear mountedIn)
      if(selDef&&selDef.isRack){
        next=next.map(function(pg){
          return pg.mountedIn&&pg.mountedIn.rackId===selected?{...pg,mountedIn:undefined}:pg;
        });
      }
      return next;
    });
    setConns(p=>p.filter(c=>c.srcInstance!==selected&&c.dstInstance!==selected));
    setSelected(null);
  },[selected,placed,allGear]);
  deleteSelectedRef.current=deleteSelected;

  const onRotate=useCallback(function(delta){
    if(!selected) return;
    var selInst=placed.find(function(pg){return pg.instanceId===selected;});
    var selDef=selInst?allGear.find(function(g){return g.id===selInst.gearId;}):null;
    if(!selDef) return;
    if(selDef.isRack){
      // Rotate rack AND all mounted items around the rack's visual centre
      var rackCx=selInst.xMM+selDef.wMM/2;
      var rackCy=selInst.yMM+selDef.dMM/2;
      var rad=delta*Math.PI/180;
      var cos=Math.cos(rad),sin=Math.sin(rad);
      setPlaced(function(prev){
        return prev.map(function(pg){
          if(pg.instanceId===selected)
            return {...pg,rotation:((pg.rotation||0)+delta+360)%360};
          if(pg.mountedIn&&pg.mountedIn.rackId===selected){
            var md=allGear.find(function(g){return g.id===pg.gearId;});
            if(!md) return pg;
            var icx=pg.xMM+md.wMM/2, icy=pg.yMM+md.dMM/2;
            var dx=icx-rackCx, dy=icy-rackCy;
            var ndx=dx*cos-dy*sin, ndy=dx*sin+dy*cos;
            return {...pg,
              xMM:rackCx+ndx-md.wMM/2,
              yMM:rackCy+ndy-md.dMM/2,
              rotation:((pg.rotation||0)+delta+360)%360};
          }
          return pg;
        });
      });
    } else {
      setPlaced(function(prev){
        return prev.map(function(pg){
          if(pg.instanceId!==selected) return pg;
          return {...pg,rotation:((pg.rotation||0)+delta+360)%360};
        });
      });
    }
  },[selected,placed,allGear]);

  const onResize=useCallback(function(gearId,wMM,dMM,ports){
    setSizeOverrides(function(prev){
      var next=Object.assign({},prev);
      if(wMM===null&&dMM===null&&ports===null){
        delete next[gearId];
      } else if(wMM&&dMM){
        var entry={wMM:wMM,dMM:dMM};
        if(ports!==undefined) entry.ports=ports;
        else if(next[gearId]&&next[gearId].ports) entry.ports=next[gearId].ports;
        next[gearId]=entry;
      } else if(ports!==undefined&&ports!==null){
        next[gearId]=Object.assign({},next[gearId]||{},{ports:ports});
      } else {
        delete next[gearId];
      }
      return next;
    });
  },[]);

  const onOptimise=()=>{setSugg(generateSuggestions(placed,conns,allGear));setShowSugg(true);};

  const onAddFromSearch=useCallback(gearDef=>{
    setCustomGear(prev=>prev.find(g=>g.id===gearDef.id)?prev:[...prev,gearDef]);
    setMySetIds(prev=>new Set([...prev,gearDef.id]));
  },[]);

  // ── Sets management ──
  const saveSet=useCallback(name=>{
    setSavedSets(prev=>[...prev.filter(s=>s.name!==name),{
      name,placed:[...placed],conns:[...conns],
      mySetIds:[...mySetIds],customGear:[...customGear],ts:Date.now()
    }]);
    setCurSetName(name);
    flash(`✅ Saved "${name}"`);
  },[placed,conns,mySetIds,customGear]);

  const loadSet=useCallback(name=>{
    const s=savedSets.find(ss=>ss.name===name); if(!s) return;
    setPlaced(s.placed||[]);
    setConns(s.conns||[]);
    setMySetIds(new Set(s.mySetIds||[]));
    setCustomGear(s.customGear||[]);
    setCurSetName(name);
    setShowSets(false);
    flash(`📂 Loaded "${name}"`);
  },[savedSets]);

  const deleteSet=useCallback(name=>{
    setSavedSets(prev=>prev.filter(s=>s.name!==name));
  },[]);

  const exportSetJSON=useCallback(()=>{
    const data={name:curSetName,placed,conns,mySetIds:[...mySetIds],customGear,ts:Date.now()};
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);
    a.download=`${curSetName.replace(/\s+/g,"_")}.json`;
    a.click();
  },[curSetName,placed,conns,mySetIds,customGear]);

  const importSetJSON=useCallback(file=>{
    const reader=new FileReader();
    reader.onload=e=>{
      try{
        const s=JSON.parse(e.target.result);
        setSavedSets(prev=>[...prev.filter(ss=>ss.name!==s.name),{...s,ts:s.ts||Date.now()}]);
        flash(`⬆ Imported "${s.name}"`);
      }catch(err){flash("❌ Invalid set file");}
    };
    reader.readAsText(file);
  },[]);

  // ── PNG Export ──
  const onExport=useCallback(()=>{
    if(!placed.length){alert("Place some gear first!");return;}
    const EXP=2.5,PAD=120;
    let mnX=Infinity,mnY=Infinity,mxX=-Infinity,mxY=-Infinity;
    placed.forEach(pg=>{
      const def=allGear.find(g=>g.id===pg.gearId); if(!def) return;
      mnX=Math.min(mnX,pg.xMM);mnY=Math.min(mnY,pg.yMM);
      mxX=Math.max(mxX,pg.xMM+def.wMM);mxY=Math.max(mxY,pg.yMM+def.dMM);
    });
    const W=(mxX-mnX)*EXP+PAD*2,H=(mxY-mnY)*EXP+PAD*2;
    const cv=document.createElement("canvas");cv.width=W;cv.height=H;
    const ctx=cv.getContext("2d");
    const tx=mm=>(mm-mnX)*EXP+PAD,ty=mm=>(mm-mnY)*EXP+PAD;
    ctx.fillStyle="#0d1117";ctx.fillRect(0,0,W,H);
    ctx.strokeStyle="#1a2030";ctx.lineWidth=1;
    for(let x=Math.floor(mnX/100)*100;x<=mxX;x+=100){ctx.beginPath();ctx.moveTo(tx(x),PAD-40);ctx.lineTo(tx(x),H-PAD+40);ctx.stroke();}
    for(let y=Math.floor(mnY/100)*100;y<=mxY;y+=100){ctx.beginPath();ctx.moveTo(PAD-40,ty(y));ctx.lineTo(W-PAD+40,ty(y));ctx.stroke();}
    const obs=getObstacles();
    conns.forEach(c=>{
      const si=placed.find(pg=>pg.instanceId===c.srcInstance),di=placed.find(pg=>pg.instanceId===c.dstInstance);
      if(!si||!di) return;
      const sd=allGear.find(g=>g.id===si.gearId),dd=allGear.find(g=>g.id===di.gearId);
      if(!sd||!dd) return;
      const sp_=sd.ports.find(p=>p.id===c.srcPort),dp_=dd.ports.find(p=>p.id===c.dstPort);
      if(!sp_||!dp_) return;
      const sp=getPortPos(si,sp_,allGear),dp2=getPortPos(di,dp_,allGear);
      const pts=orthoRoute(sp.x,sp.y,sp_.edge,dp2.x,dp2.y,dp_.edge,obs);
      const cmds=makePathCmds(pts,10);
      const expCmds=cmds.map(c2=>({...c2,pts:c2.pts.map(p=>({x:tx(p.x),y:ty(p.y)}))}));
      const col=CONN_COLORS[c.type];
      ctx.strokeStyle="#0d1117";ctx.lineWidth=8;drawCmds(ctx,expCmds);
      ctx.strokeStyle=col;ctx.lineWidth=2.5;drawCmds(ctx,expCmds);
      ctx.fillStyle=col;ctx.beginPath();ctx.arc(tx(dp2.x),ty(dp2.y),5,0,Math.PI*2);ctx.fill();
    });
    placed.forEach(pg=>{
      const def=allGear.find(g=>g.id===pg.gearId);if(!def) return;
      const x=tx(pg.xMM),y=ty(pg.yMM),w=def.wMM*EXP,h=def.dMM*EXP;
      const rot=(pg.rotation||0)*Math.PI/180;
      ctx.save();
      if(rot){ctx.translate(x+w/2,y+h/2);ctx.rotate(rot);ctx.translate(-(x+w/2),-(y+h/2));}
      ctx.fillStyle=def.color;ctx.strokeStyle=def.border;ctx.lineWidth=2;
      ctx.fillRect(x,y,w,h);ctx.strokeRect(x,y,w,h);
      const fs=Math.max(10,Math.min(18,w/(Math.max(def.name.length,1)*0.65)));
      ctx.fillStyle="#fff";ctx.font=`bold ${fs}px monospace`;
      ctx.textAlign="center";ctx.textBaseline="middle";
      if(def.name) ctx.fillText(def.name,x+w/2,y+h/2);
      ctx.font="9px monospace";ctx.fillStyle="#555";
      ctx.fillText(`${def.wMM}×${def.dMM}mm`,x+w/2,y+h-10);
      ctx.restore();
      def.ports.forEach(port=>{
        const pos=getPortPos(pg,port,allGear);
        const col=PORT_COLORS[port.type]||"#888";
        ctx.fillStyle="#0d1117";ctx.strokeStyle=col;ctx.lineWidth=1.5;
        ctx.beginPath();ctx.arc(tx(pos.x),ty(pos.y),4,0,Math.PI*2);ctx.fill();ctx.stroke();
      });
    });
    ctx.fillStyle="#fff";ctx.font="bold 16px monospace";ctx.textAlign="left";ctx.textBaseline="top";
    ctx.fillText(`STAGE DIAGRAM — ${curSetName}`,20,12);
    const a=document.createElement("a");a.href=cv.toDataURL("image/png");a.download="stage-diagram.png";a.click();
  },[placed,conns,getObstacles,allGear,curSetName]);

  const THUMB=0.18,TB_H=140;

  const pendingPreview=useMemo(()=>{
    if(!pending) return null;
    const dstEdge=inferEdge(pending.xMM,pending.yMM,mouse.x,mouse.y);
    const pts=orthoRoute(pending.xMM,pending.yMM,pending.portEdge||"back",mouse.x,mouse.y,dstEdge,[]);
    const cmds=makePathCmds(pts,8);
    return cmdsToSVG(cmds,x=>x*scale+pan.x,y=>y*scale+pan.y);
  },[pending,mouse,scale,pan]);


  return(
    <div style={{display:"flex",flexDirection:"column",width:"100vw",height:"100vh",
      background:"#0d1117",fontFamily:"monospace",color:"#e0e0e0",userSelect:"none"}}
      onMouseMove={onMouseMove} onMouseUp={onMouseUp}>

      {/* TOP BAR */}
      <div style={{display:"flex",alignItems:"center",gap:10,padding:"7px 14px",
        background:"#161b22",borderBottom:"1px solid #30363d",flexShrink:0,flexWrap:"wrap"}}>
        <span style={{fontWeight:"bold",fontSize:14,color:"#58a6ff"}}>🎛 Stage Planner</span>
        <PortLegend customPortTypes={customPortTypes}/>
        {pending&&(
          <span style={{fontSize:11,color:"#f0883e",background:"#2d1b00",padding:"2px 8px",borderRadius:4}}>
            🔌 Connecting {pending.portType} — click compatible port or ESC
          </span>
        )}
        {msg&&<span style={{fontSize:11,color:"#f85149",background:"#2d0d0d",padding:"2px 8px",borderRadius:4}}>{msg}</span>}
        <div style={{marginLeft:"auto",display:"flex",gap:8,alignItems:"center"}}>
          <span style={{fontSize:10,color:"#444"}}>
            {curSetName}
            {lastAutoTs&&<span style={{color:"#2ea043",marginLeft:6}}>
              ● autosaved {new Date(lastAutoTs).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}
            </span>}
          </span>
          <button onClick={function(){setShowMySet(function(s){return !s;});setShowSearch(false);setShowSets(false);setShowPacking(false);}}
            style={{background:showMySet?"#1f3a60":"#21262d",border:"1px solid "+(showMySet?"#58a6ff":"#30363d"),
              color:"#58a6ff",padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>
            📋 My Gear
          </button>
          <button onClick={function(){setShowSearch(function(s){return !s;});setShowMySet(false);setShowSets(false);setShowPacking(false);}}
            style={{background:showSearch?"#1f3a60":"#21262d",border:"1px solid "+(showSearch?"#58a6ff":"#30363d"),
              color:"#58a6ff",padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>
            🔍 Add Gear
          </button>
          <button onClick={function(){setShowSets(function(s){return !s;});setShowMySet(false);setShowSearch(false);setShowPacking(false);}}
            style={{background:showSets?"#1f3a60":"#21262d",border:"1px solid "+(showSets?"#58a6ff":"#30363d"),
              color:"#58a6ff",padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>
            💾 Sets
          </button>
          <button onClick={function(){setShowPacking(function(s){return !s;});setShowSignalFlow(false);setShowSets(false);setShowMySet(false);setShowSearch(false);}}
            style={{background:showPacking?"#1f3a60":"#21262d",border:"1px solid "+(showPacking?"#58a6ff":"#30363d"),
              color:"#58a6ff",padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>📦 Pack</button>
          {(function(){
            function isMixerDef(d){return d&&(d.category==="Mixer"||(d.ports&&d.ports.some(function(p){return /^ch/.test(p.id);}))||(d.name&&/mixer|tascam|mackie|behringer|allen.?heath|yamaha|soundcraft|midas/i.test(d.name)));}
            var target=null;
            if(selected){var si=placed.find(function(pg){return pg.instanceId===selected;});if(isMixerDef(si&&allGear.find(function(g){return g.id===si.gearId;}))){target=si;}}
            if(!target){target=placed.find(function(pg){return isMixerDef(allGear.find(function(g){return g.id===pg.gearId;}));});}
            if(!target) return null;
            return(
              <button onClick={function(){setMixerDiagram(target.instanceId);}}
                style={{background:mixerDiagram===target.instanceId?"#1f3a60":"#21262d",
                  border:"1px solid "+(mixerDiagram===target.instanceId?"#58a6ff":"#30363d"),
                  color:"#58a6ff",padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>📊 Channels</button>
            );
          })()}
          <button onClick={onOptimise}
            style={{background:"#21262d",border:"1px solid #30363d",color:"#58a6ff",
              padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>✨ Optimise</button>
          <button onClick={onExport}
            style={{background:"#238636",border:"1px solid #2ea043",color:"#fff",
              padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>📐 Export PNG</button>
          {selected&&(()=>{
            const selInst=placed.find(pg=>pg.instanceId===selected);
            const selDef=selInst?allGear.find(g=>g.id===selInst.gearId):null;
            const isMixer=selDef&&(selDef.category==="Mixer"||(selDef.ports&&selDef.ports.some(function(p){return /^ch\d/.test(p.id);}))||(selDef.name&&/mixer|tascam|mackie|behringer|allen.?heath|yamaha|soundcraft|midas/i.test(selDef.name)));
            const isMounted=!!(selInst&&selInst.mountedIn);
            const isRackItem=!!(selDef&&selDef.isRack);
            const rot=selInst?(selInst.rotation||0):0;
            return(
              <>
                {!isMounted&&!isRackItem&&(
                  <>
                    <button onClick={()=>onRotate(-5)}
                      style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
                        padding:"4px 8px",borderRadius:6,cursor:"pointer",fontSize:13}}>↺</button>
                    <span style={{fontSize:10,color:"#555",minWidth:28,textAlign:"center"}}>{rot}°</span>
                    <button onClick={()=>onRotate(5)}
                      style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
                        padding:"4px 8px",borderRadius:6,cursor:"pointer",fontSize:13}}>↻</button>
                  </>
                )}
                {isRackItem&&(
                  <>
                    <button onClick={()=>onRotate(-5)}
                      style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
                        padding:"4px 8px",borderRadius:6,cursor:"pointer",fontSize:13}}>↺</button>
                    <span style={{fontSize:10,color:"#555",minWidth:28,textAlign:"center"}}>{rot}°</span>
                    <button onClick={()=>onRotate(5)}
                      style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
                        padding:"4px 8px",borderRadius:6,cursor:"pointer",fontSize:13}}>↻</button>
                  </>
                )}
                {isMounted&&(
                  <span style={{fontSize:10,color:"#58a6ff",background:"#1f3a60",
                    padding:"2px 8px",borderRadius:4}}>📦 In rack — drag to eject</span>
                )}
                <button onClick={function(){setShowSignalFlow(function(s){return !s;});setShowPacking(false);}}
                  style={{background:showSignalFlow?"#1f2a3a":"#21262d",
                    border:"1px solid "+(showSignalFlow?"#58a6ff":"#30363d"),
                    color:"#58a6ff",padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>
                  🔀 Signal Flow
                </button>
                {isMixer&&(
                  <button onClick={()=>setMixerDiagram(selected)}
                    style={{background:"#1f3a60",border:"1px solid #58a6ff",color:"#58a6ff",
                      padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>📊 Channels</button>
                )}
                <button onClick={deleteSelected}
                  style={{background:"#6e1a1a",border:"1px solid #c62828",color:"#fff",
                    padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>🗑 Remove</button>
              </>
            );
          })()}
          <button onClick={()=>{setScale(0.28);setPan({x:80,y:80});}}
            style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
              padding:"4px 12px",borderRadius:6,cursor:"pointer",fontSize:11}}>⌂ Reset</button>
        </div>
      </div>

      {/* STAGE */}
      <div ref={stageRef} style={{flex:1,position:"relative",overflow:"hidden",
        cursor:(panState&&panState.moved)?"grabbing":dragging?"grabbing":"default"}}
        onMouseDown={onStageMDown}>
        <svg width="100%" height="100%" style={{display:"block"}}
          onDoubleClick={function(e){
            var rect=stageRef.current?stageRef.current.getBoundingClientRect():{left:0,top:0};
            var mm={x:(e.clientX-rect.left-pan.x)/scale,y:(e.clientY-rect.top-pan.y)/scale};
            setNotes(function(prev){return [...prev,{id:"n"+Date.now(),xMM:mm.x,yMM:mm.y,text:"",color:"#2a2200"}];});
          }}>
          <defs>
            <pattern id="g100" width={100*scale} height={100*scale} patternUnits="userSpaceOnUse"
              x={pan.x%(100*scale)} y={pan.y%(100*scale)}>
              <path d={`M${100*scale} 0 L0 0 0 ${100*scale}`} fill="none" stroke="#1c2030" strokeWidth="0.5"/>
            </pattern>
            <pattern id="g500" width={500*scale} height={500*scale} patternUnits="userSpaceOnUse"
              x={pan.x%(500*scale)} y={pan.y%(500*scale)}>
              <path d={`M${500*scale} 0 L0 0 0 ${500*scale}`} fill="none" stroke="#252a3a" strokeWidth="1"/>
            </pattern>
            {/* Signal flow arrowhead markers */}
            <marker id="arrowAudio" markerWidth={9} markerHeight={9} refX={7} refY={4.5} orient="auto">
              <path d="M0,1 L0,8 L8,4.5 z" fill="#f97316" opacity={0.85}/>
            </marker>
            <marker id="arrowMidi" markerWidth={9} markerHeight={9} refX={7} refY={4.5} orient="auto">
              <path d="M0,1 L0,8 L8,4.5 z" fill="#a855f7" opacity={0.85}/>
            </marker>
            <marker id="arrowCV" markerWidth={9} markerHeight={9} refX={7} refY={4.5} orient="auto">
              <path d="M0,1 L0,8 L8,4.5 z" fill="#eab308" opacity={0.85}/>
            </marker>
            <marker id="arrowCustom" markerWidth={9} markerHeight={9} refX={7} refY={4.5} orient="auto">
              <path d="M0,1 L0,8 L8,4.5 z" fill="#e0e0e0" opacity={0.85}/>
            </marker>
          </defs>
          <rect width="100%" height="100%" fill="url(#g100)"/>
          <rect width="100%" height="100%" fill="url(#g500)" opacity="0.8"/>
          <text x={14} y={28} fill="#333" fontSize={10} fontFamily="monospace">
            {`100mm grid · scale ${(scale*1000).toFixed(0)}px/m · drag canvas to pan · scroll to zoom`}
          </text>
          {placed.length===0&&(
            <text x="50%" y="45%" textAnchor="middle" fill="#2a3040" fontSize={22} fontFamily="monospace">
              drag gear from the bar below to place on stage
            </text>
          )}

          {/* CONNECTIONS */}
          {conns.map(c=>{
            const si=placed.find(pg=>pg.instanceId===c.srcInstance);
            const di=placed.find(pg=>pg.instanceId===c.dstInstance);
            if(!si||!di) return null;
            const sd=allGear.find(g=>g.id===si.gearId),dd=allGear.find(g=>g.id===di.gearId);
            if(!sd||!dd) return null;
            const sp_=sd.ports.find(p=>p.id===c.srcPort),dp_=dd.ports.find(p=>p.id===c.dstPort);
            if(!sp_||!dp_) return null;
            const sp=getPortPos(si,sp_,allGear),dp2=getPortPos(di,dp_,allGear);
            const obs=getObstacles([c.srcInstance,c.dstInstance]);
            const pts=orthoRoute(sp.x,sp.y,sp_.edge,dp2.x,dp2.y,dp_.edge,obs);
            const cmds=makePathCmds(pts,10);
            const svgPath=cmdsToSVG(cmds,x=>x*scale+pan.x,y=>y*scale+pan.y);
            const col=CONN_COLORS[c.type];
            const connLabel=`${sd.name} · ${sp_.label} → ${dd.name} · ${dp_.label} (${c.type})`;
            return(
              <g key={c.id} style={{cursor:"pointer"}} onClick={e=>onConnClick(e,c.id)}
                onMouseEnter={function(e){
                  var rect=stageRef.current?stageRef.current.getBoundingClientRect():{left:0,top:0};
                  setTooltip({x:e.clientX-rect.left,y:e.clientY-rect.top-18,text:connLabel});
                }}
                onMouseLeave={function(){setTooltip(null);}}>
                <path d={svgPath} fill="none" stroke="transparent" strokeWidth={14}/>
                <path d={svgPath} fill="none" stroke="#0d1117" strokeWidth={8}/>
                <path d={svgPath} fill="none" stroke={col} strokeWidth={2}/>
                <circle cx={dp2.x*scale+pan.x} cy={dp2.y*scale+pan.y} r={4} fill={col}/>
              </g>
            );
          })}

          {/* PENDING preview */}
          {pendingPreview&&(()=>{
            const col=CONN_COLORS[pending.portType.startsWith("audio")?"audio":pending.portType.startsWith("cv")?"cv":"midi"];
            return(
              <path d={pendingPreview} fill="none" stroke={col}
                strokeWidth={2} strokeDasharray="6,4" opacity={0.75}/>
            );
          })()}

          {/* PASS 1 — RACK BACKGROUNDS */}
          {placed.map(pg=>{
            const def=allGear.find(g=>g.id===pg.gearId);
            if(!def||!def.isRack) return null;
            const x=pg.xMM*scale+pan.x, y=pg.yMM*scale+pan.y;
            const w=def.wMM*scale, h=def.dMM*scale;
            const isSel=selected===pg.instanceId;
            const topH=RACK_TOP_MM*scale, uH=RACK_U*scale;
            const rackRot=pg.rotation||0;
            const rcx=x+w/2, rcy=y+h/2;
            const rackTransform=rackRot?`rotate(${rackRot},${rcx},${rcy})`:undefined;
            return(
              <g key={pg.instanceId} transform={rackTransform}
                style={{cursor:(dragging&&dragging.instanceId===pg.instanceId)?"grabbing":"grab"}}
                onDoubleClick={function(e){e.stopPropagation();}}>
                {isSel&&<rect x={x-4} y={y-4} width={w+8} height={h+8} fill="none"
                  stroke="#58a6ff" strokeWidth={2} rx={3} opacity={0.5}/>}
                <rect x={x} y={y} width={w} height={h}
                  fill={def.color} stroke={isSel?'#58a6ff':def.border} strokeWidth={isSel?2:1.5} rx={2}
                  onMouseDown={e=>onGearDown(e,pg.instanceId)}/>
                {/* Top/bottom panels */}
                <rect x={x} y={y} width={w} height={topH} fill="#0d1117" opacity={0.6} style={{pointerEvents:"none"}}/>
                <rect x={x} y={y+h-topH} width={w} height={topH} fill="#0d1117" opacity={0.6} style={{pointerEvents:"none"}}/>
                {/* Slot dividers */}
                {Array.from({length:def.totalU+1},(_,i)=>(
                  <line key={i} x1={x} y1={y+topH+i*uH} x2={x+w} y2={y+topH+i*uH}
                    stroke="#1e2535" strokeWidth={0.7} style={{pointerEvents:"none"}}/>
                ))}
                {/* U labels */}
                {Array.from({length:def.totalU},(_,i)=>(
                  <text key={i} x={x+6} y={y+topH+(i+0.5)*uH}
                    fill="#2a3a4a" fontSize={Math.max(5,Math.min(9,uH*0.3))}
                    fontFamily="monospace" dominantBaseline="middle"
                    style={{pointerEvents:"none"}}>{i+1}</text>
                ))}
                <text x={x+w/2} y={y+topH/2} textAnchor="middle" dominantBaseline="middle"
                  fill="#3a4a5a" fontSize={9} fontFamily="monospace"
                  style={{pointerEvents:"none"}}>{def.name}</text>
                {rackRot!==0&&(
                  <text x={x+w-4} y={y+12} textAnchor="end" dominantBaseline="middle"
                    fill="#58a6ff" fontSize={8} fontFamily="monospace"
                    style={{pointerEvents:"none"}}>{rackRot}°</text>
                )}
              </g>
            );
          })}

          {/* PASS 2 — GEAR (non-rack, rendered on top) */}
          {placed.map(pg=>{
            const def=allGear.find(g=>g.id===pg.gearId); if(!def||def.isRack) return null;
            const isMounted=!!pg.mountedIn;
            // Mounted gear fills its rack slot visually
            const dispW=(isMounted?RACK_INNER_W:def.wMM)*scale;
            const dispH=(isMounted?(def.rackU||1)*RACK_U:def.dMM)*scale;
            const x=pg.xMM*scale+pan.x, y=pg.yMM*scale+pan.y;
            const w=dispW, h=dispH;
            const fs=Math.max(7,Math.min(14,w/(Math.max(def.name.length,1)*0.7)));
            const isSel=selected===pg.instanceId;
            const rot=pg.rotation||0;
            const cx=x+w/2, cy=y+h/2;
            const rotTransform=rot?`rotate(${rot},${cx},${cy})`:undefined;
            return(
              <g key={pg.instanceId} onDoubleClick={function(e){e.stopPropagation();}}>
                {/* Rotated body: rect + labels */}
                <g transform={rotTransform}
                  style={{cursor:(dragging&&dragging.instanceId===pg.instanceId)?"grabbing":"grab"}}>
                  {isSel&&<rect x={x-4} y={y-4} width={w+8} height={h+8} fill="none"
                    stroke="#58a6ff" strokeWidth={2} rx={3} opacity={0.5}/>}
                  <rect x={x} y={y} width={w} height={h}
                    fill={def.color} stroke={def.border} strokeWidth={isSel?2:1.5} rx={2}
                    onMouseDown={e=>onGearDown(e,pg.instanceId)}/>
                  {def.name&&(
                    <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle"
                      fill="#fff" fontSize={fs} fontFamily="monospace" fontWeight="bold"
                      style={{pointerEvents:"none"}}>{def.name}</text>
                  )}
                  {!isMounted&&(
                    <text x={cx} y={y+h-7} textAnchor="middle" dominantBaseline="middle"
                      fill="#444" fontSize={Math.max(6,fs*0.65)} fontFamily="monospace"
                      style={{pointerEvents:"none"}}>{def.wMM}×{def.dMM}mm</text>
                  )}
                  {isMounted&&(
                    <text x={x+w-5} y={y+h/2} textAnchor="end" dominantBaseline="middle"
                      fill="#2a3a4a" fontSize={Math.max(6,Math.min(9,h*0.25))} fontFamily="monospace"
                      style={{pointerEvents:"none"}}>{def.rackU}U</text>
                  )}
                  {rot!==0&&(
                    <text x={x+w-3} y={y+9} textAnchor="end" dominantBaseline="middle"
                      fill="#58a6ff" fontSize={7} fontFamily="monospace"
                      style={{pointerEvents:"none"}}>{rot}°</text>
                  )}
                </g>
                {/* Port circles at rotated world positions */}
                {def.ports.map(port=>{
                  const pos=getPortPos(pg,port,allGear);
                  const px=pos.x*scale+pan.x,py=pos.y*scale+pan.y;
                  const col=PORT_COLORS[port.type]||"#888";
                  const isActive=pending&&pending.instanceId===pg.instanceId&&pending.portId===port.id;
                  const canLink=pending&&pending.instanceId!==pg.instanceId;
                  return(
                    <g key={port.id}>
                      {canLink&&<circle cx={px} cy={py} r={10} fill={col} opacity={0.18}/>}
                      <circle cx={px} cy={py} r={5}
                        fill={isActive?col:"#0d1117"} stroke={col} strokeWidth={isActive?2.5:1.5}
                        style={{cursor:"pointer"}}
                        onMouseDown={e=>e.stopPropagation()}
                        onClick={e=>onPortClick(e,pg.instanceId,port.id,port.type)}
                        onMouseEnter={()=>{
                          var conn=conns.find(function(c){
                            return (c.srcInstance===pg.instanceId&&c.srcPort===port.id)||
                                   (c.dstInstance===pg.instanceId&&c.dstPort===port.id);
                          });
                          var text;
                          if(conn){
                            var otherInst=conn.srcInstance===pg.instanceId?conn.dstInstance:conn.srcInstance;
                            var otherPort=conn.srcInstance===pg.instanceId?conn.dstPort:conn.srcPort;
                            var otherPg=placed.find(function(p){return p.instanceId===otherInst;});
                            var otherDef=otherPg?allGear.find(function(g){return g.id===otherPg.gearId;}):null;
                            var otherPortDef=otherDef?otherDef.ports.find(function(p){return p.id===otherPort;}):null;
                            var otherLabel=otherDef?(otherDef.name+(otherPortDef?" · "+otherPortDef.label:"")):"?";
                            text=`${def.name} · ${port.label} → ${otherLabel} (${conn.type})`;
                          } else {
                            text=`${def.name||"Breakout"} · ${port.label} (${port.type}) — unconnected`;
                          }
                          setTooltip({x:px,y:py-20,text});
                        }}
                        onMouseLeave={()=>setTooltip(null)}/>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* SIGNAL FLOW OVERLAY */}
          {showSignalFlow&&selected&&(()=>{
            var selInst=placed.find(function(pg){return pg.instanceId===selected;});
            if(!selInst) return null;
            var flowConns=conns.filter(function(c){return c.srcInstance===selected||c.dstInstance===selected;});
            var connectedIds=new Set([selected]);
            flowConns.forEach(function(c){connectedIds.add(c.srcInstance);connectedIds.add(c.dstInstance);});
            var obs=getObstacles([selected]);
            return(
              <g style={{pointerEvents:"none"}}>
                {/* Dim non-connected gear */}
                {placed.map(function(pg){
                  if(connectedIds.has(pg.instanceId)) return null;
                  var def=allGear.find(function(g){return g.id===pg.gearId;}); if(!def) return null;
                  var x=pg.xMM*scale+pan.x,y=pg.yMM*scale+pan.y;
                  var w=(pg.mountedIn?RACK_INNER_W:def.wMM)*scale,h=(pg.mountedIn?(def.rackU||1)*RACK_U:def.dMM)*scale;
                  return<rect key={pg.instanceId} x={x} y={y} width={w} height={h} fill="#0d1117" opacity={0.75} rx={2}/>;
                })}
                {/* Glow paths with arrows on traced connections */}
                {flowConns.map(function(c){
                  var si=placed.find(function(pg){return pg.instanceId===c.srcInstance;});
                  var di=placed.find(function(pg){return pg.instanceId===c.dstInstance;});
                  if(!si||!di) return null;
                  var sd=allGear.find(function(g){return g.id===si.gearId;}),dd=allGear.find(function(g){return g.id===di.gearId;});
                  if(!sd||!dd) return null;
                  var sp_=sd.ports.find(function(p){return p.id===c.srcPort;}),dp_=dd.ports.find(function(p){return p.id===c.dstPort;});
                  if(!sp_||!dp_) return null;
                  var sp=getPortPos(si,sp_,allGear),dp2=getPortPos(di,dp_,allGear);
                  var pts=orthoRoute(sp.x,sp.y,sp_.edge,dp2.x,dp2.y,dp_.edge,obs);
                  var cmds=makePathCmds(pts,10);
                  var svgPath=cmdsToSVG(cmds,function(x){return x*scale+pan.x;},function(y){return y*scale+pan.y;});
                  var col=CONN_COLORS[c.type];
                  var markerId=c.type==="audio"?"url(#arrowAudio)":c.type==="cv"?"url(#arrowCV)":c.type==="midi"?"url(#arrowMidi)":"url(#arrowCustom)";
                  return(
                    <g key={c.id}>
                      <path d={svgPath} fill="none" stroke={col} strokeWidth={14} opacity={0.06}/>
                      <path d={svgPath} fill="none" stroke={col} strokeWidth={7} opacity={0.12}/>
                      <path d={svgPath} fill="none" stroke={col} strokeWidth={2.5} opacity={0.95} markerEnd={markerId}/>
                    </g>
                  );
                })}
                {/* Bright border on connected gear */}
                {placed.map(function(pg){
                  if(!connectedIds.has(pg.instanceId)||pg.instanceId===selected) return null;
                  var def=allGear.find(function(g){return g.id===pg.gearId;}); if(!def) return null;
                  var x=pg.xMM*scale+pan.x,y=pg.yMM*scale+pan.y;
                  var w=(pg.mountedIn?RACK_INNER_W:def.wMM)*scale,h=(pg.mountedIn?(def.rackU||1)*RACK_U:def.dMM)*scale;
                  return<rect key={pg.instanceId} x={x-2} y={y-2} width={w+4} height={h+4} fill="none"
                    stroke="#58a6ff" strokeWidth={1.5} rx={3} opacity={0.6}/>;
                })}
              </g>
            );
          })()}

          {/* Tooltip */}
          {tooltip&&(
            <g>
              <rect x={tooltip.x-4} y={tooltip.y-13} width={tooltip.text.length*6.2+8} height={17}
                fill="#1c2128" stroke="#30363d" rx={3}/>
              <text x={tooltip.x} y={tooltip.y} fill="#e0e0e0" fontSize={11} fontFamily="monospace">
                {tooltip.text}
              </text>
            </g>
          )}

          {/* Toolbar drag ghost */}
          {tbDrag&&(()=>{
            const def=allGear.find(g=>g.id===tbDrag.gearId); if(!def) return null;
            return<rect x={tbDrag.screenX-def.wMM*scale/2} y={tbDrag.screenY-def.dMM*scale/2}
              width={def.wMM*scale} height={def.dMM*scale}
              fill={def.color} stroke={def.border} strokeWidth={1.5} rx={2} opacity={0.55}
              style={{pointerEvents:"none"}}/>;
          })()}
        </svg>

        {/* STICKY NOTES */}
        {notes.map(function(note){
          var sx=note.xMM*scale+pan.x, sy=note.yMM*scale+pan.y;
          var NOTE_COLORS={
            "#2a2200":"#b8860b","#2a0d15":"#e91e63","#0d2225":"#00bcd4","#1a0d24":"#9c27b0"
          };
          var accent=NOTE_COLORS[note.color]||"#b8860b";
          return(
            <div key={note.id}
              style={{position:"absolute",left:sx,top:sy,width:160,minHeight:90,
                background:note.color,border:"1px solid "+accent,borderRadius:5,
                boxShadow:"0 4px 14px #000a",zIndex:20,display:"flex",flexDirection:"column",
                fontSize:11,fontFamily:"monospace"}}>
              {/* drag handle + controls */}
              <div style={{display:"flex",alignItems:"center",gap:4,padding:"3px 5px",
                background:"rgba(0,0,0,0.25)",borderRadius:"4px 4px 0 0",cursor:"grab",userSelect:"none"}}
                onMouseDown={function(e){
                  e.stopPropagation();
                  var rect=stageRef.current?stageRef.current.getBoundingClientRect():{left:0,top:0};
                  var offX=e.clientX-rect.left-sx, offY=e.clientY-rect.top-sy;
                  setNoteDrag({noteId:note.id,offX:offX,offY:offY});
                }}>
                <span style={{flex:1,fontSize:9,color:accent,letterSpacing:1}}>✎ NOTE</span>
                {/* colour swatches */}
                {["#2a2200","#2a0d15","#0d2225","#1a0d24"].map(function(col){
                  return(
                    <div key={col} onClick={function(e){e.stopPropagation();
                      setNotes(function(prev){return prev.map(function(n){return n.id===note.id?{...n,color:col}:n;});});}}
                      style={{width:8,height:8,borderRadius:"50%",background:NOTE_COLORS[col]||col,cursor:"pointer",
                        outline:note.color===col?"2px solid #fff":"none",outlineOffset:1}}/>
                  );
                })}
                <span onClick={function(e){e.stopPropagation();
                  setNotes(function(prev){return prev.filter(function(n){return n.id!==note.id;});});}}
                  style={{cursor:"pointer",color:"#888",fontSize:13,lineHeight:1,padding:"0 1px"}}>×</span>
              </div>
              {/* textarea */}
              <textarea
                value={note.text}
                placeholder="Type a note…"
                onChange={function(e){
                  var val=e.target.value;
                  setNotes(function(prev){return prev.map(function(n){return n.id===note.id?{...n,text:val}:n;});});
                }}
                onMouseDown={function(e){e.stopPropagation();}}
                onClick={function(e){e.stopPropagation();}}
                style={{flex:1,background:"transparent",border:"none",resize:"none",
                  color:"#ddd",padding:"6px 7px",fontSize:11,fontFamily:"monospace",
                  outline:"none",minHeight:60,lineHeight:1.4}}/>
            </div>
          );
        })}

        {/* Optimisation panel */}
        {showSugg&&(
          <div onMouseDown={e=>e.stopPropagation()}
            style={{position:"absolute",top:14,right:showSearch?334:14,width:360,maxHeight:520,
              overflowY:"auto",background:"#161b22",border:"1px solid #30363d",
              borderRadius:8,padding:16,fontSize:12,lineHeight:1.65,zIndex:10}}>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}>
              <span style={{fontWeight:"bold",color:"#58a6ff"}}>✨ Optimisation</span>
              <button onClick={()=>setShowSugg(false)}
                style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18,lineHeight:1}}>×</button>
            </div>
            {sugg.map((s,i)=>(
              <div key={i} style={{marginBottom:8,padding:"8px 10px",
                background:"#0d1117",borderRadius:6,borderLeft:"3px solid #58a6ff"}}>{s}</div>
            ))}
          </div>
        )}

        {/* Mixer diagram panel */}
        {mixerDiagram&&(()=>{
          const mixInst=placed.find(pg=>pg.instanceId===mixerDiagram);
          const mixDefRaw=mixInst?allGear.find(g=>g.id===mixInst.gearId):null;
          if(!mixInst||!mixDefRaw) return null;
          var mixDef=mixDefRaw;
          if(!mixDefRaw.ports.some(function(p){return /^ch/.test(p.id);})){
            var fallback=allGear.find(function(g){return g.name===mixDefRaw.name&&g.ports&&g.ports.some(function(p){return /^ch/.test(p.id);});});
            if(fallback) mixDef=fallback;
          }
          return(
            <MixerDiagramPanel
              mixerInst={mixInst} mixerDef={mixDef} mixerDefActual={mixDefRaw}
              conns={conns} placed={placed} allGear={allGear}
              onClose={()=>setMixerDiagram(null)}/>
          );
        })()}

        {/* Packing list */}
        {showPacking&&(
          <PackingListPanel placed={placed} conns={conns} allGear={allGear}
            onClose={function(){setShowPacking(false);}}/>
        )}

        {/* Signal flow */}
        {showSignalFlow&&(()=>{
          var selInst=placed.find(function(pg){return pg.instanceId===selected;});
          var selDef=selInst?allGear.find(function(g){return g.id===selInst.gearId;}):null;
          return(
            <SignalFlowPanel selInst={selInst} selDef={selDef}
              conns={conns} placed={placed} allGear={allGear}
              onClose={function(){setShowSignalFlow(false);}}/>
          );
        })()}

        {/* Sets panel */}
        {showSets&&(
          <SetsPanel savedSets={savedSets} currentName={curSetName}
            onSave={saveSet} onLoad={loadSet} onDelete={deleteSet}
            onExportJSON={exportSetJSON} onImportJSON={importSetJSON}
            onClose={()=>setShowSets(false)}/>
        )}

        {/* My Set panel */}
        {showMySet&&(
          <MySetPanel allGear={allGear} mySetIds={mySetIds}
            onToggle={id=>setMySetIds(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);return n;})}
            onSelectAll={()=>setMySetIds(new Set(allGear.map(g=>g.id)))}
            onDeselectAll={()=>setMySetIds(new Set())}
            onResize={onResize} sizeOverrides={sizeOverrides}
            customPortTypes={customPortTypes}
            onAddCustomPortType={onAddCustomPortType}
            onDeleteCustomPortType={onDeleteCustomPortType}
            onClose={()=>setShowMySet(false)}/>
        )}

        {/* Search panel */}
        {showSearch&&(
          <GearSearchPanel allGear={allGear} onAdd={onAddFromSearch} onClose={()=>setShowSearch(false)}/>
        )}
      </div>

      {/* TOOLBAR */}
      <div style={{height:TB_H,background:"#161b22",borderTop:"1px solid #30363d",
        display:"flex",alignItems:"center",gap:14,padding:"0 16px",
        overflowX:"auto",overflowY:"hidden",flexShrink:0}}>
        <span style={{fontSize:10,color:"#8b949e",flexShrink:0,writingMode:"vertical-rl",
          transform:"rotate(180deg)",letterSpacing:2}}>GEAR</span>
        {toolbarGear.length>0&&(
          <button onClick={()=>setMySetIds(new Set())}
            style={{flexShrink:0,background:"none",border:"1px solid #30363d",color:"#444",
              borderRadius:4,padding:"2px 8px",cursor:"pointer",fontSize:10,whiteSpace:"nowrap"}}
            title="Clear all gear from toolbar">✕ Clear</button>
        )}
        {toolbarGear.length===0&&(
          <span style={{fontSize:11,color:"#444",fontStyle:"italic"}}>
            No gear selected — open My Gear to add items
          </span>
        )}
        {toolbarGear.map(def=>{
          const tw=Math.max(30,def.wMM*THUMB),th=Math.max(20,def.dMM*THUMB);
          return(
            <div key={def.id}
              onMouseDown={e=>{e.preventDefault();setTbDrag({gearId:def.id,screenX:e.clientX,screenY:e.clientY});}}
              style={{flexShrink:0,cursor:"grab",display:"flex",flexDirection:"column",alignItems:"center",gap:2}}>
              <svg width={tw} height={th} style={{display:"block"}}>
                <rect width={tw} height={th} fill={def.color} stroke={def.border} strokeWidth={1.5} rx={2}/>
                {(()=>{
                  const fs=Math.max(5,Math.min(10,tw/(Math.max(def.name.length,1)*0.7)));
                  return def.name?<text x={tw/2} y={th/2} textAnchor="middle" dominantBaseline="middle"
                    fill="#fff" fontSize={fs} fontFamily="monospace" fontWeight="bold">{def.name}</text>:null;
                })()}
                {def.ports.map(port=>{
                  let px,py;
                  switch(port.edge){
                    case"back":  px=port.frac*tw;py=0;break;
                    case"front": px=port.frac*tw;py=th;break;
                    case"left":  px=0;py=port.frac*th;break;
                    case"right": px=tw;py=port.frac*th;break;
                    default: return null;
                  }
                  return<circle key={port.id} cx={px} cy={py} r={2}
                    fill="#0d1117" stroke={PORT_COLORS[port.type]||"#888"} strokeWidth={1}/>;
                })}
              </svg>
              <span style={{fontSize:8,color:customGear.find(g=>g.id===def.id)?"#58a6ff":"#555",
                textAlign:"center",maxWidth:tw+10,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                {def.wMM}×{def.dMM}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(StagePlanner));
