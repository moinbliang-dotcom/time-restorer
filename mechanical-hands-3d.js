/* Time Restorer — textured, articulated mechanical grippers.
 * Actual rigid meshes, one transparent WebGL canvas, and no external 3D
 * runtime or texture downloads. The game keeps its original input/placement
 * logic; this renderer replaces only the visual representation of the arms.
 */
(() => {
  "use strict";

  const PI = Math.PI;
  const DEG = PI / 180;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const mul = (a, k) => a.map(v => v * k);
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const length = a => Math.hypot(...a);
  const unit = a => mul(a, 1 / (length(a) || 1));
  const average = points => points.reduce((sum, p) => add(sum, p), [0, 0, 0]).map(v => v / points.length);
  const finite = a => Array.isArray(a) && a.every(Number.isFinite);

  // X/Y/Z/W quaternions keep the palm's three-dimensional rotation continuous,
  // including when the hand crosses a +/-180 degree roll boundary.
  function axisAngle(axis, angle) {
    const s = Math.sin(angle / 2);
    return [...mul(unit(axis), s), Math.cos(angle / 2)];
  }

  function multiplyQ(a, b) {
    const [x, y, z, w] = a, [u, v, t, s] = b;
    return [w*u + x*s + y*t - z*v, w*v - x*t + y*s + z*u,
      w*t + x*v - y*u + z*s, w*s - x*u - y*v - z*t];
  }

  function slerp(a, b, t) {
    let d = clamp(dot(a, b), -1, 1);
    if (d < 0) { b = mul(b, -1); d = -d; }
    if (d > .9995) return unit(a.map((v, i) => lerp(v, b[i], t)));
    const angle = Math.acos(d), denominator = Math.sin(angle);
    return add(mul(a, Math.sin((1-t)*angle)/denominator), mul(b, Math.sin(t*angle)/denominator));
  }

  function fromAxes(x, y, z) {
    // Basis vectors are the columns of the rotation matrix.
    const m00=x[0], m01=y[0], m02=z[0], m10=x[1], m11=y[1], m12=z[1], m20=x[2], m21=y[2], m22=z[2];
    let q, s;
    const trace = m00 + m11 + m22;
    if (trace > 0) {
      s = 2 * Math.sqrt(trace + 1);
      q = [(m21-m12)/s, (m02-m20)/s, (m10-m01)/s, s/4];
    } else if (m00 > m11 && m00 > m22) {
      s = 2 * Math.sqrt(1 + m00-m11-m22);
      q = [s/4, (m01+m10)/s, (m02+m20)/s, (m21-m12)/s];
    } else if (m11 > m22) {
      s = 2 * Math.sqrt(1 + m11-m00-m22);
      q = [(m01+m10)/s, s/4, (m12+m21)/s, (m02-m20)/s];
    } else {
      s = 2 * Math.sqrt(1 + m22-m00-m11);
      q = [(m02+m20)/s, (m12+m21)/s, s/4, (m10-m01)/s];
    }
    return unit(q);
  }

  function rotationMatrix(q) {
    const [x,y,z,w] = q;
    return new Float32Array([
      1-2*(y*y+z*z), 2*(x*y+z*w), 2*(x*z-y*w),
      2*(x*y-z*w), 1-2*(x*x+z*z), 2*(y*z+x*w),
      2*(x*z+y*w), 2*(y*z-x*w), 1-2*(x*x+y*y)
    ]);
  }

  function rotatePoint(q, p) {
    const m = rotationMatrix(q);
    return [m[0]*p[0]+m[3]*p[1]+m[6]*p[2], m[1]*p[0]+m[4]*p[1]+m[7]*p[2], m[2]*p[0]+m[5]*p[1]+m[8]*p[2]];
  }

  function euler(pitch, yaw, roll) {
    return multiplyQ(axisAngle([0,0,1], roll*DEG),
      multiplyQ(axisAngle([0,1,0], yaw*DEG), axisAngle([1,0,0], pitch*DEG)));
  }

  function neutralPose(side) {
    // Match the original two inward-pointing 2D arm silhouettes in mouse mode.
    const sign = side === "left" ? -1 : 1;
    return euler(-13, 18 * sign, 44 * sign);
  }

  function landmarkPoint(p, width, height) {
    // The game mirrors camera X; WebGL uses Y-up and Z towards the viewer.
    return [(1-p.x)*width, -p.y*height, -(Number.isFinite(p.z) ? p.z : 0)*width];
  }

  function palmRotation(marks, width, height, side) {
    if (!Array.isArray(marks) || marks.length < 21 || !(width > 0 && height > 0)) return null;
    const points = marks.map(p => landmarkPoint(p, width, height));
    if (points.some(p => !finite(p))) return null;
    const wrist = points[0];
    const forward = sub(average([points[5], points[9], points[13], points[17]]), wrist);
    if (length(forward) < width * .016) return null;
    const y = unit(forward);
    const across = sub(points[5], points[17]);
    let x = sub(across, mul(y, dot(across, y)));
    if (length(x) < length(forward) * .12) return null;
    x = mul(unit(x), side === "right" ? -1 : 1);
    const z = unit(cross(x, y));
    // Re-orthogonalise to remove any numerical skew from noisy landmarks.
    x = unit(cross(y, z));
    const q = fromAxes(x, y, z);
    return finite(q) ? q : null;
  }

  function pinchGap(marks, width, height) {
    if (!Array.isArray(marks) || marks.length < 21) return null;
    const points = [0,4,5,8,9,17].map(i => landmarkPoint(marks[i], width, height));
    if (points.some(p => !finite(p))) return null;
    const [w,t,i,p,m,l] = points;
    return length(sub(t,p)) / Math.max(1, length(sub(w,m)), length(sub(i,l)));
  }

  // Match the raw detector landmarks to the game's already-assigned anatomical
  // sides. Using its mapped wrist coordinates avoids a second handedness guess.
  function matchLandmarks(sample, hands) {
    const output = new Map();
    if (!sample || !Array.isArray(sample.landmarks) || !hands) return output;
    const mapped = n => clamp(.5+(n-.5)*1.08, 0, 1)*100;
    const pairs = [];
    for (const [side, hand] of hands) {
      if (!hand || hand.missing || !Number.isFinite(hand.wristX) || !Number.isFinite(hand.wristY)) continue;
      if (Number.isFinite(hand.seenAt) && Math.abs(hand.seenAt - sample.at) > 320) continue;
      sample.landmarks.slice(0,2).forEach((marks, index) => {
        if (!marks?.[0]) return;
        const distance = Math.hypot(mapped(1-marks[0].x)-hand.wristX, mapped(marks[0].y)-hand.wristY);
        if (distance < 13) pairs.push({side,index,marks,distance});
      });
    }
    const used = new Set();
    for (const pair of pairs.sort((a,b) => a.distance-b.distance)) {
      if (used.has(pair.index) || output.has(pair.side)) continue;
      const q = palmRotation(pair.marks, sample.width || 640, sample.height || 480, pair.side);
      if (!q) continue;
      output.set(pair.side, {rotation:q, gap:pinchGap(pair.marks, sample.width || 640, sample.height || 480), at:sample.at});
      used.add(pair.index);
    }
    return output;
  }

  const PAINT = 0, DARK = 1, STEEL = 2, RUBBER = 3, PAINT_EDGE = 4, ALLOY = 5;
  const PIVOT_X = .205, PIVOT_Y = -.18, TIP_X = .055, TIP_Y = .72;
  const OPEN = -.235, CLOSED = .343;
  const jawAngle = grip => lerp(OPEN, CLOSED, clamp(grip,0,1));
  const gripCenter = angle => PIVOT_Y + Math.sin(angle)*TIP_X + Math.cos(angle)*TIP_Y;
  const jawTipGap = amount => {
    const angle = jawAngle(amount);
    return 2*(PIVOT_X + Math.cos(angle)*TIP_X - Math.sin(angle)*TIP_Y);
  };

  class Mesh {
    constructor() { this.vertices = []; }

    uv(p,n) {
      const [x,y,z] = n.map(Math.abs);
      if (y >= Math.max(x,z)) return [p[0]*1.65+.5, p[2]*1.65+.5];
      return [z >= x ? p[0]*1.65+.5 : p[2]*1.65+.5, p[1]*.77+.5];
    }

    vertex(p, n, m, jaw, uv) {
      this.vertices.push(...p, ...n, ...(uv || this.uv(p,n)), m, jaw);
    }

    tri(a,b,c,mat,jaw=0,hint=null) {
      let n = unit(cross(sub(b,a),sub(c,a)));
      if (length(n) < .5) return;
      if (hint && dot(n,hint) < 0) n = mul(n,-1);
      for (const p of [a,b,c]) this.vertex(p,n,mat,jaw);
    }

    quad(a,b,c,d,mat,jaw=0,hint=null) {
      this.tri(a,b,c,mat,jaw,hint);
      this.tri(a,c,d,mat,jaw,hint);
    }

    smoothQuad(points,normals,uvs,mat,jaw=0) {
      for (const i of [0,1,2,0,2,3]) this.vertex(points[i],normals[i],mat,jaw,uvs[i]);
    }
  }

  function octagon(y,w,d,c) {
    const a = Math.min(c,w*.8,d*.8);
    return [[-w+a,y,-d],[w-a,y,-d],[w,y,-d+a],[w,y,d-a],
      [w-a,y,d],[-w+a,y,d],[-w,y,d-a],[-w,y,-d+a]];
  }

  function octPrism(mesh,sections,material,capMaterial=material,jaw=0) {
    const rings = sections.map(p => octagon(...p));
    for (let i=0;i<rings.length-1;i++) {
      for (let j=0;j<8;j++) {
        const k=(j+1)%8, a=rings[i][j], b=rings[i][k], c=rings[i+1][k], d=rings[i+1][j];
        const mid=average([a,b,c,d]);
        const mat=typeof material === "function" ? material(i,j) : material;
        mesh.quad(a,b,c,d,mat,jaw,[mid[0],0,mid[2]]);
      }
    }
    for (const [ring,sign] of [[rings[0],-1],[rings.at(-1),1]]) {
      const centre=[0,ring[0][1],0];
      for (let j=0;j<8;j++) mesh.tri(centre,ring[j],ring[(j+1)%8],capMaterial,jaw,[0,sign,0]);
    }
  }

  // An extruded and bevelled polygon (a real, closed mesh, including the back).
  // z may be a function, allowing armour plates to follow the tapered housing.
  function plate(mesh,points,z,thickness,bevel,faceMat,edgeMat,jaw=0) {
    const centre = points.reduce((sum,p) => add(sum,p),[0,0]).map(v => v/points.length);
    const getZ = typeof z === "function" ? z : () => z;
    const inset = points.map(p => {
      const toward=sub(centre,p), d=length(toward);
      return add(p,mul(toward,Math.min(bevel,d*.2)/(d||1)));
    });
    const half=thickness/2, b=Math.min(bevel,half*.8);
    const ring=(coords,delta) => coords.map(p => [p[0],p[1],getZ(...p)+delta]);
    const outerBack=ring(points,-half+b), outerFront=ring(points,half-b);
    const innerBack=ring(inset,-half), innerFront=ring(inset,half);
    const backCentre=[...centre,getZ(...centre)-half], frontCentre=[...centre,getZ(...centre)+half];
    for (let i=0;i<points.length;i++) {
      const j=(i+1)%points.length;
      const outward=sub(average([outerBack[i],outerBack[j]]),[...centre,getZ(...centre)]);
      mesh.quad(outerBack[i],outerBack[j],outerFront[j],outerFront[i],edgeMat,jaw,[outward[0],outward[1],0]);
      mesh.quad(innerFront[i],outerFront[i],outerFront[j],innerFront[j],edgeMat,jaw,[outward[0],outward[1],1]);
      mesh.quad(innerBack[i],innerBack[j],outerBack[j],outerBack[i],edgeMat,jaw,[outward[0],outward[1],-1]);
      mesh.tri(frontCentre,innerFront[i],innerFront[j],faceMat,jaw,[0,0,1]);
      mesh.tri(backCentre,innerBack[j],innerBack[i],faceMat,jaw,[0,0,-1]);
    }
  }

  function link(mesh,a,b,w1,w2,z,thickness,mat,edge,jaw=0,bevel=.018) {
    const v=unit(sub(b,a)), n=[-v[1],v[0]];
    plate(mesh,[add(a,mul(n,w1/2)),sub(a,mul(n,w1/2)),sub(b,mul(n,w2/2)),add(b,mul(n,w2/2))],z,thickness,bevel,mat,edge,jaw);
  }

  function box(mesh,c,h,mat,jaw=0) {
    const p=(x,y,z) => add(c,[x*h[0],y*h[1],z*h[2]]);
    for (const [a,b,d,e,n] of [
      [p(-1,-1,-1),p(-1,-1,1),p(-1,1,1),p(-1,1,-1),[-1,0,0]],
      [p(1,-1,1),p(1,-1,-1),p(1,1,-1),p(1,1,1),[1,0,0]],
      [p(-1,-1,1),p(-1,-1,-1),p(1,-1,-1),p(1,-1,1),[0,-1,0]],
      [p(-1,1,-1),p(-1,1,1),p(1,1,1),p(1,1,-1),[0,1,0]],
      [p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1),[0,0,1]],
      [p(1,-1,-1),p(-1,-1,-1),p(-1,1,-1),p(1,1,-1),[0,0,-1]]
    ]) mesh.quad(a,b,d,e,mat,jaw,n);
  }

  function cylinder(mesh,a,b,r1,r2,mat,jaw=0,sides=20,caps=true,smooth=true,capMat=mat) {
    const direction=sub(b,a), height=length(direction);
    if (height < 1e-5) return;
    const axis=unit(direction), u=unit(cross(axis,Math.abs(axis[2])<.85?[0,0,1]:[0,1,0])), v=cross(axis,u);
    const rad=t => add(mul(u,Math.cos(t)),mul(v,Math.sin(t)));
    for(let i=0;i<sides;i++) {
      const t1=i*2*PI/sides,t2=(i+1)*2*PI/sides;
      const n1=rad(t1),n2=rad(t2);
      const p1=add(a,mul(n1,r1)),p2=add(a,mul(n2,r1)),p3=add(b,mul(n2,r2)),p4=add(b,mul(n1,r2));
      if(smooth) {
        const norm=n=>unit(add(n,mul(axis,(r1-r2)/height)));
        mesh.smoothQuad([p1,p2,p3,p4],[norm(n1),norm(n2),norm(n2),norm(n1)],
          [[i/sides,0],[(i+1)/sides,0],[(i+1)/sides,height*1.6],[i/sides,height*1.6]],mat,jaw);
      } else mesh.quad(p1,p2,p3,p4,mat,jaw,add(n1,n2));
      if(caps) {
        mesh.tri(a,p2,p1,capMat,jaw,mul(axis,-1));
        mesh.tri(b,p4,p3,capMat,jaw,axis);
      }
    }
  }

  function lathe(mesh,profile,mat,capMat=mat,sides=24) {
    for(let i=0;i<profile.length-1;i++) {
      const [y1,r1]=profile[i], [y2,r2]=profile[i+1];
      cylinder(mesh,[0,y1,0],[0,y2,0],r1,r2,typeof mat === "function" ? mat(i) : mat,0,sides,false);
    }
    const [a,r1]=profile[0], [b,r2]=profile.at(-1);
    for(const [y,r,sign] of [[a,r1,-1],[b,r2,1]]) {
      for(let i=0;i<sides;i++) {
        const theta=i*2*PI/sides,next=(i+1)*2*PI/sides;
        mesh.tri([0,y,0],[Math.cos(theta)*r,y,Math.sin(theta)*r],[Math.cos(next)*r,y,Math.sin(next)*r],capMat,0,[0,sign,0]);
      }
    }
  }

  function pin(mesh,x,y,z,sign,r,jaw=0) {
    // Recessed dark socket in a worn hexagonal steel bolt.
    cylinder(mesh,[x,y,z-sign*.018],[x,y,z+sign*.026],r,r*.82,ALLOY,jaw,8,true,false,STEEL);
    cylinder(mesh,[x,y,z+sign*.026],[x,y,z+sign*.031],r*.40,r*.40,DARK,jaw,6,true,false);
  }

  function buildMesh() {
    const mesh=new Mesh();
    const shell=[[-2.89,.37,.30,.09],[-2.81,.46,.35,.10],[-2.58,.46,.35,.10],[-1.88,.39,.30,.085],[-1.38,.31,.255,.07],[-1.16,.275,.235,.062],[-1.10,.255,.218,.06]];
    const dimension=(y,index) => {
      for(let i=1;i<shell.length;i++) if(y<=shell[i][0]) {
        const a=shell[i-1],b=shell[i];
        return lerp(a[index],b[index],clamp((y-a[0])/(b[0]-a[0]),0,1));
      }
      return shell.at(-1)[index];
    };
    const widthAt=y=>dimension(y,1), depthAt=y=>dimension(y,2);

    // The original gripper is a yellow, chamfered industrial forearm. The
    // tapered shell, raised service panels and protective end cap are meshes.
    octPrism(mesh,shell,(i,j) => j%2 ? PAINT_EDGE : PAINT,DARK);
    octPrism(mesh,[[-2.95,.385,.30,.073],[-2.89,.44,.34,.08],[-2.83,.46,.355,.09],[-2.78,.46,.355,.09]],
      (i,j)=>i===0||j%2?ALLOY:DARK,DARK);
    octPrism(mesh,[[-2.66,.463,.353,.098],[-2.63,.463,.353,.098],[-2.60,.463,.353,.098]],DARK,DARK);
    octPrism(mesh,[[-1.56,.335,.274,.076],[-1.535,.335,.274,.076],[-1.51,.33,.27,.073]],DARK,DARK);
    // Back of the arm is modelled too, so a full roll never shows a flat sprite.
    cylinder(mesh,[0,-2.955,0],[0,-2.916,0],.255,.23,DARK,0,24,true,true,ALLOY);
    cylinder(mesh,[0,-2.965,0],[0,-2.95,0],.14,.18,ALLOY,0,20,true,true,DARK);

    for(const sign of [-1,1]) {
      const surface=(x,y)=>sign*(depthAt(y)+.018);
      const seam=(x,y)=>sign*(depthAt(y)+.009);
      const outline=[[-.30,-2.75],[.30,-2.75],[.345,-2.57],[.28,-1.94],[.215,-1.60],[-.215,-1.60],[-.28,-1.94],[-.345,-2.57]];
      const panel=outline.map(([x,y])=>[x*.91,lerp(-2.16,y,.95)]);
      plate(mesh,outline,seam,.027,.012,DARK,DARK);
      plate(mesh,panel,surface,.047,.015,PAINT,PAINT_EDGE);
      const top=[[-.22,-1.48],[.22,-1.48],[.205,-1.31],[.15,-1.18],[-.15,-1.18],[-.205,-1.31]];
      plate(mesh,top,surface,.042,.011,PAINT,PAINT_EDGE);
      // Narrow recessed longitudinal grooves and bolted service-panel corners.
      for(const xsign of [-1,1]) {
        link(mesh,[xsign*.275,-2.55],[xsign*.170,-1.73],.038,.035,(x,y)=>sign*(depthAt(y)+.047),.018,DARK,ALLOY,0,.006);
        pin(mesh,xsign*.27,-2.64,sign*(depthAt(-2.64)+.04),sign,.042);
        pin(mesh,xsign*.18,-1.68,sign*(depthAt(-1.68)+.04),sign,.037);
        pin(mesh,xsign*.16,-1.28,sign*(depthAt(-1.28)+.038),sign,.032);
      }
      // Small safety-black vents are raised only slightly above the painted case.
      for(let i=0;i<3;i++) {
        const x=-.104+i*.104;
        link(mesh,[x-.025,-2.42],[x+.026,-2.20],.041,.041,(x,y)=>sign*(depthAt(y)+.048),.014,DARK,DARK,0,.004);
      }
      // Secondary seam at the narrow yellow wrist collar.
      link(mesh,[-.18,-1.47],[.18,-1.47],.028,.028,(x,y)=>sign*(depthAt(y)+.041),.012,DARK,ALLOY,0,.004);
    }

    // Recessed side brackets, screws and slim ribs retain detail at edge-on angles.
    for(const sign of [-1,1]) {
      for(const y of [-2.50,-1.92,-1.42]) {
        const x=sign*(widthAt(y)+.006);
        box(mesh,[x,y,0],[.018,.095,.15],DARK);
        box(mesh,[x+sign*.013,y,0],[.012,.06,.12],PAINT_EDGE);
        cylinder(mesh,[x+sign*.014,y,0],[x+sign*.036,y,0],.036,.027,ALLOY,0,8,true,false,STEEL);
      }
      for(let j=0;j<4;j++) {
        const y=-2.35+j*.112;
        box(mesh,[sign*(widthAt(y)+.018),y,0],[.02,.026,.12],DARK);
      }
    }

    // Telescoping blackened-steel wrist, with turned rings and bright wear lines.
    lathe(mesh,[[-1.20,.275],[-1.14,.298],[-1.04,.298],[-.99,.245]],i=>i===1?PAINT:PAINT_EDGE,DARK,20);
    lathe(mesh,[[-1.08,.225],[-1.02,.258],[-.98,.258],[-.945,.184],[-.37,.184],[-.33,.225]],i=>i===3?ALLOY:DARK,DARK);
    for(let i=0;i<4;i++) {
      const y=-.955+i*.137;
      lathe(mesh,[[y,.190],[y+.021,.239],[y+.066,.239],[y+.090,.191]],j=>j===1?DARK:ALLOY,DARK);
      lathe(mesh,[[y+.028,.240],[y+.034,.243],[y+.040,.240]],ALLOY,ALLOY);
    }
    lathe(mesh,[[-.405,.204],[-.37,.268],[-.285,.268],[-.248,.222]],i=>i===1?DARK:ALLOY,DARK);
    lathe(mesh,[[-.284,.268],[-.266,.273],[-.254,.262]],STEEL,ALLOY);
    octPrism(mesh,[[-.29,.216,.168,.057],[-.235,.27,.175,.062],[-.12,.27,.175,.062],[-.065,.215,.134,.05]],
      (i,j)=>j%2?ALLOY:DARK,DARK);

    // Two angular industrial jaws. The jaw ID is a rigid transform group;
    // the vertex shader moves every plate, bolt, and contact pad about its hinge.
    for(const sign of [-1,1]) {
      const pivot=[sign*PIVOT_X,PIVOT_Y];
      const elbow=[sign*(PIVOT_X+.177),PIVOT_Y+.31];
      const tip=[sign*(PIVOT_X+TIP_X),PIVOT_Y+TIP_Y];
      box(mesh,[pivot[0],pivot[1]-.015,0],[.092,.105,.13],DARK);
      cylinder(mesh,[pivot[0],pivot[1],-.157],[pivot[0],pivot[1],.157],.101,.101,ALLOY,0,20,true,true,DARK);
      link(mesh,pivot,elbow,.184,.145,0,.177,STEEL,ALLOY,sign,.025);
      link(mesh,elbow,tip,.15,.101,0,.139,STEEL,ALLOY,sign,.019);
      // Dark insets on the inner jaw blades provide contrast with the silver.
      const padA=[lerp(elbow[0],tip[0],.61)-sign*.041,lerp(elbow[1],tip[1],.61)];
      const padB=[tip[0]-sign*.021,tip[1]+.009];
      link(mesh,padA,padB,.069,.054,0,.161,RUBBER,DARK,sign,.01);
      for(const face of [-1,1]) {
        pin(mesh,pivot[0],pivot[1],face*.106,face,.074,sign);
        pin(mesh,elbow[0],elbow[1],face*.094,face,.055,sign);
        // A slim polished reinforcing plate and small diagonal machining marks.
        const a=[lerp(pivot[0],elbow[0],.29),lerp(pivot[1],elbow[1],.29)];
        const b=[lerp(pivot[0],elbow[0],.75),lerp(pivot[1],elbow[1],.75)];
        link(mesh,a,b,.064,.047,face*.091,.012,ALLOY,STEEL,sign,.004);
        const c=[lerp(elbow[0],tip[0],.24),lerp(elbow[1],tip[1],.24)];
        const d=[lerp(elbow[0],tip[0],.53),lerp(elbow[1],tip[1],.53)];
        link(mesh,c,d,.045,.033,face*.073,.012,ALLOY,STEEL,sign,.004);
      }
    }
    return new Float32Array(mesh.vertices);
  }

  const MATERIALS={paint:[213,160,38],dark:[48,44,39],steel:[177,181,177]};
  const MAP_SIZE=256;

  function randomGenerator(seed) {
    return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  }

  function luminance(r,g,b) { return .2126*r+.7152*g+.0722*b; }

  function materialMatch(kind,r,g,b) {
    const light=luminance(r,g,b), saturation=Math.max(r,g,b)-Math.min(r,g,b);
    if(kind==="paint") return r>g*1.015 && g>b*1.20 && r-b>42 && r>94 && g>48;
    if(kind==="steel") return light>102 && saturation<54;
    return light<91 && saturation<67;
  }

  function analyzeSprite(image) {
    // This is the original embedded WebP arm artwork, never a camera frame.
    const ratio=Math.min(1,640/Math.max(image.naturalWidth||image.width,image.naturalHeight||image.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round((image.naturalWidth||image.width)*ratio));
    canvas.height=Math.max(1,Math.round((image.naturalHeight||image.height)*ratio));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return {canvas,width:canvas.width,height:canvas.height,pixels:ctx.getImageData(0,0,canvas.width,canvas.height).data};
  }

  function sourceSwatch(source,kind) {
    if(!source) return {color:MATERIALS[kind],patch:null,colors:[]};
    const {width:w,height:h,pixels:p}=source;
    const samples=[];
    for(let i=0;i<p.length;i+=12) {
      if(p[i+3]>230 && materialMatch(kind,p[i],p[i+1],p[i+2])) samples.push([p[i],p[i+1],p[i+2]]);
    }
    let color=MATERIALS[kind], colors=[];
    if(samples.length>12) {
      // Ignore the deepest cast shadows and tiny specular highlights in the 2D art.
      samples.sort((a,b)=>luminance(...a)-luminance(...b));
      const middle=samples.slice(Math.floor(samples.length*.25),Math.max(1,Math.ceil(samples.length*.79)));
      color=middle.reduce((sum,c)=>add(sum,c),[0,0,0]).map(v=>Math.round(v/middle.length));
      const stride=Math.max(1,Math.floor(middle.length/384));
      colors=middle.filter((_,i)=>i%stride===0).slice(0,512);
    }
    let best=null;
    const short=Math.min(w,h);
    const sizes=(kind==="paint"?[.17,.12,.075]:[.09,.06,.035]).map(v=>Math.max(7,Math.round(short*v)));
    for(const size of sizes) {
      const step=Math.max(3,Math.round(size*.40));
      for(let y=0;y+size<=h;y+=step) for(let x=0;x+size<=w;x+=step) {
        let opaque=0,matched=0,sum=0,sum2=0;
        for(let iy=0;iy<6;iy++) for(let ix=0;ix<6;ix++) {
          const py=y+Math.floor((iy+.5)*size/6),px=x+Math.floor((ix+.5)*size/6),i=(py*w+px)*4;
          if(p[i+3]<234) continue;
          opaque++;
          if(materialMatch(kind,p[i],p[i+1],p[i+2])) matched++;
          const light=luminance(p[i],p[i+1],p[i+2]); sum+=light;sum2+=light*light;
        }
        if(opaque<35||matched<25) continue;
        const variance=Math.max(0,sum2/opaque-(sum/opaque)**2);
        const score=matched/36*5+opaque/36+Math.min(variance,800)/800*.23+size/short*.8;
        if(!best||score>best.score) best={x,y,size,score};
      }
    }
    return {color,patch:best,colors};
  }

  function materialMap(kind,source) {
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=MAP_SIZE;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    const {color,patch,colors}=sourceSwatch(source,kind);
    const rgb=(c,a=1)=>`rgba(${c.map(v=>Math.round(clamp(v,0,255))).join(",")},${a})`;
    ctx.fillStyle=rgb(color);ctx.fillRect(0,0,MAP_SIZE,MAP_SIZE);
    if(patch) {
      // Tile real material pixels (including the artwork's weathering) rather
      // than projecting a flat hand silhouette onto the model. Mirroring the
      // tiles reduces visible seams and the base colour fills transparent pixels.
      const half=MAP_SIZE/2;
      for(let y=0;y<2;y++) for(let x=0;x<2;x++) {
        ctx.save();ctx.translate(x*half+(x?half:0),y*half+(y?half:0));ctx.scale(x?-1:1,y?-1:1);
        ctx.globalAlpha=.86;
        ctx.drawImage(source.canvas,patch.x,patch.y,patch.size,patch.size,0,0,half,half);ctx.restore();
      }
      ctx.fillStyle=rgb(color,.15);ctx.fillRect(0,0,MAP_SIZE,MAP_SIZE);
    }
    const random=randomGenerator(kind==="paint"?1947:kind==="steel"?4321:5117);
    const image=ctx.getImageData(0,0,MAP_SIZE,MAP_SIZE), data=image.data;
    const noise=kind==="dark"?5:kind==="steel"?9:7;
    for(let y=0;y<MAP_SIZE;y++) for(let x=0;x<MAP_SIZE;x++) {
      const i=(y*MAP_SIZE+x)*4;
      const grain=(random()-.5)*noise*2 + Math.sin(y*.47+x*.021)*1.6 + Math.sin(x*.093+y*.037)*2.0;
      const patina=kind==="paint"?Math.max(0,Math.sin(x*.057+y*.076)*Math.sin(x*.038-y*.091)-.16)*9:0;
      // A thin jaw may not contain a large rectangular swatch. In that case
      // preserve real source-pixel colour variation in addition to the mean.
      const sampled=!patch&&colors.length?colors[(Math.imul(x>>2,47)+Math.imul(y>>2,79))%colors.length]:null;
      for(let c=0;c<3;c++) data[i+c]=clamp((sampled?lerp(data[i+c],sampled[c],.43):data[i+c])+grain-patina*(c===2?.46:1),0,255);
      data[i+3]=255;
    }
    ctx.putImageData(image,0,0);
    // Fine brush marks, scratches, chips and abrasion; no photographic scenery.
    const count=kind==="paint"?96:kind==="steel"?140:88;
    for(let i=0;i<count;i++) {
      const x=random()*MAP_SIZE,y=random()*MAP_SIZE, l=3+random()*(kind==="paint"?34:48);
      const a=(random()-.5)*(kind==="paint"?1.8:.26)+PI*.5;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);
      ctx.lineWidth=.22+random()*(kind==="paint"?1.3:.75);
      ctx.strokeStyle=i%3===0?rgb([240,235,207],kind==="paint"?.22:.15):rgb([24,24,22],kind==="paint"?.28:.18);
      ctx.stroke();
    }
    if(kind==="paint") {
      // Larger rubbed-through marks keep the yellow case weathered even at
      // its small gameplay scale, with an irregular steel edge under each chip.
      for(let i=0;i<9;i++) {
        const x=random()*MAP_SIZE,y=random()*MAP_SIZE,l=9+random()*40;
        const a=(random()-.5)*1.1+PI*.5,dx=Math.cos(a)*l,dy=Math.sin(a)*l;
        ctx.lineCap="round";ctx.lineJoin="round";
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx*.42+1.2,y+dy*.45);
        ctx.lineTo(x+dx*.73-1.1,y+dy*.72);ctx.lineTo(x+dx,y+dy);
        ctx.lineWidth=.8+random()*2.1;ctx.strokeStyle=rgb([55,46,35],.36+random()*.34);ctx.stroke();
        ctx.beginPath();ctx.moveTo(x+.65,y);ctx.lineTo(x+dx*.43+1.6,y+dy*.45);
        ctx.lineWidth=.65;ctx.strokeStyle=rgb([209,204,178],.43);ctx.stroke();
      }
      for(let i=0;i<22;i++) {
        const x=random()*MAP_SIZE,y=random()*MAP_SIZE,r=.7+random()*3.1;
        ctx.fillStyle=rgb([39,35,29],.23+random()*.46);ctx.beginPath();ctx.moveTo(x-r,y);
        ctx.lineTo(x,y-r*.65);ctx.lineTo(x+r*1.8,y+r*.2);ctx.lineTo(x+r*.5,y+r*.65);ctx.closePath();ctx.fill();
        ctx.fillStyle=rgb([226,218,185],.24);ctx.fillRect(x-r*.5,y-r*.65,r*1.3,.65);
      }
    }
    return {canvas,fromOriginal:!!patch||colors.length>0};
  }

  const VERTEX=`
    attribute vec3 position;
    attribute vec3 normal;
    attribute vec2 uv;
    attribute float material;
    attribute float jaw;
    uniform mat3 rotation;
    uniform float angle, gripY, scale, depthBias;
    uniform vec2 target, viewport;
    varying mediump vec3 nrm;
    varying mediump vec2 texCoord;
    varying mediump float mat;
    void main() {
      vec3 p=position, n=normal;
      if(abs(jaw)>.5) {
        float a=jaw*angle, c=cos(a), s=sin(a);
        vec2 pivot=vec2(jaw*${PIVOT_X},${PIVOT_Y});
        mat2 r=mat2(c,s,-s,c);
        p.xy=pivot+r*(p.xy-pivot);
        n.xy=r*n.xy;
      }
      vec3 q=rotation*(p-vec3(0.0,gripY,0.0));
      nrm=rotation*n;
      texCoord=uv;
      mat=material;
      // A small perspective cue gives the long forearm depth, while the
      // midpoint between the actual claw tips stays on the game's grip point.
      float perspective=clamp(1.0+.045*q.z,.84,1.16);
      vec2 screen=target+vec2(q.x,-q.y)*scale*perspective;
      gl_Position=vec4(2.0*screen.x/viewport.x-1.0,1.0-2.0*screen.y/viewport.y,-.21*q.z+depthBias,1.0);
    }`;

  const FRAGMENT=`
    precision mediump float;
    varying mediump vec3 nrm;
    varying mediump vec2 texCoord;
    varying mediump float mat;
    uniform sampler2D painted, blackened, steel;
    uniform float opacity;
    void main(){
      vec3 n=normalize(nrm);
      vec3 base;
      float reflectivity, hardness;
      if(mat<.5){
        base=texture2D(painted,texCoord).rgb;reflectivity=.24;hardness=23.0;
      }else if(mat<1.5){
        base=texture2D(blackened,texCoord).rgb;reflectivity=.53;hardness=38.0;
      }else if(mat<2.5){
        base=texture2D(steel,texCoord).rgb;reflectivity=.64;hardness=40.0;
      }else if(mat<3.5){
        base=texture2D(blackened,texCoord).rgb*.58;reflectivity=.10;hardness=11.0;
      }else if(mat<4.5){
        vec3 paint=texture2D(painted,texCoord).rgb;
        vec3 worn=texture2D(steel,texCoord).rgb;
        float chip=(1.0-smoothstep(.20,.58,dot(paint,vec3(.30,.59,.11))))*.48;
        base=mix(paint*.89,worn*.73,.20+chip);reflectivity=.38;hardness=31.0;
      }else{
        base=mix(texture2D(blackened,texCoord).rgb,texture2D(steel,texCoord).rgb,.44);
        reflectivity=.65;hardness=44.0;
      }
      vec3 key=normalize(vec3(-.52,.68,.86));
      vec3 fill=normalize(vec3(.78,.15,.53));
      vec3 bounce=normalize(vec3(.08,-.72,.44));
      float diffuse=max(dot(n,key),0.0);
      float soft=max(dot(n,fill),0.0);
      float low=max(dot(n,bounce),0.0);
      float spec=pow(max(dot(n,normalize(key+vec3(0.0,0.0,1.0))),0.0),hardness);
      float glint=pow(max(dot(n,normalize(fill+vec3(0.0,0.0,1.0))),0.0),hardness*.70);
      // Broad metallic environment reflection, visible on the cylindrical rings.
      float band=pow(max(0.0,1.0-abs(dot(n,normalize(vec3(.77,.25,-.17))))),10.0);
      float rim=pow(1.0-abs(n.z),2.1);
      vec3 light=vec3(.53,.53,.51)+diffuse*vec3(.69,.62,.47)+soft*vec3(.15,.19,.23)+low*.10;
      vec3 color=base*light+vec3(1.0,.91,.73)*spec*reflectivity*.60;
      color+=vec3(.75,.86,.94)*(glint*.22+band*.12+rim*.045)*reflectivity;
      gl_FragColor=vec4(clamp(color,0.0,1.0),opacity);
    }`;

  function createRenderer(canvas,options={}) {
    let gl;
    try{gl=canvas.getContext("webgl",{alpha:true,antialias:true,depth:true,premultipliedAlpha:true,preserveDrawingBuffer:false});}
    catch(error){options.onError?.(error);return null;}
    if(!gl) return null;
    const vertices=buildMesh();
    let program, buffer, uniforms, ready=false, originalSource=null, maps=[];
    let originalMaterial=false,sourceKinds=[];

    function shader(type,source) {
      const result=gl.createShader(type);gl.shaderSource(result,source);gl.compileShader(result);
      if(!gl.getShaderParameter(result,gl.COMPILE_STATUS)) {
        const error=gl.getShaderInfoLog(result);gl.deleteShader(result);throw new Error(error||"Mechanical-hand shader failed");
      }
      return result;
    }

    function uploadMaps() {
      for(const map of maps) gl.deleteTexture(map);
      sourceKinds=[];
      maps=["paint","dark","steel"].map((kind,index)=>{
        const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0+index);gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
        const map=materialMap(kind,originalSource);
        if(map.fromOriginal) sourceKinds.push(kind);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,map.canvas);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        return tex;
      });
      originalMaterial=sourceKinds.length>0;
    }

    function initialize() {
      const v=shader(gl.VERTEX_SHADER,VERTEX), f=shader(gl.FRAGMENT_SHADER,FRAGMENT);
      program=gl.createProgram();gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);
      gl.deleteShader(v);gl.deleteShader(f);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program)||"Mechanical-hand program failed");
      gl.useProgram(program);
      buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
      for(const [name,size,offset] of [["position",3,0],["normal",3,3],["uv",2,6],["material",1,8],["jaw",1,9]]) {
        const location=gl.getAttribLocation(program,name);
        if(location>=0){gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,40,offset*4);}
      }
      uniforms=Object.fromEntries(["rotation","angle","gripY","scale","depthBias","target","viewport","painted","blackened","steel","opacity"].map(name=>[name,gl.getUniformLocation(program,name)]));
      gl.uniform1i(uniforms.painted,0);gl.uniform1i(uniforms.blackened,1);gl.uniform1i(uniforms.steel,2);
      uploadMaps();
      gl.clearColor(0,0,0,0);gl.clearDepth(1);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      ready=true;
    }

    try { initialize(); } catch(error) { options.onError?.(error);return null; }
    canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();ready=false;options.onReady?.(false);});
    canvas.addEventListener("webglcontextrestored",()=>{
      try{maps=[];initialize();options.onReady?.(true);}catch(error){ready=false;options.onError?.(error);options.onReady?.(false);}
    });

    function setMaterialSource(image) {
      try{
        originalSource=analyzeSprite(image);
        if(ready) {gl.useProgram(program);uploadMaps();}
        return originalMaterial;
      }catch(error){options.onError?.(error);return false;}
    }

    function render(commands,width,height) {
      if(!ready||!(width>0&&height>0)) return false;
      // One low-cost mesh draw per hand. Cap the backing buffer on Retina/4K
      // displays, so the camera tracker retains its frame budget.
      const dpr=Math.min(options.maxDpr||1.6,typeof devicePixelRatio==="number"?devicePixelRatio:1,Math.sqrt(2300000/(width*height)));
      const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.uniform2f(uniforms.viewport,width,height);
      for(const command of commands) {
        if(!(command.opacity>.003)||!(command.scale>0)) continue;
        const angle=jawAngle(command.grip||0);
        gl.uniformMatrix3fv(uniforms.rotation,false,rotationMatrix(command.rotation||[0,0,0,1]));
        gl.uniform1f(uniforms.angle,angle);gl.uniform1f(uniforms.gripY,gripCenter(angle));
        gl.uniform1f(uniforms.scale,command.scale);gl.uniform1f(uniforms.depthBias,command.depthBias||0);
        gl.uniform2f(uniforms.target,command.x,command.y);gl.uniform1f(uniforms.opacity,clamp(command.opacity,0,1));
        gl.drawArrays(gl.TRIANGLES,0,vertices.length/10);
      }
      return true;
    }

    return {render,setMaterialSource,get ready(){return ready;},get originalMaterial(){return originalMaterial;},get sourceKinds(){return [...sourceKinds];},get triangles(){return vertices.length/30;}};
  }

  function attachGame() {
    if(typeof drawArm!=="function"||typeof arms==="undefined"||typeof frame==="undefined") return;
    const layer=document.querySelector(".hands");
    if(!layer||layer.querySelector(".mechanical-hands-3d")) return;
    const canvas=document.createElement("canvas");
    canvas.className="mechanical-hands-3d";canvas.setAttribute("aria-hidden","true");
    Object.assign(canvas.style,{position:"absolute",inset:"0",width:"100%",height:"100%",pointerEvents:"none",filter:"drop-shadow(0 5px 6px #180f0b77)"});
    layer.append(canvas);
    let disabled=false;
    const status={mode:"webgl",sourceMaterial:false,sourceKinds:[],triangles:0};
    const spriteVisibility=active=>{
      active=active&&!disabled;
      canvas.style.display=active?"block":"none";
      for(const arm of arms) arm.node.style.visibility=active?"hidden":"";
    };
    const renderer=createRenderer(canvas,{onReady:active=>{spriteVisibility(active);status.mode=active&&!disabled?"webgl":"2d-fallback";},onError:error=>console.warn("Mechanical hands:",error.message||error)});
    if(!renderer){canvas.remove();return;}
    status.triangles=renderer.triangles;
    window.restorerMechanicalHands=status;
    // Reuse the real embedded arm texture. The game's asset() is the same path
    // used by the original left/right open and closed WebP sprites.
    if(typeof asset==="function") {
      const image=new Image();
      image.onload=()=>{status.sourceMaterial=renderer.setMaterialSource(image);status.sourceKinds=renderer.sourceKinds;};
      image.onerror=()=>{};
      try{image.src=asset("assets/arm-left.webp");}catch{/* retain procedural swatches */}
    }

    const records=new Map(arms.map(arm=>[arm.side,{arm,rotation:neutralPose(arm.side),grip:0,opacity:0,depth:1,raw:null}]));
    const originalDraw=drawArm;
    drawArm=function(arm,aimX,aimY) {
      const result=originalDraw.apply(this,arguments);
      const record=records.get(arm.side);
      if(!record) return result;
      const actualCamera=typeof camera!=="undefined"&&!!camera;
      const tracked=typeof showCameraHands==="function"&&showCameraHands();
      record.cameraDriven=actualCamera?!!trackingActive:tracked;
      record.x=aimX;record.y=aimY;
      record.depth=!actualCamera&&tracked?(visibleHands.get(arm.side)?.depthScale??1):1;
      record.closed=record.cameraDriven?(trackedHands.get(arm.side)?.pinched??visibleHands.get(arm.side)?.pinched??false):
        (!actualCamera&&!!currentHold&&(currentHold.grips.has(arm.side)||currentHold.grips.has("keyboard")||(arm.side==="left"&&currentHold.grips.has("touch"))));
      if(renderer.ready&&!disabled) arm.node.style.visibility="hidden";
      return result;
    };
    spriteVisibility(true);

    let last=performance.now(), lastSequence=-1, hadVisible=false;
    function tick(now) {
      const dt=clamp((now-last)/1000,.001,.07);last=now;
      if(renderer.ready&&!document.hidden) {
        const sample=window.restorerHandPoseSource?.latest;
        if(sample&&sample.sequence!==lastSequence) {
          lastSequence=sample.sequence;
          const poses=matchLandmarks(sample,trackedHands);
          for(const [side,pose] of poses) records.get(side).raw=pose;
        }
        const commands=[];
        const width=frame.clientWidth,height=frame.clientHeight;
        for(const record of records.values()) {
          const {arm}=record;
          const active=Number.isFinite(record.x)&&Number.isFinite(record.y)&&arm.node.style.opacity!=="0"&&levelIndex>=0;
          const reduced=typeof motionReduced!=="undefined"&&motionReduced;
          const fade=reduced?1:1-Math.exp(-dt/.075);
          record.opacity=lerp(record.opacity,active?1:0,fade);
          if(record.opacity<.004) continue;
          const hand=trackedHands.get(arm.side),shown=visibleHands.get(arm.side);
          const raw=record.cameraDriven&&hand&&!hand.missing&&record.raw&&now-record.raw.at<420?record.raw:null;
          let targetRotation=neutralPose(arm.side);
          if(record.cameraDriven) {
            // Full palm basis on both worker and compatibility tracking paths;
            // the legacy in-plane angle remains a safe fallback during startup.
            targetRotation=raw?.rotation||multiplyQ(axisAngle([0,0,1],-(shown?.turn||0)*DEG),targetRotation);
          }
          const gain=reduced?1:1-Math.exp(-dt/.052);
          record.rotation=slerp(record.rotation,targetRotation,gain);
          let targetGrip=record.closed?1:0;
          if(!record.closed&&raw?.gap!=null) targetGrip=clamp((.64-raw.gap)/.43,0,.78);
          record.grip=lerp(record.grip,targetGrip,reduced?1:1-Math.exp(-dt/.055));
          const depth=clamp(record.depth,.72,1.45);
          commands.push({x:record.x,y:record.y,rotation:record.rotation,grip:record.grip,opacity:record.opacity,
            scale:height*.40/2.68*depth,depthBias:(1-depth)*.055});
        }
        try {
          if(commands.length||hadVisible) renderer.render(commands,width,height);
          hadVisible=commands.length>0;
        }catch(error){
          // Gameplay and the existing sprite renderer survive a graphics failure.
          disabled=true;spriteVisibility(false);status.mode="2d-fallback";console.warn("Mechanical-hand rendering unavailable:",error);
          return;
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  const api={createRenderer,buildMesh,palmRotation,matchLandmarks,pinchGap,neutralPose,euler,slerp,rotatePoint,rotationMatrix,jawAngle,gripCenter,jawTipGap};
  if(typeof module==="object"&&module.exports) module.exports=api;
  else {window.TimeRestorerHand3D=api;attachGame();}
})();
