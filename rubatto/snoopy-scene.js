// A small self-contained, real-time 3D character renderer. No external models,
// textures, tracking, audio, or libraries: the conductor's score-aligned rig
// supplies positions and expressions. The shaded SVG remains the fallback.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]);
const scale=(a,s)=>a.map(v=>v*s),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=v=>scale(v,1/(Math.hypot(...v)||1));
const mid=(a,b)=>scale(add(a,b),.5);
const I=[1,0,0,0,1,0,0,0,1];
const mv=(m,v)=>[m[0]*v[0]+m[3]*v[1]+m[6]*v[2],m[1]*v[0]+m[4]*v[1]+m[7]*v[2],m[2]*v[0]+m[5]*v[1]+m[8]*v[2]];
const mm=(a,b)=>[...mv(a,b.slice(0,3)),...mv(a,b.slice(3,6)),...mv(a,b.slice(6,9))];
const rx=a=>[1,0,0,0,Math.cos(a),Math.sin(a),0,-Math.sin(a),Math.cos(a)];
const ry=a=>[Math.cos(a),0,-Math.sin(a),0,1,0,Math.sin(a),0,Math.cos(a)];
const rz=a=>[Math.cos(a),Math.sin(a),0,-Math.sin(a),Math.cos(a),0,0,0,1];
const rad=d=>d*Math.PI/180;
const v3=(p,z=0)=>[p[0],p[1],z];

// Smoothly sculpt the single, closed head mesh: elongated rounded muzzle
// blends into the forehead and cheeks without overlapping "snowman" balls.
export function beagleHead(x,y,z){
  // Smooth union of a rounded head and a broad oval muzzle. Intersect each
  // radial ray with the implicit sculpt, yielding a single watertight mesh.
  const distance=(px,py,pz,cx,cy,cz,rx,ry,rz)=>{
    const u=px-cx,v=py-cy,w=pz-cz;
    const k0=Math.hypot(u/rx,v/ry,w/rz);
    const k1=Math.hypot(u/(rx*rx),v/(ry*ry),w/(rz*rz));
    return k0<.00001?-Math.min(rx,ry,rz):k0*(k0-1)/Math.max(k1,.00001);
  };
  const field=t=>{
    const px=x*t,py=y*t,pz=z*t;
    const skull=distance(px,py,pz,0,-.06,0,1,1.02,1);
    const muzzle=distance(px,py,pz,0,.22,.88,.82,.57,.84);
    const k=.28,h=Math.max(k-Math.abs(skull-muzzle),0)/k;
    return Math.min(skull,muzzle)-h*h*k*.25;
  };
  let lo=0,hi=2.1;
  for(let i=0;i<19;i++){const m=(lo+hi)/2;if(field(m)<0)lo=m;else hi=m;}
  const r=(lo+hi)/2;return [x*r,y*r,z*r];
}
const ellipsoid=(x,y,z)=>[x,y,z];
const droopingEar=(x,y,z)=>[x*(.77+.23*(y+1)),y,z*(.82+.18*(y+1))];
const pearBody=(x,y,z)=>[x*(.96+.12*y),y-.27*Math.max(0,-y)**2,z*(.97+.08*y)];
const bowWing=(x,y,z)=>[x,y*(.68+.31*(x+1)),z*(.8+.15*(x+1))];
export function surfaceMesh(shape=ellipsoid,rows=28,cols=40){
  const positions=[],normals=[],indices=[];
  const point=(a,b)=>shape(Math.sin(a)*Math.cos(b),-Math.cos(a),Math.sin(a)*Math.sin(b));
  const h=.0001;
  for(let i=0;i<=rows;i++){
    const a=Math.PI*i/rows;
    for(let j=0;j<=cols;j++){
      const b=2*Math.PI*j/cols,p=point(a,b);
      const u=sub(point(Math.min(Math.PI,a+h),b),point(Math.max(0,a-h),b));
      const v=sub(point(a,b+h),point(a,b-h));
      let n=norm(cross(u,v));
      if(Math.hypot(...n)<.5)n=norm(p);
      if(dot(n,p)<0)n=scale(n,-1);
      positions.push(...p);normals.push(...n);
      if(i<rows&&j<cols){
        const k=i*(cols+1)+j,l=k+cols+1;
        indices.push(k,l,k+1,k+1,l,l+1);
      }
    }
  }
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint16Array(indices)};
}

