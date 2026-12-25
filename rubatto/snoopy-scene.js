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

// A new original character: elongated sculpted face, combed side-part hair,
// long tapered limbs and sweeping handlebar moustache. The reference image
// informed the design, but no stock-image pixels are used in the renderer.
export const maestroMaterials=Object.freeze({
  skin:{color:[.88,.69,.51],rough:1,fabric:1,ao:.08},
  cheek:{color:[.82,.58,.41],rough:1,fabric:1,ao:.08},
  innerEar:{color:[.66,.40,.24],rough:1,fabric:1,ao:.14},
  eyelid:{color:[.73,.49,.32],rough:1,fabric:1,ao:.12},
  hair:{color:[.21,.17,.13],rough:1,fabric:2,ao:.13},
  hairLine:{color:[.31,.25,.18],rough:1,fabric:2,ao:.08},
  hairDark:{color:[.135,.105,.08],rough:1,fabric:2,ao:.14},
  sclera:{color:[.96,.94,.88],rough:.70,fabric:0,ao:.12},
  iris:{color:[.27,.22,.15],rough:.65,fabric:0,ao:.03},
  pupil:{color:[.055,.047,.038],rough:.58,fabric:0,ao:.02},
  glint:{color:[.95,.96,.97],rough:.6,fabric:0,ao:0},
  lips:{color:[.48,.27,.18],rough:1,fabric:1,ao:.1},
  suit:{color:[.105,.109,.118],rough:1,fabric:3,ao:.12},
  lapel:{color:[.16,.165,.177],rough:1,fabric:3,ao:.08},
  trousers:{color:[.09,.093,.102],rough:1,fabric:3,ao:.12},
  buttons:{color:[.19,.19,.20],rough:.92,fabric:0,ao:.07},
  shoes:{color:[.068,.073,.080],rough:.85,fabric:0,ao:.08},
  shirt:{color:[.98,.97,.92],rough:1,fabric:3,ao:.06},
  blue:materials.blue,knot:materials.knot
});
// A long face with broader temples, full cheeks and a tapered chin.
export function maestroHead(x,y,z){
  const cheeks=Math.exp(-(((y-.09)/.52)**2));
  const jaw=1-.26*Math.max(0,y)+.045*cheeks;
  return [x*jaw,y+.035*Math.max(0,y),z*(1-.10*Math.max(0,y))+.033*Math.max(0,z)*cheeks];
}
function maestroTorso(x,y,z){
  const waist=1-.28*Math.exp(-(((y-.34)/.37)**2));
  return [x*waist*(1+.16*Math.max(0,y)),y+.08*Math.max(0,y)**2,z*(.93+.08*Math.max(0,-y))];
}
const noseShape=(x,y,z)=>[x*(1-.22*Math.max(0,y)+.16*Math.max(0,-y)),y,z+.35*Math.max(0,y)*Math.max(0,z)];
// Mesh utility for hair cap and fabric patches: smooth normals from nearby
// samples. Every generated garment is attached in the torso's local space.
function sampledMesh(point,rows=28,cols=40){
  const positions=[],normals=[],indices=[],h=.0001;
  for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
    const u=i/rows,v=j/cols,p=point(u,v);
    const du=sub(point(Math.min(1,u+h),v),point(Math.max(0,u-h),v));
    const dv=sub(point(u,Math.min(1,v+h)),point(u,Math.max(0,v-h)));
    let n=norm(cross(du,dv));if(Math.hypot(...n)<.5)n=norm(p);
    if(dot(n,p)<0)n=scale(n,-1);
    positions.push(...p);normals.push(...n);
    if(i<rows&&j<cols){const k=i*(cols+1)+j,l=k+cols+1;indices.push(k,l,k+1,k+1,l,l+1);}
  }
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),indices:new Uint16Array(indices)};
}
// A high, receding hairline and asymmetrical side part. Cover the back and
// temples but leave the front forehead visible. The sphere remains untextured
// by external art; the tiny sculpted grooves are generated geometrically.
export function maestroHairPoint(u,v){
  const b=v*2*Math.PI,front=Math.max(0,Math.sin(b)),back=Math.max(0,-Math.sin(b));
  const end=1.52-.88*front**1.4+.47*back+.12*Math.cos(b)*front;
  const a=u*end,point=maestroHead(Math.sin(a)*Math.cos(b),-Math.cos(a),Math.sin(a)*Math.sin(b));
  const ridges=.010*Math.sin(35*b+7*a)+.004*Math.sin(59*b+3*a);
  return scale(point,1.045+ridges);
}
function coatPatch(type){
  return sampledMesh((u,v)=>{
    const y=-.80+u*1.26,half=.48*(1-u)+.025;
    let x;
    if(type===0)x=(2*v-1)*half;
    else {
      const sign=type,inner=half,outer=Math.min(.78,half+.28*(1-.25*u));
      x=sign*(inner+(outer-inner)*v);
      // Notched peaked lapels, widest toward shoulders.
      x*=1-.12*Math.exp(-(((u-.22)/.12)**2));
    }
    const z=Math.sqrt(Math.max(.003,1-x*x-y*y));
    const p=maestroTorso(x,y,z);
    p[2]+=.045+(type===0?.0:.032);return p;
  },25,20);
}
const humanHeadSize=[16.9,26.0,16.4],suitSize=[19.5,24.7,12.3];
function facePoint(x,y){
  const z=Math.sqrt(Math.max(.004,1-x*x-y*y));
  return maestroHead(x,y,z).map((v,i)=>v*humanHeadSize[i]);
}
// The same lightweight lighting and buffer manager as Snoopy. All face,
// costume, gaze, and curled moustache geometry is genuinely 3D.
export class MustachedMaestroScene extends SnoopyScene{
  constructor(canvas,onLost){
    super(canvas,onLost);
    const gl=this.gl;
    this.human=upload(gl,surfaceMesh(maestroHead,36,52));
    this.hairCap=upload(gl,sampledMesh(maestroHairPoint,42,72));
    this.humanNose=upload(gl,surfaceMesh(noseShape,26,36));
    this.coat=upload(gl,surfaceMesh(maestroTorso,28,44));
    this.shirtPanel=upload(gl,coatPatch(0));
    this.lapelL=upload(gl,coatPatch(-1));this.lapelR=upload(gl,coatPatch(1));
    this.meshes.push(this.human,this.hairCap,this.humanNose,this.coat,this.shirtPanel,this.lapelL,this.lapelR);
  }
  // A smooth multi-segment handlebar curve with continuous tapered volume.
  // Texture coordinates stay on the hair as his head turns.
  swept(points,radii,mat){
    const gl=this.gl,m=this.tubeMesh,rows=36,cols=14,ps=[],ns=[],ts=[],is=[];
    const count=points.length;
    const value=t=>{
      const k=clamp(t*(count-1),0,count-1),i=Math.min(count-2,Math.floor(k)),u=k-i;
      const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(count-1,i+2)];
      const p=b.map((x,j)=>.5*((2*x)+(-a[j]+c[j])*u+(2*a[j]-5*x+4*c[j]-d[j])*u*u+(-a[j]+3*x-3*c[j]+d[j])*u*u*u));
      return {p,r:radii[i]*(1-u)+radii[i+1]*u};
    };
    for(let j=0;j<=rows;j++){
      const t=j/rows,{p,r}=value(t),tangent=norm(sub(value(Math.min(1,t+.001)).p,value(Math.max(0,t-.001)).p));
      const x=norm(cross(tangent,Math.abs(tangent[2])>.94?[0,1,0]:[0,0,1])),z=norm(cross(x,tangent));
      for(let i=0;i<=cols;i++){
        const a=i/cols*2*Math.PI,normal=norm(add(scale(x,Math.cos(a)),scale(z,Math.sin(a))));
        ps.push(...add(p,scale(normal,r)));ns.push(...normal);ts.push(r*Math.cos(a),25*t,r*Math.sin(a));
        if(j<rows&&i<cols){const k=j*(cols+1)+i,l=k+cols+1;is.push(k,l,k+1,k+1,l,l+1);}
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,m.vertices);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(ps),gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.normals);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(ns),gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,m.tex);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(ts),gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(is),gl.DYNAMIC_DRAW);
    m.count=is.length;this.bound=null;this.ell([0,0,0],[1,1,1],mat,I,m);
  }
  draw(p){
    const gl=this.gl;if(!gl||gl.isContextLost())return false;
    const rect=this.canvas.getBoundingClientRect(),dpr=clamp(devicePixelRatio||1,1,3);
    const w=clamp(Math.round(rect.width*dpr*1.4),64,1024),h=clamp(Math.round(rect.height*dpr*1.4),64,1024);
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
    this.detail=clamp((rect.width-120)/190,0,1);
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);this.bound=null;
    const m=maestroMaterials,{angle,torsoScale,soft,loud,yaw,upLook,accent,breath,fold,aperture,opening,smile,nod,entryNod,tip}=p;
    const bodyRot=mm(rz(rad(angle*.80)),mm(rx(.15*soft-.05*loud),ry(.22*yaw)));
    const torso=v3([p.torso[0],p.torso[1]-16.4],0),body=q=>add(torso,mv(bodyRot,q));
    const be=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(body(q),size,mat,mm(bodyRot,basis),mesh);
    // Long tapered trousers and dress shoes; the planted feet stay put while
    // the hips and knees shift with dynamics.
    for(const sign of [-1,1]){
      const foot=[103+sign*10.5,165,4],hip=body([sign*8,20*torsoScale,-.5]);
      const knee=[(hip[0]+foot[0])*.5+sign*(1.8+4*soft),143+2*soft,3.7+5*soft];
      this.tube(hip,knee,[foot[0],166.4,6],[4.0,2.8],m.trousers);
      this.ell([foot[0],163.7,5.5],[3.1,3.2,3.2],m.trousers);
      this.ell([foot[0]+sign*1.1,167,8],[5.2,3.35,9.9],m.shoes,ry(sign*.21));
    }
    // Tuxedo jacket and fitted front shirt/lapels, all physically attached
    // to the curved torso rather than drawn as a floating flat icon.
    const fit=[suitSize[0],suitSize[1]*torsoScale,suitSize[2]];
    this.ell(torso,fit,m.suit,bodyRot,this.coat);
    be([0,-23,0],[7.0,6.5,7.4],m.shirt);
    be([0,-26.5,0],[5.6,6.9,5.7],m.skin);
    this.ell(torso,fit,m.shirt,bodyRot,this.shirtPanel);
    this.ell(torso,fit,m.lapel,bodyRot,this.lapelL);
    this.ell(torso,fit,m.lapel,bodyRot,this.lapelR);
    for(const y of [1,8,15])be([0,y*torsoScale,12.5],[1.2,1.2,.9],m.buttons);
    const tie=body([0,-20.0*torsoScale,11.5]);
    for(const sign of [-1,1]){
      this.ell(add(tie,mv(bodyRot,[sign*4.45,0,0])),[5.4,3.2,2.65],m.blue,mm(bodyRot,rz(sign===-1?Math.PI-.19:.19)),this.bow);
    }
    this.ell(add(tie,mv(bodyRot,[0,0,1.7])),[2.5,3.0,2.6],m.knot,bodyRot);
    // Slim tux sleeves, white cuffs, separate fingers and thumb for gestures.
    const arm=(elbow,wrist,z,free)=>{
      const sign=free?1:-1,a=body([sign*10.8,-14.8,0]),b=v3(elbow,z*.55),c=v3(wrist,z);
      const dir=norm(sub(c,b)),side=norm(cross(dir,[0,0,1])),rot=boneBasis(b,c);
      const cuff=add(c,scale(dir,-3.4));
      this.tube(a,b,cuff,[4.65,2.95],m.suit);
      this.ell(cuff,[3.15,2.7,3.15],m.shirt,rot);
      this.ell(c,[3.7,4.35,3.0],m.skin,rot);
      for(let i=0;i<4;i++){
        const f=i-1.5,off=(free?4.3-1.5*fold:2.6)+(.65- Math.abs(f)*.25);
        const base=add(add(c,scale(side,f*(free?1.75:1.35))),scale(dir,off));
        this.ell(base,[.97,free?3-1.0*fold:1.8,1.12],m.skin,mm(rot,rz(f*.10*(1-fold))));
      }
      this.ell(add(c,scale(side,3.4)),[1.4,2.6,1.25],m.skin,mm(rot,rz(-.37)));
      return c;
    };
    const hand=arm(p.elbow,p.hand,8+4*breath+2*loud,false);arm(p.freeElbow,p.freeHand,10+5*breath+4*upLook,true);
    const batonTip=v3(tip,hand[2]+2),base=add(hand,scale(norm(sub(batonTip,hand)),-3.2));
    this.bone(base,hand,1.3,materials.handle,1.25);this.bone(hand,batonTip,.82,materials.baton,.82);
    // Distinctive, elongated head and large handlebar moustache. Actual head
    // yaw is driven by the orchestral seating cues; eyebrows react to breaths,
    // entrances and accents and the eyes blink naturally.
    const center=v3([p.head[0],p.head[1]+.3],5);
    const theta=-.24*(1-Math.abs(yaw))+.86*yaw;
    const faceRot=mm(rz(rad(angle*.55+nod*.55)),mm(rx(.09*soft+.1*entryNod-.14*upLook),ry(theta)));
    const hp=q=>add(center,mv(faceRot,q));
    const he=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(hp(q),size,mat,mm(faceRot,basis),mesh);
    // Long neck joins his high white collar and chin even when he nods.
    const neckTop=hp([0,21,0]),neckBottom=body([0,-24.5,0]);this.bone(neckTop,neckBottom,5.5,m.skin,5.3);
    he([0,0,0],humanHeadSize,m.skin,I,this.human);
    he([0,0,0],humanHeadSize,m.hair,I,this.hairCap);
    for(const sign of [-1,1]){
      he([sign*17.1,1.5,-1.8],[5.1,8.3,4.1],m.skin,rz(sign*.16));
      he([sign*18.0,1.9,1.7],[3.1,5.7,1.3],m.innerEar,rz(sign*.14));
      he([sign*17.0,4.4,2.45],[1.7,2.6,1.2],m.skin);
    }
    // Sculpted front hair sweeps back from an off-centre side part.
    he([-7,-19,7.5],[10.5,5.4,4.1],m.hair,rz(-.32));
    for(let i=0;i<4;i++){
      const line=[[-15+i*1.0,-18-i*.7,5.5],[-8+i*.65,-23-i*.15,10],[-1+i*.6,-21.5+i*.55,8.4]].map(hp);
      this.swept(line,[.18,.28,.06],m.hairLine);
    }
    const eyeOpen=clamp((aperture||2.5)/2.6,.09,1.25);
    for(const sign of [-1,1]){
      const q=facePoint(sign*.43,-.19);
      q[2]+=1.0;
      const eyeR=mm(ry(sign*.13),rz(sign*.025));
      // Warm surrounding eyelids, cream sclera and deep brown irises.
      he([q[0],q[1],q[2]-.55],[5.45,5.65,2.65],m.eyelid,eyeR);
      he(q,[4.55,4.6*eyeOpen,2.8],m.sclera,eyeR);
      const iris=[q[0]+.9*yaw,q[1]-.8*upLook,q[2]+2.45];
      he(iris,[2.35,Math.min(2.65,2.65*eyeOpen),.91],m.iris,eyeR);
      he([iris[0],iris[1],iris[2]+.65],[1.23,Math.min(1.42,1.42*eyeOpen),.58],m.pupil,eyeR);
      if(eyeOpen>.37)he([iris[0]-.52,iris[1]-.55,iris[2]+1.15],[.40,.40,.22],m.glint);
      const lift=(p.browLift||0)*.34,knit=(p.knit||1)*.24;
      const browPoints=[[sign*12.3,-9.3-lift,13.0],[sign*8.3,-13.1-lift,16.3],[sign*3.4,-11.6-lift+knit,17.1]].map(hp);
      this.swept(browPoints,[.32,2.15,1.04],m.hairDark);
      // A lighter ridgeline suggests the swept texture of hair.
      this.swept([[sign*12,-9.9-lift,13.2],[sign*8.0,-13.8-lift,17.35],[sign*3.5,-12.2-lift+knit,17.7]].map(hp),[.05,.43,.06],m.hairLine);
    }
    // Prominent tapered nose, smoothly joined bridge. Moustache curls are
    // symmetrical at rest and subtly flex with invitations and cutoffs.
    he([0,.8,16.9],[3.65,9.9,5.5],m.skin,rx(-.13),this.humanNose);
    const bridge=hp([0,-7.4,15.2]),noseTip=hp([0,6.3,21.1]);this.bone(bridge,noseTip,2.6,m.skin,3.3);
    he([0,8.7,21.5],[3.42,3.23,3.08],m.skin,rz(.025));
    const movement=.47*smile+.25*breath;
    for(const sign of [-1,1]){
      const pts=[[sign*.9,8.9,19.2],[sign*6.3,11.0,18.8],[sign*12.0,12.5,17.2],[sign*18.6,11.8,15.4],[sign*23,8.3-movement,13.6],[sign*23.5,4.6-movement,14.4],[sign*21.7,3.1-movement,15.1]].map(hp);
      this.swept(pts,[2.55,3.0,2.45,1.7,1.15,.72,.12],m.hairDark);
      const highlights=[[sign*2.0,7.7,21.1],[sign*7.1,9.8,21.0],[sign*12.8,11.5,18.9],[sign*19.4,11.0,16.6],[sign*23.1,7.8-movement,14.5]].map(hp);
      this.swept(highlights,[.11,.39,.35,.22,.06],m.hairLine);
    }
    const mouthY=14.8+.10*opening;
    this.swept([[-5,mouthY-.35*smile,12.4],[0,mouthY+1.6,13.7],[5,mouthY-.35*smile,12.4]].map(hp),[.23,.70,.23],m.lips);
    he([0,21.0,7.4],[1.5,1.3,.8],m.hairDark);
    return true;
  }
}

