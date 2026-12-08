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
const distance = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const near = (a,b,epsilon=.00001) => assert.ok(distance(a,b)<epsilon,`${a} != ${b}`);
const transformPoint = (m,bone,p) => [0,1,2].map(i=>m[bone*16+i]*p[0]+m[bone*16+4+i]*p[1]+m[bone*16+8+i]*p[2]+m[bone*16+12+i]);

function landmarks(side,rotation,centre=[320,-240,0],gap=.65) {
  const s=side==="left"?1:-1;
  const points=Array.from({length:21},()=>[0,1,0]);
  points[0]=[0,0,0];
  points[5]=[s*.5,1,0];points[9]=[s*.15,1.18,0];
  points[13]=[-s*.15,1.18,0];points[17]=[-s*.5,1,0];
  points[4]=[s*.25-gap/2,1.53,0];points[8]=[s*.25+gap/2,1.53,0];
  return points.map(p => {
    const q=hand.rotatePoint(rotation,p.map(v=>v*78)).map((v,i)=>v+centre[i]);
    return {x:1-q[0]/W,y:-q[1]/H,z:q[2]/W};
  });
}

function tracked(marks,at) {
  return {wristX:mapped(1-marks[0].x),wristY:mapped(marks[0].y),seenAt:at};
}

test("closed 3D mesh contains a slim forearm, hub, thumb blade and combined finger blade",()=>{
  const mesh=hand.buildMesh();
  assert.ok(mesh instanceof Float32Array);
  assert.equal(mesh.length/30,5560,"original first-version geometry");
  assert.ok(mesh.every(Number.isFinite));
  const materials=new Set(),groups=new Set();let ymin=Infinity,ymax=-Infinity,zmin=Infinity,zmax=-Infinity,armX=0,palmX=0;
  for(let i=0;i<mesh.length;i+=10) {
    materials.add(mesh[i+8]);groups.add(mesh[i+9]);
    if(mesh[i+9]===0)armX=Math.max(armX,Math.abs(mesh[i]));
    if(mesh[i+9]===1)palmX=Math.max(palmX,Math.abs(mesh[i]));
    ymin=Math.min(ymin,mesh[i+1]);ymax=Math.max(ymax,mesh[i+1]);
    zmin=Math.min(zmin,mesh[i+2]);zmax=Math.max(zmax,mesh[i+2]);
    assert.ok(Math.abs(Math.hypot(mesh[i+3],mesh[i+4],mesh[i+5])-1)<.001);
  }
  assert.deepEqual([...materials].sort(),[0,1,2,3,4,5]);
  assert.deepEqual([...groups].sort((a,b)=>a-b),[0,2,3]);
  assert.ok(ymax-ymin>3.3 && zmax-zmin>.30);
  const bounds=[2,3].map(bone=>{
    const points=[];
    for(let i=0;i<mesh.length;i+=10)if(mesh[i+9]===bone)points.push(Array.from(mesh.slice(i,i+3)));
    const min=[0,1,2].map(k=>Math.min(...points.map(p=>p[k]))),max=[0,1,2].map(k=>Math.max(...points.map(p=>p[k])));
    assert.ok(min[1]<-.025&&max[1]>=hand.JAW_TIP[1]-.00001,"bearing and continuous blade span both ends");
    return [...min,...max];
  });
  near(bounds[0],bounds[1]);
});

test("identical rigid jaws open symmetrically and close together without changing size",()=>{
  for(const side of ["left","right"]){
    const open=hand.defaultJoints(side,0),closed=hand.defaultJoints(side,1);
    assert.equal(open.length,21);
    assert.ok(Math.hypot(...open[4].map((v,i)=>v-open[8][i]))>.3);
    assert.ok(Math.hypot(...closed[4].map((v,i)=>v-closed[8][i]))<.0001);
    assert.notDeepEqual(open[12],closed[12]);
    let previousGap=Infinity;
    for(const grip of [0,.25,.5,.75,1]){
      const rig=hand.rigTransforms({x:400,y:200,scale:100,side,grip},800,450);
      const skin=hand.gripperSkin(rig,side,grip);
      assert.equal(skin.jaws.length,2);assert.equal(skin.jaws[0].kind,"thumb");
      assert.equal(skin.jaws[0].sign,side==="left"?1:-1);
      assert.ok(skin.matrices.every(Number.isFinite));
      for(const jaw of skin.jaws){
        assert.ok(Math.abs(distance(jaw.pivot,jaw.tip)-hand.JAW_TIP[1])<.00001);
        // The three basis columns must all have unit length: no mesh scaling.
        for(let k=0;k<3;k++)assert.ok(Math.abs(Math.hypot(...skin.matrices.slice(jaw.id*16+4*k,jaw.id*16+4*k+3))-1)<.00001);
      }
      const midpoint=skin.tips[0].map((v,i)=>(v+skin.tips[1][i])/2);
      assert.ok(Math.abs(dot(midpoint.map((v,i)=>v-rig.wrist[i]),hand.rotatePoint(rig.palm,[1,0,0])))<.00001);
      const gap=distance(skin.tips[0],skin.tips[1]);
      assert.ok(gap<previousGap);previousGap=gap;
      if(grip===1)assert.ok(gap<.0001);
      else if(grip===0)assert.ok(gap>.3);
    }
  }
});