const VS=`
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aTexCoord;
uniform vec3 uCenter;
uniform vec3 uScale;
uniform mat3 uBasis;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vTextile;
void main(){
  vec3 p=uCenter+uBasis*(aPosition*uScale);
  vWorld=p;vLocal=aPosition;vTextile=aTexCoord*uScale;
  vNormal=normalize(uBasis*(aNormal/uScale));
  // Perspective camera in pixel-scale scene units, looking toward the stage.
  float d=440.0-p.z;
  gl_Position=vec4((p.x-88.0)*440.0/88.0*.94,(90.0-p.y)*440.0/90.0*.94,
    (690.0+100.0)/(690.0-100.0)*d-2.0*690.0*100.0/(690.0-100.0),d);
}`;
// Object-space fleece/felt texture. The tiny fibres are sampled in a
// coordinate field that follows the geometry, including the bending limbs.
// Broad diffuse light and a soft yarn sheen replace plastic highlights.
const FS=`
precision highp float;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vTextile;
uniform vec3 uColor;
uniform float uRough;
uniform float uOcclusion;
uniform float uFabric;
uniform float uDetail;
float hash3(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),
                 mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),
                 mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
}
void main(){
  vec3 n=normalize(vNormal),v=normalize(vec3(88.0,90.0,440.0)-vWorld);
  vec3 key=normalize(vec3(-0.52,-0.73,0.66));
  vec3 fill=normalize(vec3(0.7,-0.02,0.63));
  vec3 rim=normalize(vec3(0.45,-0.6,-0.8));
  float cloth=step(.5,uFabric),woven=step(2.5,uFabric)*(1.0-step(3.5,uFabric));
  vec3 p=vTextile;
  float nap=noise3(p*1.05);
  float fibres=noise3(p*vec3(2.35,.69,2.05));
  float tiny=noise3(p*3.45);
  float yarn=.5+.5*sin(5.0*p.x+nap*.4)*sin(5.3*p.y+nap*.4);
  float grain=mix(.56*nap+.44*fibres,.42*nap+.58*yarn,woven);
  grain=mix(grain,.74*grain+.26*tiny,uDetail);
  // Diffuse albedo variation is the softly uneven textile pile, not gloss.
  float texture=1.0+cloth*(.34*(grain-.5)+.08*(nap-.5));
  vec3 base=pow(uColor,vec3(2.2))*texture;
  float d=dot(n,key),k=mix(max(d,0.0),max((d+.27)/1.27,0.0),cloth);
  float f=max(dot(n,fill),0.0),r=max(dot(n,rim),0.0);
  float sky=.5-.5*n.y;
  vec3 ambient=mix(vec3(.15,.18,.23),vec3(.37,.38,.39),sky);
  vec3 lit=ambient+vec3(1.04,.95,.84)*k*.76+vec3(.49,.57,.73)*f*.24+vec3(.66,.75,.91)*r*.16;
  float specPow=mix(118.0,12.0,uRough);
  float spec=pow(max(dot(n,normalize(key+v)),0.0),specPow)*mix(.74,.12,uRough)*(1.0-cloth);
  float broad=pow(max(dot(n,normalize(fill+v)),0.0),mix(42.0,7.0,uRough))*.095*(1.0-cloth);
  // Velvet/fleece has diffuse, grazing-angle light scattered by short
  // fibres. This is broad, subdued and tinted by the textile's own color.
  float fuzz=pow(1.0-max(dot(n,v),0.0),2.25)*cloth*(.055+.06*grain);
  float contact=1.0-uOcclusion*clamp((vLocal.y+.22)*.45,0.0,.8);
  vec3 c=base*lit*contact+spec*vec3(1.0,.97,.92)+broad*vec3(.72,.83,1.0);
  c+=fuzz*(base*.28+vec3(.035,.039,.048));
  // The dyed black felt ears and nose have subtle matte nap rather than
  // a white specular dot; the tie is a woven blue textile.
  c=c/(.89+.32*c);
  gl_FragColor=vec4(pow(clamp(c,0.0,1.0),vec3(1.0/2.2)),1.0);
}`;
export const snoopyMaterials=Object.freeze({
  fur:{color:[.945,.938,.91],rough:1,ao:.10,fabric:1},
  muzzle:{color:[.96,.95,.925],rough:1,ao:.08,fabric:1},
  paw:{color:[.93,.923,.897],rough:1,ao:.12,fabric:1},
  ear:{color:[.135,.137,.154],rough:1,ao:.16,fabric:2},
  mark:{color:[.118,.12,.135],rough:1,ao:.11,fabric:2},
  nose:{color:[.103,.104,.119],rough:1,ao:.11,fabric:2},
  eye:{color:[.060,.058,.066],rough:1,ao:.02,fabric:4},
  mouth:{color:[.12,.111,.117],rough:1,ao:.04,fabric:4},
  blue:{color:[.09,.32,.67],rough:1,ao:.12,fabric:3},
  knot:{color:[.12,.39,.76],rough:1,ao:.05,fabric:3},
  baton:{color:[.88,.81,.63],rough:.88,ao:0,fabric:0},
  handle:{color:[.32,.22,.13],rough:.96,ao:0,fabric:0}
});
const materials=snoopyMaterials;
function shader(gl,type,src){
  const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(sh);gl.deleteShader(sh);throw Error(msg)}
  return sh;
}
function program(gl){
  const v=shader(gl,gl.VERTEX_SHADER,VS),f=shader(gl,gl.FRAGMENT_SHADER,FS),p=gl.createProgram();
  gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){const msg=gl.getProgramInfoLog(p);gl.deleteProgram(p);throw Error(msg)}
  return p;
}
function upload(gl,data){
  const buffer=(target,array)=>{const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,array,gl.STATIC_DRAW);return b};
  return {vertices:buffer(gl.ARRAY_BUFFER,data.positions),normals:buffer(gl.ARRAY_BUFFER,data.normals),tex:buffer(gl.ARRAY_BUFFER,data.positions),indices:buffer(gl.ELEMENT_ARRAY_BUFFER,data.indices),count:data.indices.length};
}
function boneBasis(a,b){
  const y=norm(sub(b,a)),x=norm(cross(y,Math.abs(y[2])>.95?[1,0,0]:[0,0,1])),z=norm(cross(x,y));
  return [...x,...y,...z];
}
const headScale=[27.6,31.2,23.4];
function headPoint(x,y){
  const z=Math.sqrt(Math.max(.001,1-x*x-y*y));
  return beagleHead(x,y,z).map((v,i)=>v*headScale[i]);
}
export class SnoopyScene{
  constructor(canvas,onLost){
    this.canvas=canvas;
    const gl=canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:true,depth:true,preserveDrawingBuffer:false});
    if(!gl)throw Error("WebGL is unavailable");
    this.gl=gl;this.program=program(gl);
    this.sphere=upload(gl,surfaceMesh());
    this.head=upload(gl,surfaceMesh(beagleHead,36,56));
    this.ear=upload(gl,surfaceMesh(droopingEar));
    this.body=upload(gl,surfaceMesh(pearBody,32,44));this.bow=upload(gl,surfaceMesh(bowWing));
    this.tubeMesh=upload(gl,surfaceMesh(ellipsoid,18,14));
    this.meshes=[this.sphere,this.head,this.ear,this.body,this.bow,this.tubeMesh];
    this.a={position:gl.getAttribLocation(this.program,"aPosition"),normal:gl.getAttribLocation(this.program,"aNormal"),tex:gl.getAttribLocation(this.program,"aTexCoord")};
    this.u={};for(const name of ["Center","Scale","Basis","Color","Rough","Occlusion","Fabric","Detail"])this.u[name]=gl.getUniformLocation(this.program,"u"+name);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
    this.lost=e=>{e.preventDefault();onLost?.()};canvas.addEventListener("webglcontextlost",this.lost);
  }
  dispose(){
    const gl=this.gl;if(!gl)return;
    this.canvas.removeEventListener("webglcontextlost",this.lost);
    for(const mesh of this.meshes){gl.deleteBuffer(mesh.vertices);gl.deleteBuffer(mesh.normals);gl.deleteBuffer(mesh.tex);gl.deleteBuffer(mesh.indices)}
    gl.deleteProgram(this.program);this.canvas.remove();this.gl=null;
    // Explicitly release the browser's limited context pool when switching.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  ell(center,size,mat=materials.fur,basis=I,mesh=this.sphere){
    const gl=this.gl,u=this.u,a=this.a;
    if(this.bound!==mesh){
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertices);gl.enableVertexAttribArray(a.position);gl.vertexAttribPointer(a.position,3,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.normals);gl.enableVertexAttribArray(a.normal);gl.vertexAttribPointer(a.normal,3,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.tex);gl.enableVertexAttribArray(a.tex);gl.vertexAttribPointer(a.tex,3,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.indices);this.bound=mesh;
    }
    gl.uniform3fv(u.Center,center);gl.uniform3fv(u.Scale,size);gl.uniformMatrix3fv(u.Basis,false,basis);
    gl.uniform3fv(u.Color,mat.color);gl.uniform1f(u.Rough,mat.rough);gl.uniform1f(u.Occlusion,mat.ao);gl.uniform1f(u.Fabric,mat.fabric??0);gl.uniform1f(u.Detail,this.detail??0);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
  }
  bone(a,b,r,mat=materials.fur,depth=r){
    const length=Math.hypot(...sub(b,a));
    if(length<.01)return this.ell(a,[r,r,depth],mat);
    this.ell(mid(a,b),[r,length/2+r*.74,depth],mat,boneBasis(a,b));
  }
  // Smooth continuous curved limbs, not visibly joined cylinders.
  // A tapered tube runs along the same animated shoulder/elbow/wrist
  // control points used by the baton rig, with organic rounded ends.
  tube(a,b,c,radii,mat){
    const rows=18,cols=14,positions=[],normals=[],tex=[],indices=[];
    const materialLength=(Math.hypot(...sub(b,a))+Math.hypot(...sub(c,b)))*.92;
    for(let i=0;i<=rows;i++){
      const t=i/rows,u=1-t;
      const p=add(add(scale(a,u*u),scale(b,2*u*t)),scale(c,t*t));
      const tangent=norm(add(scale(sub(b,a),u),scale(sub(c,b),t)));
      const x=norm(cross(tangent,Math.abs(tangent[2])>.95?[1,0,0]:[0,0,1])),z=norm(cross(x,tangent));
      const radius=(radii[0]*(1-t)+radii[1]*t)*(i===0||i===rows?.025:Math.pow(Math.sin(Math.PI*t),.095));
      for(let j=0;j<=cols;j++){
        const angle=2*Math.PI*j/cols,normal=norm(add(scale(x,Math.cos(angle)),scale(z,Math.sin(angle))));
        const point=add(p,scale(normal,radius));
        positions.push(...point);normals.push(...(i===0?scale(tangent,-1):i===rows?tangent:normal));
        const materialRadius=radii[0]*(1-t)+radii[1]*t;tex.push(materialRadius*Math.cos(angle),t*materialLength,materialRadius*Math.sin(angle));
        if(i<rows&&j<cols){const k=i*(cols+1)+j,l=k+cols+1;indices.push(k,l,k+1,k+1,l,l+1);}
      }
    }
    const gl=this.gl,m=this.tubeMesh;
    gl.bindBuffer(gl.ARRAY_BUFFER,m.vertices);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(positions),gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.normals);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(normals),gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.tex);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(tex),gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.DYNAMIC_DRAW);
    m.count=indices.length;this.bound=null;this.ell([0,0,0],[1,1,1],mat,I,m);
  }
  curve(points,r,mat){
    for(let i=1;i<points.length;i++)this.bone(points[i-1],points[i],r,mat,r);
  }
  draw(p){
    const gl=this.gl;if(!gl||gl.isContextLost())return false;
    const rect=this.canvas.getBoundingClientRect(),dpr=clamp(devicePixelRatio||1,1,3);
    const w=clamp(Math.round(rect.width*dpr*1.4),64,1024),h=clamp(Math.round(rect.height*dpr*1.4),64,1024);
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
    this.detail=clamp((rect.width-120)/190,0,1);
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);this.bound=null;
    const {angle,torsoScale,soft,loud,yaw,upLook,accent,breath,fold,aperture,blink,opening,smile,nod,entryNod,tip}=p;
    const bodyRot=mm(rz(rad(angle*.73)),mm(rx(.13*soft-.07*loud),ry(.19*yaw)));
    const torso=v3(p.torso,0),body=q=>add(torso,mv(bodyRot,q));
    // Legs and feet. Grounded, slightly flattened oval paws; the knees
    // actually bend in three dimensions during the conducting crouch.
    for(const [hip,knee,foot,dir] of [[p.hipL,p.kneeL,[82,165],-1],[p.hipR,p.kneeR,[127,165],1]]){
      const a=v3(hip,-2),b=v3(knee,4+4*soft),c=v3(foot,4);
      this.tube(a,b,c,[6.4,4.5],materials.paw);
      this.ell([foot[0]+2*dir,166,9],[10.7,5.4,12.6],materials.paw,ry(dir*.12));
    }
    // Tail curves out behind him, with a restrained wag that follows the beat.
    const tailA=body([18,17,-10]),tailB=body([29,15,-12+4*breath]),tailC=body([37,5,-11+5*breath]);
    this.tube(tailA,tailB,tailC,[4.8,2.3],materials.fur);
    // Smooth oval belly, chest, the characteristic black flank spot.
    this.ell(torso,[25,29*torsoScale,19.7],materials.fur,bodyRot,this.body);
    this.ell(body([0,-28,1]),[14,16,13.5],materials.fur,bodyRot);
    this.ell(body([17,13,10]),[7.2,8.2,1.5],materials.mark,mm(bodyRot,ry(.67)));
    // Silky collar and blue bow tie with two sculpted lobes and a knot.
    const collar=body([0,-27,1]);this.ell(collar,[14.3,3.3,13.7],materials.ear,bodyRot);
    const bowCenter=body([0,-27,15.6]);
    this.ell(add(bowCenter,mv(bodyRot,[-6.6,0,0])),[8,4.6,3.7],materials.blue,mm(bodyRot,rz(Math.PI-.17)),this.bow);
    this.ell(add(bowCenter,mv(bodyRot,[6.6,0,0])),[8,4.6,3.7],materials.blue,mm(bodyRot,rz(.17)),this.bow);
    this.ell(add(bowCenter,mv(bodyRot,[0,0,1.9])),[3.65,4.4,3.9],materials.knot,bodyRot);
    // Articulated arms share the exact recorded ictus. Bend toward the
    // camera instead of being flat cardboard arms.
    const arm=(shoulder,elbow,wrist,z,free)=>{
      const a=body([free?17:-17,-17,0]),b=v3(elbow,z*.55),c=v3(wrist,z);
      this.tube(a,b,c,[7.2,5.3],materials.fur);
      const dir=norm(sub(c,b)),tangent=norm(cross(dir,[0,0,1]));
      const pawRot=boneBasis(b,c);
      this.ell(c,[6.4,6.4,6.2],materials.paw,pawRot);
      if(free){
        // A little three-lobed paw, gathering into a rounded fist at release.
        for(let i=-1;i<=1;i++){
          const finger=add(add(c,scale(dir,4.2-1.9*fold)),scale(tangent,i*(3.25-1.3*fold)));
          this.ell(finger,[2.8,3.55-1.1*fold,2.9],materials.paw,pawRot);
        }
      }
      return c;
    };
    const hand=arm(p.shoulder,p.elbow,p.hand,9+5*breath+3*loud,false);
    const free=arm(p.freeShoulder,p.freeElbow,p.freeHand,11+7*breath+5*upLook,true);
    const batonTip=v3(tip,hand[2]+3),base=add(hand,scale(norm(sub(batonTip,hand)),-3.5));
    this.bone(base,hand,1.6,materials.handle,1.6);this.bone(hand,batonTip,.92,materials.baton,.92);
    // A single sculpted head with a genuine forward muzzle; head turn and
    // pitch move the physical mesh and eye/nose geometry in depth.
    const center=v3([p.head[0],p.head[1]+7.8],8),theta=-.47*(1-Math.abs(yaw))+.99*yaw;
    const headRot=mm(rz(rad(angle*.53+nod*.52)),mm(rx(.10*soft+.08*entryNod-.15*upLook),ry(theta)));
    const hp=q=>add(center,mv(headRot,q));
    const he=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(hp(q),size,mat,mm(headRot,basis),mesh);
    for(const sign of [-1,1]){
      const flop=sign*(.14+.11*breath+.09*accent+.06*soft);
      he([sign*25,10,-5.7],[9.7,23.5,8.1],materials.ear,mm(rz(flop),ry(sign*.20)),this.ear);
    }
    he([0,0,0],headScale,materials.muzzle,I,this.head);
    const epY=-.32-.045*upLook;
    for(const sign of [-1,1]){
      const eye=headPoint(sign*.36,epY);
      eye[2]+=1.05;
      const openness=clamp((aperture||2.5)/2.6,0.12,1.35);
      he(eye,[2.5,3.9*openness,1.55],materials.eye,ry(sign*.22));
      // Fine brows rise for an invitation and tuck down during a firm cue.
      const brow=headPoint(sign*.37,epY-.22);brow[2]+=.7;
      const rise=-.7*breath-.9*upLook;
      he([brow[0],brow[1]+rise,brow[2]],[3.35,.6,.72],materials.mouth,rz(sign*.16));
    }
    const nose=headPoint(0,.18);
    he([nose[0],nose[1]+.1,nose[2]+2.7],[10.3,7.05,7.5],materials.nose,rz(-.03));
    // Mouth follows the surface of the muzzle rather than floating above it.
    const mouthPoints=[];
    for(let i=0;i<=10;i++){
      const t=i/10,x=-.39+.78*t,y=.43+.045*Math.sin(Math.PI*t)-.065*smile*Math.abs(2*t-1)+.009*opening;
      const q=headPoint(x,clamp(y,.32,.59));q[2]+=.95;mouthPoints.push(hp(q));
    }
    this.curve(mouthPoints,.74,materials.mouth);
    return true;
  }
}
