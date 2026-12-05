const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const hand = require("../mechanical-hands-3d.js");

const W = 640, H = 480;
const dot = (a,b) => a.reduce((sum,x,i)=>sum+x*b[i],0);
const equivalent = (a,b) => Math.abs(dot(a,b)) > .9999;
const mapped = n => Math.max(0,Math.min(1,.5+(n-.5)*1.08))*100;

function landmarks(side,rotation,centre=[320,-240,0],gap=.65) {
  const s=side==="left"?1:-1;
  const points=Array.from({length:21},()=>[0,1,0]);
  points[0]=[0,0,0];
  points[5]=[s*.5,1,0];points[9]=[s*.15,1.18,0];
  points[13]=[-s*.15,1.18,0];points[17]=[-s*.5,1,0];
  points[4]=[s*.25-gap/2,1.53,0];points[8]=[s*.25+gap/2,1.53,0];
  return points.map(p => {
    const q=hand.rotatePoint(rotation,p.map(v=>v*78)).map((v,i)=>v+centre[i]);
    return {x:1-q[0]/W,y:-q[1]/H,z:-q[2]/W};
  });
}

function tracked(marks,at) {
  return {wristX:mapped(1-marks[0].x),wristY:mapped(marks[0].y),seenAt:at};
}

test("closed 3D mesh contains arm, materials and independently hinged jaws",()=>{
  const mesh=hand.buildMesh();
  assert.ok(mesh instanceof Float32Array);
  assert.ok(mesh.length/30>2500 && mesh.length/30<8000);
  assert.ok(mesh.every(Number.isFinite));
  const materials=new Set(),groups=new Set();let ymin=Infinity,ymax=-Infinity,zmin=Infinity,zmax=-Infinity;
  for(let i=0;i<mesh.length;i+=10) {
    materials.add(mesh[i+8]);groups.add(mesh[i+9]);
    ymin=Math.min(ymin,mesh[i+1]);ymax=Math.max(ymax,mesh[i+1]);
    zmin=Math.min(zmin,mesh[i+2]);zmax=Math.max(zmax,mesh[i+2]);
    assert.ok(Math.abs(Math.hypot(mesh[i+3],mesh[i+4],mesh[i+5])-1)<.001);
  }
  assert.deepEqual([...materials].sort(),[0,1,2,3,4,5]);
  assert.deepEqual([...groups].sort(),[-1,0,1]);
  assert.ok(ymax-ymin>3.3 && zmax-zmin>.65);
});

test("pinch closes both jaws without crossing and holds their midpoint nearly fixed",()=>{
  const open=hand.jawTipGap(0),closed=hand.jawTipGap(1);
  assert.ok(open>.8 && closed>0 && closed<.04);
  let previous=open;
  for(let n=1;n<=20;n++) {
    const gap=hand.jawTipGap(n/20);assert.ok(gap<previous);previous=gap;
  }
  assert.ok(Math.abs(hand.gripCenter(hand.jawAngle(0))-hand.gripCenter(hand.jawAngle(1)))<.04);
});

test("both anatomical sides recover pitch, yaw and roll from all three landmark axes",()=>{
  for(const side of ["left","right"]) {
    for(const angles of [[0,0,0],[-28,53,44],[63,-79,-122],[-72,114,179],[34,155,-179]]) {
      const q=hand.euler(...angles), marks=landmarks(side,q);
      const actual=hand.palmRotation(marks,W,H,side);
      assert.ok(actual && equivalent(actual,q),`${side} ${angles}: ${actual}`);
    }
  }
});

test("a degenerate palm is rejected and pinch-gap measurements remain orientation independent",()=>{
  const invalid=Array.from({length:21},()=>({x:.5,y:.5,z:0}));
  assert.equal(hand.palmRotation(invalid,W,H,"left"),null);
  const q=hand.euler(43,-88,95);
  const open=hand.pinchGap(landmarks("left",q,undefined,.7),W,H);
  const closed=hand.pinchGap(landmarks("left",q,undefined,.08),W,H);
  assert.ok(open>closed*5);
  assert.ok(Math.abs(open-hand.pinchGap(landmarks("left",hand.euler(0,0,0),undefined,.7),W,H))<.0001);
});

test("raw landmarks match the game's two wrist assignments, regardless of detection order",()=>{
  const leftQ=hand.euler(34,21,-43),rightQ=hand.euler(-21,-42,69);
  const left=landmarks("left",leftQ,[180,-200,0]),right=landmarks("right",rightQ,[460,-230,0]);
  const sample={landmarks:[right,left],width:W,height:H,at:1000};
  const hands=new Map([["left",tracked(left,1001)],["right",tracked(right,1001)]]);
  const result=hand.matchLandmarks(sample,hands);
  assert.ok(equivalent(result.get("left").rotation,leftQ));
  assert.ok(equivalent(result.get("right").rotation,rightQ));
  hands.set("left",{...tracked(left,1001),missing:true});
  assert.equal(hand.matchLandmarks(sample,hands).has("left"),false);
  assert.equal(hand.matchLandmarks({...sample,at:2000},hands).size,0);
});

test("quaternion interpolation does not flip at 180 degrees and mouse poses still point inward",()=>{
  const before=hand.euler(0,0,179),after=hand.euler(0,0,-179);
  const middle=hand.slerp(before,after,.5);
  assert.ok(equivalent(middle,hand.euler(0,0,180)));
  assert.ok(Math.abs(Math.hypot(...middle)-1)<.00001);
  assert.ok(hand.rotatePoint(hand.neutralPose("left"),[0,1,0])[0]>0);
  assert.ok(hand.rotatePoint(hand.neutralPose("right"),[0,1,0])[0]<0);
});