test("turning at a fixed XR wrist keeps the forearm attached to the wrist, not a synthetic claw midpoint",()=>{
  const w=800,h=450,scale=100,wx=320,wy=260;
  function pose(side,angles,grip){
    const rotation=hand.euler(...angles);
    const joints=hand.centeredJoints(hand.defaultJoints(side,grip).map(p=>hand.rotatePoint(rotation,p)));
    const wrist=joints[0],p=Math.max(.70,Math.min(1.32,1+.085*wrist[2]));
    const command={x:wx-wrist[0]*scale*p,y:wy+wrist[1]*scale*p,scale,side,joints,rotation,grip};
    const rig=hand.rigTransforms(command,w,h);
    const skin=hand.gripperSkin(rig,side,grip);
    const armWrist=transformPoint(skin.matrices,0,[0,hand.WRIST_Y,0]);
    const perspective=Math.max(.70,Math.min(1.32,1+.085*armWrist[2]));
    assert.deepEqual(rig.wrist,joints[0],"wrist is the actual accepted skeleton's root");
    near([command.x+armWrist[0]*scale*perspective,command.y-armWrist[1]*scale*perspective],[wx,wy]);
    assert.ok(equivalent(rig.arm,rig.palm)&&equivalent(rig.arm,rotation));
    assert.deepEqual(skin.matrices.slice(0,32),rig.matrices.slice(0,32));
    near(transformPoint(skin.matrices,1,[0,0,0]),wrist);
    for(const jaw of skin.jaws){
      near(transformPoint(skin.matrices,jaw.id,[0,0,0]),jaw.pivot);
      near(transformPoint(skin.matrices,jaw.id,hand.JAW_TIP),jaw.tip);
    }
    return rig;
  }
  for(const side of ["left","right"])for(const grip of [0,.4,1]){
    const a=pose(side,[0,0,0],grip),b=pose(side,[38,70,-55],grip);
    assert.ok(!equivalent(a.arm,b.arm));
    pose(side,[-122,-85,179],grip);
  }
});

test("the original model is only a skin on the accepted 17-bone XR skeleton",()=>{
  for(const side of ["left","right"])for(const angles of [[-36,32,90],[30,-70,-120],[120,0,179]]){
    const rotation=hand.euler(...angles);
    const joints=hand.centeredJoints(hand.defaultJoints(side,.58).map(p=>hand.rotatePoint(rotation,p)));
    const snapshot=JSON.stringify(joints);
    const command={side,joints,rotation,grip:0,x:350,y:240,scale:100};
    const rig=hand.rigTransforms(command,800,450),original=rig.matrices.slice();
    assert.equal(rig.matrices.length,17*16);
    assert.deepEqual(rig.wrist,joints[0]);
    near(transformPoint(rig.matrices,0,[0,hand.WRIST_Y,0]),joints[0]);
    near(transformPoint(rig.matrices,1,[0,0,0]),joints[0]);
    hand.FINGERS.forEach((chain,f)=>{
      for(let j=0;j<3;j++){
        const id=2+f*3+j;
        near(transformPoint(rig.matrices,id,[0,0,0]),joints[chain[j]]);
        near(transformPoint(rig.matrices,id,[0,hand.FINGER_LENGTHS[f][j],0]),joints[chain[j+1]]);
      }
    });
    const skin=hand.gripperSkin(rig,side);
    assert.equal(skin.matrices.length,4*16);
    assert.deepEqual(skin.matrices.slice(0,32),original.slice(0,32));
    assert.deepEqual(rig.matrices,original,"skin must not mutate the XR matrices");
    assert.equal(JSON.stringify(joints),snapshot,"skin must not mutate landmarks");
    // The mechanical hinges respond to grip without changing the XR rig.
    const closedRig=hand.rigTransforms({...command,grip:1},800,450);
    assert.deepEqual(closedRig.matrices,original);
    const closedSkin=hand.gripperSkin(closedRig,side,1);
    assert.deepEqual(closedSkin.matrices.slice(0,32),skin.matrices.slice(0,32));
    assert.notDeepEqual(closedSkin.matrices.slice(32),skin.matrices.slice(32));
    // Unequal finger lengths and arbitrary finger bends cannot change the jaws
    // when palm, wrist, and pinch amount are identical.
    const altered=joints.map(p=>p.slice());altered[4][1]+=.8;altered[8][2]-=.4;
    const alteredRig=hand.rigTransforms({...command,joints:altered},800,450);
    assert.deepEqual(hand.gripperSkin(alteredRig,side,0).matrices,skin.matrices);
  }
});