// Beethoven: a distinct, stockier period conductor inspired by the supplied
// caricature. Original model, sculpted in the same matte fabric materials.
export const beethovenMaterials=Object.freeze({
  skin:{color:[.86,.68,.525],rough:1,fabric:1,ao:.10},
  innerEar:{color:[.61,.37,.24],rough:1,fabric:1,ao:.18},
  eyelid:{color:[.63,.42,.29],rough:1,fabric:1,ao:.12},
  crease:{color:[.49,.32,.22],rough:1,fabric:1,ao:.12},
  brow:{color:[.28,.235,.195],rough:1,fabric:2,ao:.12},
  hairDark:{color:[.48,.47,.43],rough:1,fabric:2,ao:.16},
  hair:{color:[.66,.66,.62],rough:1,fabric:2,ao:.12},
  silver:{color:[.81,.81,.77],rough:1,fabric:2,ao:.08},
  whiteHair:{color:[.895,.88,.83],rough:1,fabric:2,ao:.07},
  lips:{color:[.40,.225,.17],rough:1,fabric:1,ao:.13},
  coat:{color:[.15,.183,.224],rough:1,fabric:3,ao:.13},
  lapel:{color:[.23,.257,.29],rough:1,fabric:3,ao:.12},
  vest:{color:[.24,.175,.105],rough:1,fabric:3,ao:.10},
  breeches:{color:[.125,.114,.104],rough:1,fabric:3,ao:.12},
  button:{color:[.63,.48,.27],rough:.8,fabric:0,ao:.06},
  shirt:{color:[.96,.94,.87],rough:1,fabric:3,ao:.08},
  shoes:maestroMaterials.shoes,
  sclera:maestroMaterials.sclera,iris:maestroMaterials.iris,pupil:maestroMaterials.pupil
});
// Strong broad cheeks and a square, slightly protruding jaw, not the
// slender chin of the curled-moustache maestro.
export function beethovenHead(x,y,z){
  const jaw=.12*Math.exp(-(((y-.43)/.40)**2));
  const cheek=.10*Math.exp(-(((y-.02)/.41)**2));
  const chin=.058*Math.max(0,y);
  return [x*(1+jaw+cheek),y+.02*Math.max(0,y),z*(1-.10*Math.max(0,y))+chin*Math.max(0,z)];
}
const beetSize=[21.0,23.2,18.1];
function beetFace(x,y){
  const z=Math.sqrt(Math.max(.003,1-x*x-y*y));
  return beethovenHead(x,y,z).map((v,i)=>v*beetSize[i]);
}
export function beethovenHairPoint(u,v){
  const b=v*2*Math.PI,front=Math.max(0,Math.sin(b)),back=Math.max(0,-Math.sin(b));
  const end=1.88-.96*front**1.2+.24*back+.12*Math.sin(5*b+.2);
  const a=u*end;
  const p=beethovenHead(Math.sin(a)*Math.cos(b),-Math.cos(a),Math.sin(a)*Math.sin(b));
  const wave=.075*Math.sin(9*b+7*a)+.035*Math.sin(17*b-3*a);
  return scale(p,1.23+wave+.045*Math.cos(a*1.6));
}
// Prebuilt tapered 3D forelocks, with changing width and curled ends.
// Their points live in head space; no hair physics or new meshes per frame.
function lockMesh(points,radii,rows=24,cols=12){
  const ps=[],ns=[],is=[],count=points.length;
  const sample=t=>{
    const k=clamp(t*(count-1),0,count-1),i=Math.min(count-2,Math.floor(k)),u=k-i;
    const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(count-1,i+2)];
    return {p:b.map((x,j)=>.5*(2*x+(-a[j]+c[j])*u+(2*a[j]-5*x+4*c[j]-d[j])*u*u+(-a[j]+3*x-3*c[j]+d[j])*u*u*u)),r:radii[i]*(1-u)+radii[i+1]*u};
  };
  for(let j=0;j<=rows;j++){
    const t=j/rows,{p,r}=sample(t),tangent=norm(sub(sample(Math.min(1,t+.001)).p,sample(Math.max(0,t-.001)).p));
    const x=norm(cross(tangent,Math.abs(tangent[2])>.94?[0,1,0]:[0,0,1])),z=norm(cross(x,tangent));
    for(let i=0;i<=cols;i++){
      const a=i/cols*2*Math.PI,n=norm(add(scale(x,Math.cos(a)),scale(z,Math.sin(a))));
      ps.push(...add(p,scale(n,r)));ns.push(...n);
      if(j<rows&&i<cols){const k=j*(cols+1)+i,l=k+cols+1;is.push(k,l,k+1,k+1,l,l+1);}
    }
  }
  return {positions:new Float32Array(ps),normals:new Float32Array(ns),indices:new Uint16Array(is)};
}
const wildLocks=[
  // Swept silver waves across the crown with individually tapered tips.
  {p:[[-21,-13,5],[-25,-24,7],[-18,-29,13],[-9,-26,15],[-13,-20,18]],r:[5.0,5.5,4.9,3.7,.3],m:"silver"},
  {p:[[-14,-19,-2],[-20,-31,2],[-9,-34,8],[-3,-28,14],[-8,-23,18]],r:[5.1,4.9,4.3,3.6,.25],m:"whiteHair"},
  {p:[[-4,-22,-7],[-4,-34,-3],[5,-35,4],[10,-29,12],[5,-23,17]],r:[5.5,4.8,4.5,3.4,.23],m:"silver"},
  {p:[[7,-21,-6],[15,-31,-3],[25,-27,4],[23,-20,12],[14,-19,17]],r:[5.3,5.1,4.5,3.1,.25],m:"hair"},
  {p:[[17,-14,-2],[25,-24,0],[30,-18,8],[25,-13,14],[19,-17,17]],r:[5,4.8,4.25,3.0,.25],m:"whiteHair"},
  // Both temples flare outward, then curl back into the face like the image.
  {p:[[-20,-14,6],[-30,-17,5],[-33,-7,4],[-29,-1,9],[-24,-6,13]],r:[4.9,4.4,3.8,2.8,.2],m:"hair"},
  {p:[[-23,-5,-3],[-32,-4,-3],[-34,4,0],[-27,9,7],[-25,4,11]],r:[5.2,4.5,3.7,2.7,.3],m:"silver"},
  {p:[[-22,3,-8],[-28,7,-6],[-28,16,1],[-22,15,7],[-21,10,11]],r:[5.4,4.6,3.7,2.6,.2],m:"hairDark"},
  {p:[[20,-11,4],[29,-16,3],[34,-9,4],[30,-1,9],[26,-5,13]],r:[5.1,4.5,3.7,2.9,.26],m:"silver"},
  {p:[[23,-2,-3],[31,0,-4],[34,7,0],[28,11,7],[24,6,13]],r:[5.2,4.3,3.7,2.9,.23],m:"hair"},
  {p:[[22,5,-8],[28,11,-6],[26,19,0],[21,17,7],[20,12,11]],r:[5.0,4.6,3.8,2.7,.22],m:"silver"},
  // Short wisps and flyaways brighten the outer silhouette.
  {p:[[-21,-21,-5],[-29,-27,0],[-31,-20,4],[-27,-21,7]],r:[2.7,2.5,1.6,.12],m:"whiteHair"},
  {p:[[12,-26,-5],[22,-34,0],[29,-28,3],[26,-24,7]],r:[2.8,2.4,1.6,.12],m:"silver"},
  {p:[[21,-8,-8],[32,-11,-5],[37,-5,1],[32,-5,6]],r:[2.8,2.4,1.6,.12],m:"whiteHair"},
  {p:[[-25,1,-8],[-35,0,-5],[-38,6,0],[-33,6,5]],r:[2.6,2.3,1.3,.12],m:"silver"}
];
export class BeethovenScene extends MustachedMaestroScene{
  constructor(canvas,onLost){
    super(canvas,onLost);const gl=this.gl;
    this.beetHead=upload(gl,surfaceMesh(beethovenHead,36,56));
    this.beetHair=upload(gl,sampledMesh(beethovenHairPoint,48,78));
    this.locks=wildLocks.flatMap((l,i)=>{
      const broad={mesh:upload(gl,lockMesh(l.p,l.r.map(r=>r*.88))),material:beethovenMaterials[l.m]};
      // Thin asymmetrical silver strands ride the broader locks, breaking
      // up the smooth wig-like surface and giving the silhouette a wild nap.
      const small=l.p.map((q,j)=>[q[0]+.65*Math.sin(j+i),q[1]-.60-.35*Math.cos(j+i),q[2]+l.r[j]*.69]);
      const fine={mesh:upload(gl,lockMesh(small,l.r.map((r,j)=>Math.max(.05,r*.17)))),material:beethovenMaterials[i%2?"silver":"whiteHair"]};
      return [broad,fine];
    });
    this.meshes.push(this.beetHead,this.beetHair,...this.locks.map(l=>l.mesh));
  }
  draw(p){
    const gl=this.gl;if(!gl||gl.isContextLost())return false;
    const rect=this.canvas.getBoundingClientRect(),dpr=clamp(devicePixelRatio||1,1,3);
    const w=clamp(Math.round(rect.width*dpr*1.4),64,1024),h=clamp(Math.round(rect.height*dpr*1.4),64,1024);
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
    this.detail=clamp((rect.width-120)/190,0,1);
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);this.bound=null;
    const m=beethovenMaterials,{angle,torsoScale,soft,loud,yaw,upLook,accent,breath,fold,aperture,opening,smile,nod,entryNod,tip}=p;
    // A more compact, weighty stance with a characteristic forward lean,
    // still following exactly the same score-aligned gestures and dynamics.
    const bodyRot=mm(rz(rad(angle*.88)),mm(rx(.12+.2*soft-.05*loud),ry(.23*yaw)));
    const torso=v3([p.torso[0],p.torso[1]-6.5],0),body=q=>add(torso,mv(bodyRot,q));
    const be=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(body(q),size,mat,mm(bodyRot,basis),mesh);
    for(const sign of [-1,1]){
      const foot=[103+sign*15.2,165,4],hip=body([sign*10,21*torsoScale,-.5]);
      const knee=[(hip[0]+foot[0])*.5+sign*(2+4*soft),150+1.5*soft,4+5*soft];
      this.tube(hip,knee,[foot[0],164.5,6],[5.6,4.0],m.breeches);
      this.ell([foot[0]+sign*.7,166.5,8],[7.0,4.1,10.2],m.shoes,ry(sign*.25));
    }
    const fit=[23,27*torsoScale,14.3];
    this.ell(torso,fit,m.coat,bodyRot,this.coat);
    this.ell(torso,fit,m.vest,bodyRot,this.shirtPanel);
    this.ell(torso,fit,m.lapel,bodyRot,this.lapelL);
    this.ell(torso,fit,m.lapel,bodyRot,this.lapelR);
    // Wide period collar, folded linen cravat, waistcoat brass buttons.
    be([0,-25.5*torsoScale,2],[8.9,7.5,8.7],m.shirt);
    be([0,-27.7*torsoScale,1],[6.8,7.8,6.5],m.skin);
    be([-5.2,-22.0*torsoScale,11.7],[5.7,3.1,2.7],m.shirt,rz(-.40),this.bow);
    be([5.3,-22.0*torsoScale,11.7],[5.7,3.1,2.7],m.shirt,rz(.4),this.bow);
    be([1.0,-17.5*torsoScale,13],[3.0,6.8,2.6],m.shirt,rz(-.2));
    for(const y of [-5,2,9,15])be([0,y*torsoScale,14.7],[1.2,1.2,.7],m.button);
    // Trim coat sleeves with a firm baton grip. The free hand opens as the
    // sound swells and gathers into a restrained cutoff, like the others.
    const arm=(elbow,wrist,z,free)=>{
      const sign=free?1:-1,a=body([sign*13.8,-15,0]),b=v3(elbow,z*.57),c=v3(wrist,z);
      const dir=norm(sub(c,b)),side=norm(cross(dir,[0,0,1])),rot=boneBasis(b,c);
      const cuff=add(c,scale(dir,-3.4));
      this.tube(a,b,cuff,[5.7,3.8],m.coat);
      this.ell(cuff,[3.8,2.3,3.7],m.shirt,rot);
      this.ell(c,[4.2,4.45,3.45],m.skin,rot);
      for(let i=0;i<4;i++){
        const f=i-1.5,offset=free?4.2-1.65*fold:2.65;
        const pos=add(add(c,scale(side,f*(free?1.8:1.45))),scale(dir,offset));
        this.ell(pos,[1.0,free?3.0-.9*fold:1.8,1.18],m.skin,mm(rot,rz(f*.11*(1-fold))));
      }
      this.ell(add(c,scale(side,3.8)),[1.5,2.7,1.3],m.skin,mm(rot,rz(-.38)));
      return c;
    };
    const hand=arm(p.elbow,p.hand,8+4*breath+2*loud,false);arm(p.freeElbow,p.freeHand,10+5*breath+4*upLook,true);
    const batonTip=v3(tip,hand[2]+2),base=add(hand,scale(norm(sub(batonTip,hand)),-3.2));
    this.bone(base,hand,1.3,materials.handle,1.3);this.bone(hand,batonTip,.93,materials.baton,.93);
    // Short neck, oversized expressive head, actual perspective head turns.
    const center=v3([p.head[0],p.head[1]+6.1],6);
    const theta=-.14*(1-Math.abs(yaw))+.86*yaw;
    const headRot=mm(rz(rad(angle*.56+nod*.62)),mm(rx(.16+.13*soft+.10*entryNod-.22*upLook),ry(theta)));
    const hp=q=>add(center,mv(headRot,scale(q,1.055)));
    const he=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(hp(q),scale(size,1.055),mat,mm(headRot,basis),mesh);
    this.bone(hp([0,19,0]),body([0,-25,0]),6.2,m.skin,5.8);
    // Rear and side volumes below the individually sculpted locks.
    he([-19,-4,-4],[10,18,13],m.hairDark,rz(-.18));
    he([19,-4,-4],[10,18,13],m.hairDark,rz(.18));
    he([0,0,0],beetSize,m.skin,I,this.beetHead);
    he([0,0,0],beetSize,m.hair,I,this.beetHair);
    for(const l of this.locks)he([0,0,0],[1,1,1],l.material,I,l.mesh);
    for(const sign of [-1,1]){
      he([sign*20,3,-1.5],[4.3,6.5,3.7],m.skin,rz(sign*.13));
      he([sign*20.4,3.5,1.8],[2.5,4.3,1.2],m.innerEar,rz(sign*.10));
    }
    // Frowning, heavy brows, deep-set squint, strong nose and stern lips.
    const eyeOpen=clamp((aperture||2.4)/3.9,.07,.73);
    for(const sign of [-1,1]){
      const q=beetFace(sign*.43,-.13);q[2]+=.40;
      const eyeRot=mm(ry(sign*.12),rz(-sign*.14));
      he([q[0],q[1],q[2]-.65],[5.55,4.6,2.65],m.eyelid,eyeRot);
      he([q[0],q[1]+.2,q[2]+.6],[4.5,3.9*eyeOpen,2.1],m.sclera,eyeRot);
      const iris=[q[0]+.7*yaw,q[1]-.75*upLook+.22,q[2]+2.6];
      he(iris,[2.2,Math.min(2.4,2.5*eyeOpen),.93],m.iris,eyeRot);
      he([iris[0],iris[1],iris[2]+.75],[1.18,Math.min(1.35,1.4*eyeOpen),.53],m.pupil,eyeRot);
      const lift=(p.browLift||0)*.22,knit=(p.knit||1)*.25;
      const outer=[sign*15.3,-9.0-lift,14.4],mid=[sign*10.2,-10.7-lift,17.8],inner=[sign*3.4,-5.9-lift+knit,19.2];
      this.swept([outer,mid,inner].map(hp),[.55,2.2,1.4],m.brow);
      // Sculpted brow-to-nose crease, and weary under-eye crease.
      const wrinkle=[beetFace(sign*.49,.025),beetFace(sign*.43,.08),beetFace(sign*.29,.06)];
      wrinkle.forEach(q=>q[2]+=.45);this.swept(wrinkle.map(hp),[.07,.42,.08],m.crease);
    }
    // Short forehead furrows and vertical glabellar lines, softened by wool-like skin.
    for(const y of [-.52,-.39]){
      const points=[-.30,-.10,.10,.30].map((x,i)=>{const q=beetFace(x,y+.025*Math.sin(i));q[2]+=.34;return hp(q)});
      this.swept(points,[.07,.32,.32,.07],m.crease);
    }
    for(const sign of [-1,1]){
      const q=beetFace(sign*.095,-.36),r=beetFace(sign*.10,-.19);q[2]+=.38;r[2]+=.45;this.swept([q,r].map(hp),[.18,.38],m.crease);
    }
    he([0,1,19.0],[4.3,8.1,5.15],m.skin,rx(-.13),this.humanNose);
    he([0,6.5,23.1],[4.7,3.4,3.8],m.skin);
    he([-3.2,7.5,20.9],[2.3,1.7,1.7],m.skin);
    he([3.2,7.5,20.9],[2.3,1.7,1.7],m.skin);
    // Mouth stays stern at rest: corners sit below the center. Musical
    // relaxation softens it, while strong beats deepen the expressive frown.
    const mouthPts=[];
    for(let i=0;i<=6;i++){
      const u=i/6,x=-.32+.64*u,y=.57-.072*Math.sin(Math.PI*u)+.012*opening-.018*smile;
      const q=beetFace(x,y);q[2]+=.95;mouthPts.push(hp(q));
    }
    this.swept(mouthPts,[.18,.57,.77,.77,.70,.52,.18],m.lips);
    return true;
  }
}

