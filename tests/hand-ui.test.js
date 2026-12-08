const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const api=require("../hand-ui.js");

const rect=(x,y,w,h)=>({left:x,top:y,right:x+w,bottom:y+h,width:w,height:h});
function fixture(){
  let clock=1000,serial=0;
  const frames=new Map(),hands=new Map(),held=[],released=[];
  class Node {
    constructor(kind="span",r=rect(0,0,0,0)){
      this.kind=kind;this.r=r;this.kids=[];this.classes=new Set();this.attrs={};this.events=[];this.clicks=0;
      this.style={setProperty:(key,value)=>{this.style[key]=value;}};
      this.classList={add:(...names)=>names.forEach(n=>this.classes.add(n)),remove:(...names)=>names.forEach(n=>this.classes.delete(n)),toggle:(n,on)=>on?this.classes.add(n):this.classes.delete(n)};
    }
    setAttribute(k,v){this.attrs[k]=v;}
    append(n){n.remove();this.kids.push(n);n.parentNode=this;}
    prepend(n){n.remove();this.kids.unshift(n);n.parentNode=this;}
    remove(){if(this.parentNode){this.parentNode.kids=this.parentNode.kids.filter(n=>n!==this);this.parentNode=null;}}
    contains(n){return n===this||this.kids.some(k=>k.contains(n));}
    get isConnected(){return body.contains(this);}
    getBoundingClientRect(){return this.r;}
    get offsetWidth(){return this.r.width;}
    get offsetHeight(){return this.r.height;}
    clientLeft=0;clientTop=0;scrollLeft=0;scrollTop=0;
    matches(s){return s==="input"?this.kind==="range":s==="input[type=range]"?this.kind==="range":false;}
    closest(s){
      for(let n=this;n;n=n.parentNode){
        if(s==="dialog[open]"&&n.kind==="dialog"&&n.open)return n;
        if(s.startsWith("button:not")&&["button","range","piece"].includes(n.kind)&&n.kind!=="piece")return n;
        if(s.startsWith(".piece,")&&(n.kind==="piece"||n.disabled||n.hidden||n.inert||n.attrs["aria-disabled"]==="true"||n.attrs["aria-hidden"]==="true"))return n;
      }
      return null;
    }
    querySelectorAll(s){const all=this.kids.flatMap(n=>[n,...n.querySelectorAll("*")]);if(s==="*")return all;if(s==="dialog[open]")return all.filter(n=>n.kind==="dialog"&&n.open);return all.filter(n=>["button","range"].includes(n.kind));}
    querySelector(){return this.kids.find(n=>n.className==="gesture-glow")||null;}
    click(){this.clicks++;this.onClick?.();}
    dispatchEvent(e){this.events.push(e.type);}
  }
  const body=new Node("body",rect(0,0,1000,700));
  const view={innerWidth:1000,innerHeight:700,Event:class{constructor(type,options){this.type=type;this.options=options;}},getComputedStyle:n=>({visibility:n.invisible?"hidden":"visible",display:n.hidden?"none":"block",pointerEvents:n.passive?"none":"auto",opacity:n.transparent?"0":"1",position:"static"}),requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id)};
  const document={body,defaultView:view,activeElement:null,createElement:()=>new Node(),querySelectorAll:s=>body.querySelectorAll(s),elementFromPoint(x,y){
    const root=api.scopeFor(document);
    return root.querySelectorAll("*").reverse().find(n=>["button","range","piece","cover"].includes(n.kind)&&!n.hidden&&!n.passive&&!n.invisible&&n.r.width&&n.r.height&&x>=n.r.left&&x<=n.r.right&&y>=n.r.top&&y<=n.r.bottom&&!n.closest(".piece, :disabled, [aria-disabled='true'], [hidden], [inert], [aria-hidden='true']") || n.kind==="piece"&&x>=n.r.left&&x<=n.r.right&&y>=n.r.top&&y<=n.r.bottom)||root;
  }};
  const controller=api.create({document,now:()=>clock,hands:()=>hands,available:()=>true,displayPoint:m=>m,canPlay:()=>true,photoFraming:()=>false,isShutter:n=>n.shutter===true,holdShutter:s=>held.push(s),releaseShutter:s=>released.push(s),trainingActive:()=>false});
  function button(x,y,w=80,h=44,parent=body,kind="button"){const n=new Node(kind,rect(x,y,w,h));parent.append(n);return n;}
  function advance(ms=30){clock+=ms;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(clock));}
  function hand(x,y,gap=.8,pinched=false,s="right",ms=30){
    clock+=ms;hands.set(s,{pointerX:x/999,pointerY:y/699,gap,pinched,fingertip:{x:x/999,y:y/699,horizontal:{at:clock,interval:33}}});
    const used=controller.update();advance(1);return used;
  }
  return {body,document,controller,button,hand,advance,hands,held,released,get marker(){return body.querySelectorAll("*").find(n=>n.className==="gesture-pointer");}};
}

test("magnet acquires outside the button, snaps to centre and holds its highlight well past the entry radius",()=>{
  const f=fixture(),b=f.button(200,100);
  f.hand(175,120);assert.equal(f.controller.target,b);assert.ok(b.classes.has("gesture-hover"));
  assert.ok(parseFloat(f.marker.style.left)>175&&parseFloat(f.marker.style.left)<240,"snap starts with a smooth transition");
  for(let i=0;i<16;i++)f.advance(16);
  assert.equal(f.marker.style.left,"240px");
  f.hand(145,120);assert.equal(f.controller.target,b);
  f.hand(105,120);assert.equal(f.controller.target,null);
  assert.ok(parseFloat(f.marker.style.left)>105,"detachment also eases back");
  for(let i=0;i<16;i++)f.advance(16);
  assert.equal(f.marker.style.left,"105px");
});

