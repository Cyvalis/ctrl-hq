/* MATHAN HQ v0.9.1 — workspace layout, navigation, story hub and feature map.
   No new storage key; preferences are saved with the existing workspace. */
(function () {
  'use strict';
  const NAV = [
    {id:'today',title:'Home',symbol:'⌂',group:'Overview',always:true,why:'Overview of active work, integrations and what to do next.'},
    {id:'journeys',title:'Journeys',symbol:'◈',group:'Plan',why:'Maintain the ongoing story, current chapter and next recording mission.'},
    {id:'cadence',title:'Cadence',symbol:'⌁',group:'Plan',why:'Plan sustainable weekly output and long-range music releases.'},
    {id:'streams',title:'Streams',symbol:'●',group:'Plan',why:'Manage the scheduled and unscheduled recording backlog.'},
    {id:'stories',title:'Stories',symbol:'▣',group:'Produce',why:'Enter a video project without searching through the content board.'},
    {id:'library',title:'Footage Pool',symbol:'▧',group:'Produce',why:'Find and classify raw footage, including off-stream recordings.'},
    {id:'content',title:'Content Pipeline',symbol:'▤',group:'Produce',why:'Track publishing stages, captions and output destinations; not narrative editing.'},
    {id:'clips',title:'Clip Review',symbol:'✂',group:'Produce',why:'Quickly turn short highlights into posts; long-form assembly belongs to Story Room.'},
    {id:'live',title:'Control Room',symbol:'◉',group:'Live',action:true,why:'Scene and source management, Twitch moderation, events and stream operation.'},
    {id:'calendar',title:'Calendar',symbol:'□',group:'Review',why:'See deadlines and scheduled content together; planning itself stays with Streams and Content.'},
    {id:'insights',title:'Insights',symbol:'↗',group:'Review',why:'Review content results if metrics are tracked; may be hidden until there is useful data.'}
  ];
  const GROUPS=['Overview','Plan','Produce','Live','Review'];
  const ids=NAV.map(n=>n.id);
  const navById=Object.fromEntries(NAV.map(n=>[n.id,n]));
  const PRESETS={
    creator:{hidden:['calendar','insights'],sidebarMode:'auto',density:'comfortable',contentWidth:'focused',storyEmphasis:'balanced',liveFocus:'balanced'},
    live:{hidden:['stories','calendar','insights','content'],sidebarMode:'auto',density:'compact',contentWidth:'wide',storyEmphasis:'balanced',liveFocus:'preview'},
    editing:{hidden:['streams','live','calendar','insights'],sidebarMode:'auto',density:'comfortable',contentWidth:'wide',storyEmphasis:'story',liveFocus:'balanced'},
    minimal:{hidden:['streams','live','clips','content','calendar','insights'],sidebarMode:'icons',density:'compact',contentWidth:'focused',storyEmphasis:'story',liveFocus:'balanced'},
    all:{hidden:[],sidebarMode:'auto',density:'comfortable',contentWidth:'wide',storyEmphasis:'balanced',liveFocus:'balanced'}
  };
  const OPTIONS={
    sidebarMode:['auto','expanded','icons'],
    density:['comfortable','compact'],
    contentWidth:['focused','wide'],
    storyEmphasis:['balanced','story','footage','assistant'],
    liveFocus:['balanced','preview','chat']
  };
  const EXTRA_FEATURES=[
    {name:'Post-stream review',rank:'Supporting',reason:'Capture lessons and send trustworthy session evidence into Story Room.',where:'Streams → completed session'},
    {name:'Creator video pipeline',rank:'Core',reason:'Track editing and publishing status independently of storyboard structure.',where:'Content Pipeline'},
    {name:'Story Room',rank:'Core',reason:'Build the long-form story with A-roll, B-roll, VO and sourced beat ordering.',where:'Stories → Open Story Room'},
    {name:'AI Footage Skim',rank:'Optional',reason:'Save manual skimming time on selected files; requires an API key and usage costs.',where:'Footage Pool → AI skim'},
    {name:'Twitch moderation & ads',rank:'Situational',reason:'Useful while broadcasting; leave inside Control Room instead of a permanent standalone tab.',where:'Control Room'},
    {name:'Streamlabs/OBS controls',rank:'Situational',reason:'Only relevant when controlling a broadcasting application.',where:'Control Room'},
    {name:'Spotify remote',rank:'Optional',reason:'Private playback controls. Not an audio routing or rebroadcasting feature.',where:'Settings → Spotify'},
    {name:'System health & backups',rank:'Essential',reason:'Protect workspaces, credentials, media references and update reliability.',where:'Settings'}
  ];
  const layoutDefault=()=>({
    preset:'creator',navOrder:[...ids],hiddenTabs:[...PRESETS.creator.hidden],
    sidebarMode:'auto',density:'comfortable',contentWidth:'focused',storyEmphasis:'balanced',liveFocus:'balanced'
  });
  function normalizeLayout(raw) {
    const source=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
    const defaults=layoutDefault();
    const order=Array.isArray(source.navOrder)?source.navOrder.filter(id=>ids.includes(id)):[];
    const unique=[...new Set(order)];
    const hidden=Array.isArray(source.hiddenTabs)?source.hiddenTabs.filter(id=>ids.includes(id)&&!navById[id].always):defaults.hiddenTabs;
    const value={
      preset:typeof source.preset==='string'&&PRESETS[source.preset]?source.preset:(source.preset?'custom':'creator'),
      navOrder:[...unique,...ids.filter(id=>!unique.includes(id))],
      hiddenTabs:[...new Set(hidden)]
    };
    for(const [key,choices] of Object.entries(OPTIONS))value[key]=choices.includes(source[key])?source[key]:defaults[key];
    return value;
  }
  function forPreset(name){
    if(!PRESETS[name])return layoutDefault();
    return normalizeLayout({preset:name,navOrder:[...ids],hiddenTabs:[...PRESETS[name].hidden],...PRESETS[name]});
  }
  window.MathanLayout={NAV,PRESETS,normalizeLayout,forPreset};
  let originalShow=null;
  let navButtons={};
  let navHost=null;
  let originalRenderSettings=null;
  let originalRenderAll=null;
  let initialized=false;
  let storySearch='';

  function config(){
    if(!state.ui||typeof state.ui!=='object')state.ui={};
    const normalized=normalizeLayout(state.ui.workspaceLayout);
    state.ui.workspaceLayout=normalized;
    return normalized;
  }
  function setConfig(part){
    const value=normalizeLayout({...config(),...part});
    state.ui.workspaceLayout=value;
    applyLayout();
    save(false);
    if(currentView==='settings')renderSettings();
  }
  function applyLayout(){
    const c=config(),root=document.documentElement;
    root.dataset.sidebarMode=c.sidebarMode;
    root.dataset.density=c.density;
    root.dataset.contentWidth=c.contentWidth;
    root.dataset.storyEmphasis=c.storyEmphasis;
    root.dataset.liveFocus=c.liveFocus;
    // Keep our legacy appearance scale untouched. The responsive CSS uses --ui-scale.
    renderNavigation();
  }
  function setPreset(name){setConfig(forPreset(name));toast('Workspace preset: '+(name==='all'?'All tools':name));}
  function changeOption(key,value){
    if(!Object.hasOwn(OPTIONS,key)||!OPTIONS[key].includes(value))return;
    setConfig({...config(),[key]:value,preset:'custom'});
  }
  function setTabHidden(id,hidden){
    if(!navById[id]||navById[id].always)return;
    const c=config(),next=new Set(c.hiddenTabs);
    if(hidden)next.add(id);else next.delete(id);
    setConfig({...c,hiddenTabs:[...next],preset:'custom'});
  }
  function moveNav(id,dir){
    const c=config(),group=navById[id]?.group;
    if(!group)return;
    const list=c.navOrder.filter(key=>navById[key]?.group===group),index=list.indexOf(id),next=index+Number(dir);
    if(index<0||next<0||next>=list.length)return;
    const dest=list[next],other=c.navOrder.indexOf(dest),here=c.navOrder.indexOf(id);
    if(here<0||other<0)return;
    [c.navOrder[here],c.navOrder[other]]=[c.navOrder[other],c.navOrder[here]];
    setConfig({...c,preset:'custom'});
  }
  function resetLayout(){setConfig(layoutDefault());toast('Default creator layout restored');}

  function createNavButton(item) {
    const old=navButtons[item.id];
    if(old)return old;
    const b=document.createElement('button');
    if(!item.action)b.dataset.view=item.id;
    b.type='button';
    b.innerHTML='<span class="symbol">'+item.symbol+'</span><span class="label">'+item.title+'</span>';
    b.onclick=item.action?()=>openControlRoom():()=>show(item.id);
    b.title=item.title+' — '+item.why;
    navButtons[item.id]=b;
    return b;
  }
  function renderNavigation(){
    if(!navHost)return;
    const c=config(),frag=document.createDocumentFragment(),hidden=[];
    for(const group of GROUPS){
      const visible=c.navOrder.map(id=>navById[id]).filter(item=>item&&item.group===group&&!c.hiddenTabs.includes(item.id));
      const tucked=c.navOrder.map(id=>navById[id]).filter(item=>item&&item.group===group&&c.hiddenTabs.includes(item.id));
      hidden.push(...tucked);
      if(!visible.length)continue;
      const section=document.createElement('div');section.className='workspace-nav-group';
      const label=document.createElement('div');label.className='nav-title';label.textContent=group;section.appendChild(label);
      const nav=document.createElement('nav');nav.className='nav';nav.setAttribute('aria-label',group);
      for(const item of visible)nav.appendChild(createNavButton(item));
      section.appendChild(nav);frag.appendChild(section);
    }
    if(hidden.length){
      const details=document.createElement('details');details.className='workspace-more';details.id='workspaceMore';
      const summary=document.createElement('summary');summary.setAttribute('aria-label','More tools ('+hidden.length+')');summary.innerHTML='<span>More tools ('+hidden.length+')</span><span class="workspace-more-icon" aria-hidden="true">···</span>';details.appendChild(summary);
      const list=document.createElement('nav');list.className='nav';list.setAttribute('aria-label','Other available tools');
      for(const item of hidden)list.appendChild(createNavButton(item));details.appendChild(list);frag.appendChild(details);
    }
    const wasOpen=!!navHost.querySelector('#workspaceMore[open]');
    navHost.replaceChildren(frag);
    if(wasOpen)navHost.querySelector('#workspaceMore')?.setAttribute('open','');
    const selected=document.querySelector('.view.active')?.id||currentView||'today';
    navHost.querySelectorAll('[data-view]').forEach(b=>{
      const active=b.dataset.view===selected;
      b.classList.toggle('active',active);
      if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    });
    navHost.querySelectorAll('button').forEach(b=>{if(b.dataset.view)b.title=navById[b.dataset.view]?.title||''});
  }
  function setupNav(){
    const sidebar=document.querySelector('.sidebar');if(!sidebar)return;
    const nodes=[...sidebar.querySelectorAll(':scope > nav.nav button[data-view]')];
    for(const b of nodes){
      navButtons[b.dataset.view]=b;
      b.title=navById[b.dataset.view]?.why||b.dataset.view;
    }
    const old=[...sidebar.querySelectorAll(':scope > nav.nav,:scope > .nav-title')];
    navHost=document.createElement('div');navHost.className='workspace-nav-tree';navHost.setAttribute('aria-label','Workspace navigation');
    const capture=sidebar.querySelector(':scope > .capture');
    if(capture)capture.insertAdjacentElement('afterend',navHost);else sidebar.prepend(navHost);
    for(const el of old)el.remove();
  }
  function renderStoriesHub(){
    const target=document.querySelector('#stories');if(!target)return;
    const matches=state.items.filter(i=>i.type==='Video').filter(i=>!storySearch||[i.title,i.workshop?.premise,i.stage].filter(Boolean).join(' ').toLowerCase().includes(storySearch));
    const ordered=[...matches].sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||'')));
    target.innerHTML='<div class="page">'+head('Story projects','Make the video, not another form.','Open a working story, review its raw material and continue shaping the A-roll, B-roll and voiceover.', '<div class="heading-actions"><button class="primary" onclick="MathanLayout.createStory()">＋ New story</button></div>')+
      '<div class="workspace-story-hub-toolbar"><input aria-label="Filter story projects" placeholder="Search videos and story premises…" value="'+esc(storySearch)+'" oninput="MathanLayout.filterStories(this.value)" /><button class="secondary" onclick="show(\'library\')">Footage Pool</button><button class="secondary" onclick="show(\'content\')">Content Pipeline</button><span class="muted">'+ordered.length+' stories</span></div>'+
      '<div class="workspace-story-hub-grid">'+(ordered.length?ordered.map(i=>{
        const w=i.workshop||{},beats=w.beats||[],j=(state.journeys||[]).find(j=>j.id===i.journeyId);
        const verified=beats.filter(b=>b.verified).length;
        return '<article class="workspace-story-hub-item"><div class="eyebrow">'+esc(j?.title||'Standalone video')+'</div><h3>'+esc(i.title)+'</h3><p>'+esc(w.premise||i.hook||'No premise yet. Open the Story Room to describe the video.')+'</p><div class="story-hub-meta"><span>'+esc(i.stage||'Planned')+'</span><span>'+beats.length+' beats</span><span>'+verified+' verified</span><span>'+(i.assetIds||[]).length+' linked files</span></div><div class="story-hub-actions"><button class="primary" onclick="openEditStudio(\''+i.id+'\')">Open Edit Studio</button><button class="secondary" onclick="openVideoWorkshop(\''+i.id+'\')">Story Room</button><button class="secondary" onclick="openEdit(\''+i.id+'\')">Production details</button></div></article>'
      }).join(''):'<article class="workspace-story-hub-item"><h3>No stories yet</h3><p>Create a video project to start writing a premise and matching existing footage to story beats.</p><div class="story-hub-actions"><button class="primary" onclick="MathanLayout.createStory()">Create your first story</button></div></article>')+'</div></div>';
  }
  function createStory(){
    const item={id:uid('content'),title:'Untitled video',stage:'Planned',type:'Video',platform:['YouTube'],priority:'Normal',createdAt:new Date().toISOString(),assetIds:[],metrics:{views:0,likes:0,comments:0},workshop:{premise:'',viewerPromise:'',targetLength:'12–18 minutes',style:'Story-driven',voNotes:'',beats:[],aiDecisions:{}}};
    state.items.unshift(item);save(false);renderStoriesHub();openEditStudio(item.id);
  }
  function filterStories(q,keepFocus=false){storySearch=String(q||'').trim().toLowerCase();renderStoriesHub();if(!keepFocus){const input=document.querySelector('#stories input[aria-label="Filter story projects"]');input?.focus();if(input){input.setSelectionRange(input.value.length,input.value.length)}}}

  const featureRanks={
    'today':'Core','journeys':'Core','cadence':'Core','stories':'Core','library':'Core','streams':'Core','live':'Core',
    'content':'Supporting','clips':'Supporting','calendar':'Optional','insights':'Optional'
  };
  function renderFeatureMap(){
    const observed={
      today:state.items.length+' content projects',
      journeys:(state.journeys||[]).filter(j=>j.status==='Active').length+' active journeys',
      cadence:(state.cadence?.projects||[]).length+' music projects',
      stories:state.items.filter(i=>i.type==='Video').length+' video projects',
      library:state.assets.length+' media references',
      streams:state.streams.filter(s=>s.status==='Planned').length+' planned streams',
      live:state.streams.filter(s=>s.status==='Live').length+' live sessions',
      content:state.items.filter(i=>i.stage==='Published').length+' published posts',
      clips:state.streams.reduce((n,s)=>n+(s.moments||[]).length,0)+' recorded moments',
      calendar:state.streams.filter(s=>!!s.date&&s.status==='Planned').length+' scheduled streams',
      insights:state.items.filter(i=>i.stage==='Published'&&Number(i.metrics?.views||0)>0).length+' posts with view metrics'
    };
    return '<details class="panel settings-section" id="workspaceFeatureMap"><summary><strong>Feature-purpose audit</strong> · What earns a place in the workspace?</summary><p class="workspace-layout-help">These are workflow justifications, not fabricated usage telemetry. Counts are drawn from your saved workspace. Optional tools can be tucked under More tools; they are never deleted.</p><div class="workspace-feature-map">'+NAV.map(item=>
      '<article class="workspace-feature"><span class="feature-rank">'+featureRanks[item.id]+' · '+esc(observed[item.id])+'</span><strong>'+item.title+'</strong><p>'+esc(item.why)+'</p><button class="secondary" onclick="MathanLayout.go(\''+item.id+'\')">Open</button></article>'
    ).join('')+EXTRA_FEATURES.map(f=>'<article class="workspace-feature"><span class="feature-rank">'+f.rank+'</span><strong>'+f.name+'</strong><p>'+f.reason+'</p><span class="workspace-layout-help">Find it: '+f.where+'</span></article>').join('')+'</div></details>';
  }
  function groupEditor(group,c){
    const list=c.navOrder.map(id=>navById[id]).filter(n=>n?.group===group);
    if(!list.length)return'';
    return '<div class="workspace-nav-custom-group"><h4>'+group+'</h4>'+list.map((n,i)=>{
      const visible=!c.hiddenTabs.includes(n.id);
      return '<div class="workspace-nav-custom-row"><label><input type="checkbox" '+(visible?'checked':'')+' '+(n.always?'disabled':'')+' onchange="MathanLayout.hide(\''+n.id+'\',!this.checked)" /><span>'+n.title+'</span></label><button type="button" aria-label="Move '+n.title+' up" '+(i===0?'disabled':'')+' onclick="MathanLayout.move(\''+n.id+'\',-1)">↑</button><button type="button" aria-label="Move '+n.title+' down" '+(i===list.length-1?'disabled':'')+' onclick="MathanLayout.move(\''+n.id+'\',1)">↓</button></div>';
    }).join('')+'</div>';
  }
  function buttons(key,values,c,labels){
    return '<div class="workspace-layout-choices">'+values.map(value=>'<button type="button" class="'+(c[key]===value?'active':'')+'" aria-pressed="'+(c[key]===value)+'" onclick="MathanLayout.option(\''+key+'\',\''+value+'\')">'+(labels[value]||value)+'</button>').join('')+'</div>';
  }
  function layoutSettingsMarkup(){
    const c=config();
    return '<article class="panel settings-section" id="workspaceLayoutSettings">'+
    '<div class="panel-top"><div><div class="eyebrow">Workspace layout</div><h3>Make MATHAN HQ fit how you work.</h3></div><span class="pill">SAVED WITH WORKSPACE</span></div>'+
    '<div class="workspace-layout-panel">'+
      '<div class="workspace-layout-section"><strong>Starting layouts</strong><p class="workspace-layout-help">Presets change what appears in the sidebar, panel density and Story Room emphasis. Hidden tabs remain accessible under More tools.</p><div class="workspace-layout-choices">'+Object.keys(PRESETS).map(id=>'<button type="button" class="'+(c.preset===id?'active':'')+'" onclick="MathanLayout.preset(\''+id+'\')">'+(id==='all'?'All tools':id[0].toUpperCase()+id.slice(1))+'</button>').join('')+'</div></div>'+
      '<div class="workspace-layout-section"><strong>Sidebar behaviour</strong>'+buttons('sidebarMode',OPTIONS.sidebarMode,c,{auto:'Auto compact',expanded:'Expanded',icons:'Icons'})+'<p class="workspace-layout-help">Expanded and Auto switch to icon navigation in narrow windows, so the content never gets crushed.</p></div>'+
      '<div class="workspace-layout-section"><strong>Information density</strong>'+buttons('density',OPTIONS.density,c,{comfortable:'Comfortable',compact:'Compact'})+'</div>'+
      '<div class="workspace-layout-section"><strong>Page width</strong>'+buttons('contentWidth',OPTIONS.contentWidth,c,{focused:'Focused reading',wide:'Fill available width'})+'</div>'+
      '<div class="workspace-layout-section"><strong>Story Room emphasis</strong>'+buttons('storyEmphasis',OPTIONS.storyEmphasis,c,{balanced:'Balanced',story:'Story first',footage:'Footage first',assistant:'Assistant first'})+'</div>'+ 
      '<div class="workspace-layout-section"><strong>Control Room emphasis</strong>'+buttons('liveFocus',OPTIONS.liveFocus,c,{balanced:'Balanced',preview:'Larger preview',chat:'Larger chat'})+'</div>'+
      '<div class="workspace-layout-section"><strong>Navigation order & visibility</strong><p class="workspace-layout-help">Show/hide each tab and move it within its group. Home and Settings stay available. Hidden features keep all of their data.</p><div class="workspace-nav-custom-grid">'+GROUPS.map(g=>groupEditor(g,c)).join('')+'</div></div>'+
      '<div class="workspace-layout-section"><div class="workspace-layout-choices"><button type="button" onclick="MathanLayout.reset()">Restore defaults</button></div><p class="workspace-layout-help">This changes presentation only. It never deletes Journeys, footage, streams, clips, integrations or storyboard content.</p></div>'+
    '</div></article>';
  }
  function injectLayoutSettings(){
    const page=document.querySelector('#settings .page');if(!page)return;
    if(page.querySelector('#workspaceLayoutSettings'))return;
    const placeholder=document.createElement('div');placeholder.innerHTML=layoutSettingsMarkup()+renderFeatureMap();
    const target=page.querySelector('#updateSettingsPanel')||page.querySelector('.settings-section');
    if(target)target.insertAdjacentElement('afterend',placeholder.lastElementChild);
    else page.prepend(placeholder.lastElementChild);
    const layout=document.createElement('div');layout.innerHTML=layoutSettingsMarkup();
    const feature=page.querySelector('#workspaceFeatureMap');
    if(feature)feature.insertAdjacentElement('beforebegin',layout.firstElementChild);
    else page.prepend(layout.firstElementChild);
  }
  function go(id){if(id==='live')openControlRoom();else show(id);}
  function installWrappers(){
    originalShow=show;
    show=function(v){
      originalShow(v);
      if(v==='stories')renderStoriesHub();
      if(v==='cadence'&&window.renderCadence)window.renderCadence();
      if(v==='stories'){
        const context=document.querySelector('#topContextLabel');if(context)context.textContent='Stories';
      }
      renderNavigation();
    };
    originalRenderSettings=renderSettings;
    renderSettings=function(){originalRenderSettings();injectLayoutSettings()};
    originalRenderAll=renderAll;
    renderAll=function(){originalRenderAll();renderStoriesHub();renderNavigation();if(currentView==='cadence'&&window.renderCadence)window.renderCadence()};
  }
  function start(){
    if(initialized)return;
    initialized=true;
    setupNav();
    installWrappers();
    window.MathanLayout={...window.MathanLayout,createStory,filterStories,preset:setPreset,option:changeOption,hide:setTabHidden,move:moveNav,reset:resetLayout,go,renderStoriesHub,applyLayout,renderFeatureMap};
    applyLayout();
    renderStoriesHub();
    if(currentView==='settings')renderSettings();
    if(currentView==='stories')show('stories');
    if(currentView==='cadence')show('cadence');
    document.addEventListener('keydown',e=>{
      if(e.altKey&&!e.ctrlKey&&!e.metaKey){
        const match={'1':'today','2':'journeys','3':'stories','4':'library','5':'streams','6':'cadence'}[e.key];
        if(match){e.preventDefault();go(match)}
      }
    });
    save(false);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
  else setTimeout(start,0);
})();
