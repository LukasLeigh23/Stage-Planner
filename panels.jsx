// ── CATEGORY COLOURS ──────────────────────────────────────────────────────────
const CAT_COLORS={
  "Synth":"#1e3a5f","Drum Machine":"#3a1e1e","Sampler":"#1e3a1e","Effects":"#1e1e3a",
  "Loop Station":"#1e1e3a","Mixer":"#3a1e0d","Audio Interface":"#1a1a1a",
  "Controller":"#2a1a2a","Synth/Sampler":"#1e2a1e","Pad Controller":"#1e1e1e",
  "Sequencer":"#1e2a0a","MIDI Utility":"#0a2a2a","Custom":"#1a1a2a",
};

// ── GEAR SEARCH PANEL ─────────────────────────────────────────────────────────
function GearSearchPanel({allGear,onAdd,onClose}){
  var [query,setQuery]=useState("");
  var [tab,setTab]=useState("local");
  var [webResults,setWebResults]=useState([]);
  var [searching,setSearching]=useState(false);
  var [confirmForm,setConfirmForm]=useState(null);
  var [searchErr,setSearchErr]=useState(null);
  var [showManual,setShowManual]=useState(false);
  var [manual,setManual]=useState({name:"",wMM:"",dMM:"",color:"#1a1a2a",border:"#3b82f6",
    ports:{ai:false,aol:false,aor:false,mi:false,mo:false,mt:false}});
  var inputRef=useRef(null);
  useEffect(function(){if(inputRef.current) inputRef.current.focus();},[]);

  var localSearchable=GEAR_LIBRARY.slice();
  var localResults=useMemo(function(){
    if(!query.trim()) return localSearchable.slice(0,20);
    var q=query.toLowerCase();
    return localSearchable.filter(function(g){
      return g.name.toLowerCase().includes(q)||(g.category?g.category.toLowerCase().includes(q):false);
    }).slice(0,20);
  },[query,localSearchable]);

  // Keywords that indicate a result is music gear
  var MUSIC_KW=["synthesizer","synth","drum machine","sampler","keyboard","midi","audio interface",
    "effects","pedal","mixer","amplifier","sequencer","compressor","reverb","delay","modular",
    "eurorack","oscillator","analog","digital audio","workstation","groovebox","drum pad",
    "looper","preamp","equalizer","distortion","arpeggiator","polyphonic","monophonic"];

  function isMusicGear(title,snippet){
    var hay=(title+" "+snippet).toLowerCase();
    return MUSIC_KW.some(function(kw){ return hay.includes(kw); });
  }

  function doWebSearch(){
    if(!query.trim()) return;
    setSearching(true); setSearchErr(null); setWebResults([]);
    // OpenSearch returns tighter title matches than full-text search
    fetch("https://en.wikipedia.org/w/api.php?action=opensearch&search="+encodeURIComponent(query)+"&limit=12&redirects=resolve&format=json&origin=*")
      .then(function(r){ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
      .then(function(d){
        // OpenSearch returns [query, [titles], [descriptions], [urls]]
        var titles=d[1]||[], descs=d[2]||[];
        var results=[];
        titles.forEach(function(title,i){
          results.push({id:"os_"+i, title:title, snippet:descs[i]||"", titleForFetch:title});
        });
        // Filter to music gear; if filter removes everything, show all so user isn't left blank
        var filtered=results.filter(function(r){ return isMusicGear(r.title,r.snippet); });
        var final=filtered.length?filtered:results;
        setWebResults(final.slice(0,8));
        if(!final.length) setSearchErr("No results found. Try a different name or brand.");
      })
      .catch(function(){ setSearchErr("Search failed — check your connection."); })
      .finally(function(){ setSearching(false); });
  }

  function fetchAndConfirm(r){
    setSearching(true);
    // Request both the intro text (for ports) AND raw wikitext (for infobox dimensions) in one call
    fetch("https://en.wikipedia.org/w/api.php?action=query&titles="+encodeURIComponent(r.titleForFetch||r.title)+"&prop=extracts|revisions&exintro=1&explaintext=1&rvprop=content&rvslots=main&format=json&origin=*")
      .then(function(res){ return res.json(); })
      .then(function(data){
        var pages=data.query&&data.query.pages;
        var page=pages&&pages[Object.keys(pages)[0]];
        var extract=page?(page.extract||r.snippet||""):(r.snippet||"");
        // Pull raw wikitext from the revisions slot
        var wikitext="";
        if(page&&page.revisions&&page.revisions[0]){
          var slot=page.revisions[0].slots&&page.revisions[0].slots.main;
          wikitext=slot?(slot["*"]||slot.content||""):(page.revisions[0]["*"]||"");
        }
        // Wikitext infobox has richer dimension data — try it first
        var dims=extractDims(wikitext)||extractDims(extract);
        var ports=inferPorts(extract+" "+wikitext);
        setConfirmForm({name:r.title,wMM:(dims&&dims.wMM)||"",dMM:(dims&&dims.dMM)||"",
          color:"#1a1a2a",border:"#3b82f6",ports:ports,snippet:extract.slice(0,280)});
      })
      .catch(function(){
        setConfirmForm({name:r.title,wMM:"",dMM:"",color:"#1a1a2a",border:"#3b82f6",
          ports:{ai:false,aol:false,aor:false,mi:false,mo:false,mt:false},snippet:""});
      })
      .finally(function(){ setSearching(false); });
  }

  function extractDims(text){
    if(!text) return null;
    // Wikitext {{convert|537|mm|...}} — collect all mm convert values in order
    var converts=[];
    var convRe=/\{\{convert\|(\d+(?:\.\d+)?)\|mm/gi;
    var cm;
    while((cm=convRe.exec(text))!==null) converts.push(parseFloat(cm[1]));
    if(converts.length>=2) return{wMM:Math.round(converts[0]),dMM:Math.round(converts[1])};

    // Wikitext infobox field: | dimensions = 537 mm × 270 mm × 96 mm
    var wt=text.match(/dimensions\s*=\s*[^|\n]*?(\d+(?:\.\d+)?)\s*mm[^|\n]*?(\d+(?:\.\d+)?)\s*mm/i);
    if(wt) return{wMM:Math.round(parseFloat(wt[1])),dMM:Math.round(parseFloat(wt[2]))};

    // Wikitext separate width/depth fields
    var ww=text.match(/\|\s*width\s*=\s*(\d+(?:\.\d+)?)/i);
    var wd=text.match(/\|\s*depth\s*=\s*(\d+(?:\.\d+)?)/i);
    if(ww&&wd) return{wMM:Math.round(parseFloat(ww[1])),dMM:Math.round(parseFloat(wd[1]))};

    // Plain text: 537 mm × 270 mm  or  537mm x 270mm
    var mm=text.match(/(\d{3,4}(?:\.\d+)?)\s*mm\s*[x\u00D7]\s*(\d{2,4}(?:\.\d+)?)\s*mm/i);
    if(mm) return{wMM:Math.round(parseFloat(mm[1])),dMM:Math.round(parseFloat(mm[2]))};

    // Centimetres
    var c=text.match(/(\d{2,3}(?:\.\d+)?)\s*cm\s*[x\u00D7]\s*(\d{2,3}(?:\.\d+)?)\s*cm/i);
    if(c) return{wMM:Math.round(parseFloat(c[1])*10),dMM:Math.round(parseFloat(c[2])*10)};

    return null;
  }
  function inferPorts(text){
    var t=text.toLowerCase();
    return{
      ai: t.includes("audio in")||t.includes("line in")||t.includes("audio input"),
      aol:t.includes("audio out")||t.includes("line out")||t.includes("stereo out")||t.includes("audio output"),
      aor:t.includes("stereo")&&(t.includes("audio out")||t.includes("line out")),
      mi: t.includes("midi in")||t.includes("midi input"),
      mo: t.includes("midi out")||t.includes("midi output"),
      mt: t.includes("midi thru")||t.includes("midi through"),
    };
  }
  function buildPorts(pf){
    var p=[];
    if(pf.ai)  p.push({id:"ai", label:"Audio In", type:"audio-in",  edge:"back",frac:0.30});
    if(pf.aol) p.push({id:"aol",label:"Out L",    type:"audio-out", edge:"back",frac:0.50});
    if(pf.aor) p.push({id:"aor",label:"Out R",    type:"audio-out", edge:"back",frac:0.58});
    if(pf.mi)  p.push({id:"mi", label:"MIDI In",  type:"midi-in",   edge:"back",frac:0.70});
    if(pf.mo)  p.push({id:"mo", label:"MIDI Out", type:"midi-out",  edge:"back",frac:0.78});
    if(pf.mt)  p.push({id:"mt", label:"MIDI Thru",type:"midi-thru", edge:"back",frac:0.86});
    return p;
  }
  function addFromForm(){
    var w=parseInt(confirmForm.wMM),d=parseInt(confirmForm.dMM);
    if(!confirmForm.name||isNaN(w)||isNaN(d)){return;}
    onAdd({id:"custom_"+Date.now(),name:confirmForm.name,category:"Custom",
      wMM:w,dMM:d,color:confirmForm.color,border:confirmForm.border,
      ports:buildPorts(confirmForm.ports)});
    setConfirmForm(null); setWebResults([]);
  }
  function addManual(){
    var w=parseInt(manual.wMM),d=parseInt(manual.dMM);
    if(!manual.name||isNaN(w)||isNaN(d)){return;}
    onAdd({id:"custom_"+Date.now(),name:manual.name,category:"Custom",
      wMM:w,dMM:d,color:manual.color,border:manual.border,
      ports:buildPorts(manual.ports)});
    setManual({name:"",wMM:"",dMM:"",color:"#1a1a2a",border:"#3b82f6",
      ports:{ai:false,aol:false,aor:false,mi:false,mo:false,mt:false}});
    setShowManual(false);
  }

  var iS={background:"#0d1117",border:"1px solid #30363d",borderRadius:5,color:"#e0e0e0",
    padding:"4px 8px",fontSize:11,fontFamily:"monospace",width:"100%",boxSizing:"border-box"};
  var lS={fontSize:10,color:"#8b949e",display:"block",marginBottom:2};
  var PORT_LABELS=[["ai","Audio In"],["aol","Out L"],["aor","Out R"],["mi","MIDI In"],["mo","MIDI Out"],["mt","MIDI Thru"]];
  function portColor(k){return PORT_COLORS[k==="ai"?"audio-in":k==="aol"||k==="aor"?"audio-out":k==="mi"?"midi-in":k==="mo"?"midi-out":"midi-thru"];}

  return(
    <div onMouseDown={function(e){e.stopPropagation();}}
      style={{position:"absolute",top:0,right:0,width:320,height:"100%",
        background:"#161b22",borderLeft:"1px solid #30363d",display:"flex",
        flexDirection:"column",zIndex:20,boxShadow:"-4px 0 16px #00000066"}}>
      {/* Header */}
      <div style={{display:"flex",alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #30363d"}}>
        <span style={{fontWeight:"bold",fontSize:13,color:"#58a6ff",flex:1}}>🔍 Add Gear</span>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18}}>×</button>
      </div>
      {/* Tabs */}
      <div style={{display:"flex",borderBottom:"1px solid #30363d"}}>
        {["local","web"].map(function(t){return(
          <button key={t} onClick={function(){setTab(t);setConfirmForm(null);setSearchErr(null);}}
            style={{flex:1,padding:"7px 0",background:tab===t?"#1c2128":"transparent",
              border:"none",borderBottom:tab===t?"2px solid #58a6ff":"2px solid transparent",
              color:tab===t?"#e0e0e0":"#666",cursor:"pointer",fontSize:11,fontFamily:"monospace"}}>
            {t==="local"?"📦 Local Library":"🌐 Web Search"}
          </button>
        );})}
      </div>
      {/* Search bar */}
      <div style={{padding:"10px 14px",borderBottom:"1px solid #21262d"}}>
        <div style={{display:"flex",gap:6}}>
          <input ref={inputRef} value={query} onChange={function(e){setQuery(e.target.value);}}
            onKeyDown={function(e){if(e.key==="Enter"&&tab==="web") doWebSearch();}}
            placeholder={tab==="local"?"Search gear name or type…":"e.g. Roland TR-8S"}
            style={{...iS,flex:1}}/>
          {tab==="web"&&(
            <button onClick={doWebSearch} disabled={searching}
              style={{background:"#238636",border:"1px solid #2ea043",color:"#fff",
                padding:"4px 10px",borderRadius:5,cursor:"pointer",fontSize:11,whiteSpace:"nowrap"}}>
              {searching?"…":"Search"}
            </button>
          )}
        </div>
        {tab==="local"&&<div style={{fontSize:9,color:"#444",marginTop:4}}>{localSearchable.length} items locally</div>}
        {tab==="web"&&<div style={{fontSize:9,color:"#444",marginTop:4}}>Searches Wikipedia — confirm specs before adding</div>}
      </div>

      {/* Content */}
      <div style={{flex:1,overflowY:"auto",padding:"6px 0"}}>
        {searchErr&&<div style={{padding:"10px 14px",color:"#f85149",fontSize:11}}>{searchErr}</div>}
        {searching&&<div style={{padding:"10px 14px",color:"#8b949e",fontSize:11}}>Searching…</div>}

        {/* Confirm form */}
        {confirmForm&&(
          <div style={{padding:"10px 14px",borderBottom:"1px solid #21262d"}}>
            <div style={{fontSize:12,color:"#58a6ff",marginBottom:8}}>Confirm Specs</div>
            {confirmForm.snippet&&<div style={{fontSize:10,color:"#555",marginBottom:8,fontStyle:"italic",lineHeight:1.4}}>{confirmForm.snippet.slice(0,200)}…</div>}
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              <div><label style={lS}>Name</label>
                <input value={confirmForm.name} onChange={function(e){setConfirmForm(function(f){return {...f,name:e.target.value};});}} style={iS}/></div>
              <div style={{display:"flex",gap:6}}>
                <div style={{flex:1}}><label style={lS}>Width (mm)</label>
                  <input type="number" value={confirmForm.wMM} onChange={function(e){setConfirmForm(function(f){return {...f,wMM:e.target.value};});}} style={iS}/></div>
                <div style={{flex:1}}><label style={lS}>Depth (mm)</label>
                  <input type="number" value={confirmForm.dMM} onChange={function(e){setConfirmForm(function(f){return {...f,dMM:e.target.value};});}} style={iS}/></div>
              </div>
              <div><label style={lS}>Ports (adjust as needed)</label>
                {PORT_LABELS.map(function(kl){var k=kl[0],label=kl[1];return(
                  <label key={k} style={{display:"flex",alignItems:"center",gap:6,fontSize:11,marginBottom:3,cursor:"pointer"}}>
                    <input type="checkbox" checked={!!confirmForm.ports[k]}
                      onChange={function(e){var v=e.target.checked;setConfirmForm(function(f){return {...f,ports:{...f.ports,[k]:v}};});}}/>
                    <span style={{color:portColor(k)}}>{label}</span>
                  </label>
                );})}
              </div>
              <div style={{display:"flex",gap:6}}>
                <button onClick={addFromForm}
                  style={{flex:1,background:"#238636",border:"1px solid #2ea043",color:"#fff",
                    padding:"5px",borderRadius:5,cursor:"pointer",fontSize:11}}>✓ Add to Library</button>
                <button onClick={function(){setConfirmForm(null);}}
                  style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
                    padding:"5px 10px",borderRadius:5,cursor:"pointer",fontSize:11}}>✕</button>
              </div>
            </div>
          </div>
        )}

        {/* Local results */}
        {tab==="local"&&localResults.map(function(g){return(
          <div key={g.id} onClick={function(){onAdd(g);}}
            style={{display:"flex",alignItems:"center",gap:10,padding:"7px 14px",
              cursor:"pointer",borderBottom:"1px solid #21262d"}}
            onMouseEnter={function(e){e.currentTarget.style.background="#1c2128";}}
            onMouseLeave={function(e){e.currentTarget.style.background="transparent";}}>
            <svg width={Math.max(30,g.wMM*0.06)} height={Math.max(18,g.dMM*0.06)} style={{flexShrink:0}}>
              <rect width="100%" height="100%" fill={g.color} stroke={g.border} strokeWidth={1} rx={1}/>
            </svg>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:11,color:"#e0e0e0",fontWeight:"bold",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{g.name}</div>
              <div style={{fontSize:9,color:"#555",marginTop:1}}>
                <span style={{background:CAT_COLORS[g.category]||"#1a1a1a",color:"#888",padding:"1px 5px",borderRadius:2,marginRight:4}}>{g.category}</span>
                {g.wMM}×{g.dMM}mm
              </div>
            </div>
            <span style={{fontSize:10,color:"#444"}}>+</span>
          </div>
        );})}
        {tab==="local"&&localResults.length===0&&query&&(
          <div style={{padding:"20px 14px",color:"#444",fontSize:11,textAlign:"center"}}>
            No results for "{query}"<br/>
            <span style={{fontSize:10}}>Try Web Search tab</span>
          </div>
        )}

        {/* Web results */}
        {tab==="web"&&!confirmForm&&webResults.map(function(r){return(
          <div key={r.id} onClick={function(){fetchAndConfirm(r);}}
            style={{padding:"8px 14px",cursor:"pointer",borderBottom:"1px solid #21262d"}}
            onMouseEnter={function(e){e.currentTarget.style.background="#1c2128";}}
            onMouseLeave={function(e){e.currentTarget.style.background="transparent";}}>
            <div style={{fontSize:11,color:"#e0e0e0",fontWeight:"bold",marginBottom:3}}>{r.title}</div>
            <div style={{fontSize:10,color:"#555",lineHeight:1.4}}>{r.snippet}…</div>
          </div>
        );})}
        {tab==="web"&&!webResults.length&&!searchErr&&!searching&&(
          <div style={{padding:"20px 14px",color:"#444",fontSize:11,textAlign:"center"}}>
            Type a gear name and press Search
          </div>
        )}
      </div>

      {/* Manual Entry */}
      <div style={{borderTop:"1px solid #30363d",padding:"10px 14px"}}>
        <button onClick={function(){setShowManual(function(s){return !s;});}}
          style={{width:"100%",background:"#21262d",border:"1px solid #30363d",
            color:"#8b949e",padding:"5px",borderRadius:5,cursor:"pointer",fontSize:11}}>
          {showManual?"▲ Cancel":"＋ Manual Entry"}
        </button>
        {showManual&&(
          <div style={{marginTop:10,display:"flex",flexDirection:"column",gap:7}}>
            <div><label style={lS}>Name</label>
              <input value={manual.name} onChange={function(e){var v=e.target.value;setManual(function(m){return {...m,name:v};});}}
                placeholder="e.g. Roland JX-3P" style={iS}/></div>
            <div style={{display:"flex",gap:6}}>
              <div style={{flex:1}}><label style={lS}>Width (mm)</label>
                <input type="number" value={manual.wMM} onChange={function(e){var v=e.target.value;setManual(function(m){return {...m,wMM:v};});}} style={iS}/></div>
              <div style={{flex:1}}><label style={lS}>Depth (mm)</label>
                <input type="number" value={manual.dMM} onChange={function(e){var v=e.target.value;setManual(function(m){return {...m,dMM:v};});}} style={iS}/></div>
            </div>
            <div>{PORT_LABELS.map(function(kl){var k=kl[0],label=kl[1];return(
              <label key={k} style={{display:"flex",alignItems:"center",gap:6,fontSize:11,marginBottom:3,cursor:"pointer"}}>
                <input type="checkbox" checked={manual.ports[k]}
                  onChange={function(e){var v=e.target.checked;setManual(function(m){return {...m,ports:{...m.ports,[k]:v}};});}}/>
                <span style={{color:portColor(k)}}>{label}</span>
              </label>
            );})}</div>
            <button onClick={addManual}
              style={{background:"#238636",border:"1px solid #2ea043",color:"#fff",
                padding:"5px",borderRadius:5,cursor:"pointer",fontSize:11}}>Add to Library</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── MY SET PANEL ──────────────────────────────────────────────────────────────
function MySetPanel({allGear,mySetIds,onToggle,onSelectAll,onDeselectAll,onResize,sizeOverrides,onClose}){
  var [editingId,setEditingId]=useState(null);
  var [editW,setEditW]=useState("");
  var [editD,setEditD]=useState("");
  var [search,setSearch]=useState("");
  var displayGear=useMemo(function(){
    var q=search.trim().toLowerCase();
    if(!q) return allGear.slice();
    return allGear.filter(function(g){
      return (g.name||"").toLowerCase().includes(q)||(g.category||"").toLowerCase().includes(q);
    });
  },[allGear,search]);
  var cats=[...new Set(displayGear.map(function(g){return g.category||"Other";}))].sort();
  var inpS={width:46,background:"#0d1117",border:"1px solid #30363d",borderRadius:3,
    color:"#e0e0e0",padding:"1px 4px",fontSize:9,fontFamily:"monospace"};
  return(
    <div onMouseDown={function(e){e.stopPropagation();}}
      style={{position:"absolute",top:0,left:0,width:300,height:"100%",
        background:"#161b22",borderRight:"1px solid #30363d",display:"flex",
        flexDirection:"column",zIndex:20,boxShadow:"4px 0 16px #00000066"}}>
      <div style={{display:"flex",alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #30363d"}}>
        <span style={{fontWeight:"bold",fontSize:13,color:"#58a6ff",flex:1}}>📋 My Gear</span>
        <div style={{display:"flex",gap:6,marginRight:8}}>
          <button onClick={onSelectAll} style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",padding:"2px 8px",borderRadius:4,cursor:"pointer",fontSize:10}}>All</button>
          <button onClick={onDeselectAll} style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",padding:"2px 8px",borderRadius:4,cursor:"pointer",fontSize:10}}>None</button>
        </div>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18}}>×</button>
      </div>
      <div style={{padding:"8px 14px",borderBottom:"1px solid #21262d"}}>
        <input value={search} onChange={function(e){setSearch(e.target.value);}}
          placeholder="Filter gear…"
          style={{width:"100%",background:"#0d1117",border:"1px solid #30363d",borderRadius:5,
            color:"#e0e0e0",padding:"4px 8px",fontSize:11,fontFamily:"monospace",
            boxSizing:"border-box"}}/>
        <div style={{fontSize:9,color:"#444",marginTop:4}}>
          Tick to show in toolbar · ✏ to resize · {mySetIds.size} selected
        </div>
      </div>
      <div style={{flex:1,overflowY:"auto"}}>
        {cats.map(function(cat){
          var items=displayGear.filter(function(g){return (g.category||"Other")===cat;});
          return(
            <div key={cat}>
              <div style={{padding:"6px 14px 3px",fontSize:10,color:"#555",fontWeight:"bold",
                background:"#0d1117",letterSpacing:1,textTransform:"uppercase",
                borderBottom:"1px solid #21262d",borderTop:"1px solid #21262d"}}>
                <span style={{background:CAT_COLORS[cat]||"#1a1a1a",color:"#888",padding:"1px 6px",borderRadius:2}}>{cat}</span>
              </div>
              {items.map(function(g){
                var isEditing=editingId===g.id;
                var hasOverride=sizeOverrides&&sizeOverrides[g.id];
                return(
                  <div key={g.id} style={{display:"flex",alignItems:"center",gap:8,
                    padding:"6px 14px",borderBottom:"1px solid #1a1f26"}}
                    onMouseEnter={function(e){e.currentTarget.style.background="#1c2128";}}
                    onMouseLeave={function(e){e.currentTarget.style.background="transparent";}}>
                    <input type="checkbox" checked={mySetIds.has(g.id)} onChange={function(){onToggle(g.id);}}
                      style={{accentColor:"#58a6ff",cursor:"pointer",flexShrink:0}}/>
                    <svg width={Math.max(24,g.wMM*0.045)} height={Math.max(14,g.dMM*0.045)} style={{flexShrink:0,pointerEvents:"none"}}>
                      <rect width="100%" height="100%" fill={g.color} stroke={g.border} strokeWidth={1} rx={1}/>
                    </svg>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:11,color:"#e0e0e0",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                        {g.name||"(Breakout)"}
                      </div>
                      {isEditing?(
                        <div style={{display:"flex",alignItems:"center",gap:3,marginTop:3,flexWrap:"wrap"}}>
                          <input type="number" value={editW} onChange={function(e){setEditW(e.target.value);}} style={inpS} placeholder="W"/>
                          <span style={{fontSize:9,color:"#555"}}>×</span>
                          <input type="number" value={editD} onChange={function(e){setEditD(e.target.value);}} style={inpS} placeholder="D"/>
                          <span style={{fontSize:9,color:"#555"}}>mm</span>
                          <button onClick={function(){
                            var w=parseInt(editW),d=parseInt(editD);
                            if(w>0&&d>0) onResize(g.id,w,d);
                            setEditingId(null);
                          }} style={{background:"#238636",border:"none",color:"#fff",borderRadius:3,padding:"1px 6px",fontSize:9,cursor:"pointer"}}>✓</button>
                          <button onClick={function(){setEditingId(null);}}
                            style={{background:"none",border:"none",color:"#555",fontSize:12,cursor:"pointer",padding:"0 2px",lineHeight:1}}>✕</button>
                          {hasOverride&&(
                            <button onClick={function(){onResize(g.id,null,null);setEditingId(null);}}
                              style={{background:"none",border:"none",color:"#f85149",fontSize:9,cursor:"pointer",padding:"0 2px"}}
                              title="Reset to default size">↺</button>
                          )}
                        </div>
                      ):(
                        <div style={{fontSize:9,color:"#444",display:"flex",alignItems:"center",gap:4}}>
                          <span style={{color:hasOverride?"#58a6ff":"#444"}}>{g.wMM}×{g.dMM}mm</span>
                          <span>· {g.ports.length}p</span>
                          <button onClick={function(){
                            setEditingId(g.id);
                            setEditW(String(g.wMM));
                            setEditD(String(g.dMM));
                          }} style={{background:"none",border:"none",color:"#555",cursor:"pointer",
                            fontSize:10,padding:"0 2px",lineHeight:1,flexShrink:0}}
                            title="Resize this item">✏</button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── SETS PANEL ────────────────────────────────────────────────────────────────
function SetsPanel({savedSets,currentName,onSave,onLoad,onDelete,onExportJSON,onImportJSON,onClose}){
  var [newName,setNewName]=useState(currentName||"");
  var fileRef=useRef(null);
  return(
    <div onMouseDown={function(e){e.stopPropagation();}}
      style={{position:"absolute",top:48,right:14,width:300,
        background:"#161b22",border:"1px solid #30363d",borderRadius:8,
        boxShadow:"0 8px 32px #000a",zIndex:25,display:"flex",flexDirection:"column"}}>
      <div style={{display:"flex",alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #30363d"}}>
        <span style={{fontWeight:"bold",fontSize:13,color:"#58a6ff",flex:1}}>💾 Sets</span>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18}}>×</button>
      </div>
      <div style={{padding:"10px 14px",borderBottom:"1px solid #21262d"}}>
        <div style={{fontSize:10,color:"#555",marginBottom:6}}>Save current layout as:</div>
        <div style={{display:"flex",gap:6}}>
          <input value={newName} onChange={function(e){setNewName(e.target.value);}}
            placeholder="Set name…"
            style={{flex:1,background:"#0d1117",border:"1px solid #30363d",borderRadius:5,
              color:"#e0e0e0",padding:"4px 8px",fontSize:11,fontFamily:"monospace"}}/>
          <button onClick={function(){if(newName.trim()) onSave(newName.trim());}}
            style={{background:"#238636",border:"1px solid #2ea043",color:"#fff",
              padding:"4px 10px",borderRadius:5,cursor:"pointer",fontSize:11}}>Save</button>
        </div>
      </div>
      <div style={{padding:"8px 14px",borderBottom:"1px solid #21262d",display:"flex",gap:6}}>
        <button onClick={onExportJSON}
          style={{flex:1,background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
            padding:"4px",borderRadius:5,cursor:"pointer",fontSize:10}}>⬇ Export JSON</button>
        <button onClick={function(){if(fileRef.current) fileRef.current.click();}}
          style={{flex:1,background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
            padding:"4px",borderRadius:5,cursor:"pointer",fontSize:10}}>⬆ Import JSON</button>
        <input ref={fileRef} type="file" accept=".json" style={{display:"none"}}
          onChange={function(e){var f=e.target.files&&e.target.files[0];if(f) onImportJSON(f);e.target.value="";}}/>
      </div>
      <div style={{maxHeight:280,overflowY:"auto"}}>
        {!savedSets.length&&(
          <div style={{padding:"16px 14px",color:"#444",fontSize:11,textAlign:"center"}}>
            No saved sets yet.<br/>Save your current layout above.
          </div>
        )}
        {savedSets.map(function(s){return(
          <div key={s.name} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 14px",borderBottom:"1px solid #1a1f26"}}>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:11,color:"#e0e0e0",fontWeight:"bold",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.name}</div>
              <div style={{fontSize:9,color:"#444"}}>
                {s.placed?s.placed.length:0} items · {s.conns?s.conns.length:0} connections
                {s.ts?" · "+new Date(s.ts).toLocaleDateString():""}
              </div>
            </div>
            <button onClick={function(){onLoad(s.name);}}
              style={{background:"#1f3a60",border:"1px solid #58a6ff",color:"#58a6ff",
                padding:"3px 8px",borderRadius:4,cursor:"pointer",fontSize:10}}>Load</button>
            <button onClick={function(){onDelete(s.name);}}
              style={{background:"none",border:"none",color:"#444",cursor:"pointer",fontSize:14,padding:"2px 4px"}}>×</button>
          </div>
        );})}
      </div>
    </div>
  );
}

// ── MIXER DIAGRAM PANEL ───────────────────────────────────────────────────────
function MixerDiagramPanel({mixerInst, mixerDef, conns, placed, allGear, onClose}){
  function getConn(portId){
    return conns.find(function(c){
      return (c.dstInstance===mixerInst.instanceId&&c.dstPort===portId)||
             (c.srcInstance===mixerInst.instanceId&&c.srcPort===portId);
    })||null;
  }
  function connLabel(conn,portId){
    if(!conn) return null;
    var otherId=conn.srcInstance===mixerInst.instanceId?conn.dstInstance:conn.srcInstance;
    var otherPort=conn.srcInstance===mixerInst.instanceId?conn.dstPort:conn.srcPort;
    var otherPg=placed.find(function(p){return p.instanceId===otherId;});
    var otherDef=otherPg?allGear.find(function(g){return g.id===otherPg.gearId;}):null;
    var otherPortDef=otherDef?otherDef.ports.find(function(p){return p.id===otherPort;}):null;
    return otherDef?(otherDef.name+(otherPortDef?" · "+otherPortDef.label:"")):null;
  }

  var channels=mixerDef.ports.filter(function(p){return /^ch/.test(p.id);});
  var auxSends=mixerDef.ports.filter(function(p){return /^as/.test(p.id);});
  var auxRets =mixerDef.ports.filter(function(p){return /^ar/.test(p.id);});
  var mains   =mixerDef.ports.filter(function(p){return p.id==="ml"||p.id==="mr";});

  var usedChs=channels.filter(function(p){return !!getConn(p.id);}).length;
  var totalPorts=mixerDef.ports.length;
  var usedPorts=mixerDef.ports.filter(function(p){return !!getConn(p.id);}).length;

  function Section({title, ports}){
    if(!ports.length) return null;
    return(
      <div style={{marginBottom:2}}>
        <div style={{padding:"5px 14px 3px",fontSize:9,color:"#555",fontWeight:"bold",
          letterSpacing:1,textTransform:"uppercase",background:"#0d1117",
          borderTop:"1px solid #21262d",borderBottom:"1px solid #21262d"}}>{title}</div>
        {ports.map(function(port){
          var c=getConn(port.id);
          var label=connLabel(c,port.id);
          var col=PORT_COLORS[port.type]||"#888";
          return(
            <div key={port.id} style={{display:"flex",alignItems:"center",gap:10,
              padding:"6px 14px",borderBottom:"1px solid #1a1f26"}}>
              <svg width={8} height={8} style={{flexShrink:0}}>
                <circle cx={4} cy={4} r={3} fill={label?col:"#333"} stroke={col} strokeWidth={label?0:1}/>
              </svg>
              <span style={{width:72,fontSize:11,color:"#8b949e",flexShrink:0}}>{port.label}</span>
              {label
                ? <span style={{fontSize:11,color:"#e0e0e0"}}>{label}</span>
                : <span style={{fontSize:11,color:"#3a3a3a",fontStyle:"italic"}}>— unconnected</span>}
            </div>
          );
        })}
      </div>
    );
  }

  return(
    <div onMouseDown={function(e){e.stopPropagation();}}
      style={{position:"absolute",top:14,left:"50%",transform:"translateX(-50%)",
        width:380,maxHeight:"80%",background:"#161b22",border:"1px solid #30363d",
        borderRadius:8,boxShadow:"0 8px 32px #000c",zIndex:30,
        display:"flex",flexDirection:"column",overflow:"hidden"}}>
      <div style={{display:"flex",alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #30363d",flexShrink:0}}>
        <div style={{flex:1}}>
          <div style={{fontWeight:"bold",fontSize:13,color:"#58a6ff"}}>{mixerDef.name}</div>
          <div style={{fontSize:10,color:"#555",marginTop:2}}>
            {usedChs}/{channels.length} ch used · {usedPorts}/{totalPorts} ports connected
          </div>
        </div>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18}}>×</button>
      </div>
      <div style={{overflowY:"auto",flex:1}}>
        <Section title="Input Channels" ports={channels}/>
        <Section title="Aux Sends"      ports={auxSends}/>
        <Section title="Aux Returns"    ports={auxRets}/>
        <Section title="Main Outputs"   ports={mains}/>
      </div>
    </div>
  );
}

// ── PORT LEGEND ───────────────────────────────────────────────────────────────
function PortLegend(){
  var entries=[["audio-in","Audio In"],["audio-out","Audio Out"],["midi-in","MIDI In"],["midi-out","MIDI Out"],["midi-thru","MIDI Thru"]];
  return(
    <div style={{display:"flex",gap:10,alignItems:"center"}}>
      {entries.map(function(te){var type=te[0],label=te[1];return(
        <div key={type} style={{display:"flex",alignItems:"center",gap:4}}>
          <svg width={10} height={10}><circle cx={5} cy={5} r={4} fill={PORT_COLORS[type]}/></svg>
          <span style={{fontSize:9,color:"#666"}}>{label}</span>
        </div>
      );})}
    </div>
  );
}