test("the bootstrap forwards tracker results unchanged on worker and compatibility paths",async()=>{
  const file=fs.readFileSync(path.join(__dirname,"../restoration-fx.js"),"utf8");
  const marker=file.indexOf("/*\n * Mechanical-gripper bootstrap");
  assert.ok(marker>0);
  const handlers=new Map(), messages=[], scripts=[];
  const worker={postMessage(...args){messages.push(args);},addEventListener(name,fn){handlers.set(name,fn);}};
  const result={multiHandLandmarks:[landmarks("left",hand.euler(0,0,0))]};
  const model={detect(){return result;},close(){return "closed";}};
  const window={portableTracking:{worker:()=>worker,onPage:async()=>model}};
  vm.runInNewContext(file.slice(marker),{window,performance:{now:()=>1234},URL,
    document:{currentScript:{src:"https://example.test/time-restorer/restoration-fx.js"},createElement:()=>({}),head:{append:s=>scripts.push(s)}},
    location:{href:"https://example.test/time-restorer/"},console});
  assert.equal(scripts[0].src,"https://example.test/time-restorer/mechanical-hands-3d.js");
  const wrapped=window.portableTracking.worker();
  const input={bitmap:{width:960,height:540}};
  wrapped.postMessage(input,[]);handlers.get("message")({data:result});
  assert.equal(messages[0][0],input);
  assert.equal(window.restorerHandPoseSource.latest.width,960);
  assert.equal(window.restorerHandPoseSource.latest.height,540);
  assert.equal(window.restorerHandPoseSource.latest.landmarks[0],result.multiHandLandmarks[0]);
  const embedded=await window.portableTracking.onPage(()=>{});
  assert.equal(embedded.detect({videoWidth:1440,videoHeight:1080},1250),result);
  assert.equal(window.restorerHandPoseSource.latest.sequence,2);
  assert.equal(window.restorerHandPoseSource.latest.width,1440);
  assert.equal(embedded.close(),"closed");
});

// Mock the rendering API to check lifecycle and game wiring separately from
// browser/driver-specific shader compilation. No camera or real GPU is used.
function mockGame({noWebGL=false,failDraw=false}={}) {
  const frames=[],children=[],draws=[],warnings=[];
  const gl={};let id=0;
  for(const name of ["createShader","createProgram","createBuffer","createTexture"])gl[name]=()=>({id:++id});
  for(const name of ["getShaderParameter","getProgramParameter"])gl[name]=()=>true;
  gl.getAttribLocation=()=>0;gl.getUniformLocation=(_,name)=>name;
  gl.drawArrays=(...args)=>{if(failDraw)throw Error("mock GPU failure");draws.push(args);};
  for(const name of ["shaderSource","compileShader","deleteShader","attachShader","linkProgram","useProgram","bindBuffer","bufferData","enableVertexAttribArray","vertexAttribPointer","uniform1i","activeTexture","bindTexture","pixelStorei","texImage2D","texParameteri","generateMipmap","clearColor","clearDepth","enable","depthFunc","blendFuncSeparate","deleteTexture","viewport","clear","uniform2f","uniformMatrix3fv","uniform1f"])gl[name]=()=>{};
  const ctx={getImageData:(_,__,w,h)=>({data:new Uint8ClampedArray(w*h*4)})};
  for(const name of ["fillRect","putImageData","beginPath","moveTo","lineTo","stroke","closePath","fill","save","translate","scale","drawImage","restore"])ctx[name]=()=>{};
  const layer={querySelector:()=>null,append:node=>children.push(node)};
  const newCanvas=()=>({style:{},width:0,height:0,events:new Map(),setAttribute(){},getContext(type){return type==="webgl"?(noWebGL?null:gl):ctx;},
    addEventListener(name,fn){this.events.set(name,fn);},remove(){this.removed=true;}});
  const arms=["left","right"].map(side=>({side,node:{style:{}}}));
  const window={};
  const context={window,document:{hidden:false,querySelector:()=>layer,createElement:newCanvas},
    arms,frame:{clientWidth:900,clientHeight:506},camera:null,trackingActive:true,currentHold:null,levelIndex:0,motionReduced:false,
    showCameraHands:()=>true,trackedHands:new Map(),visibleHands:new Map(),
    drawArm(arm){arm.node.style.opacity="1";},performance:{now:()=>1000},requestAnimationFrame:fn=>frames.push(fn),
    console:{warn:(...args)=>warnings.push(args)},devicePixelRatio:1};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../mechanical-hands-3d.js"),"utf8"),context);
  return {context,arms,window,frames,children,draws,warnings};
}

test("game integration draws both hands and restores 2D sprites after a graphics failure",()=>{
  const good=mockGame();
  good.context.drawArm(good.arms[0],200,110);good.context.drawArm(good.arms[1],500,150);
  assert.equal(good.arms[0].node.style.visibility,"hidden");
  good.frames.shift()(1016);assert.equal(good.draws.length,2);
  const lost=good.children[0].events.get("webglcontextlost");lost({preventDefault(){}});
  assert.equal(good.arms[0].node.style.visibility,"");
  const bad=mockGame({failDraw:true});
  bad.context.drawArm(bad.arms[0],200,110);bad.frames.shift()(1016);
  assert.equal(bad.window.restorerMechanicalHands.mode,"2d-fallback");
  bad.context.drawArm(bad.arms[0],200,110);
  assert.equal(bad.arms[0].node.style.visibility,"");
});

test("without a WebGL context the original game renderer is left alone",()=>{
  const game=mockGame({noWebGL:true});
  game.context.drawArm(game.arms[0],200,110);
  assert.equal(game.arms[0].node.style.opacity,"1");
  assert.notEqual(game.arms[0].node.style.visibility,"hidden");
  assert.equal(game.children[0].removed,true);
});
