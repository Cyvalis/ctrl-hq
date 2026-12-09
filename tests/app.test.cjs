const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'CTRL-HQ-Preview.html'), 'utf8');
const electron = fs.readFileSync(path.join(root, 'electron.cjs'), 'utf8');
const preload = fs.readFileSync(path.join(root, 'preload.cjs'), 'utf8');
const storyRoom = fs.readFileSync(path.join(root, 'story-room.js'), 'utf8');
const storyRoomCss = fs.readFileSync(path.join(root, 'story-room.css'), 'utf8');
const workspaceLayout = fs.readFileSync(path.join(root, 'workspace-layout.js'), 'utf8');
const workspaceCss = fs.readFileSync(path.join(root, 'workspace-layout.css'), 'utf8');
const editStudio = fs.readFileSync(path.join(root, 'edit-studio.js'), 'utf8');
const editCore = fs.readFileSync(path.join(root, 'edit-core.js'), 'utf8');
const editCss = fs.readFileSync(path.join(root, 'edit-studio.css'), 'utf8');
const cadencePlanner = fs.readFileSync(path.join(root, 'cadence-planner.js'), 'utf8');
const cadenceCss = fs.readFileSync(path.join(root, 'cadence-planner.css'), 'utf8');
const editorAI = fs.readFileSync(path.join(root, 'editor-intelligence.cjs'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'build-windows.yml'), 'utf8');

function appScript({ runnable = false } = {}) {
  const start = html.lastIndexOf('<script>');
  const end = html.lastIndexOf('</script>');
  assert.ok(start >= 0 && end > start, 'main app script should exist');
  let js = html.slice(start + '<script>'.length, end);
  if (runnable) {
    const bootstrap = "document.querySelector('#search').addEventListener";
    const cut = js.indexOf(bootstrap);
    assert.ok(cut > 0, 'bootstrap marker should exist');
    js = js.slice(0, cut);
  }
  return js;
}