test("pinch intent locks the last highlighted button even if the fingertip jumps onto a neighbouring button",()=>{
  const f=fixture(),a=f.button(200,100),b=f.button(320,100);
  f.hand(240,122,.82);
  f.hand(370,122,.46); // index tip bends before the pinch detector closes
  assert.equal(f.controller.target,a);assert.ok(a.classes.has("gesture-pressed"));
  f.hand(510,420,.2,true);assert.equal(a.clicks,1);assert.equal(b.clicks,0);
  assert.equal(f.marker.style.left,"240px");
  f.hand(360,122,.12,true);f.hand(360,122,.13,true);
  assert.equal(a.clicks,1);assert.equal(b.clicks,0);assert.equal(f.controller.target,a);
  f.hand(360,122,.8,false);assert.equal(f.controller.target,b);
  f.hand(360,122,.2,true);assert.equal(b.clicks,1);
});

test("an intentional open-hand move selects a nearby button instead of sticking indefinitely",()=>{
  const f=fixture(),a=f.button(200,100),b=f.button(290,100);
  f.hand(240,122);f.hand(330,122);assert.equal(f.controller.target,b);assert.ok(!a.classes.has("gesture-hover"));
});

test("moving away with an open hand allows puzzle pinches without clicking a stale toolbar target",()=>{
  const f=fixture(),a=f.button(200,100);
  f.hand(240,122,.8);f.hand(600,420,.8);assert.equal(f.controller.target,null);
  assert.equal(f.hand(600,420,.2,true),false);assert.equal(a.clicks,0);
});

test("a short pre-pinch tracking dropout preserves the target and a held pinch cannot double-click",()=>{
  const f=fixture(),a=f.button(200,100);
  f.hand(240,122,.8);f.hand(290,150,.48);f.hands.clear();f.advance(100);f.controller.update();
  assert.equal(f.controller.target,a);f.hand(550,500,.15,true);assert.equal(a.clicks,1);
  f.hands.clear();f.advance(80);f.controller.update();f.hand(550,500,.1,true);assert.equal(a.clicks,1);
});

test("newly created controls work; disabled, hidden, covered and puzzle buttons are not UI targets",()=>{
  const f=fixture();f.hand(100,100);const a=f.button(100,100);
  f.hand(140,120);assert.equal(f.controller.target,a);a.disabled=true;f.hand(140,120);assert.equal(f.controller.target,null);
  a.disabled=false;a.hidden=true;f.hand(140,120);assert.equal(f.controller.target,null);
  a.hidden=false;const cover=f.button(90,90,100,60,f.body,"cover");f.hand(140,120);assert.equal(f.controller.target,null);
  cover.remove();a.remove();f.button(100,100,80,44,f.body,"piece");f.hand(140,120);assert.equal(f.controller.target,null);
});

test("opening a modal with a pinch cannot click through to the next dialog or background",()=>{
  const f=fixture(),a=f.button(200,100),dialog=f.button(120,50,500,450,f.body,"dialog"),b=f.button(200,100,80,44,dialog);
  dialog.open=false;dialog.hidden=true;a.onClick=()=>{dialog.hidden=false;dialog.open=true;f.document.activeElement=b;};
  f.hand(240,122);f.hand(240,122,.2,true);assert.equal(a.clicks,1);f.hand(240,122,.2,true);assert.equal(b.clicks,0);
  f.hand(240,122,.8,false);f.hand(240,122,.2,true);assert.equal(b.clicks,1);assert.equal(a.clicks,1);
});

test("shutter supports pinch-and-hold and releases only on opening; range sliders stay captured",()=>{
  const f=fixture(),a=f.button(200,100);a.shutter=true;
  f.hand(240,122);f.hand(240,122,.2,true);f.hand(600,450,.2,true);
  assert.deepEqual(f.held,["ui-hand-right"]);assert.equal(a.clicks,0);assert.equal(f.released.length,0);
  f.hand(600,450,.8,false);assert.deepEqual(f.released,["ui-hand-right"]);
  const s=f.button(200,300,200,40,f.body,"range");s.min="0";s.max="100";s.step="5";s.value="0";
  f.hand(250,320);f.hand(250,320,.2,true);f.hand(390,400,.2,true);
  assert.equal(s.value,"95");assert.equal(f.controller.target,s);f.hand(390,400,.8,false);assert.ok(s.events.includes("change"));
});

test("game entrypoints load the same magnetic UI controller without altering the XR renderer",()=>{
  const root=fs.existsSync(path.join(__dirname,"../index.html"))?path.join(__dirname,".."):path.join(__dirname,"../../local-test-3d");
  const entrypoints=["index.html","index-xr-calibrated.html"].filter(filename=>fs.existsSync(path.join(root,filename)));
  assert.ok(entrypoints.includes("index.html"));
  for(const filename of entrypoints){
    const html=fs.readFileSync(path.join(root,filename),"utf8");
    assert.ok(html.includes('src="hand-ui.js?v=magnetic-lock-1"'));
    assert.ok(html.includes("const usedUI = handUI.update();"));
    assert.ok(html.includes("openSince, pinched, gap"));
    assert.ok(html.includes("holdShutter: holdPhotoGrip"));
  }
});