function checkLengths(points){
  hand.FINGERS.forEach((chain,f)=>{for(let j=0;j<3;j++){
    const a=points[chain[j]],b=points[chain[j+1]],len=Math.hypot(...a.map((v,i)=>v-b[i]));
    assert.ok(Math.abs(len-hand.FINGER_LENGTHS[f][j])<.00001);
  }});
}

test("camera zoom and palm orientation retarget to the same fixed, compact hand skeleton",()=>{
  for(const side of ["left","right"]){
    const base=hand.defaultJoints(side,.35);
    function sample(zoom,angles){
      const q=hand.euler(...angles);
      const marks=base.map(p=>{
        const t=hand.rotatePoint(q,p.map(v=>v*zoom));
        return {x:1-(t[0]+320)/W,y:-(t[1]-240)/H,z:t[2]/W};
      });
      const basis=hand.palmRotation(marks,W,H,side);
      return hand.trackedJoints(marks,W,H,basis,side);
    }
    const a=sample(55,[5,15,25]),b=sample(155,[-40,65,-85]);
    checkLengths(a);checkLengths(b);
    for(let i=0;i<21;i++)assert.ok(a[i].every((v,k)=>Math.abs(v-b[i][k])<.00001));
    const closed=hand.defaultJoints(side,1),smoothed=hand.smoothJoints(a,closed,side,.35);
    checkLengths(closed);checkLengths(smoothed);checkLengths(hand.closePinch(smoothed,1));
    const totalHeight=Math.max(...hand.defaultJoints(side,0).map(p=>p[1]));
    assert.ok(totalHeight<1.30&&totalHeight>1.10);
  }
});

test("first-person calibration is hand-driven with no camera-position steering or angle clamp",()=>{
  const rest=hand.neutralPose("right"),reference=hand.euler(0,0,0);
  assert.ok(equivalent(hand.relativeXRRotation(reference,reference,rest),rest));
  const bent=hand.relativeXRRotation(hand.euler(130,0,0),reference,rest);
  assert.ok(Math.abs(dot(hand.rotatePoint(bent,[0,1,0]),hand.rotatePoint(rest,[0,1,0]))-Math.cos(130*Math.PI/180))<.00001);
  const joints=hand.centeredJoints(hand.defaultJoints("right",0).map(p=>hand.rotatePoint(bent,p)));
  const a=hand.rigTransforms({x:30,y:40,scale:100,rotation:bent,joints},800,450);
  const b=hand.rigTransforms({x:700,y:400,scale:150,rotation:bent,joints},800,450);
  assert.ok(equivalent(a.arm,b.arm)&&equivalent(a.arm,bent));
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
  const sample={landmarks:[right,left],handedness:[{label:"Right",score:.99},{label:"Left",score:.99}],width:W,height:H,at:1000};
  const hands=new Map([["left",tracked(left,1001)],["right",tracked(right,1001)]]);
  const result=hand.matchLandmarks(sample,hands);
  assert.ok(equivalent(result.get("left").rotation,leftQ));
  assert.ok(equivalent(result.get("right").rotation,rightQ));
  hands.set("left",{...tracked(left,1001),missing:true});
  assert.equal(hand.matchLandmarks(sample,hands).has("left"),false);
  assert.equal(hand.matchLandmarks({...sample,at:2000},hands).size,0);
});