function runtime() {
  const store = new Map();
  const context = vm.createContext({
    console,
    URL,
    URLSearchParams,
    TextEncoder,
    crypto: webcrypto,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    localStorage: {
      getItem: (k) => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    window: {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    confirm: () => true,
  });
  new vm.Script(cadencePlanner, { filename: 'cadence-planner.js' }).runInContext(context);
  new vm.Script(appScript({ runnable: true }), { filename: 'CTRL-HQ-Preview.html' }).runInContext(context);
  return context;
}

test('application JavaScript parses', () => {
  assert.doesNotThrow(() => new vm.Script(appScript(), { filename: 'CTRL-HQ-Preview.html' }));
  assert.doesNotThrow(() => new vm.Script(storyRoom, { filename: 'story-room.js' }));
  assert.doesNotThrow(() => new vm.Script(workspaceLayout, { filename: 'workspace-layout.js' }));
  assert.doesNotThrow(() => new vm.Script(editStudio, { filename: 'edit-studio.js' }));
  assert.doesNotThrow(() => new vm.Script(editCore, { filename: 'edit-core.js' }));
  assert.doesNotThrow(() => new vm.Script(cadencePlanner, { filename: 'cadence-planner.js' }));
  assert.doesNotThrow(() => new vm.Script(editorAI, { filename: 'editor-intelligence.cjs' }));
});

test('prototype prompt dialogs are gone', () => {
  assert.equal(/\bprompt\s*\(/.test(html), false);
  assert.match(html, /id="streamEditModal"/);
  assert.match(html, /id="linkModal"/);
});

test('dependencies are pinned rather than latest ranges', () => {
  assert.equal(pkg.version, '0.11.0');
  assert.equal(pkg.devDependencies.electron, '44.4.5');
  assert.equal(pkg.devDependencies['electron-builder'], '26.15.3');
  assert.equal(pkg.dependencies['sockjs-client'], '1.6.1');
  assert.equal(pkg.dependencies['electron-updater'], '6.8.9');
  assert.equal(pkg.dependencies['ffmpeg-static'], '5.3.0');
  assert.ok(pkg.build.files.includes('story-room.js'));
  assert.ok(pkg.build.files.includes('story-room.css'));
  assert.ok(pkg.build.files.includes('workspace-layout.js'));
  assert.ok(pkg.build.files.includes('workspace-layout.css'));
  assert.ok(pkg.build.files.includes('cadence-planner.js'));
  assert.ok(pkg.build.files.includes('cadence-planner.css'));
  for(const file of ['edit-studio.js','edit-studio.css','edit-core.js','editor-intelligence.cjs'])assert.ok(pkg.build.files.includes(file));
  assert.ok(pkg.build.asarUnpack.includes('node_modules/ffmpeg-static/**'));
  for (const value of [...Object.values(pkg.dependencies), ...Object.values(pkg.devDependencies)]) {
    assert.equal(String(value).includes('latest'), false);
    assert.equal(String(value).startsWith('^'), false);
    assert.equal(String(value).startsWith('~'), false);
  }
});

function layoutRuntime() {
  const ctx = vm.createContext({window:{},document:{readyState:'loading',addEventListener(){}},console});
  new vm.Script(workspaceLayout, {filename:'workspace-layout.js'}).runInContext(ctx);
  return ctx;
}

test('layout settings use workspace storage without migrating or replacing profiles', () => {
  assert.match(workspaceLayout, /state\.ui\.workspaceLayout/);
  assert.match(html, /workspace-layout\.js/);
  assert.match(html, /workspace-layout\.css/);
  assert.match(html, /cadence-planner\.js/);
  assert.match(html, /cadence-planner\.css/);
  assert.match(html, /id="cadence"/);
  assert.match(html, /id="stories"/);
  assert.match(workspaceLayout, /function applyLayout\(/);
  assert.match(electron, /app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), 'ctrl-hq'\)\)/);
  assert.match(html, /ctrl-hq-state-v6/);
});

test('layout preferences sanitize unknown tabs and keep Home reachable', () => {
  const ctx=layoutRuntime();
  const value=JSON.parse(vm.runInContext(`JSON.stringify(window.MathanLayout.normalizeLayout({
    preset:'editing',navOrder:['library','library','unknown','stories','today'],
    hiddenTabs:['today','stories','unknown','insights'],sidebarMode:'unknown',
    density:'compact',contentWidth:'wide',storyEmphasis:'assistant',liveFocus:'chat'
  }))`,ctx));
  assert.equal(value.preset,'editing');
  assert.equal(value.navOrder.length,11);
  assert.equal(value.navOrder[0],'library');
  assert.equal(value.navOrder[1],'stories');
  assert.equal(new Set(value.navOrder).size,11);
  assert.equal(value.hiddenTabs.includes('today'),false);
  assert.equal(value.hiddenTabs.includes('stories'),true);
  assert.equal(value.sidebarMode,'auto');
  assert.equal(value.storyEmphasis,'assistant');
  assert.equal(value.liveFocus,'chat');
});

test('workspace presets preserve every feature through More tools', () => {
  const ctx=layoutRuntime();
  for (const name of ['creator','live','editing','minimal','all']) {
    const c=JSON.parse(vm.runInContext(`JSON.stringify(window.MathanLayout.forPreset('${name}'))`,ctx));
    assert.equal(c.navOrder.length,11);
    assert.ok(c.navOrder.includes('streams'));
    assert.ok(c.navOrder.includes('insights'));
    assert.equal(c.hiddenTabs.includes('today'),false);
  }
  assert.match(workspaceLayout, /workspace-more/);
  assert.match(workspaceLayout, /More tools/);
  assert.match(workspaceLayout, /Hidden tabs remain accessible/);
});

test('Story hub and live entry points are first class navigation destinations', () => {
  assert.match(workspaceLayout, /function renderStoriesHub\(/);
  assert.match(workspaceLayout, /function createStory\(/);
  assert.match(workspaceLayout, /openEditStudio\(item\.id\)/);
  assert.match(workspaceLayout, /function createNavButton\(/);
  assert.match(workspaceLayout, /openControlRoom\(\)/);
  assert.match(workspaceLayout, /data-view/);
});

test('responsive layout supports window changes and multi-column Story Room adaptation', () => {
  assert.match(workspaceCss, /height:\s*100dvh/);
  assert.match(workspaceCss, /min-width: 0 !important/);
  assert.match(workspaceCss, /@media\(max-width:1279px\)/);
  assert.match(workspaceCss, /@media\(max-width:1020px\)/);
  assert.match(workspaceCss, /@container storyroom \(max-width:1170px\)/);
  assert.match(workspaceCss, /@container storyroom \(max-width:740px\)/);
  assert.match(workspaceCss, /data-sidebar-mode="icons"/);
  assert.match(workspaceCss, /data-live-focus="preview"/);
  assert.match(workspaceCss, /data-live-focus="chat"/);
});

test('feature-purpose audit covers core supporting and optional tools', () => {
  assert.match(workspaceLayout, /Feature-purpose audit/);
  assert.match(workspaceLayout, /These are workflow justifications, not fabricated usage telemetry/);
  for (const name of ['Story Room','AI Footage Skim','Spotify remote','System health & backups'])assert.ok(workspaceLayout.includes(name));
  assert.match(workspaceLayout, /EXTRA_FEATURES/);
  assert.match(workspaceLayout, /featureRanks/);
  assert.match(workspaceLayout, /hidden features keep all of their data/i);
});

test('old workspaces migrate without losing collections', () => {
  const ctx = runtime();
  const out = vm.runInContext(`JSON.stringify(migrate({
    version: 4,
    weeklyTargets: { Twitch: 2 },
    items: [{ id:'i', title:'Old item', stage:'Inbox', type:'Idea', platform:['Twitch'], priority:'Normal', createdAt:new Date().toISOString() }],
    streams: [{ id:'s', title:'Old stream', date:'2026-09-01', time:'20:00', goals:[], moments:[] }],
    assets: [{ id:'a', name:'old.png', kind:'Image', size:1, addedAt:new Date().toISOString() }]
  }))`, ctx);
  const migrated = JSON.parse(out);
  assert.equal(migrated.version, 9);
  assert.equal(migrated.items.length, 1);
  assert.equal(migrated.streams.length, 1);
  assert.equal(migrated.assets.length, 1);
  assert.deepEqual(migrated.items[0].metrics, { views: 0, likes: 0, comments: 0 });
});

test('calendar date keys use local time rather than UTC date slicing', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'Europe/London';
  try {
    const ctx = runtime();
    const key = vm.runInContext(`localDateKey(new Date('2026-06-01T23:30:00Z'))`, ctx);
    assert.equal(key, '2026-06-02');
  } finally {
    if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
  }
});

test('backup payload strips credentials and adds a format envelope', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`(() => {
    state=seedState();
    state.integrations.twitch.accessToken='twitch-secret';
    state.integrations.streamlabs.token='sl-secret';
    state.integrations.obs.password='obs-secret';
    state.integrations.youtube.apiKey='yt-secret';
    return JSON.stringify(backupPayload());
  })()`, ctx);
  const payload = JSON.parse(raw);
  assert.equal(payload.format, 'ctrl-hq-backup');
  assert.equal(payload.appVersion, '0.10.4');
  assert.equal(payload.workspace.integrations.twitch.accessToken, undefined);
  assert.equal(payload.workspace.integrations.streamlabs.token, undefined);
  assert.equal(payload.workspace.integrations.obs.password, '');
  assert.equal(payload.workspace.integrations.youtube.apiKey, '');
});

test('stream plans support unscheduled backlog imports and Control Room selection', () => {
  assert.match(html, /ctrlhq-stream-plans/);
  assert.match(html, /Import plans/);
  assert.match(html, /Planned streams/);
  assert.match(html, /Unscheduled/);
  assert.match(html, /id="smPlanPicker"/);
  assert.match(html, /Choose a planned stream/);
  assert.match(html, /function importStreamPlans\(/);
  assert.match(html, /function chooseControlRoomPlan\(/);

  const ctx = runtime();
  const data = JSON.parse(vm.runInContext(`JSON.stringify(migrate({
    version:6.2,
    items:[],assets:[],
    streams:[{id:'u',title:'Unscheduled plan',date:null,time:null,goals:['Goal'],moments:[],status:'Planned'}]
  }))`, ctx));
  assert.equal(data.streams[0].date, '');
  assert.equal(data.streams[0].time, '');
  assert.equal(data.streams[0].status, 'Planned');
  assert.equal(data.streams[0].planOrder, 1);
});

test('Control Room interactive selectors survive the one-second session timer', () => {
  assert.match(html, /el\.dataset\.signature===signature/);
  assert.match(html, /active\.id==='smPlanSelect'/);
  assert.match(html, /el\.dataset\.signature=signature/);
  assert.match(html, /sceneSignature=JSON\.stringify/);
  assert.match(html, /document\.activeElement!==select/);
  assert.match(html, /select\.dataset\.signature=sceneSignature/);
  assert.match(html, /timerHandle=setInterval\(renderStreamMode,1000\)/);
});

test('Streams page can navigate large plan backlogs', () => {
  assert.match(html, /streamBrowse=/);
  assert.match(html, /Search titles, mods, goals/);
  assert.match(html, /All series/);
  assert.match(html, /All phases/);
  assert.match(html, /Jump to a plan/);
  assert.match(html, /Compact/);
  assert.match(html, /Detailed/);
  assert.match(html, /streamCompactCard/);
  assert.match(html, /stream-pagination/);
  assert.match(html, /perPage:12/);
  assert.match(html, /historyOpen:false/);
});

test('starting another stream resumes the already-live session instead of creating two', () => {
  const ctx = runtime();
  ctx.document = { querySelector: () => ({ classList: { add() {}, remove() {}, contains() { return false; } } }) };
  const result = vm.runInContext(`(() => {
    save=()=>{}; renderStreamMode=()=>{}; toast=()=>{};
    state.streams=[
      {id:'live',title:'Existing',status:'Live',startedAt:'2026-09-30T18:00:00Z',goals:[],completedGoals:[],talkingPoints:[],moments:[]},
      {id:'new',title:'New',status:'Planned',goals:[],completedGoals:[],talkingPoints:[],moments:[]}
    ];
    startStream('new');
    return JSON.stringify({streamId,statuses:state.streams.map(s=>[s.id,s.status])});
  })()`, ctx);
  const parsed = JSON.parse(result);
  assert.equal(parsed.streamId, 'live');
  assert.deepEqual(parsed.statuses, [['live','Live'],['new','Planned']]);
});

test('desktop bridge contains secure secrets and path-based media IPC', () => {
  assert.match(electron, /native:secret:get/);
  assert.match(electron, /media:pick/);
  assert.match(electron, /media:fileUrl/);
  assert.match(preload, /secrets:/);
  assert.match(preload, /pickFiles/);
});

test('one media file can be linked to multiple content projects', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`(() => {
    state=seedState();
    state.items=[
      {id:'a',title:'Clip A',stage:'Editing',type:'Clip',platform:['Shorts'],priority:'Normal',assetIds:['vod'],metrics:{}},
      {id:'b',title:'Clip B',stage:'Editing',type:'Clip',platform:['TikTok'],priority:'Normal',assetIds:['vod'],metrics:{}}
    ];
    state.assets=[{id:'vod',name:'stream.mp4',kind:'Video',size:100,contentItemId:'a'}];
    reconcileAssetLinks();
    return JSON.stringify({asset:state.assets[0],a:state.items[0],b:state.items[1]});
  })()`, ctx);
  const data = JSON.parse(raw);
  assert.deepEqual(new Set(data.asset.contentItemIds), new Set(['a','b']));
  assert.deepEqual(data.a.assetIds, ['vod']);
  assert.deepEqual(data.b.assetIds, ['vod']);
});


test('legacy appearance preferences migrate into the single MATHAN HQ identity', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`JSON.stringify(migrate({
    version:5.2,
    appearance:{theme:'bearcave',scale:1.2},
    items:[],streams:[],assets:[]
  }))`, ctx);
  const data = JSON.parse(raw);
  assert.equal(data.version, 9);
  assert.deepEqual(data.appearance, { theme:'mathan', scale:1.2 });
  assert.match(html, /html\[data-theme="mathan"\]/);
  assert.match(html, /JACKMATHAN CREATOR STUDIO/);
  assert.doesNotMatch(html, /onclick="setTheme\('cave95'\)"/);
  assert.match(html, /setUIScale/);
  assert.match(html, /--fs-body/);
});

