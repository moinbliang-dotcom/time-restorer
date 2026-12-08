/* Native WebXR hand input and stereo rendering. No webcam or controller emulation. */
(() => {
  "use strict";
  const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
  const sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const length=a=>Math.hypot(...a);
  const unit=a=>a.map(v=>v/(length(a)||1));
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const turn=(a,b)=>((a-b+540)%360)-180;
  const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  function multiply(a,b) {
    const out=new Float32Array(16);
    for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];
    return out;
  }
  function point(m,p,w=1) {return [0,1,2].map(r=>m[r]*p[0]+m[4+r]*p[1]+m[8+r]*p[2]+m[12+r]*w);}
  function boardAt(view,width=1.45,aspect=16/9) {
    const horizontal=[-view[8],0,-view[10]];
    const forward=length(horizontal)>.01?unit(horizontal):[0,0,-1];
    const z=forward.map(v=>-v),x=unit(cross([0,1,0],z)),y=[0,1,0];
    const center=[view[12]+forward[0]*.95,view[13]-.1,view[14]+forward[2]*.95];
    const model=identity();[x,y,z].forEach((v,c)=>v.forEach((n,r)=>model[c*4+r]=n));center.forEach((v,i)=>model[12+i]=v);
    return {center,x,y,z,width,height:width/aspect,model};
  }
  function intersect(board,origin,direction) {
    const denominator=dot(direction,board.z);
    if(Math.abs(denominator)<.00001)return null;
    const t=dot(sub(board.center,origin),board.z)/denominator;
    if(t<0||t>8)return null;
    const relative=sub(origin.map((v,i)=>v+t*direction[i]),board.center);
    const x=.5+dot(relative,board.x)/board.width,y=.5-dot(relative,board.y)/board.height;
    return x>=0&&x<=1&&y>=0&&y<=1?{x,y}:null;
  }
  function sampleHand(frame,source,space,board,viewer) {
    if(!source.hand||!['left','right'].includes(source.handedness))return null;
    const pose=name=>{const joint=source.hand.get(name);return joint?frame.getJointPose(joint,space):null;};
    const wrist=pose('wrist'),thumb=pose('thumb-tip'),index=pose('index-finger-tip');
    const middle=pose('middle-finger-metacarpal'),left=pose('index-finger-metacarpal'),right=pose('pinky-finger-metacarpal');
    if(!wrist||!thumb||!index||!middle||!left||!right)return null;
    const xyz=p=>[p.transform.position.x,p.transform.position.y,p.transform.position.z];
    const w=xyz(wrist),tip=xyz(index),t=xyz(thumb),m=xyz(middle),l=xyz(left),r=xyz(right);
    if(![...w,...tip,...t,...m,...l,...r].every(Number.isFinite))return null;
    const palmWidth=length(sub(l,r));if(palmWidth<.015)return null;
    const y=unit(sub(m,w));let x=unit(sub(l,r));
    x=x.map(v=>v*(source.handedness==='right'?-1:1));
    const z=unit(cross(x,y));x=unit(cross(y,z));
    if(length(z)<.5)return null;
    const matrix=identity();[x,y,z].forEach((v,c)=>v.forEach((n,r)=>matrix[c*4+r]=n*.145));w.forEach((v,i)=>matrix[12+i]=v);
    const ray=source.targetRaySpace&&frame.getPose(source.targetRaySpace,space);
    const midpoint=t.map((v,i)=>(v+tip[i])/2);
    const origin=ray?point(ray.transform.matrix,[0,0,0]):viewer;
    const direction=ray?unit(point(ray.transform.matrix,[0,0,-1],0)):unit(sub(midpoint,viewer));
    return {side:source.handedness,gap:length(sub(t,tip))/palmWidth,matrix,
      point:intersect(board,origin,direction),roll:-Math.atan2(dot(y,board.x),dot(y,board.y))*180/Math.PI};
  }
  function createInput(bridge) {
    const hands=new Map();
    function update(samples,time) {
      const live=new Set();
      for(const sample of samples) {
        live.add(sample.side);
        let state=hands.get(sample.side);
        if(!state){state={armed:false,pinched:false};hands.set(sample.side,state);}
        state.seen=time;
        if(sample.gap>.48)state.armed=true;
        const pinch=state.armed&&sample.gap<(state.pinched?.48:.28);
        if(!sample.point) {
          if(state.pinched)bridge.cancel(sample.side);
          state.pinched=false;state.armed=false;continue;
        }
        // Freeze an acquired UI target during the pinch; puzzle motion stays live.
        bridge.move(sample.side,sample.point,sample.roll);
        if(pinch&&!state.pinched)bridge.press(sample.side,sample.point);
        if(!pinch&&state.pinched)bridge.release(sample.side);
        state.pinched=pinch;
      }
      for(const [side,state] of hands)if(!live.has(side)&&time-state.seen>180){
        bridge.cancel(side);hands.delete(side);
      }
    }
    function reset(){for(const side of hands.keys())bridge.cancel(side);hands.clear();}
    return {update,reset,hands};
  }
  function createRenderer(canvas,handAPI) {
    const gl=canvas.getContext('webgl',{xrCompatible:true,alpha:false,antialias:true});
    if(!gl)throw new Error('WebGL is unavailable.');
    function program(vertex,fragment) {
      const shaders=[[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]].map(([type,code])=>{
        const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;
      });
      const p=gl.createProgram();shaders.forEach(s=>gl.attachShader(p,s));gl.linkProgram(p);shaders.forEach(s=>gl.deleteShader(s));
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p;
    }
    const panel=program('attribute vec3 position;attribute vec2 uv;uniform mat4 transform;varying vec2 tex;void main(){tex=uv;gl_Position=transform*vec4(position,1.);}',
      'precision mediump float;uniform sampler2D image;varying vec2 tex;void main(){gl_FragColor=texture2D(image,tex);}');
    const hand=program('attribute vec3 position;attribute vec3 normal;attribute float jaw;uniform mat4 transform;uniform mat4 bones[4];varying vec3 n;void main(){mat4 b=bones[0];if(jaw>0.5&&jaw<1.5)b=bones[1];if(jaw>1.5&&jaw<2.5)b=bones[2];if(jaw>2.5)b=bones[3];n=mat3(transform)*mat3(b)*normal;gl_Position=transform*b*vec4(position,1.);}',
      'precision mediump float;varying vec3 n;void main(){float light=.38+.62*abs(dot(normalize(n),normalize(vec3(.4,.7,1.))));gl_FragColor=vec4(vec3(.68,.71,.73)*light,1.);}');
    const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const quad=gl.createBuffer(),mesh=gl.createBuffer(),vertices=handAPI.buildMesh();
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    const loc=(p,n)=>gl.getUniformLocation(p,n);
    function attributes(p,list,stride){
      // Attributes are global WebGL state: clear the previous program's layout.
      for(let i=0;i<gl.getParameter(gl.MAX_VERTEX_ATTRIBS);i++)gl.disableVertexAttribArray(i);
      list.forEach(([name,count,offset])=>{const l=gl.getAttribLocation(p,name);if(l>=0){gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,count,gl.FLOAT,false,stride,offset);}});
    }
    let uploaded=false,lastUpload=-Infinity;
    function render(views,layer,board,surface,hands,time) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
      gl.clearColor(.025,.045,.04,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      if(!uploaded||time-lastUpload>=33){gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,surface);uploaded=true;lastUpload=time;}
      const w=board.width/2,h=board.height/2;
      gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-w,-h,0,0,0,w,-h,0,1,0,w,h,0,1,1,-w,-h,0,0,0,w,h,0,1,1,-w,h,0,0,1]),gl.DYNAMIC_DRAW);
      for(const view of views) {
        const v=layer.getViewport(view);gl.viewport(v.x,v.y,v.width,v.height);
        const vp=multiply(view.projectionMatrix,view.transform.inverse.matrix);
        gl.useProgram(panel);gl.bindBuffer(gl.ARRAY_BUFFER,quad);attributes(panel,[['position',3,0],['uv',2,12]],20);
        gl.uniformMatrix4fv(loc(panel,'transform'),false,multiply(vp,board.model));gl.uniform1i(loc(panel,'image'),0);gl.drawArrays(gl.TRIANGLES,0,6);
        gl.useProgram(hand);gl.bindBuffer(gl.ARRAY_BUFFER,mesh);attributes(hand,[['position',3,0],['normal',3,12],['jaw',1,36]],40);
        for(const sample of hands) {
          const grip=clamp((.65-sample.gap)/.5,0,1);
          const rig=handAPI.rigTransforms({side:sample.side,grip,rotation:[0,0,0,1]},1,1);
          const skin=handAPI.gripperSkin(rig,sample.side,grip);
          gl.uniformMatrix4fv(loc(hand,'bones[0]'),false,skin.matrices);
          gl.uniformMatrix4fv(loc(hand,'transform'),false,multiply(vp,sample.matrix));gl.drawArrays(gl.TRIANGLES,0,vertices.length/10);
        }
      }
    }
    function destroy(){gl.deleteTexture(texture);gl.deleteBuffer(quad);gl.deleteBuffer(mesh);gl.deleteProgram(panel);gl.deleteProgram(hand);}
    return {gl,render,destroy};
  }
  const api={multiply,point,boardAt,intersect,sampleHand,createInput,createRenderer,turn};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else window.TimeRestorerQuest=api;
})();