test("camera-to-player transformation is a proper 3D rotation, not reflected anatomy",()=>{
  const p=hand.landmarkPoint({x:.5,y:.5,z:0},W,H);
  const x=hand.landmarkPoint({x:.6,y:.5,z:0},W,H).map((v,i)=>v-p[i]);
  const y=hand.landmarkPoint({x:.5,y:.6,z:0},W,H).map((v,i)=>v-p[i]);
  const z=hand.landmarkPoint({x:.5,y:.5,z:.1},W,H).map((v,i)=>v-p[i]);
  assert.ok(x[0]<0&&y[1]<0&&z[2]>0);
  assert.ok(x[0]*y[1]*z[2]>0,"the transform preserves 3D handedness");
  assert.ok(hand.defaultJoints("right")[1][0]<0&&hand.defaultJoints("left")[1][0]>0,"thumbs face the centre in first-person rest orientation");
  const q=hand.euler(31,47,-65),identity=hand.euler(0,0,0);
  assert.ok(equivalent(hand.relativeXRRotation(q,identity,identity),q),"no second mirrored rotation");
});

test("game uses calibrated physical handedness for either detector convention, even when hands cross",()=>{
  const paths=[path.join(__dirname,"../index.html"),path.join(__dirname,"../../local-test-3d/index.html")];
  const filename=paths.find(p=>fs.existsSync(p));assert.ok(filename,"test with the complete game copy");
  const source=fs.readFileSync(filename,"utf8"),start=source.indexOf("  function assignHands("),end=source.indexOf("  function palmPose(",start);
  assert.ok(start>=0&&end>start);
  let rightLabel="Left";
  const assign=vm.runInNewContext("("+source.slice(start,end).trim()+")",{mapAxis:n=>n,currentHold:null,window:{restorerHandIdentity:{side:label=>label?.label===rightLabel?"right":label?.label==="Left"||label?.label==="Right"?"left":null}}});
  const right=landmarks("right",hand.euler(0,0,0),[460,-240,0]),left=landmarks("left",hand.euler(0,0,0),[180,-240,0]);
  const previous=new Map([["left",tracked(right,999)],["right",tracked(left,999)]]);
  for(const convention of ["Left","Right"]){
    rightLabel=convention;
    const labels=[{label:convention,score:.99},{label:convention==="Left"?"Right":"Left",score:.99}];
    assert.equal(assign([right],labels.slice(0,1),new Map(),1000)[0],"right");
    assert.equal(assign([left],labels.slice(1),new Map(),1000)[0],"left");
    assert.deepEqual(Array.from(assign([right,left],labels,previous,1000)),["right","left"]);
    assert.deepEqual(Array.from(assign([left,right],labels.slice().reverse(),previous,1000)),["left","right"]);
  }
});

test("the fixed XR rest pose points forward without constraining subsequent hand rotation",()=>{
  for(const side of ["left","right"]){
    const q=hand.neutralPose(side),v=hand.rotatePoint(q,[0,1,0]);
    assert.ok(v[2]<-.4&&v[1]>.5);
    assert.ok(Math.abs(Math.hypot(...q)-1)<.0001);
  }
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
  const result={multiHandLandmarks:[landmarks("left",hand.euler(0,0,0))],multiHandedness:[{label:"Left",score:.99}]};
  const model={detect(){return result;},close(){return "closed";}};
  const window={portableTracking:{worker:()=>worker,onPage:async()=>model}};
  vm.runInNewContext(file.slice(marker),{window,performance:{now:()=>1234},URL,
    document:{currentScript:{src:"https://example.test/time-restorer/restoration-fx.js"},createElement:()=>({}),head:{append:s=>scripts.push(s)}},
    location:{href:"https://example.test/time-restorer/"},console});
  assert.equal(scripts[0].src,"https://example.test/time-restorer/mechanical-hands-3d.js?v=xr-rigid-equal-jaws");
  const wrapped=window.portableTracking.worker();
  const input={bitmap:{width:960,height:540}};
  wrapped.postMessage(input,[]);handlers.get("message")({data:result});
  assert.equal(messages[0][0],input);
  assert.equal(window.restorerHandPoseSource.latest.width,960);
  assert.equal(window.restorerHandPoseSource.latest.height,540);
  assert.equal(window.restorerHandPoseSource.latest.landmarks[0],result.multiHandLandmarks[0]);
  assert.equal(window.restorerHandPoseSource.latest.rawHandedness[0].label,"Left");
  assert.equal(window.restorerHandPoseSource.latest.handedness[0].label,"Right");
  assert.equal(window.restorerHandIdentity.side({label:"Left"}),"right");
  window.restorerHandIdentity.calibrateRight("Right");
  assert.equal(window.restorerHandIdentity.side({label:"Right"}),"right");
  const embedded=await window.portableTracking.onPage(()=>{});
  assert.equal(embedded.detect({videoWidth:1440,videoHeight:1080},1250),result);
  assert.equal(window.restorerHandPoseSource.latest.sequence,2);
  assert.equal(window.restorerHandPoseSource.latest.identityVersion,1);
  assert.equal(window.restorerHandPoseSource.latest.handedness[0].label,"Left");
  assert.equal(window.restorerHandPoseSource.latest.width,1440);
  assert.equal(embedded.close(),"closed");
});