test('compact-window layout can collapse navigation without hiding the workspace', () => {
  assert.match(html, /@media\(max-width:1180px\)/);
  assert.match(html, /grid-template-columns:82px minmax\(0,1fr\)/);
  assert.match(html, /body\{min-width:720px\}/);
});

test('desktop media references never delete the original source file', () => {
  assert.match(html, /The original file will not be deleted/);
  assert.doesNotMatch(electron, /ipcMain\.handle\(['\"]media:delete/);
  assert.doesNotMatch(electron, /unlinkSync\(String\(filePath/);
  assert.doesNotMatch(electron, /rmSync\(String\(filePath/);
});


test('Stream Mode supports an offline Control Room without creating stream history', () => {
  assert.match(html, /function openControlRoom\(/);
  assert.match(html, /Control Room opened · choose a planned stream/);
  assert.match(html, /OFFLINE CONTROL/);
  assert.match(html, /Start tracked session/);
});

test('Stream Mode cockpit includes native preview and studio transition controls', () => {
  assert.match(html, /id="smPreviewVideo"/);
  assert.match(html, /id="smStudioToggle"/);
  assert.match(html, /id="smTakeButton"/);
  assert.match(electron, /preview:listSources/);
  assert.match(electron, /setDisplayMediaRequestHandler/);
  assert.match(electron, /streamlabs:studio/);
  assert.match(electron, /streamlabs:take/);
  assert.match(preload, /setStudioMode/);
  assert.match(preload, /takeTransition/);
  assert.match(electron, /minWidth: 760/);
});

test('Twitch dashboard and chat permissions are explicit and wired through the native bridge', () => {
  assert.match(html, /channel:manage:broadcast/);
  assert.match(html, /user:read:chat/);
  assert.match(html, /user:write:chat/);
  assert.match(html, /\/channels/);
  assert.match(html, /\/chat\/messages/);
  assert.match(electron, /channel\.chat\.message/);
  assert.match(electron, /eventsub\/subscriptions/);
  assert.match(preload, /onChatEvent/);
});

test('reliability pass includes interrupted-session recovery choices', () => {
  assert.match(html, /id="recoveryModal"/);
  assert.match(html, /function promptSessionRecovery\(/);
  assert.match(html, /function resumeRecoveredSession\(/);
  assert.match(html, /function finishRecoveredSession\(/);
  assert.match(html, /function discardRecoveredSession\(/);
  assert.match(html, /RUN_KEY='ctrl-hq-runtime-active-v1'/);
});

test('desktop diagnostics and window geometry persist through the native bridge', () => {
  assert.match(electron, /ctrl-hq\.log/);
  assert.match(electron, /window-state\.json/);
  assert.match(electron, /getNormalBounds/);
  assert.match(electron, /render-process-gone/);
  assert.match(electron, /native:openLogs/);
  assert.match(preload, /diagnostics:/);
  assert.match(preload, /openLogs/);
});

test('missing path media can be relinked without replacing content relationships', () => {
  assert.match(electron, /media:relink/);
  assert.match(preload, /relink:/);
  assert.match(html, /Locate file…/);
  assert.match(html, /function relinkPreviewAsset\(/);
  assert.doesNotMatch(electron, /ipcMain\.handle\(['\"]media:delete/);
});

test('backup restore creates an undo snapshot before replacing workspace state', () => {
  assert.match(html, /PRE_RESTORE_KEY='ctrl-hq-pre-restore-v1'/);
  assert.match(html, /automatic undo snapshot/i);
  assert.match(html, /function undoLastRestore\(/);
  assert.match(html, /lastRestoreAt/);
  assert.match(html, /lastBackupAt/);
});

test('system health and UI navigation state are part of the migrated workspace', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`JSON.stringify(migrate({
    version:5.3,
    appearance:{theme:'cave95',scale:1.1},
    ui:{lastView:'settings'},
    reliability:{lastBackupAt:'2026-10-01T10:00:00.000Z'},
    items:[],streams:[],assets:[]
  }))`, ctx);
  const data = JSON.parse(raw);
  assert.equal(data.version, 9);
  assert.equal(data.ui.lastView, 'settings');
  assert.equal(data.reliability.lastBackupAt, '2026-10-01T10:00:00.000Z');
  assert.match(html, /System status/);
  assert.match(html, /Run health check/);
});



test('Spotify desktop authentication uses PKCE and a loopback redirect without a client secret', () => {
  assert.match(electron, /SPOTIFY_REDIRECT_URI = 'http:\/\/127\.0\.0\.1:43821\/callback'/);
  assert.match(electron, /code_challenge_method/);
  assert.match(electron, /code_verifier/);
  assert.match(electron, /grant_type: 'authorization_code'/);
  assert.equal(/spotify[^\n]{0,120}client_secret/i.test(electron), false);
  assert.match(preload, /spotify:/);
  assert.match(preload, /spotify:auth:start/);
});

test('Spotify playback bridge exposes the intended remote controls only', () => {
  for (const action of ['play','pause','next','previous','seek','volume','shuffle','repeat','transfer']) {
    assert.match(electron, new RegExp(`action === '${action}'`));
  }
  assert.match(html, /user-read-playback-state/);
  assert.match(html, /user-modify-playback-state/);
  assert.match(html, /id="spotifyMini"/);
  assert.match(html, /id="smSpotify"/);
  assert.match(html, /function spotifyControl\(/);
});

test('Spotify settings migrate into v0.6 without placing OAuth tokens in workspace state', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`JSON.stringify(migrate({
    version:5.4,
    integrations:{spotify:{status:'connected',clientId:'spotify-client',deviceId:'device-1'}},
    items:[],streams:[],assets:[]
  }))`, ctx);
  const data = JSON.parse(raw);
  assert.equal(data.version, 9);
  assert.equal(data.integrations.spotify.clientId, 'spotify-client');
  assert.equal(data.integrations.spotify.deviceId, 'device-1');
  assert.equal(data.integrations.spotify.accessToken, undefined);
  assert.equal(data.integrations.spotify.refreshToken, undefined);
  assert.match(html, /ctrl-hq-state-v6/);
  assert.match(html, /OLD5='ctrl-hq-state-v5'/);
});

test('Spotify UI makes the non-broadcast policy explicit', () => {
  assert.match(html, /private remote for your own listening/i);
  assert.match(html, /does not capture, rebroadcast or synchronise Spotify audio/i);
  assert.match(html, /Spotify remote/);
  assert.match(html, /Spotify Connect device/);
});


test('private in-app updater uses electron-updater and publishes NSIS metadata', () => {
  assert.match(electron, /require\('electron-updater'\)/);
  assert.match(electron, /githubUpdateToken/);
  assert.match(electron, /safeStorage/);
  assert.match(electron, /setFeedURL/);
  assert.match(electron, /private: true/);
  assert.match(electron, /downloadUpdate\(\)/);
  assert.match(electron, /quitAndInstall\(false, true\)/);
  assert.doesNotMatch(electron, /powershell\.exe/i);
  assert.doesNotMatch(electron, /Start-Process/);
  assert.match(preload, /updates:event/);
  assert.match(preload, /onEvent/);
  assert.match(html, /Software updates/);
  assert.match(html, /fine-grained GitHub token/i);
  assert.match(html, /Contents: Read-only/);
  assert.match(workflow, /dist\/\*\.yml/);
  assert.match(workflow, /dist\/\*\.blockmap/);
  assert.doesNotMatch(html, /secrets\.get\(['"]githubUpdateToken/);
});

test('Control Room exposes Streamlabs source editing and visibility controls', () => {
  assert.match(electron, /streamlabs:sources/);
  assert.match(electron, /streamlabs:source:update/);
  assert.match(electron, /streamlabs:source:properties/);
  assert.match(electron, /streamlabs:source:visibility/);
  assert.match(electron, /getPropertiesFormData/);
  assert.match(electron, /setPropertiesFormData/);
  assert.match(preload, /updateSourceProperties/);
  assert.match(html, /data-cr-panel="sources"/);
  assert.match(html, /id="smSourceList"/);
  assert.match(html, /sourceEditorModal/);
  assert.match(html, /openStreamlabsSourceEditor/);
});

test('Twitch moderation and Ads Manager scopes and endpoints are wired', () => {
  for (const scope of [
    'moderator:manage:chat_messages',
    'moderator:manage:banned_users',
    'moderator:manage:chat_settings',
    'channel:read:ads',
    'channel:manage:ads',
    'channel:edit:commercial'
  ]) assert.match(html, new RegExp(scope.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')));
  assert.match(html, /\/moderation\/chat/);
  assert.match(html, /\/moderation\/bans/);
  assert.match(html, /\/chat\/settings/);
  assert.match(html, /\/channels\/ads/);
  assert.match(html, /\/channels\/commercial/);
  assert.match(html, /moderationModal/);
  assert.match(html, /data-cr-panel="ads"/);
  assert.match(html, /id="smAdsSummary"/);
});

test('EventSub activity feed subscribes to follows, rewards, subs, Bits, raids and ads', () => {
  for (const eventType of [
    'channel.follow',
    'channel.channel_points_custom_reward_redemption.add',
    'channel.channel_points_automatic_reward_redemption.add',
    'channel.subscribe',
    'channel.subscription.message',
    'channel.subscription.gift',
    'channel.cheer',
    'channel.raid',
    'channel.ad_break.begin'
  ]) assert.match(electron, new RegExp(eventType.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')));
  assert.match(electron, /this\.emit\('activity'/);
  assert.match(html, /data-cr-panel="events"/);
  assert.match(html, /id="smEventLog"/);
  assert.match(html, /function addTwitchActivity/);
  assert.match(html, /activity:Array\.isArray/);
});

test('Control Room has program preview helper and Spotify volume slider', () => {
  assert.match(html, /id="smPreviewVideo"/);
  assert.match(html, /Auto program/);
  assert.match(html, /useBestProgramPreview/);
  assert.match(html, /sm-spotify-volume/);
  assert.match(html, /spotifySetVolume/);
});


test('Streamlabs source list is scoped to the active scene and visibility is scene-item aware', () => {
  assert.match(electron, /activeScene\.resourceId/);
  assert.match(electron, /getItems/);
  assert.match(electron, /for \(const item of Array\.isArray\(sceneItems\)/);
  assert.match(electron, /sceneItemId = ''/);
  assert.match(preload, /setSourceVisibility: \(sourceId, visible, sceneItemId = ''\)/);
  assert.match(html, /source items from the active scene|current active scene/i);
  assert.doesNotMatch(html, /other scene/);
});



test('v0.7 MATHAN HQ identity is the default and retires legacy selectable themes', () => {
  const ctx = runtime();
  const fresh = JSON.parse(vm.runInContext(`JSON.stringify(seedState())`, ctx));
  assert.equal(fresh.version, 9);
  assert.equal(fresh.appearance.theme, 'mathan');
  assert.equal(fresh.ui.controlRoomTab, 'session');
  const migrated = JSON.parse(vm.runInContext(`JSON.stringify(migrate({version:6.1,appearance:{theme:'cave95',scale:1.1},items:[],streams:[],assets:[]}))`, ctx));
  assert.equal(migrated.appearance.theme, 'mathan');
  assert.match(html, /html\[data-theme="mathan"\]/);
  assert.match(html, /MATHAN HQ/);
  assert.match(html, /JACKMATHAN CREATOR STUDIO/);
});

test('Control Room uses progressive disclosure instead of permanently showing every tool', () => {
  for (const tab of ['session','sources','events','ads','music','twitch']) {
    assert.match(html, new RegExp(`data-cr-tab="${tab}"`));
    assert.match(html, new RegExp(`data-cr-panel="${tab}"`));
  }
  assert.match(html, /function setControlRoomTab\(/);
  assert.match(html, /function applyControlRoomTab\(/);
  assert.match(html, /class="sm-chat-column"/);
  assert.match(html, /class="sm-program"/);
});
test('Creator Journeys survive migration and can link streams to a longer arc', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`JSON.stringify(migrate({
    version:6.6,
    journeys:[{id:'j1',title:'The Worst PMC',game:'Escape from Tarkov',status:'Active',competency:{Aim:2}}],
    items:[],assets:[],
    streams:[{id:'s1',title:'Learn Customs',journeyId:'j1',status:'Planned',goals:[],moments:[],sessionEvents:[{id:'e1',kind:'Lesson',label:'Stop re-peeking',offsetSeconds:10}]}]
  }))`, ctx);
  const data = JSON.parse(raw);
  assert.equal(data.version, 9);
  assert.equal(data.journeys[0].title, 'The Worst PMC');
  assert.equal(data.streams[0].journeyId, 'j1');
  assert.equal(data.streams[0].sessionEvents[0].kind, 'Lesson');
  assert.match(html, /Creator journeys/);
  assert.match(html, /Start Tarkov 20-hour experiment/);
  assert.match(html, /captureJourneyEvent/);
});

test('Video Workshop is evidence-first and stores a manual storyboard before AI analysis', () => {
  assert.match(html, /id="videoWorkshopModal"/);
  assert.match(html, /function openVideoWorkshop/);
  assert.match(html, /function workshopCoverage/);
  assert.match(html, /Evidence verified/);
  assert.match(html, /Source\/timecode fields are explicit/);
  assert.match(html, /Copy paper edit/);
  assert.match(html, /No storyboard beats yet/);
});

test('MATHAN HQ rebrand preserves legacy workspace identifiers for migration safety', () => {
  assert.equal(pkg.build.productName, 'MATHAN HQ');
  assert.equal(pkg.build.appId, 'uk.ctrlbxt.ctrlhq');
  assert.match(electron, /app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), 'ctrl-hq'\)\)/);
  assert.doesNotMatch(electron, /app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), 'CTRL HQ'\)\)/);
  assert.match(html, /const KEY='ctrl-hq-state-v6'/);
  assert.match(html, /MATHAN HQ/);
  assert.doesNotMatch(html, />CTRL HQ</);
});

test('v0.8 migrates completed sessions into the Session to Story model', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`JSON.stringify(migrate({
    version:7,
    items:[],assets:[],
    streams:[{
      id:'s1',title:'Tarkov baseline',status:'Completed',
      goals:['Survive'],completedGoals:['Survive'],moments:[{id:'m1',kind:'Moment',label:'First extract',offsetSeconds:120}],
      sessionEvents:[{id:'e1',kind:'Success / Extract',label:'Extracted',offsetSeconds:125}]
    }]
  }))`, ctx);
  const data=JSON.parse(raw),s=data.streams[0];
  assert.equal(data.version, 9);
  assert.equal(s.recordingAssetId,'');
  assert.equal(s.recordingSessionZeroSeconds,0);
  assert.deepEqual(s.storyHarvest,{});
  assert.equal(s.sessionEvents.length,1);
});

test('Session to Story exposes recording calibration and trusted evidence harvesting', () => {
  assert.match(html,/id="storyLabModal"/);
  assert.match(html,/Session → Story/);
  assert.match(html,/function openStoryLab\(/);
  assert.match(html,/function storyEvidenceItems\(/);
  assert.match(html,/function setStorySessionZero\(/);
  assert.match(html,/recordingSessionZeroSeconds/);
  assert.match(html,/Keep','Maybe','Ignore/);
  assert.match(html,/Add all Keep/);
  assert.match(html,/Completed objective/);
});

test('verified Story Harvest evidence remains traceable inside Video Workshop', () => {
  assert.match(html,/function addEvidenceToVideo\(/);
  assert.match(html,/sourceStreamId:s\.id/);
  assert.match(html,/sourceEvidenceKey:key/);
  assert.match(html,/sourceInSeconds:range\.inSeconds/);
  assert.match(html,/sourceOutSeconds:range\.outSeconds/);
  assert.match(html,/verified:true/);
  assert.match(html,/Review source/);
  assert.match(html,/function openBeatSource\(/);
  assert.match(html,/function storyboardRuntime\(/);
  assert.match(html,/Verified sourced runtime/);
});

test('legacy Video Workshop paper-edit ordering remains available under v0.9', () => {
  assert.match(html,/function moveWorkshopBeat\(/);
  assert.match(html,/moveWorkshopBeat\('\$\{b\.id\}',-1\)/);
  assert.match(html,/moveWorkshopBeat\('\$\{b\.id\}',1\)/);
});

test('v0.9 migrates Journeys and footage into creator-first story fields', () => {
  const ctx = runtime();
  const raw = vm.runInContext(`JSON.stringify(migrate({
    version:8,
    items:[],
    streams:[],
    journeys:[{id:'j1',title:'Journey',premise:'Can I improve?',nextMission:'Record baseline',status:'Active'}],
    assets:[{id:'a1',name:'solo.mp4',kind:'Video',size:10,addedAt:new Date().toISOString()}]
  }))`, ctx);
  const data=JSON.parse(raw);
  assert.equal(data.version,9);
  assert.equal(data.journeys[0].chapter,'');
  assert.deepEqual(data.journeys[0].openThreads,[]);
  assert.equal(data.journeys[0].nextRecordingGoal,'Record baseline');
  assert.equal(data.assets[0].footageRole,'Gameplay');
  assert.equal(data.assets[0].sourceKind,'Off-stream');
  assert.equal(data.assets[0].journeyId,'');
  assert.equal(data.assets[0].analysis,null);
});

test('v0.9 Story Room replaces form-heavy workflow with footage story and assistant columns', () => {
  assert.match(html, /story-room\.css/);
  assert.match(html, /story-room\.js/);
  assert.match(storyRoom, /Follow the story, not the spreadsheet/);
  assert.match(storyRoom, /Everything you can build a story from/);
  assert.match(storyRoom, /Story Room/);
  assert.match(storyRoom, /What you have/);
  assert.match(storyRoom, /Build the argument visually/);
  assert.match(storyRoom, /Suggestions, not decisions/);
  assert.match(storyRoomCss, /\.story-room-layout/);
  assert.match(storyRoomCss, /\.footage-grid-v9/);
});

test('Journey v0.9 focuses on chapter open threads and the next recording goal', () => {
  assert.match(storyRoom, /Current chapter/);
  assert.match(storyRoom, /Open story threads/);
  assert.match(storyRoom, /Record next/);
  assert.match(storyRoom, /nextRecordingGoal/);
  assert.match(storyRoom, /openThreads/);
  assert.match(storyRoom, /srPlanJourneyStream/);
});

test('Footage Pool treats off-stream material as first-class story evidence', () => {
  for (const role of ['Gameplay','A-roll','B-roll','Facecam','Voiceover','Screen recording']) assert.ok(storyRoom.includes(role));
  assert.match(storyRoom, /sourceKind:'Off-stream'/);
  assert.match(storyRoom, /srImportFootageForJourney/);
  assert.match(storyRoom, /srSetFootageJourney/);
  assert.match(storyRoom, /stayInStory/);
});

test('AI footage skim is explicit conservative and source-limited', () => {
  assert.match(electron, /gpt-4o-transcribe-diarize/);
  assert.match(electron, /gpt-4.1-mini/);
  assert.match(electron, /segment_time', '480'/);
  assert.match(electron, /maxFrames = 10/);
  assert.match(electron, /frames are NOT continuous video/i);
  assert.match(electron, /Use ONLY the transcript evidence/i);
  assert.match(electron, /Never invent gameplay events or claims/i);
  assert.match(preload, /ai:analyze/);
  assert.match(preload, /ai:event/);
  assert.match(storyRoom, /AI candidates remain unverified/);
  assert.match(storyRoom, /Suggestions never enter a story until you accept them/);
});

test('OpenAI footage intelligence key stays in Windows secure storage', () => {
  assert.match(electron, /openaiApiKey/);
  assert.match(electron, /setSecureSecret\('openaiApiKey'/);
  assert.match(electron, /getSecureSecret\('openaiApiKey'/);
  assert.match(storyRoom, /encrypted in Windows secure storage/);
  assert.doesNotMatch(storyRoom, /state\.[^\n]{0,80}openaiApiKey/);
});

test('AI transcripts are derived filesystem data rather than workspace transcript payloads', () => {
  assert.match(electron, /analysisFolder\(assetId\)/);
  assert.match(electron, /transcript\.json/);
  assert.match(electron, /analysis\.json/);
  assert.match(electron, /app\.getPath\('userData'\), 'analysis'/);
  assert.match(electron, /transcriptSegmentCount: segments\.length/);
  assert.doesNotMatch(storyRoom, /analysis\.segments\s*=/);
});

test('Windows identity is explicit while legacy appId and userData stay stable', () => {
  assert.equal(pkg.build.appId, 'uk.ctrlbxt.ctrlhq');
  assert.equal(pkg.build.productName, 'MATHAN HQ');
  assert.equal(pkg.build.nsis.shortcutName, 'MATHAN HQ');
  assert.equal(pkg.build.nsis.uninstallDisplayName, 'MATHAN HQ');
  assert.match(electron, /app\.setAppUserModelId\('uk\.ctrlbxt\.ctrlhq'\)/);
  assert.match(electron, /app\.setPath\('userData', path\.join\(app\.getPath\('appData'\), 'ctrl-hq'\)\)/);
});
test('Chat moderation clearly distinguishes broadcaster messages from viewer moderation', () => {
  assert.match(html, /mod-toolbar-label">MOD/);
  assert.match(html, /class="chat-self"/);
  assert.match(html, /Broadcaster messages cannot be deleted, timed out or banned/);
  assert.match(html, /m\.userId&&!self/);
});

test('Cadence planner seeds and migrates inside the existing workspace state', () => {
  const ctx = runtime();
  const cadence = JSON.parse(vm.runInContext('JSON.stringify(state.cadence)', ctx));
  assert.equal(cadence.projects.length, 3);
  assert.equal(cadence.launchTasks.length, 5);
  assert.equal(cadence.targets.streams, 2);
  const migrated = ctx.window.CadencePlanner.migrate({ energyMode: 'Low', projects: [{ id: 'kept', title: 'My project', tasks: ['One'], done: { 0: true } }] });
  assert.equal(migrated.energyMode, 'Low');
  assert.equal(migrated.projects[0].title, 'My project');
  assert.equal(migrated.projects[0].done[0], true);
  assert.equal(migrated.launchTasks.length, 5);
});


test('modal backdrops dismiss only when the backdrop itself is clicked', () => {
  const overlays = ['journeyModal','storyLabModal','videoWorkshopModal','captureModal','editModal','streamEditModal','linkModal','assetModal','reviewModal','integrationModal'];
  for (const id of overlays) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const handler = new RegExp(`document\\.querySelector\\('#${escaped}'\\)\\.addEventListener\\('click',event=>\\{if\\(event\\.target===event\\.currentTarget\\)`);
    assert.match(html, handler, `${id} should ignore clicks originating inside its panel`);
  }
  assert.doesNotMatch(html, /document\.querySelector\('#(?:journeyModal|storyLabModal|videoWorkshopModal|captureModal|editModal|streamEditModal|linkModal|assetModal|reviewModal|integrationModal)'\)\.addEventListener\('click',\(\)=>/);
});


test('Control Room layout adapts its real markup to compact and short windows', () => {
  assert.match(html, /class="sm-clean-layout"/);
  assert.match(html, /class="sm-stage"/);
  assert.match(html, /class="sm-chat-column"/);
  assert.match(html, /@media\(max-width:1180px\)\{\s*\.sm-clean-layout\{grid-template-columns:minmax\(0,1fr\) minmax\(280px,320px\)\}/);
  assert.match(html, /@media\(max-width:900px\)\{\s*\.sm-clean-layout\{height:calc\(100vh - 112px\);grid-template-columns:minmax\(0,1fr\);overflow:auto\}/);
  assert.match(html, /@media\(max-height:760px\) and \(min-width:901px\)/);
});


test('Edit Studio backdrop also ignores text-selection mouse releases', () => {
  assert.match(editStudio, /addEventListener\('click',e=>\{if\(e\.target===e\.currentTarget\)editClose\(\)\}\)/);
  assert.doesNotMatch(editStudio, /e\.target\.id==='editStudioModal'/);
});
