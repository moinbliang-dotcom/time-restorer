const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const xr=require('../quest-xr.js');
const I=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
test('the existing animation loop leaves Quest wrist angles to native input while retaining webcam rotation',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  const code=source.slice(source.indexOf('function displayedGripAngle(hand)'),source.indexOf('function hasLostGrip(hand,time)'));
  const context={arms:[],visibleHands:new Map([['right',{turn:37}]]),trackedHands:new Map(),size:{w:1280,h:720}};
  vm.runInNewContext(code,context);
  assert.equal(context.displayedGripAngle({grips:new Set(['quest-right'])}),null);
  assert.equal(context.displayedGripAngle({grips:new Set(['camera-right'])}),37);
});
function fixture({rejectSession=false,rejectGL=false}={}) {
  const calls={requests:[],paints:0,destroyed:0,normalFrames:0,cameraStopped:0};
  class Session extends EventTarget {
    inputSources=[];renderState={};visibilityState='visible';
    requestAnimationFrame(fn){this.callback=fn;return 1;}
    cancelAnimationFrame(){this.callback=null;}
    updateRenderState(v){this.renderState=v;}
    async requestReferenceSpace(){return new EventTarget();}
    async end(){this.dispatchEvent(new Event('end'));}
  }
  const session=new Session(),nodes=[];
  const context2d={measureText:s=>({width:s.length*10})};
  for(const name of ['fillRect','strokeRect','fillText','save','restore','beginPath','rect','clip','drawImage','translate','rotate','arc','fill','stroke'])context2d[name]=()=>{};
  function node(tag){return {tag,style:{},hidden:false,textContent:'',setAttribute(){},append(n){nodes.push(n);},getContext:()=>context2d};}
  const host=node('div');
  const c={console,Map,Set,Promise,Float32Array,setTimeout,clearTimeout,performance:{now:()=>1000},
    document:{createElement:node,body:host,querySelector:()=>host,querySelectorAll:()=>[]},
    navigator:{xr:{isSessionSupported:async()=>true,async requestSession(type,options){calls.requests.push({type,options});if(rejectSession)throw new Error('Permission denied');return session;}}},
    XRWebGLLayer:class{constructor(){this.framebuffer={};}getViewport(){return {x:0,y:0,width:100,height:100};}},
    requestAnimationFrame(){calls.normalFrames++;},animate(){},getComputedStyle:()=>({display:'block'}),
    LEVELS:[{name:'Stonehenge',place:'United Kingdom'}],levelIndex:-1,loading:false,complete:false,currentHold:null,cursor:{x:50,y:50},
    camera:null,parts:[],landscape:{complete:false},guide:{width:0},frame:{getBoundingClientRect:()=>({left:0,top:0,width:1280,height:720})},
    statusText:{textContent:''},canPlay:()=>true,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),resetCarry(){c.currentHold=null;},
    async start(i){c.levelIndex=i;},trayPose(){},release(){},lift(){},positionCarry(){},placement(){},
    training:{end(){}},suspendCameraTracking(){calls.cameraStopped++;},TimeRestorerHand3D:{},isSecureContext:true};
  c.TimeRestorerQuest={...xr,createRenderer(){return {gl:{async makeXRCompatible(){if(rejectGL)throw new Error('Graphics initialization failed');}},
    render(views,layer,board,canvas,hands){calls.paints++;calls.board=board;calls.hands=hands;assert.ok(views.length);},destroy(){calls.destroyed++;}};}};
  c.window=c;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../quest-game.js'),'utf8'),c);
  const frame={getViewerPose:()=>({transform:{matrix:I()},views:[{projectionMatrix:I(),transform:{inverse:{matrix:I()}}}]})};
  return {c,calls,session,frame,nodes};
}
test('VR startup requests native hand tracking, stops webcam inference, and renders the game through the XR loop',async()=>{
  const f=fixture();await f.c.restorerQuest.enter();
  assert.equal(f.calls.requests[0].type,'immersive-vr');assert.deepEqual([...f.calls.requests[0].options.requiredFeatures],['hand-tracking']);
  assert.equal(f.calls.cameraStopped,1);assert.equal(f.c.restorerQuestActive,true);assert.equal(f.c.levelIndex,0);
  f.session.callback(1000,f.frame);assert.equal(f.calls.paints,1);assert.ok(f.calls.board.width>0);
  await f.session.end();assert.equal(f.c.restorerQuestActive,false);assert.equal(f.calls.destroyed,1);assert.equal(f.calls.normalFrames,1);
});
test('denied XR permission leaves the desktop game available and allows retry',async()=>{
  const f=fixture({rejectSession:true});await f.c.restorerQuest.enter();assert.equal(f.c.restorerQuestActive,false);
  assert.equal(f.calls.destroyed,0);await f.c.restorerQuest.enter();assert.equal(f.calls.requests.length,2);
});
test('a graphics failure after XR permission ends the session and restores the normal loop',async()=>{
  const f=fixture({rejectGL:true});await f.c.restorerQuest.enter();
  assert.equal(f.c.restorerQuestActive,false);assert.equal(f.calls.destroyed,1);assert.equal(f.calls.normalFrames,1);
});
test('the actual game bridge renders a frame with native wrist joints instead of invoking a webcam',async()=>{
  const f=fixture();await f.c.restorerQuest.enter();
  const joints={wrist:[0,0,-.4],'thumb-tip':[.06,.16,-.4],'index-finger-tip':[.01,.16,-.4],
    'middle-finger-metacarpal':[0,.05,-.4],'index-finger-metacarpal':[-.035,.05,-.4],'pinky-finger-metacarpal':[.035,.05,-.4]};
  f.session.inputSources=[{handedness:'left',hand:new Map(Object.keys(joints).map(k=>[k,k])),targetRaySpace:{}}];
  f.frame.getJointPose=name=>{const p=joints[name];return {transform:{position:{x:p[0],y:p[1],z:p[2]}}};};
  f.frame.getPose=()=>({transform:{matrix:I()}});
  f.session.callback(1000,f.frame);assert.equal(f.calls.paints,1);assert.equal(f.calls.hands[0].side,'left');
  assert.deepEqual(Array.from(f.calls.hands[0].matrix.slice(12,15)),[0,0,Math.fround(-.4)]);
  await f.session.end();
});
test('native pinch reaches the real game bridge, wrist rotation turns the held stone, and opening places it',async()=>{
  const f=fixture();await f.c.restorerQuest.enter();
  const part={home:{angle:25},sprite:{naturalWidth:10},button:{hidden:false},bounds:[40,30,20,20]};
  f.c.pieceAtCameraPoint=()=>part;
  f.c.lift=(p,side)=>{f.c.currentHold={part:p,grips:new Set([side]),angle:25,visualAngle:25,renderedCenter:{x:50,y:40},width:20,height:20};};
  f.c.positionCarry=()=>{};
  let placed=false;
  f.c.placement=(p,angle)=>{assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));return {fit:angle!==25};};
  f.c.release=side=>{assert.equal(side,'quest-right');placed=f.c.currentHold.renderedPlacement.fit;f.c.currentHold=null;};
  let gap=.7,rotation=0;
  const names=['wrist','thumb-tip','index-finger-tip','middle-finger-metacarpal','index-finger-metacarpal','pinky-finger-metacarpal'];
  const source={handedness:'right',hand:new Map(names.map(k=>[k,k])),targetRaySpace:{}};
  f.session.inputSources=[source];
  f.frame.getPose=()=>({transform:{matrix:I()}});
  f.frame.getJointPose=name=>{
    const points=[[0,0],[.01+gap*.07,.16],[.01,.16],[0,.05],[-.035,.05],[.035,.05]];
    const [x,y]=points[names.indexOf(name)],c=Math.cos(rotation),s=Math.sin(rotation);
    return {transform:{position:{x:c*x-s*y,y:s*x+c*y,z:-.4}}};
  };
  f.session.callback(1000,f.frame);gap=.1;f.session.callback(1050,f.frame);
  assert.ok(f.c.currentHold,JSON.stringify({messages:f.nodes.map(n=>n.textContent),hands:f.calls.hands,paints:f.calls.paints}));rotation=Math.PI/4;f.session.callback(1100,f.frame);
  assert.ok(Math.abs(f.c.currentHold.angle-25)>40);
  gap=.8;f.session.callback(1150,f.frame);assert.equal(placed,true);assert.equal(f.c.currentHold,null);
  await f.session.end();
});