// Mozart: youthful rounded face, powdered rolled curls, burgundy velvet
// frock coat, embroidered gold waistcoat and linen cuffs. Procedural geometry
// is original; all gestures share the recording-aligned conductor rig.
export const mozartMaterials=Object.freeze({
  ...beethovenMaterials,
  skin:{color:[.97,.747,.57],rough:1,fabric:1,ao:.06},
  eyelid:{color:[.83,.52,.35],rough:1,fabric:1,ao:.10},
  blush:{color:[.92,.46,.33],rough:1,fabric:1,ao:.06},
  brow:{color:[.30,.16,.075],rough:1,fabric:2,ao:.08},
  hair:{color:[.88,.875,.855],rough:1,fabric:2,ao:.08},
  creamHair:{color:[.98,.975,.955],rough:1,fabric:2,ao:.06},
  darkHair:{color:[.73,.725,.70],rough:1,fabric:2,ao:.10},
  coat:{color:[.43,.035,.075],rough:1,fabric:1,ao:.12},
  lapel:{color:[.27,.025,.042],rough:1,fabric:3,ao:.11},
  vest:{color:[.76,.53,.23],rough:1,fabric:3,ao:.10},
  gold:{color:[.91,.70,.32],rough:1,fabric:4,ao:.05},
  stocking:{color:[.92,.86,.72],rough:1,fabric:3,ao:.06},
  ribbon:{color:[.055,.047,.054],rough:1,fabric:3,ao:.12},
  lips:{color:[.52,.24,.18],rough:1,fabric:1,ao:.07},
  iris:{color:[.31,.15,.065],rough:.7,fabric:0,ao:.05}
});
export function mozartHead(x,y,z){
  return [x*(1+.10*Math.exp(-(((y-.06)/.42)**2))-.14*Math.max(0,y)),
    y,z*(1+.035*Math.exp(-(((y-.12)/.36)**2)))];
}
const mozSize=[20.5,23.5,18.9];
function mozFace(x,y){return mozartHead(x,y,Math.sqrt(Math.max(.003,1-x*x-y*y))).map((v,i)=>v*mozSize[i])}
export function mozartHairPoint(u,v){
  const b=v*2*Math.PI,front=Math.max(0,Math.sin(b)),back=Math.max(0,-Math.sin(b));
  const a=u*(1.76-.86*front**1.5+.30*back+.10*Math.cos(3*b));
  return scale(mozartHead(Math.sin(a)*Math.cos(b),-Math.cos(a),Math.sin(a)*Math.sin(b)),1.10+.009*Math.sin(32*b+8*a));
}
export function mozartRoll(sign,y,index){
  const points=[],radii=[];
  for(let i=0;i<=28;i++){
    const t=i/28,theta=sign*(t*Math.PI*3.1+index*.3),r=5.0*(1-.73*t);
    points.push([sign*(20.0+r*Math.cos(theta)),y+r*Math.sin(theta),1.2+12*t]);
    radii.push(3.0*(1-.78*t));
  }
  return lockMesh(points,radii,48,12);
}
// A single closed, circular coat skirt with a gently flared hem.
export function mozartCoatPoint(u,v){
  const a=v*2*Math.PI,front=Math.cos(a),width=15.1+7.4*u,depth=10.3+3.1*u;
  return [Math.sin(a)*width,13+35*u+.9*u*Math.cos(2*a),front*depth-1.0*u];
}
function frockSkirt(){return sampledMesh(mozartCoatPoint,30,64);}
export class MozartScene extends MustachedMaestroScene{
  constructor(canvas,onLost){
    super(canvas,onLost);const gl=this.gl;
    this.mozHead=upload(gl,surfaceMesh(mozartHead,36,56));
    this.mozHair=upload(gl,sampledMesh(mozartHairPoint,44,68));
    this.skirt=upload(gl,frockSkirt());
    this.curls=[];
    for(const s of [-1,1])for(let i=0;i<3;i++){
      this.curls.push({mesh:upload(gl,mozartRoll(s,-5+i*9,i)),material:mozartMaterials.creamHair});
    }
    this.meshes.push(this.mozHead,this.mozHair,this.skirt,...this.curls.map(c=>c.mesh));
  }
  draw(p){
    const gl=this.gl;if(!gl||gl.isContextLost())return false;
    const rect=this.canvas.getBoundingClientRect(),dpr=clamp(devicePixelRatio||1,1,3);
    const w=clamp(Math.round(rect.width*dpr*1.4),64,1024),h=clamp(Math.round(rect.height*dpr*1.4),64,1024);
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
    this.detail=clamp((rect.width-120)/190,0,1);
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);this.bound=null;
    const m=mozartMaterials,{angle,torsoScale,soft,loud,yaw,upLook,accent,breath,fold,aperture,opening,smile,nod,entryNod,tip}=p;
    const bodyRot=mm(rz(rad(angle*.92)),mm(rx(.04+.16*soft-.06*loud),ry(.20*yaw)));
    const torso=v3([p.torso[0],p.torso[1]-12],0),body=q=>add(torso,mv(bodyRot,q));
    const be=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(body(q),size,mat,mm(bodyRot,basis),mesh);
    for(const sign of [-1,1]){
      const foot=[103+sign*11.5,165,4],hip=body([sign*8,19*torsoScale,-1]);
      const knee=[(hip[0]+foot[0])*.5+sign*(1+3*soft),145+2*soft,3+4*soft];
      this.bone(hip,knee,5.4,m.breeches,5.1);
      this.bone(knee,[foot[0],163.5,5],3.4,m.stocking,3.35);
      this.ell([foot[0]+sign*.65,166.7,8],[5.5,3.6,9.5],m.shoes,ry(sign*.23));
      this.ell([foot[0]+sign*.65,163.7,10],[2.6,.9,2.25],m.gold,ry(sign*.23));
    }
    be([0,0,0],[1,torsoScale,1],m.coat,I,this.skirt);
    const fit=[20.5,25*torsoScale,12.7];
    this.ell(torso,fit,m.coat,bodyRot,this.coat);
    this.ell(torso,fit,m.vest,bodyRot,this.shirtPanel);
    this.ell(torso,fit,m.lapel,bodyRot,this.lapelL);
    be([0,-24*torsoScale,1],[7.9,6.6,7.5],m.shirt);
    be([0,-26.4*torsoScale,1],[5.9,6.5,5.6],m.skin);
    // Embroidered sweeping trim, tiny flowers, and waistcoat buttons.
    for(const s of [-1,1]){
      for(let i=0;i<5;i++){
        let y=(-16+i*7)*torsoScale,x=s*(10.7-.66*i),z=11.8+.38*i;
        be([x,y,z],[1.0,2.6,.75],m.gold,rz(s*.49));
        be([x+s*1.45,y+1.2,z-.3],[.7,1.7,.6],m.gold,rz(-s*.82));
      }
      for(let i=0;i<4;i++){
        const y=(21+i*6)*torsoScale,x=s*(12.2+i*1.15),z=11.3+i*.3;
        be([x,y,z],[1.0,2.8,.7],m.gold,rz(-s*.4));
        be([x+s*1.8,y+1.3,z-.6],[.75,1.7,.6],m.gold,rz(s*.9));
      }
      be([s*6,-21*torsoScale,10.7],[6,3.0,2.6],m.shirt,rz(s*.38),this.bow);
    }
    for(let i=0;i<4;i++)be([.7,-16*torsoScale+i*2.5,13.2+i*.35],[3.4-i*.32,2.3,2.0],m.shirt,rz((i%2?-.2:.2)));
    for(const y of [-4,3,10,16])be([0,y*torsoScale,13.4],[1.15,1.15,.8],m.gold);
    // Closed front, decorated with a narrow stitched seam, not two open tails.
    for(let i=0;i<4;i++){
      const u=.28+i*.20,q=mozartCoatPoint(u,0);q[1]*=torsoScale;q[2]+=.3;
      be(q,[.42,3.3,.45],m.lapel);
    }
    for(const u of [.23,.43,.63]){
      const q=mozartCoatPoint(u,0);q[1]*=torsoScale;q[2]+=.8;
      be(q,[.95,.95,.65],m.gold);
    }
    const arm=(elbow,wrist,z,free)=>{
      const s=free?1:-1,a=body([s*13.6,-15,0]),b=v3(elbow,z*.57),c=v3(wrist,z);
      const dir=norm(sub(c,b)),side=norm(cross(dir,[0,0,1])),rot=boneBasis(b,c),cuff=add(c,scale(dir,-4.2));
      this.tube(a,b,cuff,[5.6,4.3],m.coat);
      this.ell(add(cuff,scale(dir,-1.3)),[4.35,2.2,4.4],m.gold,rot);
      this.ell(cuff,[4.0,2.8,4.1],m.shirt,rot);
      for(let i=0;i<5;i++){const t=i*2*Math.PI/5;this.ell(add(add(cuff,scale(side,3*Math.cos(t))),[0,0,2.4*Math.sin(t)]),[1.65,2.05,1.7],m.shirt,rot)}
      this.ell(c,[3.9,4.2,3.2],m.skin,rot);
      for(let i=0;i<4;i++){
        const f=i-1.5,pos=add(add(c,scale(side,f*(free?1.65:1.35))),scale(dir,free?4.2-1.5*fold:2.5));
        this.ell(pos,[.93,free?2.85-.8*fold:1.65,1.08],m.skin,mm(rot,rz(f*.12*(1-fold))));
      }
      this.ell(add(c,scale(side,3.5)),[1.4,2.55,1.2],m.skin,mm(rot,rz(-.38)));
      return c;
    };
    const hand=arm(p.elbow,p.hand,8+4*breath+2*loud,false);arm(p.freeElbow,p.freeHand,10+5*breath+4*upLook,true);
    const batonTip=v3(tip,hand[2]+2),base=add(hand,scale(norm(sub(batonTip,hand)),-3.2));
    this.bone(base,hand,1.3,materials.handle,1.3);this.bone(hand,batonTip,.93,materials.baton,.93);
    const center=v3([p.head[0],p.head[1]+4.2],6);
    const headRot=mm(rz(rad(angle*.63+nod*.74)),mm(rx(.04+.11*soft+.10*entryNod-.18*upLook),ry(-.19*(1-Math.abs(yaw))+.88*yaw)));
    const hp=q=>add(center,mv(headRot,q));
    const he=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(hp(q),size,mat,mm(headRot,basis),mesh);
    this.bone(hp([0,20,0]),body([0,-25,0]),5.8,m.skin,5.3);
    // Tied queue with a black ribbon below the back of the wig.
    he([0,15,-15],[8,11,7],m.darkHair,rz(.12));
    he([-6,20,-16],[6,3.0,2.7],m.ribbon,rz(-.4),this.bow);
    he([6,20,-16],[6,3.0,2.7],m.ribbon,rz(.4),this.bow);
    he([0,20,-17],[2.7,2.5,2.5],m.ribbon);
    he([0,0,0],mozSize,m.skin,I,this.mozHead);
    he([0,0,0],mozSize,m.hair,I,this.mozHair);
    for(const c of this.curls)he([0,0,0],[1,1,1],c.material,I,c.mesh);
    const eyeOpen=clamp((aperture||2.7)/2.6,.08,1.15);
    for(const s of [-1,1]){
      const q=mozFace(s*.43,-.14);q[2]+=.8;
      const rot=mm(ry(s*.1),rz(-s*.04));
      he([q[0],q[1],q[2]-.45],[5.7,5.9,2.55],m.eyelid,rot);
      he(q,[4.9,4.75*eyeOpen,2.5],m.sclera,rot);
      const iris=[q[0]+.8*yaw,q[1]-.6*upLook,q[2]+2.2];
      he(iris,[2.65,Math.min(3,3*eyeOpen),.98],m.iris,rot);
      he([iris[0],iris[1],iris[2]+.68],[1.3,Math.min(1.5,1.5*eyeOpen),.55],m.pupil,rot);
      if(eyeOpen>.3)he([iris[0]-.55,iris[1]-.64,iris[2]+1.07],[.49,.49,.22],maestroMaterials.glint);
      const lift=(p.browLift||0)*.42,knit=(p.knit||1)*.18;
      this.swept([[s*15,-8.9-lift,13.8],[s*9.5,-12-lift,16.3],[s*3.6,-9.8-lift+knit,18.5]].map(hp),[.24,1.8,.73],m.brow);
      const cheek=mozFace(s*.57,.25);cheek[2]+=.22;
      he(cheek,[3.3,1.6,.7],m.blush,ry(s*.3));
    }
    he([0,3.4,19.5],[3.0,5.6,3.6],m.skin,rx(-.13),this.humanNose);
    he([0,6.8,22.0],[3.3,2.8,2.65],m.skin);
    const mouth=[];
    for(let i=0;i<=6;i++){
      const u=i/6,x=-.30+.60*u,y=.53+.065*Math.sin(Math.PI*u)-.014*smile*(1-Math.sin(Math.PI*u))+.008*opening;
      const q=mozFace(x,y);q[2]+=.55;mouth.push(hp(q));
    }
    this.swept(mouth,[.10,.40,.60,.65,.58,.36,.10],m.lips);
    return true;
  }
}