// Mock the rendering API to check lifecycle and game wiring separately from
// browser/driver-specific shader compilation. No camera or real GPU is used.
function mockGame({noWebGL=false,failDraw=false}={}) {
  const frames=[],children=[],draws=[],warnings=[],matrixUploads=[];
  const gl={};let id=0;
  for(const name of ["createShader","createProgram","createBuffer","createTexture"])gl[name]=()=>({id:++id});
  for(const name of ["getShaderParameter","getProgramParameter"])gl[name]=()=>true;
  gl.getAttribLocation=()=>0;gl.getUniformLocation=(_,name)=>name;
  gl.drawArrays=(...args)=>{if(failDraw)throw Error("mock GPU failure");draws.push(args);};
  gl.uniformMatrix4fv=(name,transpose,m)=>{if(name==="bones[0]")matrixUploads.push(Array.from(m));};
  for(const name of ["shaderSource","compileShader","deleteShader","attachShader","linkProgram","useProgram","bindBuffer","bufferData","enableVertexAttribArray","vertexAttribPointer","uniform1i","activeTexture","bindTexture","pixelStorei","texImage2D","texParameteri","generateMipmap","clearColor","clearDepth","enable","depthFunc","blendFuncSeparate","deleteTexture","viewport","clear","uniform2f","uniform1f"])gl[name]=()=>{};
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
  return {context,arms,window,frames,children,draws,warnings,matrixUploads};
}

test("the actual game renderer uploads the calibrated wrist and palm matrices when the real hand rotates",()=>{
  const game=mockGame(),side="right",arm=game.arms[1];
  game.context.motionReduced=true;
  let reference=null;
  for(const [i,angles] of [[0,0,0],[-38,65,95],[46,-100,-172]].entries()){
    const marks=landmarks(side,hand.euler(...angles),undefined,i===1?.08:.65);
    const pinched=i===1;
    const at=1016+16*i;
    game.context.trackedHands.set(side,{...tracked(marks,at),pinched});
    game.window.restorerHandPoseSource={latest:{landmarks:[marks],handedness:[{label:"Right",score:.99}],width:W,height:H,at,sequence:i+1,identityVersion:1}};
    game.context.drawArm(arm,450,230);
    game.frames.shift()(at);
    const raw=hand.palmRotation(marks,W,H,side);
    reference??=raw;
    const rotation=hand.relativeXRRotation(raw,reference,hand.neutralPose(side));
    const grip=pinched?1:Math.max(0,Math.min(.78,(.64-hand.pinchGap(marks,W,H))/.43));
    const local=hand.trackedJoints(marks,W,H,raw,side);
    if(pinched)hand.closePinch(local,1);
    const joints=hand.centeredJoints(local.map(p=>hand.rotatePoint(rotation,p)));
    const rig=hand.rigTransforms({side,joints,rotation},900,506);
    const actual=game.matrixUploads.at(-1);
    assert.equal(actual.length,hand.SKIN_BONE_COUNT*16);
    near(actual.slice(0,32),Array.from(rig.matrices.slice(0,32)));
    near(transformPoint(actual,0,[0,hand.WRIST_Y,0]),joints[0]);
    const skin=hand.gripperSkin(rig,side,grip);
    near(actual,Array.from(skin.matrices));
    const gap=distance(transformPoint(actual,2,hand.JAW_TIP),transformPoint(actual,3,hand.JAW_TIP));
    if(pinched)assert.ok(gap<.0001);else assert.ok(gap>.3);
  }
  assert.equal(game.draws.length,3);
});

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
