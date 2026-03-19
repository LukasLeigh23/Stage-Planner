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
    ports:{ai:false,aol:false,aor:false,mi:false,mo:false,mt:false,cvi:false,cvo:false}});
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
          ports:{ai:false,aol:false,aor:false,mi:false,mo:false,mt:false,cvi:false,cvo:false},snippet:""});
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
      cvi:t.includes("cv in")||t.includes("cv input")||t.includes("control voltage in"),
      cvo:t.includes("cv out")||t.includes("cv output")||t.includes("control voltage out"),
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
    if(pf.cvi) p.push({id:"cvi",label:"CV In",    type:"cv-in",     edge:"back",frac:0.20});
    if(pf.cvo) p.push({id:"cvo",label:"CV Out",   type:"cv-out",    edge:"back",frac:0.12});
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
      ports:{ai:false,aol:false,aor:false,mi:false,mo:false,mt:false,cvi:false,cvo:false}});
    setShowManual(false);
  }

  var iS={background:"#0d1117",border:"1px solid #30363d",borderRadius:5,color:"#e0e0e0",
    padding:"4px 8px",fontSize:11,fontFamily:"monospace",width:"100%",boxSizing:"border-box"};
  var lS={fontSize:10,color:"#8b949e",display:"block",marginBottom:2};
  var PORT_LABELS=[["ai","Audio In"],["aol","Out L"],["aor","Out R"],["mi","MIDI In"],["mo","MIDI Out"],["mt","MIDI Thru"],["cvi","CV In"],["cvo","CV Out"]];
  function portColor(k){
    if(k==="ai") return PORT_COLORS["audio-in"];
    if(k==="aol"||k==="aor") return PORT_COLORS["audio-out"];
    if(k==="mi") return PORT_COLORS["midi-in"];
    if(k==="mo") return PORT_COLORS["midi-out"];
    if(k==="cvi") return PORT_COLORS["cv-in"];
    if(k==="cvo") return PORT_COLORS["cv-out"];
    return PORT_COLORS["midi-thru"];
  }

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
var STATIC_PORT_TYPES=[
  {key:"ai",  label:"Audio In",  type:"audio-in",  edge:"back"},
  {key:"ao",  label:"Audio Out", type:"audio-out", edge:"back"},
  {key:"mi",  label:"MIDI In",   type:"midi-in",   edge:"back"},
  {key:"mo",  label:"MIDI Out",  type:"midi-out",  edge:"back"},
  {key:"mt",  label:"MIDI Thru", type:"midi-thru", edge:"back"},
  {key:"cvi", label:"CV In",     type:"cv-in",     edge:"back"},
  {key:"cvo", label:"CV Out",    type:"cv-out",    edge:"back"},
];
var CUSTOM_COLOR_PALETTE=[
  "#ef4444","#ec4899","#f472b6","#d946ef","#8b5cf6","#6366f1",
  "#0ea5e9","#14b8a6","#10b981","#84cc16","#fb923c","#e11d48",
  "#7c3aed","#2563eb","#059669","#b45309","#0891b2","#7e22ce",
  "#be123c","#4f46e5","#0f766e","#15803d","#b91c1c","#9333ea",
  "#0284c7","#16a34a","#c2410c","#1d4ed8","#15803d","#9f1239",
];
function pickUnusedColor(customPortTypes){
  var used=new Set(Object.values(PORT_COLORS).concat((customPortTypes||[]).map(function(c){return c.color;})));
  var free=CUSTOM_COLOR_PALETTE.filter(function(c){return !used.has(c);});
  if(free.length) return free[Math.floor(Math.random()*free.length)];
  // All palette colors used — generate a random hue
  return "hsl("+Math.floor(Math.random()*360)+",70%,55%)";
}
function countsFromPorts(ports,allPortTypes){
  var c={};
  allPortTypes.forEach(function(pt){c[pt.key]=0;});
  (ports||[]).forEach(function(p){
    var match=allPortTypes.find(function(pt){return pt.type===p.type;});
    if(match) c[match.key]=(c[match.key]||0)+1;
  });
  return c;
}
function portsFromCounts(counts,allPortTypes){
  var ports=[];
  var total=allPortTypes.reduce(function(s,pt){return s+(counts[pt.key]||0);},0);
  var idx=0;
  allPortTypes.forEach(function(pt){
    var n=counts[pt.key]||0;
    for(var i=0;i<n;i++){
      var id=n===1?pt.key:pt.key+"_"+i;
      var label=n===1?pt.label:pt.label+" "+(i+1);
      ports.push({id:id,label:label,type:pt.type,edge:pt.edge,
        frac:total<=1?0.5:parseFloat(((idx+1)/(total+1)).toFixed(3))});
      idx++;
    }
  });
  return ports;
}
function MySetPanel({allGear,mySetIds,onToggle,onSelectAll,onDeselectAll,onResize,sizeOverrides,customPortTypes,onAddCustomPortType,onDeleteCustomPortType,onClose}){
  var [editingId,setEditingId]=useState(null);
  var [editW,setEditW]=useState("");
  var [editD,setEditD]=useState("");
  var [editCounts,setEditCounts]=useState({});
  var [newTypeName,setNewTypeName]=useState("");
  var [search,setSearch]=useState("");
  var allPortTypes=useMemo(function(){
    return STATIC_PORT_TYPES.concat((customPortTypes||[]).map(function(cpt){
      return {key:cpt.type,label:cpt.label,type:cpt.type,edge:"back"};
    }));
  },[customPortTypes]);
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
  function startEdit(g){
    setEditingId(g.id);
    setEditW(String(g.wMM));
    setEditD(String(g.dMM));
    setEditCounts(countsFromPorts(g.ports,allPortTypes));
  }
  function saveEdit(g){
    var w=parseInt(editW),d=parseInt(editD);
    var ports=portsFromCounts(editCounts,allPortTypes);
    if(w>0&&d>0) onResize(g.id,w,d,ports);
    else onResize(g.id,null,null,ports);
    setEditingId(null);
  }
  function createCustomType(){
    var name=newTypeName.trim();
    if(!name) return;
    var color=pickUnusedColor(customPortTypes);
    var typeKey="custom_"+Date.now();
    onAddCustomPortType({key:typeKey,label:name,type:typeKey,color:color,edge:"back"});
    setNewTypeName("");
  }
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
          Tick to show in toolbar · ✏ to edit size &amp; ports · {mySetIds.size} selected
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
                  <div key={g.id} style={{borderBottom:"1px solid #1a1f26"}}
                    onMouseEnter={function(e){if(!isEditing)e.currentTarget.style.background="#1c2128";}}
                    onMouseLeave={function(e){if(!isEditing)e.currentTarget.style.background="transparent";}}>
                    <div style={{display:"flex",alignItems:"center",gap:8,padding:"6px 14px"}}>
                      <input type="checkbox" checked={mySetIds.has(g.id)} onChange={function(){onToggle(g.id);}}
                        style={{accentColor:"#58a6ff",cursor:"pointer",flexShrink:0}}/>
                      <svg width={Math.max(24,g.wMM*0.045)} height={Math.max(14,g.dMM*0.045)} style={{flexShrink:0,pointerEvents:"none"}}>
                        <rect width="100%" height="100%" fill={g.color} stroke={g.border} strokeWidth={1} rx={1}/>
                      </svg>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:11,color:"#e0e0e0",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                          {g.name||"(Breakout)"}
                        </div>
                        <div style={{fontSize:9,color:"#444",display:"flex",alignItems:"center",gap:4}}>
                          <span style={{color:hasOverride?"#58a6ff":"#444"}}>{g.wMM}×{g.dMM}mm</span>
                          <span>· {g.ports.length}p</span>
                          <button onClick={function(){isEditing?setEditingId(null):startEdit(g);}}
                            style={{background:"none",border:"none",color:isEditing?"#f0883e":"#555",cursor:"pointer",
                              fontSize:10,padding:"0 2px",lineHeight:1,flexShrink:0}}
                            title={isEditing?"Cancel edit":"Edit size & ports"}>{isEditing?"✕":"✏"}</button>
                        </div>
                      </div>
                    </div>
                    {isEditing&&(
                      <div style={{padding:"0 14px 10px",background:"#0d1117",borderTop:"1px solid #21262d"}}>
                        {/* Dimensions */}
                        <div style={{display:"flex",alignItems:"center",gap:4,marginTop:8,marginBottom:8}}>
                          <span style={{fontSize:9,color:"#8b949e",width:28}}>Size</span>
                          <input type="number" value={editW} onChange={function(e){setEditW(e.target.value);}} style={inpS} placeholder="W"/>
                          <span style={{fontSize:9,color:"#555"}}>×</span>
                          <input type="number" value={editD} onChange={function(e){setEditD(e.target.value);}} style={inpS} placeholder="D"/>
                          <span style={{fontSize:9,color:"#555"}}>mm</span>
                        </div>
                        {/* Port editor */}
                        <div style={{borderTop:"1px solid #21262d",paddingTop:6}}>
                          <div style={{fontSize:9,color:"#555",marginBottom:5}}>Ports (click + to add, dot to remove)</div>
                          {allPortTypes.map(function(pt){
                            var n=editCounts[pt.key]||0;
                            var col=PORT_COLORS[pt.type]||"#888";
                            return(
                              <div key={pt.key} style={{display:"flex",alignItems:"center",gap:3,marginBottom:4}}>
                                <span style={{fontSize:9,color:col,width:54,flexShrink:0}}>{pt.label}</span>
                                <div style={{display:"flex",gap:2,flexWrap:"wrap",alignItems:"center",flex:1}}>
                                  {Array.from({length:n}).map(function(_,i){
                                    return(
                                      <button key={i} title={"Remove "+(n===1?pt.label:pt.label+" "+(i+1))}
                                        onClick={function(){setEditCounts(function(c){return Object.assign({},c,{[pt.key]:Math.max(0,(c[pt.key]||0)-1)});});}}
                                        style={{background:"#21262d",border:"1px solid "+col,borderRadius:3,
                                          color:col,cursor:"pointer",fontSize:8,padding:"1px 4px",lineHeight:1,
                                          display:"flex",alignItems:"center",gap:2}}>
                                        <svg width={6} height={6}><circle cx={3} cy={3} r={2.5} fill={col}/></svg>×
                                      </button>
                                    );
                                  })}
                                  <button onClick={function(){setEditCounts(function(c){return Object.assign({},c,{[pt.key]:(c[pt.key]||0)+1});});}}
                                    style={{background:"#21262d",border:"1px solid #30363d",borderRadius:3,
                                      color:"#8b949e",cursor:"pointer",fontSize:10,padding:"0px 5px",lineHeight:"16px"}}>+</button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {/* Create new custom port type */}
                        <div style={{borderTop:"1px solid #21262d",paddingTop:6,marginTop:4}}>
                          <div style={{fontSize:9,color:"#555",marginBottom:4}}>New send/return type</div>
                          <div style={{display:"flex",gap:4,alignItems:"center"}}>
                            <input value={newTypeName} onChange={function(e){setNewTypeName(e.target.value);}}
                              onKeyDown={function(e){if(e.key==="Enter")createCustomType();}}
                              placeholder="e.g. Aux Send, FX Loop…"
                              style={{flex:1,background:"#0d1117",border:"1px solid #30363d",borderRadius:3,
                                color:"#e0e0e0",padding:"2px 6px",fontSize:9,fontFamily:"monospace"}}/>
                            <button onClick={createCustomType}
                              style={{background:"#1f3a5c",border:"1px solid #3b82f6",color:"#93c5fd",
                                borderRadius:3,padding:"2px 7px",fontSize:9,cursor:"pointer",whiteSpace:"nowrap"}}>+ Create</button>
                          </div>
                          {(customPortTypes||[]).length>0&&(
                            <div style={{marginTop:5,display:"flex",flexWrap:"wrap",gap:3}}>
                              {(customPortTypes||[]).map(function(cpt){
                                return(
                                  <span key={cpt.type} style={{display:"inline-flex",alignItems:"center",gap:3,
                                    background:"#21262d",border:"1px solid "+cpt.color,borderRadius:3,
                                    padding:"1px 5px",fontSize:8}}>
                                    <svg width={6} height={6}><circle cx={3} cy={3} r={2.5} fill={cpt.color}/></svg>
                                    <span style={{color:cpt.color}}>{cpt.label}</span>
                                    <button onClick={function(){onDeleteCustomPortType(cpt.type);}}
                                      style={{background:"none",border:"none",color:"#555",cursor:"pointer",
                                        fontSize:9,padding:0,lineHeight:1}}
                                      title={"Delete "+cpt.label+" type"}>×</button>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                        {/* Save / reset */}
                        <div style={{display:"flex",gap:4,marginTop:8}}>
                          <button onClick={function(){saveEdit(g);}}
                            style={{background:"#238636",border:"none",color:"#fff",borderRadius:3,
                              padding:"3px 10px",fontSize:9,cursor:"pointer",flex:1}}>Save</button>
                          <button onClick={function(){setEditingId(null);}}
                            style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
                              borderRadius:3,padding:"3px 8px",fontSize:9,cursor:"pointer"}}>Cancel</button>
                          {hasOverride&&(
                            <button onClick={function(){onResize(g.id,null,null,null);setEditingId(null);}}
                              style={{background:"none",border:"1px solid #f85149",color:"#f85149",
                                borderRadius:3,padding:"3px 6px",fontSize:9,cursor:"pointer"}}
                              title="Reset to defaults">↺</button>
                          )}
                        </div>
                      </div>
                    )}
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
function MixerDiagramPanel({mixerInst, mixerDef, mixerDefActual, conns, placed, allGear, onClose}){
  // Find ALL connections involving this mixer by instanceId (not by port ID)
  var allMixerConns=conns.filter(function(c){
    return c.srcInstance===mixerInst.instanceId||c.dstInstance===mixerInst.instanceId;
  });

  // Resolve a port label from the actual def first, then the fallback def
  function mixerPortLabel(portId){
    var defs=[mixerDefActual,mixerDef].filter(Boolean);
    for(var i=0;i<defs.length;i++){
      var p=(defs[i].ports||[]).find(function(p){return p.id===portId;});
      if(p) return p.label;
    }
    return portId;
  }
  function mixerPortType(portId){
    var defs=[mixerDefActual,mixerDef].filter(Boolean);
    for(var i=0;i<defs.length;i++){
      var p=(defs[i].ports||[]).find(function(p){return p.id===portId;});
      if(p) return p.type;
    }
    return "audio";
  }

  // Build one row per connection
  var connRows=allMixerConns.map(function(c){
    var isSrc=c.srcInstance===mixerInst.instanceId;
    var myPortId=isSrc?c.srcPort:c.dstPort;
    var otherId=isSrc?c.dstInstance:c.srcInstance;
    var otherPortId=isSrc?c.dstPort:c.srcPort;
    var otherPg=placed.find(function(p){return p.instanceId===otherId;});
    var otherDef=otherPg?allGear.find(function(g){return g.id===otherPg.gearId;}):null;
    var otherPortDef=otherDef?(otherDef.ports||[]).find(function(p){return p.id===otherPortId;}):null;
    return{
      myPortId:myPortId,
      myPortLabel:mixerPortLabel(myPortId),
      myPortType:mixerPortType(myPortId),
      direction:isSrc?"out":"in",
      deviceName:otherDef?otherDef.name:"Unknown device",
      devicePortLabel:otherPortDef?otherPortDef.label:otherPortId,
    };
  });
  connRows.sort(function(a,b){
    if(a.direction!==b.direction) return a.direction==="in"?-1:1;
    return a.myPortId<b.myPortId?-1:1;
  });

  // Unconnected ch ports from the mixer definition
  var connectedPortIds={};
  allMixerConns.forEach(function(c){
    var pid=c.srcInstance===mixerInst.instanceId?c.srcPort:c.dstPort;
    connectedPortIds[pid]=true;
  });
  var channels=(mixerDef.ports||[]).filter(function(p){return /^ch/.test(p.id);});
  var unconnectedChs=channels.filter(function(p){return !connectedPortIds[p.id];});
  var usedChs=channels.length-unconnectedChs.length;

  return(
    <div onMouseDown={function(e){e.stopPropagation();}}
      style={{position:"absolute",top:14,left:"50%",transform:"translateX(-50%)",
        width:440,maxHeight:"80%",background:"#161b22",border:"1px solid #30363d",
        borderRadius:8,boxShadow:"0 8px 32px #000c",zIndex:30,
        display:"flex",flexDirection:"column",overflow:"hidden"}}>
      <div style={{display:"flex",alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #30363d",flexShrink:0}}>
        <div style={{flex:1}}>
          <div style={{fontWeight:"bold",fontSize:13,color:"#58a6ff"}}>{mixerDef.name} — Connection Directory</div>
          <div style={{fontSize:10,color:"#555",marginTop:2}}>
            {connRows.length} connection{connRows.length!==1?"s":""} · {usedChs}/{channels.length} channels used
          </div>
        </div>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18}}>×</button>
      </div>
      <div style={{overflowY:"auto",flex:1}}>
        {connRows.length===0&&(
          <div style={{padding:"20px 14px",color:"#555",fontSize:12,textAlign:"center",fontStyle:"italic"}}>
            No cables connected to this mixer yet.
          </div>
        )}
        {connRows.length>0&&(
          <div>
            <div style={{padding:"5px 14px 3px",fontSize:9,color:"#555",fontWeight:"bold",
              letterSpacing:1,textTransform:"uppercase",background:"#0d1117",
              borderTop:"1px solid #21262d",borderBottom:"1px solid #21262d"}}>Active Connections</div>
            {connRows.map(function(row,i){
              var col=PORT_COLORS[row.myPortType]||"#888";
              return(
                <div key={i} style={{display:"flex",alignItems:"center",gap:8,
                  padding:"7px 14px",borderBottom:"1px solid #1a1f26"}}>
                  <svg width={8} height={8} style={{flexShrink:0}}>
                    <circle cx={4} cy={4} r={3} fill={col}/>
                  </svg>
                  <span style={{width:80,fontSize:11,color:"#8b949e",flexShrink:0}}>{row.myPortLabel}</span>
                  <span style={{fontSize:11,color:row.direction==="in"?"#4caf50":"#ff9800",
                    flexShrink:0,width:20,textAlign:"center"}}>{row.direction==="in"?"←":"→"}</span>
                  <span style={{fontSize:11,color:"#e0e0e0",flex:1}}>{row.deviceName}</span>
                  <span style={{fontSize:11,color:"#555",flexShrink:0}}>· {row.devicePortLabel}</span>
                </div>
              );
            })}
          </div>
        )}
        {unconnectedChs.length>0&&(
          <div>
            <div style={{padding:"5px 14px 3px",fontSize:9,color:"#555",fontWeight:"bold",
              letterSpacing:1,textTransform:"uppercase",background:"#0d1117",
              borderTop:"1px solid #21262d",borderBottom:"1px solid #21262d"}}>
              Unused Channels ({unconnectedChs.length})
            </div>
            {unconnectedChs.map(function(port){
              var col=PORT_COLORS[port.type]||"#888";
              return(
                <div key={port.id} style={{display:"flex",alignItems:"center",gap:8,
                  padding:"5px 14px",borderBottom:"1px solid #1a1f26"}}>
                  <svg width={8} height={8} style={{flexShrink:0}}>
                    <circle cx={4} cy={4} r={3} fill="#333" stroke={col} strokeWidth={1}/>
                  </svg>
                  <span style={{fontSize:11,color:"#3a3a3a"}}>{port.label}</span>
                  <span style={{fontSize:11,color:"#2a2a2a",marginLeft:"auto",fontStyle:"italic"}}>— unconnected</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── PACKING LIST PANEL ────────────────────────────────────────────────────────
function PackingListPanel({placed, conns, allGear, onClose}){
  var [checked, setChecked] = useState({});
  function toggle(key){ setChecked(function(prev){ var n=Object.assign({},prev); n[key]=!n[key]; return n; }); }

  // Group placed gear by category
  var byCategory = {};
  placed.forEach(function(pg){
    var def = allGear.find(function(g){ return g.id===pg.gearId; });
    if(!def) return;
    var cat = def.category||"Other";
    if(!byCategory[cat]) byCategory[cat]=[];
    byCategory[cat].push({pg:pg, def:def});
  });

  // Build cable list with estimated lengths
  var cables = conns.map(function(c){
    var si=placed.find(function(pg){ return pg.instanceId===c.srcInstance; });
    var di=placed.find(function(pg){ return pg.instanceId===c.dstInstance; });
    if(!si||!di) return null;
    var sd=allGear.find(function(g){ return g.id===si.gearId; });
    var dd=allGear.find(function(g){ return g.id===di.gearId; });
    if(!sd||!dd) return null;
    var sp_=sd.ports.find(function(p){ return p.id===c.srcPort; });
    var dp_=dd.ports.find(function(p){ return p.id===c.dstPort; });
    var dist=(Math.abs(si.xMM-di.xMM)+sd.wMM/2)+(Math.abs(si.yMM-di.yMM)+sd.dMM/2);
    var estM = Math.ceil(dist*1.4/1000*2)/2; // +40% slack, round to 0.5m
    if(estM<0.5) estM=0.5;
    return {
      id:c.id, type:c.type,
      from:sd.name+(sp_?" · "+sp_.label:""),
      to:dd.name+(dp_?" · "+dp_.label:""),
      estM:estM
    };
  }).filter(Boolean);

  var audioCables = cables.filter(function(c){ return c.type==="audio"; });
  var midiCables  = cables.filter(function(c){ return c.type==="midi"; });
  var totalAudioM = audioCables.reduce(function(s,c){ return s+c.estM; },0);
  var totalMidiM  = midiCables.reduce(function(s,c){ return s+c.estM; },0);

  function exportTxt(){
    var lines=["PACKING LIST — "+new Date().toLocaleDateString(),""];
    Object.keys(byCategory).sort().forEach(function(cat){
      lines.push("=== "+cat.toUpperCase()+" ===");
      byCategory[cat].forEach(function(item){
        lines.push("  [ ] "+item.def.name+"  ("+item.def.wMM+"x"+item.def.dMM+"mm)");
      });
      lines.push("");
    });
    lines.push("=== CABLES ===");
    if(audioCables.length){ lines.push("--- Audio (est. "+totalAudioM.toFixed(1)+"m total) ---");
      audioCables.forEach(function(c){ lines.push("  [ ] "+c.estM+"m  "+c.from+" → "+c.to); }); }
    if(midiCables.length){ lines.push("--- MIDI (est. "+totalMidiM.toFixed(1)+"m total) ---");
      midiCables.forEach(function(c){ lines.push("  [ ] "+c.estM+"m  "+c.from+" → "+c.to); }); }
    var blob=new Blob([lines.join("\n")],{type:"text/plain"});
    var a=document.createElement("a"); a.href=URL.createObjectURL(blob);
    a.download="packing-list.txt"; a.click();
  }

  var catKeys = Object.keys(byCategory).sort();
  var PANEL_STYLE = {position:"absolute",top:14,right:14,width:340,maxHeight:"82vh",
    background:"#161b22",border:"1px solid #30363d",borderRadius:8,
    boxShadow:"0 8px 32px #000c",zIndex:25,display:"flex",flexDirection:"column",overflow:"hidden"};

  function CheckRow({rowKey, label, sub, color}){
    var done=!!checked[rowKey];
    return(
      <div onClick={function(){toggle(rowKey);}}
        style={{display:"flex",alignItems:"center",gap:8,padding:"5px 14px",
          borderBottom:"1px solid #1a1f26",cursor:"pointer"}}>
        <div style={{width:13,height:13,border:"1px solid #30363d",borderRadius:3,flexShrink:0,
          background:done?"#238636":"transparent",display:"flex",alignItems:"center",justifyContent:"center"}}>
          {done&&<span style={{color:"#fff",fontSize:9,lineHeight:1}}>✓</span>}
        </div>
        {color&&<svg width={7} height={7} style={{flexShrink:0}}><circle cx={3.5} cy={3.5} r={3} fill={color}/></svg>}
        <div style={{flex:1,minWidth:0}}>
          <span style={{fontSize:11,color:done?"#444":"#e0e0e0",
            textDecoration:done?"line-through":"none",
            whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",display:"block"}}>{label}</span>
          {sub&&<span style={{fontSize:9,color:done?"#333":"#555"}}>{sub}</span>}
        </div>
      </div>
    );
  }

  return(
    <div onMouseDown={function(e){e.stopPropagation();}} style={PANEL_STYLE}>
      <div style={{display:"flex",alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #30363d",flexShrink:0}}>
        <span style={{fontWeight:"bold",fontSize:13,color:"#58a6ff",flex:1}}>📦 Packing List</span>
        <button onClick={exportTxt}
          style={{background:"#21262d",border:"1px solid #30363d",color:"#8b949e",
            padding:"3px 10px",borderRadius:4,cursor:"pointer",fontSize:10,marginRight:8}}>⬇ .txt</button>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18}}>×</button>
      </div>
      <div style={{overflowY:"auto",flex:1}}>
        {placed.length===0&&(
          <div style={{padding:"20px 14px",color:"#444",fontSize:11,textAlign:"center",fontStyle:"italic"}}>
            No gear placed yet.
          </div>
        )}
        {catKeys.length>0&&(
          <div style={{padding:"5px 14px 3px",fontSize:9,color:"#555",fontWeight:"bold",letterSpacing:1,textTransform:"uppercase",background:"#0d1117",borderBottom:"1px solid #21262d"}}>
            Gear · {placed.length} item{placed.length!==1?"s":""}
          </div>
        )}
        {catKeys.map(function(cat){
          return(
            <div key={cat}>
              <div style={{padding:"3px 14px 2px",fontSize:9,color:"#3a4a5a",fontWeight:"bold",letterSpacing:1,textTransform:"uppercase"}}>{cat}</div>
              {byCategory[cat].map(function(item){
                return <CheckRow key={item.pg.instanceId} rowKey={item.pg.instanceId}
                  label={item.def.name} sub={item.def.wMM+"×"+item.def.dMM+"mm"}/>;
              })}
            </div>
          );
        })}
        {cables.length>0&&(
          <>
            <div style={{padding:"5px 14px 3px",fontSize:9,color:"#555",fontWeight:"bold",letterSpacing:1,textTransform:"uppercase",background:"#0d1117",borderTop:"1px solid #21262d",borderBottom:"1px solid #21262d",marginTop:4}}>
              Cables · {cables.length} run{cables.length!==1?"s":""}
            </div>
            {audioCables.length>0&&(
              <div style={{padding:"3px 14px 2px",fontSize:9,color:"#f97316",fontWeight:"bold"}}>
                Audio — ~{totalAudioM.toFixed(1)}m total
              </div>
            )}
            {audioCables.map(function(c,i){
              return <CheckRow key={c.id} rowKey={"ac"+i} label={c.from+" → "+c.to}
                sub={c.estM+"m"} color="#f97316"/>;
            })}
            {midiCables.length>0&&(
              <div style={{padding:"3px 14px 2px",fontSize:9,color:"#a855f7",fontWeight:"bold",marginTop:2}}>
                MIDI — ~{totalMidiM.toFixed(1)}m total
              </div>
            )}
            {midiCables.map(function(c,i){
              return <CheckRow key={c.id} rowKey={"mc"+i} label={c.from+" → "+c.to}
                sub={c.estM+"m"} color="#a855f7"/>;
            })}
            <div style={{padding:"8px 14px",borderTop:"1px solid #21262d",fontSize:10,color:"#444",display:"flex",gap:16,marginTop:4}}>
              <span>🎸 Audio: <span style={{color:"#f97316"}}>{totalAudioM.toFixed(1)}m</span></span>
              <span>🎹 MIDI: <span style={{color:"#a855f7"}}>{totalMidiM.toFixed(1)}m</span></span>
              <span style={{marginLeft:"auto",color:"#555"}}>{(totalAudioM+totalMidiM).toFixed(1)}m total</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── SIGNAL FLOW PANEL ─────────────────────────────────────────────────────────
function SignalFlowPanel({selInst, selDef, conns, placed, allGear, onClose}){
  if(!selInst||!selDef) return(
    <div onMouseDown={function(e){e.stopPropagation();}}
      style={{position:"absolute",top:14,right:14,width:290,background:"#161b22",
        border:"1px solid #30363d",borderRadius:8,boxShadow:"0 8px 32px #000c",zIndex:25}}>
      <div style={{display:"flex",alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #30363d"}}>
        <span style={{fontWeight:"bold",fontSize:13,color:"#58a6ff",flex:1}}>🔀 Signal Flow</span>
        <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18}}>×</button>
      </div>
      <div style={{padding:"20px 14px",color:"#444",fontSize:11,textAlign:"center",fontStyle:"italic"}}>
        Select a gear item to trace its signal flow.
      </div>
    </div>
  );

  // Classify connections
  var audioIn=[], audioOut=[], midiIn=[], midiOut=[];
  conns.forEach(function(c){
    var isSrc = c.srcInstance===selInst.instanceId;
    var isDst = c.dstInstance===selInst.instanceId;
    if(!isSrc&&!isDst) return;
    var otherId  = isSrc?c.dstInstance:c.srcInstance;
    var myPortId = isSrc?c.srcPort:c.dstPort;
    var otherPortId = isSrc?c.dstPort:c.srcPort;
    var otherPg  = placed.find(function(p){ return p.instanceId===otherId; });
    var otherDef = otherPg?allGear.find(function(g){ return g.id===otherPg.gearId; }):null;
    var myPort   = selDef.ports.find(function(p){ return p.id===myPortId; });
    var otherPort= otherDef?otherDef.ports.find(function(p){ return p.id===otherPortId; }):null;
    var item={connId:c.id, myPort:myPort, otherName:otherDef?otherDef.name:"?",
      otherPort:otherPort, isSrc:isSrc,
      otherColor:otherDef?otherDef.border:"#555"};
    if(c.type==="audio"){ if(isSrc) audioOut.push(item); else audioIn.push(item); }
    else                { if(isSrc) midiOut.push(item);  else midiIn.push(item);  }
  });

  var totalConns = audioIn.length+audioOut.length+midiIn.length+midiOut.length;

  function ConnRow({item, typeColor}){
    return(
      <div style={{display:"flex",alignItems:"stretch",gap:0,
        padding:"0",borderBottom:"1px solid #1a1f26",minHeight:44}}>
        <div style={{width:3,background:typeColor,borderRadius:"0 0 0 0",flexShrink:0}}/>
        <div style={{flex:1,padding:"7px 10px 7px 8px",display:"flex",flexDirection:"column",justifyContent:"center",gap:2}}>
          {item.isSrc?(
            <>
              <div style={{display:"flex",alignItems:"center",gap:6}}>
                <span style={{fontSize:9,color:"#555",flexShrink:0,minWidth:50,textAlign:"right"}}>
                  {item.myPort?item.myPort.label:"out"}
                </span>
                <span style={{fontSize:10,color:typeColor,flexShrink:0}}>→</span>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:11,fontWeight:"bold",color:"#e0e0e0",
                    whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{item.otherName}</div>
                  <div style={{fontSize:9,color:"#555",whiteSpace:"nowrap"}}>
                    {item.otherPort?item.otherPort.label:""}
                  </div>
                </div>
                <div style={{width:7,height:7,borderRadius:"50%",border:"1.5px solid "+item.otherColor,background:"transparent",flexShrink:0}}/>
              </div>
            </>
          ):(
            <>
              <div style={{display:"flex",alignItems:"center",gap:6}}>
                <div style={{width:7,height:7,borderRadius:"50%",border:"1.5px solid "+item.otherColor,background:"transparent",flexShrink:0}}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:11,fontWeight:"bold",color:"#e0e0e0",
                    whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{item.otherName}</div>
                  <div style={{fontSize:9,color:"#555",whiteSpace:"nowrap"}}>
                    {item.otherPort?item.otherPort.label:""}
                  </div>
                </div>
                <span style={{fontSize:10,color:typeColor,flexShrink:0}}>→</span>
                <span style={{fontSize:9,color:"#555",flexShrink:0,minWidth:50}}>
                  {item.myPort?item.myPort.label:"in"}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  function Section({title, items, typeColor, dirIcon}){
    if(!items.length) return null;
    return(
      <div>
        <div style={{display:"flex",alignItems:"center",gap:6,
          padding:"5px 14px 4px",background:"#0d1117",
          borderTop:"1px solid #21262d",borderBottom:"1px solid #21262d"}}>
          <div style={{width:8,height:8,borderRadius:1,background:typeColor,flexShrink:0}}/>
          <span style={{fontSize:9,color:"#8b949e",fontWeight:"bold",letterSpacing:1,textTransform:"uppercase",flex:1}}>{title}</span>
          <span style={{fontSize:9,color:"#444"}}>{dirIcon} {items.length}</span>
        </div>
        {items.map(function(item,i){ return <ConnRow key={item.connId+i} item={item} typeColor={typeColor}/>; })}
      </div>
    );
  }

  return(
    <div onMouseDown={function(e){e.stopPropagation();}}
      style={{position:"absolute",top:14,right:14,width:290,maxHeight:"82vh",
        background:"#161b22",border:"1px solid #30363d",borderRadius:8,
        boxShadow:"0 8px 32px #000c",zIndex:25,display:"flex",flexDirection:"column",overflow:"hidden"}}>
      {/* Header */}
      <div style={{padding:"10px 14px",borderBottom:"1px solid #30363d",flexShrink:0}}>
        <div style={{display:"flex",alignItems:"center"}}>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontWeight:"bold",fontSize:13,color:"#58a6ff",
              whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{selDef.name}</div>
            <div style={{fontSize:10,color:"#555",marginTop:1}}>
              {totalConns} connection{totalConns!==1?"s":""}
              {audioIn.length+audioOut.length>0&&<span style={{color:"#f97316",marginLeft:8}}>
                ● {audioIn.length+audioOut.length} audio
              </span>}
              {midiIn.length+midiOut.length>0&&<span style={{color:"#a855f7",marginLeft:6}}>
                ● {midiIn.length+midiOut.length} midi
              </span>}
            </div>
          </div>
          <button onClick={onClose} style={{background:"none",border:"none",color:"#666",cursor:"pointer",fontSize:18,flexShrink:0}}>×</button>
        </div>
        {/* Mini gear badge */}
        <div style={{marginTop:8,padding:"5px 8px",borderRadius:5,
          background:selDef.color,border:"1px solid "+selDef.border,
          display:"inline-flex",alignItems:"center",gap:6}}>
          <div style={{width:8,height:8,borderRadius:"50%",background:selDef.border}}/>
          <span style={{fontSize:10,color:"#ccc",fontWeight:"bold"}}>{selDef.name}</span>
          <span style={{fontSize:9,color:"#555"}}>{selDef.wMM}×{selDef.dMM}mm</span>
        </div>
      </div>
      {/* Connection list */}
      <div style={{overflowY:"auto",flex:1}}>
        {totalConns===0&&(
          <div style={{padding:"24px 14px",color:"#3a3a3a",fontSize:11,textAlign:"center",lineHeight:1.6}}>
            No connections yet.<br/>
            <span style={{color:"#2a2a2a"}}>Click ports on stage to wire up this gear.</span>
          </div>
        )}
        <Section title="Audio In"       items={audioIn}  typeColor="#22c55e" dirIcon="←"/>
        <Section title="Audio Out"      items={audioOut} typeColor="#f97316" dirIcon="→"/>
        <Section title="MIDI In"        items={midiIn}   typeColor="#3b82f6" dirIcon="←"/>
        <Section title="MIDI Out / Thru" items={midiOut} typeColor="#a855f7" dirIcon="→"/>
      </div>
    </div>
  );
}

// ── PORT LEGEND ───────────────────────────────────────────────────────────────
function PortLegend({customPortTypes}){
  var entries=[["audio-in","Audio In"],["audio-out","Audio Out"],["midi-in","MIDI In"],["midi-out","MIDI Out"],["midi-thru","MIDI Thru"],["cv-in","CV In"],["cv-out","CV Out"]];
  (customPortTypes||[]).forEach(function(cpt){entries.push([cpt.type,cpt.label]);});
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