// Fanny: a nineteenth-century pianist and composer, portrayed as a little
// expressive 3D conductor. Centre-parted dark hair, glossy-free fabric
// ringlets, dark dress with folded lace collar and a velvet neck ribbon.
export const fannyMaterials=Object.freeze({
  ...beethovenMaterials,
  skin:{color:[.92,.73,.58],rough:1,fabric:1,ao:.06},
  eyelid:{color:[.75,.50,.36],rough:1,fabric:1,ao:.10},
  blush:{color:[.85,.55,.45],rough:1,fabric:1,ao:.08},
  hair:{color:[.125,.090,.075],rough:1,fabric:2,ao:.10},
  hairLight:{color:[.22,.145,.107],rough:1,fabric:2,ao:.07},
  hairShadow:{color:[.075,.053,.044],rough:1,fabric:2,ao:.13},
  brow:{color:[.215,.127,.083],rough:1,fabric:2,ao:.09},
  iris:{color:[.20,.115,.062],rough:.76,fabric:0,ao:.05},
  sclera:{color:[.96,.925,.873],rough:.8,fabric:0,ao:.09},
  lips:{color:[.61,.295,.245],rough:1,fabric:1,ao:.07},
  gown:{color:[.114,.116,.126],rough:1,fabric:3,ao:.12},
  seam:{color:[.074,.075,.083],rough:1,fabric:3,ao:.13},
  lace:{color:[.56,.57,.54],rough:1,fabric:3,ao:.09},
  laceLight:{color:[.76,.74,.66],rough:1,fabric:4,ao:.07},
  ribbon:{color:[.045,.036,.032],rough:1,fabric:2,ao:.10},
  gold:{color:[.67,.47,.23],rough:.8,fabric:0,ao:.05}
});
export function fannyHead(x,y,z){
  const cheek=.065*Math.exp(-(((y-.05)/.42)**2));
  return [x*(1+cheek-.22*Math.max(0,y)),y,z*(1-.065*Math.max(0,y))+.028*Math.max(0,z)*Math.exp(-(((y-.25)/.45)**2))];
}
const fannySize=[19.0,23.5,18.3];
function fannyFace(x,y){
  return fannyHead(x,y,Math.sqrt(Math.max(.003,1-x*x-y*y))).map((v,i)=>v*fannySize[i]);
}
export function fannyHairPoint(u,v){
  const b=v*2*Math.PI,front=Math.max(0,Math.sin(b)),back=Math.max(0,-Math.sin(b));
  const end=1.97-1.10*front**2.5+.17*back;
  const a=u*end,p=fannyHead(Math.sin(a)*Math.cos(b),-Math.cos(a),Math.sin(a)*Math.sin(b));
  return scale(p,1.085+.008*Math.sin(42*b+7*a));
}
// Paired ringlets: helices lie beside the cheeks all the way to the shoulder.
export function fannyRinglet(sign,index){
  const points=[],radii=[];
  for(let i=0;i<=52;i++){
    const u=i/52,theta=sign*(u*2*Math.PI*(4.1+.35*index)+index*1.8);
    const center=sign*(18.5+2.1*index), rad=2.9-.55*u;
    points.push([center+rad*Math.cos(theta),-7+index*2.4+u*(32-index*3.1),4.5+index*3.4+rad*Math.sin(theta)]);
    radii.push(2.15*(1-.60*u)*(i===52?.20:1));
  }
  return lockMesh(points,radii,72,12);
}
export function fannySkirtPoint(u,v){
  const a=2*Math.PI*v,fold=.45+1.2*u;
  const spread=12.0+15.5*u**.82+fold*Math.cos(9*a);
  return [spread*Math.sin(a),9+58*u+1.1*u*Math.cos(2*a),(.65*spread)*Math.cos(a)-2*u];
}
export class FannyScene extends MustachedMaestroScene{
  constructor(canvas,onLost){
    super(canvas,onLost);const gl=this.gl;
    this.fannyHead=upload(gl,surfaceMesh(fannyHead,36,56));
    this.fannyHair=upload(gl,sampledMesh(fannyHairPoint,46,70));
    this.fannySkirt=upload(gl,sampledMesh(fannySkirtPoint,34,72));
    this.ringlets=[];
    for(const sign of [-1,1])for(let i=0;i<3;i++)this.ringlets.push({mesh:upload(gl,fannyRinglet(sign,i)),material:i===1?fannyMaterials.hairLight:fannyMaterials.hair});
    this.meshes.push(this.fannyHead,this.fannyHair,this.fannySkirt,...this.ringlets.map(l=>l.mesh));
  }
  draw(p){
    const gl=this.gl;if(!gl||gl.isContextLost())return false;
    const rect=this.canvas.getBoundingClientRect(),dpr=clamp(devicePixelRatio||1,1,3);
    const w=clamp(Math.round(rect.width*dpr*1.4),64,1024),h=clamp(Math.round(rect.height*dpr*1.4),64,1024);
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
    this.detail=clamp((rect.width-120)/190,0,1);
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);this.bound=null;
    const m=fannyMaterials,{angle,torsoScale,soft,loud,yaw,upLook,accent,breath,fold,aperture,opening,smile,nod,entryNod,tip}=p;
    const bodyRot=mm(rz(rad(angle*.88)),mm(rx(.045+.13*soft-.05*loud),ry(.20*yaw)));
    const torso=v3([p.torso[0],p.torso[1]-13],0),body=q=>add(torso,mv(bodyRot,q));
    const be=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(body(q),size,mat,mm(bodyRot,basis),mesh);
    // Grounded feet and the folds of a full-length, fitted period gown.
    for(const sign of [-1,1]){
      const foot=[103+sign*9.4,165.5,6];
      this.ell(foot,[4.9,3.0,8.0],m.shoes,ry(sign*.2));
    }
    be([0,0,0],[1,torsoScale,1],m.gown,I,this.fannySkirt);
    const fit=[19,24.0*torsoScale,12.3];
    this.ell(torso,fit,m.gown,bodyRot,this.coat);
    be([0,7.9*torsoScale,0],[13.0,2.0,10.5],m.seam);
    // Portrait's folded, scalloped gray lace V collar.
    be([0,-25*torsoScale,2.6],[7.25,7.1,6.2],m.skin);
    be([0,-20*torsoScale,9.6],[8.6,5.0,3.0],m.skin);
    for(const sign of [-1,1]){
      const path=[[sign*13.7,-20,7.1],[sign*10.9,-14.4,11.6],[sign*7.4,-8.3,13.3],[sign*3.1,-2.2,13.6],[0,1.0,13.8]].map(q=>[q[0],q[1]*torsoScale,q[2]]);
      this.swept(path.map(body),[2.4,2.4,2.2,1.6,.40],m.lace);
      for(let i=0;i<4;i++){
        const q=path[i];
        be([q[0]+sign*1.0,q[1]-.4,q[2]+1.0],[1.45,1.4,.76],m.laceLight,rz(sign*.4));
        be([q[0]-sign*.3,q[1]+1.0,q[2]+1.1],[.72,.72,.55],m.laceLight);
      }
    }
    // Black velvet choker and small golden brooch.
    be([0,-26.0*torsoScale,2.7],[7.0,1.6,6.14],m.ribbon,rx(-.08));
    be([0,-25.9*torsoScale,8.8],[1.35,1.30,.68],m.gold);
    be([0,1.5*torsoScale,14.1],[1.0,1.45,.61],m.gold);
    const arm=(elbow,wrist,z,free)=>{
      const s=free?1:-1,a=body([s*13.5,-16,0]),b=v3(elbow,z*.57),c=v3(wrist,z);
      const dir=norm(sub(c,b)),side=norm(cross(dir,[0,0,1])),rot=boneBasis(b,c),cuff=add(c,scale(dir,-3.8));
      this.tube(a,b,cuff,[7.0,3.6],m.gown);
      this.ell(add(a,scale(norm(sub(b,a)),4.0)),[6.2,7.4,5.6],m.gown,boneBasis(a,b));
      this.ell(cuff,[3.55,1.65,3.45],m.lace,rot);
      this.ell(c,[3.6,4.0,3.05],m.skin,rot);
      for(let i=0;i<4;i++){
        const f=i-1.5,pos=add(add(c,scale(side,f*(free?1.52:1.29))),scale(dir,free?3.9-1.4*fold:2.4));
        this.ell(pos,[.89,free?2.75-.8*fold:1.65,1.02],m.skin,mm(rot,rz(f*.11*(1-fold))));
      }
      this.ell(add(c,scale(side,3.2)),[1.36,2.4,1.16],m.skin,mm(rot,rz(-.38)));
      return c;
    };
    const hand=arm(p.elbow,p.hand,8+4*breath+2*loud,false);arm(p.freeElbow,p.freeHand,10+5*breath+4*upLook,true);
    const batonTip=v3(tip,hand[2]+2),base=add(hand,scale(norm(sub(batonTip,hand)),-3.2));
    this.bone(base,hand,1.25,materials.handle,1.25);this.bone(hand,batonTip,.89,materials.baton,.89);
    const center=v3([p.head[0],p.head[1]+3.0],5.5);
    const hrot=mm(rz(rad(angle*.58+nod*.60)),mm(rx(.055+.105*soft+.085*entryNod-.16*upLook),ry(-.20*(1-Math.abs(yaw))+.86*yaw)));
    const hp=q=>add(center,mv(hrot,q));
    const he=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(hp(q),size,mat,mm(hrot,basis),mesh);
    this.bone(hp([0,19.5,0]),body([0,-27,0]),5.45,m.skin,5.0);
    he([0,4,-10],[16.4,21.0,11.9],m.hairShadow);
    he([0,0,0],fannySize,m.skin,I,this.fannyHead);
    he([0,0,0],fannySize,m.hair,I,this.fannyHair);
    // Delicate central part and smooth swept hair over each temple.
    this.swept([[0,-25.3,-1],[0,-25.7,3.8],[0,-23.9,9.5],[0,-19.7,13.5]].map(hp),[.11,.28,.33,.08],m.skin);
    for(const s of [-1,1]){
      let pts=[[s*1.2,-23,10],[s*9.2,-21,12],[s*16,-15,10],[s*19,-8,4]].map(hp);
      this.swept(pts,[.07,.42,.38,.06],m.hairLight);
    }
    for(const l of this.ringlets)he([0,0,0],[1,1,1],l.material,I,l.mesh);
    const eyeOpen=clamp((aperture||2.6)/2.75,.09,1.18);
    for(const s of [-1,1]){
      const q=fannyFace(s*.405,-.13);q[2]+=.45;
      const rot=mm(ry(s*.12),rz(-s*.075));
      he([q[0],q[1],q[2]-.6],[5.15,3.85,2.2],m.eyelid,rot);
      he(q,[4.45,3.02*eyeOpen,2.0],m.sclera,rot);
      const iris=[q[0]+.72*yaw,q[1]-.56*upLook,q[2]+1.72];
      he(iris,[2.10,Math.min(2.45,2.40*eyeOpen),.76],m.iris,rot);
      he([iris[0],iris[1],iris[2]+.46],[1.08,Math.min(1.24,1.26*eyeOpen),.49],m.pupil,rot);
      if(eyeOpen>.35)he([iris[0]-.49,iris[1]-.42,iris[2]+.88],[.32,.33,.18],maestroMaterials.glint);
      const lift=(p.browLift||0)*.35,knit=(p.knit||1)*.12;
      this.swept([[s*13.4,-7.9-lift,13.5],[s*9,-10.8-lift,16.4],[s*3.55,-9.8-lift+knit,18]].map(hp),[.14,1.23,.52],m.brow);
    }
    he([0,2.1,18.8],[2.8,6.5,3.4],m.skin,rx(-.10),this.humanNose);
    he([0,6.4,21.2],[2.8,2.25,2.5],m.skin);
    const mouth=[];
    for(let i=0;i<=6;i++){const u=i/6,x=-.28+.56*u,y=.52+.030*Math.sin(Math.PI*u)-.013*smile*(1-Math.sin(Math.PI*u))+.006*opening,q=fannyFace(x,y);q[2]+=.55;mouth.push(hp(q));}
    this.swept(mouth,[.10,.37,.63,.69,.56,.32,.10],m.lips);
    return true;
  }
}

