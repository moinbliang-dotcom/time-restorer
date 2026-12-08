const test=require('node:test');
const assert=require('node:assert/strict');
const xr=require('../quest-xr.js');
const hand=require('../mechanical-hands-3d.js');
const I=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const near=(a,b)=>a.forEach((n,i)=>assert.ok(Math.abs(n-b[i])<1e-5,`${a} != ${b}`));
function fixture(side='right',gap=.6){
  const joints={wrist:[0,0,-.4],'thumb-tip':[.01+gap*.07,.16,-.4],
    'index-finger-tip':[.01,.16,-.4],'middle-finger-metacarpal':[0,.05,-.4],
    'index-finger-metacarpal':[-.035,.05,-.4],'pinky-finger-metacarpal':[.035,.05,-.4]};
  const frame={getJointPose(name){const p=joints[name];return p?{transform:{position:{x:p[0],y:p[1],z:p[2]}}}:null;},
    getPose(){return {transform:{matrix:I()}};}};
  const source={handedness:side,hand:new Map(Object.keys(joints).map(k=>[k,k])),targetRaySpace:{}};
  return {source,frame,joints,board:xr.boardAt(I()),viewer:[0,0,0]};
}
test('native joint sampling preserves physical handedness and metre-space wrist translation',()=>{
  for(const side of ['left','right']){
    const f=fixture(side),s=xr.sampleHand(f.frame,f.source,{},f.board,f.viewer);
    assert.equal(s.side,side);near([...s.matrix.slice(12,15)],[0,0,-.4]);assert.ok(Math.abs(s.gap-.6)<1e-5);
    assert.ok(s.point.x===.5&&s.point.y>0&&s.point.y<1);
    near(xr.point(s.matrix,[0,0,0]),[0,0,-.4]);
  }
});
test('a missing required joint or a controller input is not treated as a tracked hand',()=>{
  const f=fixture();delete f.joints['thumb-tip'];assert.equal(xr.sampleHand(f.frame,f.source,{},f.board,f.viewer),null);
  f.source.hand=null;assert.equal(xr.sampleHand(f.frame,f.source,{},f.board,f.viewer),null);
});
test('head-relative board intersection works after moving and turning the head',()=>{
  const m=I();m[0]=0;m[2]=-1;m[8]=1;m[10]=0;m[12]=3;m[13]=1.6;m[14]=4;
  const b=xr.boardAt(m);near(b.center,[2.05,1.5,4]);
  const p=xr.intersect(b,[3,1.5,4],[-1,0,0]);near([p.x,p.y],[.5,.5]);
  assert.equal(xr.intersect(b,[3,1.5,4],[1,0,0]),null);
  assert.equal(xr.intersect(b,[3,4,4],[-1,0,0]),null);
  assert.equal(xr.intersect(b,[3,1.5,4],[0,1,0]),null);
});
function inputFixture(){
  const events=[];const b=Object.fromEntries(['move','press','release','cancel'].map(k=>[k,(...a)=>events.push([k,...a])]));
  return {events,input:xr.createInput(b),sample:(gap,side='right',point={x:.5,y:.5})=>({side,gap,point,roll:0})};
}
test('a hand entering already pinched must open before it can activate anything',()=>{
  const f=inputFixture();f.input.update([f.sample(.1)],0);assert.equal(f.events.filter(e=>e[0]==='press').length,0);
  f.input.update([f.sample(.8)],20);f.input.update([f.sample(.1)],40);
  f.input.update([f.sample(.15)],60);f.input.update([f.sample(.4)],80);
  assert.equal(f.events.filter(e=>e[0]==='press').length,1);assert.equal(f.events.filter(e=>e[0]==='release').length,0);
  f.input.update([f.sample(.7)],100);assert.equal(f.events.filter(e=>e[0]==='release').length,1);
});
test('tracking loss cancels rather than installing a stone and requires rearming on return',()=>{
  const f=inputFixture();f.input.update([f.sample(.8)],0);f.input.update([f.sample(.1)],20);
  f.input.update([],150);assert.equal(f.input.hands.size,1);f.input.update([],250);assert.equal(f.input.hands.size,0);
  assert.equal(f.events.filter(e=>e[0]==='cancel').length,1);assert.equal(f.events.filter(e=>e[0]==='release').length,0);
  f.input.update([f.sample(.1)],270);assert.equal(f.events.filter(e=>e[0]==='press').length,1);
});
test('aiming outside the board cancels a held grab and cannot click a stale target',()=>{
  const f=inputFixture();f.input.update([f.sample(.8)],0);f.input.update([f.sample(.1)],20);
  f.input.update([f.sample(.1,'right',null)],40);assert.equal(f.events.at(-1)[0],'cancel');
  f.input.update([f.sample(.1)],60);assert.equal(f.events.filter(e=>e[0]==='press').length,1);
});
test('left and right hands keep independent pinch states and session reset clears both',()=>{
  const f=inputFixture();f.input.update([f.sample(.8,'left'),f.sample(.8,'right')],0);
  f.input.update([f.sample(.1,'left'),f.sample(.1,'right')],20);
  assert.deepEqual(f.events.filter(e=>e[0]==='press').map(e=>e[1]),['left','right']);
  f.input.reset();assert.equal(f.input.hands.size,0);assert.equal(f.events.filter(e=>e[0]==='cancel').length,2);
});
test('wrist roll crosses the 180 degree boundary continuously',()=>{
  assert.equal(xr.turn(-179,179),2);assert.equal(xr.turn(179,-179),-2);
});
test('Quest renderer reuses the fixed-size mechanical jaws with finite native transforms',()=>{
  for(const grip of [0,.5,1]){
    const skin=hand.gripperSkin(hand.rigTransforms({side:'right',rotation:[0,0,0,1],grip},1,1),'right',grip);
    assert.equal(skin.matrices.length,64);assert.ok(skin.matrices.every(Number.isFinite));
    const f=fixture(),s=xr.sampleHand(f.frame,f.source,{},f.board,f.viewer);
    assert.ok(xr.multiply(s.matrix,skin.matrices.slice(0,16)).every(Number.isFinite));
  }
});