// Bobinsky: an eccentric, tall blue-grey conductor with long spindly limbs,
// a rounded belly, mustard rib knit singlet, purple shorts and black boots.
// The original sculpt is procedural, with exaggerated facial features.
export const bobinskyMaterials=Object.freeze({
  ...beethovenMaterials,
  skin:{color:[.44,.65,.69],rough:1,fabric:1,ao:.08},
  chin:{color:[.40,.60,.65],rough:1,fabric:1,ao:.08},
  shadow:{color:[.25,.40,.45],rough:1,fabric:1,ao:.12},
  eyelid:{color:[.27,.47,.52],rough:1,fabric:1,ao:.12},
  hair:{color:[.083,.078,.071],rough:1,fabric:2,ao:.08},
  hairLight:{color:[.19,.17,.14],rough:1,fabric:2,ao:.08},
  knit:{color:[.85,.70,.42],rough:1,fabric:3,ao:.10},
  knitDark:{color:[.64,.49,.26],rough:1,fabric:3,ao:.12},
  shorts:{color:[.30,.24,.53],rough:1,fabric:3,ao:.12},
  boot:{color:[.067,.073,.078],rough:.92,fabric:3,ao:.14},
  sole:{color:[.035,.038,.04],rough:1,fabric:0,ao:.16},
  patch:{color:[.86,.52,.265],rough:1,fabric:3,ao:.08},
  medal:{color:[.765,.56,.24],rough:.68,fabric:0,ao:.06},
  stitch:{color:[.22,.31,.34],rough:1,fabric:4,ao:.08},
  lips:{color:[.082,.13,.14],rough:1,fabric:1,ao:.14},
  sclera:{color:[.96,.935,.83],rough:.80,fabric:0,ao:.09},
  iris:{color:[.18,.105,.06],rough:.7,fabric:0,ao:.05}
});
export function bobinskyHead(x,y,z){
  const jaw=.35*Math.exp(-(((y-.57)/.42)**2));
  const taper=.25*Math.max(0,-y);
  return [x*(.84+jaw-taper),y+.05*Math.max(0,y),z*(1+.23*Math.max(0,y))+.12*Math.max(0,y)];
}
const bobHeadSize=[12.9,21.4,13.6];
function bobFace(x,y){return bobinskyHead(x,y,Math.sqrt(Math.max(.003,1-x*x-y*y))).map((v,i)=>v*bobHeadSize[i]);}
// Ribbed singlet covers the round belly except for the little exposed strip.
export function bobinskyTankPoint(u,v){
  const a=2*Math.PI*v,y=-.79+1.38*u,r=Math.sqrt(1-y*y)*1.023;
  const ribs=1+.017*Math.cos(32*a)+.004*Math.cos(64*a);
  return [26*r*ribs*Math.sin(a),25*y*1.014,16*r*ribs*Math.cos(a)];
}
export class BobinskyScene extends MustachedMaestroScene{
  constructor(canvas,onLost){
    super(canvas,onLost);const gl=this.gl;
    this.bobHead=upload(gl,surfaceMesh(bobinskyHead,36,52));
    this.tank=upload(gl,sampledMesh(bobinskyTankPoint,32,112));
    this.meshes.push(this.bobHead,this.tank);
  }
  draw(p){
    const gl=this.gl;if(!gl||gl.isContextLost())return false;
    const rect=this.canvas.getBoundingClientRect(),dpr=clamp(devicePixelRatio||1,1,3);
    const w=clamp(Math.round(rect.width*dpr*1.4),64,1024),h=clamp(Math.round(rect.height*dpr*1.4),64,1024);
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
    this.detail=clamp((rect.width-120)/190,0,1);
    gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);this.bound=null;
    const m=bobinskyMaterials,{angle,torsoScale,soft,loud,yaw,upLook,accent,breath,fold,aperture,opening,smile,nod,entryNod,tip}=p;
    // Longer-legged silhouette, bent knees and a slight forward lean.
    const bodyRot=mm(rz(rad(angle*1.16)),mm(rx(.07+.13*soft-.06*loud),ry(.25*yaw)));
    const torso=v3([p.torso[0],p.torso[1]-23.5],0),body=q=>add(torso,mv(bodyRot,q));
    const be=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(body(q),size,mat,mm(bodyRot,basis),mesh);
    for(const sign of [-1,1]){
      const foot=[103+sign*11.4,165,3.5],hip=body([sign*8,22*torsoScale,-1.6]);
      const knee=[(hip[0]+foot[0])*.5+sign*(1+4*soft),132+2.1*soft,3.5+5*soft];
      const bootTop=[foot[0]+sign*.5,146.2,4.5];
      this.tube(hip,knee,bootTop,[3.5,2.1],m.skin);
      this.ell(knee,[2.55,3.2,2.6],m.skin);
      if(sign<0)this.ell([knee[0],knee[1],knee[2]+1.4],[2.65,5.4,1.6],m.patch,rz(-.12));
      // High tapered black boots, flared tops and forward pointed toes.
      this.bone(bootTop,[foot[0],164.4,5.1],3.15,m.boot,3.2);
      this.ell(bootTop,[4.7,2.8,4.0],m.boot);
      this.ell([foot[0]+sign*.65,166.5,8.0],[4.9,3.3,8.6],m.boot,ry(sign*.27));
      this.ell([foot[0]+sign*.65,168.5,8.1],[5.0,.9,8.7],m.sole,ry(sign*.27));
      this.bone(hip,body([sign*8.7,34.2*torsoScale,1.0]),7.0,m.shorts,6.2);
      be([sign*8.6,34.5*torsoScale,1],[7.0,2.7,6.0],m.shorts);
    }
    be([0,23.5*torsoScale,-.1],[16.1,8.2,11.7],m.shorts);
    be([0,0,0],[26,25*torsoScale,16],m.skin);
    be([0,0,0],[1,torsoScale,1],m.knit,I,this.tank);
    // Shoulder straps, rolled hem, small medal and visible stitched belly.
    for(const sign of [-1,1]){
      const a=body([sign*14,-18*torsoScale,7]),b=body([sign*13,-23*torsoScale,1]),c=body([sign*13,-17*torsoScale,-9]);
      this.tube(a,b,c,[2.05,2.06],m.knit);
    }
    for(let i=0;i<12;i++){
      const a=i/12*2*Math.PI,q=bobinskyTankPoint(1,a/(2*Math.PI));
      be([q[0],q[1]*torsoScale,q[2]],[.8,.75,.85],m.knitDark);
    }
    be([13.6,-12.2*torsoScale,13.1],[2.9,3.2,1.1],m.medal,rz(.22));
    be([13.6,-12.2*torsoScale,14.0],[2.0,2.2,.5],m.skin,rz(.22));
    be([12.9,-10.2*torsoScale,14.6],[.75,1.0,.3],m.medal);
    for(let i=0;i<3;i++){
      const y=(17.3+i*2.2)*torsoScale,z=10.2-i*.95;
      be([.1,y,z],[.42,1.5,.45],m.stitch,rz(-.04));
      be([0,y,z+.28],[1.5,.33,.36],m.stitch,rz((i%2?.34:-.34)));
    }
    const arm=(elbow,wrist,z,free)=>{
      const s=free?1:-1,a=body([s*22,-16,0]),b=v3([elbow[0]+s*3,elbow[1]-4],z*.57),c=v3(wrist,z);
      const dir=norm(sub(c,b)),side=norm(cross(dir,[0,0,1])),rot=boneBasis(b,c);
      this.tube(a,b,c,[3.8,1.95],m.skin);
      this.ell(a,[5.0,5.0,4.8],m.skin);
      this.ell(c,[3.0,3.8,2.4],m.skin,rot);
      for(let i=0;i<4;i++){
        const f=i-1.5,pos=add(add(c,scale(side,f*(free?1.35:1.05))),scale(dir,free?2.8-1.0*fold:2.0));
        this.ell(pos,[.66,free?3.12-.7*fold:1.85,.69],m.skin,mm(rot,rz(f*.12*(1-fold))));
      }
      this.ell(add(c,scale(side,1.95)),[.95,2.1,.85],m.skin,mm(rot,rz(-.38)));
      return c;
    };
    const hand=arm(p.elbow,p.hand,9+4*breath+2*loud,false);arm(p.freeElbow,p.freeHand,11+5*breath+4*upLook,true);
    const batonTip=v3(tip,hand[2]+2),base=add(hand,scale(norm(sub(batonTip,hand)),-3.2));
    this.bone(base,hand,1.05,materials.handle,1.05);this.bone(hand,batonTip,.91,materials.baton,.91);
    const center=v3([p.head[0],p.head[1]-11.0],5.7);
    const hrot=mm(rz(rad(angle*.73+nod*.62)),mm(rx(.06+.12*soft+.085*entryNod-.18*upLook),ry(-.18*(1-Math.abs(yaw))+.90*yaw)));
    const hp=q=>add(center,mv(hrot,q));
    const he=(q,size,mat,basis=I,mesh=this.sphere)=>this.ell(hp(q),size,mat,mm(hrot,basis),mesh);
    this.bone(hp([0,17,0]),body([0,-21,0]),6.15,m.skin,5.4);
    he([0,0,0],bobHeadSize,m.skin,I,this.bobHead);
    // The long, jutting chin and extremely narrow eye/nose region.
    he([0,13.5,6.4],[9.2,11.4,8.8],m.chin,rx(-.16));
    const eyeOpen=clamp((aperture||2.6)/2.9,.07,1.10);
    for(const s of [-1,1]){
      const q=bobFace(s*.43,-.58);q[2]+=3.0;
      const rot=mm(ry(s*.1),rz(-s*.10));
      he([q[0],q[1],q[2]-.25],[3.85,3.5,2.25],m.eyelid,rot);
      he(q,[3.15,2.65*eyeOpen,2.1],m.sclera,rot);
      const iris=[q[0]+.52*yaw,q[1]-.38*upLook,q[2]+1.78];
      he(iris,[1.35,Math.min(1.55,1.55*eyeOpen),.58],m.iris,rot);
      he([iris[0],iris[1],iris[2]+.40],[.78,Math.min(.88,.88*eyeOpen),.33],m.pupil,rot);
      const lift=(p.browLift||0)*.33,knit=(p.knit||1)*.15;
      this.swept([[s*7.8,-16.4-lift,7.2],[s*5.0,-19.1-lift,8.8],[s*1.9,-15.8-lift+knit,10.2]].map(hp),[.26,1.72,.62],m.hair);
      for(let i=0;i<3;i++)this.swept([[s*(4.1+i*.76),-17.8-lift,9.1],[s*(4.7+i*1.0),-20.6-lift,7.8]].map(hp),[.45,.055],m.hair);
    }
    // Long tapering blue nose, shaggy splayed strands of his thin moustache.
    he([0,-2.2,13.5],[3.55,7.9,5.25],m.skin,rx(-.18),this.humanNose);
    he([0,3.1,18.5],[3.3,3.1,2.9],m.skin);
    const mouthY=7.5+.14*opening;
    he([0,mouthY,15.4],[4.9,1.65+opening*.19,1.05],m.lips,rz(.04));
    he([0,mouthY-.59,16.0],[3.15,.68,.64],m.sclera);
    for(const s of [-1,1]){
      for(let i=0;i<6;i++){
        const f=i/5,flare=.55*smile+.4*breath;
        const pts=[[s*.9,3.2,17.6],[s*(7.3+f*1.1),2.6+f*1.5,16.0],[s*(15.4+f*2.6),5.1+f*2.0-flare,12.8],[s*(21.0+f*1.8),12.5+f*8.1-flare,9.1-f*1.7],[s*(21.8-f*4.5),19.5+f*9.0-flare,7.3-f*.8]].map(hp);
        this.swept(pts,[.65,.59,.40,.24,.055],i===2?m.hairLight:m.hair);
      }
    }
    return true;
  }
}
