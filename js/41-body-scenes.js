// ==================== CLOSE-UP SCENES (TISSUE AND CELL LEVEL OF A MECHANISM, SHADED LIKE THE BODY) ====================
// Each scene is a small living piece of tissue. Its settings run from 0 to 1 and glide, so a step of a mechanism is a change you can watch.
(function(){
'use strict';
let seed=1;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};const reseed=s=>{seed=s>>>0||1};
const R=(a,b)=>a+(b-a)*rnd(),cl=(x,a,b)=>Math.max(a,Math.min(b,x)),sm=(a,b,x)=>{const t=cl((x-a)/(b-a),0,1);return t*t*(3-2*t)},mix=(a,b,t)=>a+(b-a)*t;
const v3=(x,y,z)=>new THREE.Vector3(x,y,z),TAU=Math.PI*2;
const lin=h=>new THREE.Color(h).convertSRGBToLinear();
// smooth value noise for shaping geometry
const NP=new Uint8Array(512);{let s=9;const p=[...Array(256).keys()];for(let i=255;i>0;i--){s=(s*1664525+1013904223)>>>0;const j=s%(i+1);[p[i],p[j]]=[p[j],p[i]]}for(let i=0;i<512;i++)NP[i]=p[i&255]}
function noise(x,y,z){const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z),fx=x-X,fy=y-Y,fz=z-Z,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy),w=fz*fz*(3-2*fz),h=(a,b,c)=>NP[(NP[(NP[(X+a)&255]+Y+b)&255]+Z+c)&255]/127.5-1;
  return mix(mix(mix(h(0,0,0),h(1,0,0),u),mix(h(0,1,0),h(1,1,0),u),v),mix(mix(h(0,0,1),h(1,0,1),u),mix(h(0,1,1),h(1,1,1),u),v),w)}
const fbm=(x,y,z)=>.6*noise(x,y,z)+.3*noise(x*2.1,y*2.1,z*2.1)+.1*noise(x*4.3,y*4.3,z*4.3);

// ---------- living material ----------
function bio(o){
  o=Object.assign({c:'#c98070',c2:null,rough:.45,wet:.5,bump:.02,f:1.2,sss:.5,sc:'#c0301c',vein:0,op:1,fibre:0,glow:0,spec:.5,side:THREE.DoubleSide,vc:false},o);
  const m=new THREE.MeshPhysicalMaterial({color:lin(o.c).multiplyScalar(.86),roughness:o.rough,metalness:0,clearcoat:o.wet,clearcoatRoughness:.2,side:o.side,transparent:o.op<1,opacity:o.op,depthWrite:o.op>=.9,envMapIntensity:o.env??.52,reflectivity:o.spec,vertexColors:o.vc});
  const u=m.userData.u={uNoise:{value:SFBody.noise()},uC2:{value:lin(o.c2||o.c)},uF:{value:o.f},uBump:{value:o.bump},uSss:{value:o.sss},uSc:{value:lin(o.sc)},uVein:{value:o.vein},uFib:{value:o.fibre},uGlow:{value:o.glow},uGlowC:{value:lin(o.glowC||'#ffcc66')},uT:{value:0},uBad:{value:0},uBadC:{value:lin(o.bad||'#3a1a16')},uFres:{value:o.fres||0}};
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,u);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>','#include <begin_vertex>\nvL=position;\n#ifdef USE_INSTANCING\nvL+=instanceMatrix[3].xyz*.37;\n#endif');
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vL;uniform highp sampler3D uNoise;uniform vec3 uC2,uSc,uGlowC,uBadC;uniform float uF,uBump,uSss,uVein,uFib,uGlow,uT,uBad,uFres;
vec4 nz(vec3 p){return texture(uNoise,p);}
vec3 bumpN(vec3 pos,vec3 n,float h){vec3 sx=dFdx(pos),sy=dFdy(pos),r1=cross(sy,n),r2=cross(n,sx);float d=dot(sx,r1);vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(d)*n-g);}`)
    .replace('#include <normal_fragment_maps>',`
vec3 q_=vL*uF*mix(vec3(1.),vec3(.12,1.6,1.6),uFib);vec4 a_=nz(q_*.16),b_=nz(q_*.55),f_=nz(q_*1.9);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*(uC2/max(diffuse,vec3(.004))),clamp(a_.r*.75+b_.r*.45-.1,0.,1.));
float vn_=max(1.-smoothstep(.02,.16,nz(vL*uF*.22+(a_.rgb-.5)*.2).b),.6*(1.-smoothstep(.02,.14,nz(vL*uF*.5+.3).b)));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.015,.02),vn_*uVein);
diffuseColor.rgb=mix(diffuseColor.rgb,uBadC*(.7+.6*b_.r),uBad*smoothstep(.75-uBad*.7,1.-uBad*.5,b_.r*.6+a_.r*.5+uBad*.12));
float px_=length(fwidth(vL))*uF;float h_=(b_.r*.7*(1.-smoothstep(.03,.10,px_))+f_.a*.22*(1.-smoothstep(.004,.013,px_)))*uBump;normal=bumpN(-vViewPosition,normal,h_);
vec3 dn_=fwidth(normal);roughnessFactor=sqrt(roughnessFactor*roughnessFactor+min(.3,dot(dn_,dn_)*.35));
float rim_=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.4);totalEmissiveRadiance+=uGlowC*uGlow*(.35+rim_);
#ifdef FRES
diffuseColor.a*=mix(1.,.12+.88*rim_,uFres);
#endif`)
    .replace('#include <aomap_fragment>',`
#if NUM_DIR_LIGHTS>0
float nl_=dot(normal,directionalLights[0].direction);float wr_=max(0.,(nl_+.55)/1.55)-max(0.,nl_);reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*uSc*uSss*wr_*wr_*2.2;reflectedLight.indirectDiffuse+=diffuseColor.rgb*uSc*rim_*uSss*.55;
#endif`)};
  if(o.fres)m.defines.FRES=1;m.customProgramCacheKey=()=>'sfbio'+(o.fres?'F':'');return m;
}
const setC=(m,h)=>m.color.copy(lin(h)).multiplyScalar(.86);

// ---------- shapes ----------
function surf(nu,nv,fn,closedV){const P=new Float32Array((nu+1)*(nv+1)*3),I=[];for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const a=i*(nv+1)+j,b=a+nv+1;I.push(a,a+1,b,a+1,b+1,b)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setIndex(I);g.userData={nu,nv,fn,closedV};reshape(g);return g}
function reshape(g){const {nu,nv,fn,closedV}=g.userData,p=g.attributes.position,o=v3();for(let i=0,k=0;i<=nu;i++)for(let j=0;j<=nv;j++,k++){fn(i/nu,j/nv,o);p.array[k*3]=o.x;p.array[k*3+1]=o.y;p.array[k*3+2]=o.z}p.needsUpdate=true;g.computeVertexNormals();
  if(closedV){const n=g.attributes.normal;for(let i=0;i<=nu;i++){const a=i*(nv+1),b=a+nv;for(let c=0;c<3;c++){const s=n.array[a*3+c]+n.array[b*3+c];n.array[a*3+c]=n.array[b*3+c]=s}}n.needsUpdate=true}g.computeBoundingSphere()}
function blob(r,amp,f,det,sq){const g=new THREE.IcosahedronGeometry(1,Math.round((det||4)*(SFBody.phone()?1.4:2))),p=g.attributes.position,s=R(0,99);for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=r*(1+amp*fbm(x*f+s,y*f,z*f));p.setXYZ(i,x*k*(sq?sq[0]:1),y*k*(sq?sq[1]:1),z*k*(sq?sq[2]:1))}
  // shared normals across the split triangles of the icosphere
  const m=new Map(),N=new Float32Array(p.count*3),a=v3(),b=v3(),c=v3(),key=i=>Math.round(p.getX(i)*4e3)+'_'+Math.round(p.getY(i)*4e3)+'_'+Math.round(p.getZ(i)*4e3);
  for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1).sub(a);c.fromBufferAttribute(p,i+2).sub(a);b.cross(c);for(let j=0;j<3;j++){const k=key(i+j),q=m.get(k)||[0,0,0];q[0]+=b.x;q[1]+=b.y;q[2]+=b.z;m.set(k,q)}}
  for(let i=0;i<p.count;i++){const q=m.get(key(i)),l=Math.hypot(...q)||1;N[i*3]=q[0]/l;N[i*3+1]=q[1]/l;N[i*3+2]=q[2]/l}g.setAttribute('normal',new THREE.BufferAttribute(N,3));return g}
function rbcGeo(sick){const pr=[],n=14;for(let i=0;i<=n;i++){const r=i/n,t=.26*Math.sqrt(Math.max(0,1-r*r))*(.42+2.0*r*r-1.32*r*r*r*r);pr.push([r,Math.max(t,.0)])}const pts=[...pr.map(([r,t])=>new THREE.Vector2(r,-t)),...pr.slice(0,-1).reverse().map(([r,t])=>new THREE.Vector2(r,t))];const g=new THREE.LatheGeometry(pts,22);
  if(sick){const p=g.attributes.position;for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i);z*=.34*Math.pow(Math.max(0,1-Math.abs(x)*.92),.5)+.03;x*=1.45;z+=.42*x*x-.35;p.setXYZ(i,x,y*.8,z)}g.computeVertexNormals()}return g}
const plateletGeo=()=>blob(1,.45,2.2,2,[1,.38,.9]),wbcGeo=()=>blob(1,.10,2.6,5),rodGeo=()=>{const g=new THREE.SphereGeometry(.5,12,14),p=g.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i);p.setY(i,y+Math.sign(y)*.55)}g.computeVertexNormals();return g};
const spikeGeo=()=>{const g=[new THREE.IcosahedronGeometry(.8,3)];const pos=[],nor=[];const add=(q,m)=>{const x=q.index?q.toNonIndexed():q,p=x.attributes.position,n=x.attributes.normal,a=v3();for(let i=0;i<p.count;i++){a.fromBufferAttribute(p,i);if(m)a.applyMatrix4(m);pos.push(a.x,a.y,a.z);a.fromBufferAttribute(n,i);if(m)a.transformDirection(m);nor.push(a.x,a.y,a.z)}};add(g[0]);for(let i=0;i<34;i++){const y=1-2*(i+.5)/34,t=i*2.39996,r=Math.sqrt(1-y*y),d=v3(Math.cos(t)*r,y,Math.sin(t)*r),q=new THREE.Quaternion().setFromUnitVectors(v3(0,1,0),d);add(new THREE.CylinderGeometry(.03,.03,.3,5),new THREE.Matrix4().compose(d.clone().multiplyScalar(.92),q,v3(1,1,1)));add(new THREE.SphereGeometry(.09,7,6),new THREE.Matrix4().compose(d.clone().multiplyScalar(1.1),q,v3(1,1,1)))}const o=new THREE.BufferGeometry();o.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));o.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));return o};
const abGeo=()=>{const pos=[],nor=[],a=v3(),add=(g,m)=>{const x=g.toNonIndexed(),p=x.attributes.position,n=x.attributes.normal;for(let i=0;i<p.count;i++){a.fromBufferAttribute(p,i).applyMatrix4(m);pos.push(a.x,a.y,a.z);a.fromBufferAttribute(n,i).transformDirection(m);nor.push(a.x,a.y,a.z)}};const M=(x,y,rz,s)=>new THREE.Matrix4().compose(v3(x,y,0),new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,rz)),v3(...s));const S=new THREE.SphereGeometry(.5,12,10);add(S,M(-.12,.45,0,[.32,.9,.36]));add(S,M(.12,.45,0,[.32,.9,.36]));[-1,1].forEach(k=>{add(S,M(k*.42,-.18,k*.72,[.34,.85,.36]));add(S,M(k*.66,-.02,k*.72,[.26,.7,.3]));add(S,M(k*.82,-.56,k*.72,[.36,.6,.36]))});const o=new THREE.BufferGeometry();o.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));o.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));return o};
// many copies of one shape, each with its own place, turn and size
function swarm(geo,mat,n){const m=new THREE.InstancedMesh(geo,mat,n);m.castShadow=m.receiveShadow=true;m.frustumCulled=false;const M=new THREE.Matrix4(),Q=new THREE.Quaternion(),E=new THREE.Euler(),S=v3(),P=v3();m.put=(i,x,y,z,s,rx,ry,rz,sy,sz)=>{E.set(rx||0,ry||0,rz||0);Q.setFromEuler(E);M.compose(P.set(x,y,z),Q,S.set(s,s*(sy||1),s*(sz||1)));m.setMatrixAt(i,M)};m.done=()=>{m.instanceMatrix.needsUpdate=true};for(let i=0;i<n;i++)m.put(i,0,0,0,0);return m}
const mesh=(g,m)=>{const x=new THREE.Mesh(g,m);x.castShadow=x.receiveShadow=true;return x};
const tube=(pts,r,n,k)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),n||40,r,k||10);
// surface of any solid given by a field (positive inside), by surface nets
function iso(N,B,f){const n=N+1,h=2*B/N,F=new Float32Array(n*n*n);let i=0;for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++)F[i++]=f(-B+x*h,-B+y*h,-B+z*h);
  const id=new Int32Array(n*n*n).fill(-1),P=[],I=[],at=(x,y,z)=>(z*n+y)*n+x;
  for(let z=0;z<N;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){let c=0,sx=0,sy=0,sz=0;const e=(x0,y0,z0,x1,y1,z1)=>{const a=F[at(x+x0,y+y0,z+z0)],b=F[at(x+x1,y+y1,z+z1)];if(a>0!==b>0){const t=a/(a-b);sx+=x0+(x1-x0)*t;sy+=y0+(y1-y0)*t;sz+=z0+(z1-z0)*t;c++}};
    e(0,0,0,1,0,0);e(0,1,0,1,1,0);e(0,0,1,1,0,1);e(0,1,1,1,1,1);e(0,0,0,0,1,0);e(1,0,0,1,1,0);e(0,0,1,0,1,1);e(1,0,1,1,1,1);e(0,0,0,0,0,1);e(1,0,0,1,0,1);e(0,1,0,0,1,1);e(1,1,0,1,1,1);if(c){id[at(x,y,z)]=P.length/3;P.push(-B+(x+sx/c)*h,-B+(y+sy/c)*h,-B+(z+sz/c)*h)}}
  const quad=(a,b,c,d,fl)=>{if(a<0||b<0||c<0||d<0)return;fl?I.push(a,b,c,a,c,d):I.push(a,c,b,a,d,c)};
  for(let z=1;z<N;z++)for(let y=1;y<N;y++)for(let x=1;x<N;x++){const a=F[at(x,y,z)]>0;if(a!==F[at(x+1,y,z)]>0)quad(id[at(x,y,z)],id[at(x,y-1,z)],id[at(x,y-1,z-1)],id[at(x,y,z-1)],!a);if(a!==F[at(x,y+1,z)]>0)quad(id[at(x,y,z)],id[at(x,y,z-1)],id[at(x-1,y,z-1)],id[at(x-1,y,z)],!a);if(a!==F[at(x,y,z+1)]>0)quad(id[at(x,y,z)],id[at(x-1,y,z)],id[at(x-1,y-1,z)],id[at(x,y-1,z)],!a)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();return g}

const RED={c:'#9c1a18',c2:'#c23a2c',rough:.32,wet:.55,bump:.0,sss:.9,sc:'#ff3a20',f:3};
const WBC={c:'#c9bcae',c2:'#e4d9cc',rough:.6,wet:.25,bump:.10,f:1.2,sss:.6,sc:'#e0a080'};
const PLT={c:'#d8b48e',c2:'#e9d2b0',rough:.5,wet:.3,bump:.05,f:4,sss:.5};
const FIBRIN={c:'#cdb68a',c2:'#e6d6b0',rough:.5,wet:.3,bump:.02,f:3,sss:.4};

// ---------- the scenes ----------
const S={};
// a tube opened along its length: artery, vein, airway, kidney tubule, bile duct, bowel, ureter
const TK={
  artery:{lay:[['#c98a78','#dcaa96'],['#a8433a','#bf5c4c'],['#dcb49a','#ead0ba']],th:[.07,.24,.15],fluid:'blood'},
  vein:{lay:[['#b98a94','#cfa6aa'],['#8e4a56','#a3626a'],['#cda29a','#dcbcb2']],th:[.05,.10,.12],fluid:'blood'},
  capillary:{lay:[['#d3a08e','#e6bfae'],['#c08070','#cf9684'],['#d9b8a6','#e6cabb']],th:[.05,.03,.03],fluid:'blood'},
  airway:{lay:[['#d98f82','#ecb1a2'],['#b2544a','#c66a5c'],['#e2d2c2','#eee2d4']],th:[.12,.14,.16],fluid:'air'},
  tubule:{lay:[['#c98d7c','#e0b09c'],['#b87868','#c98c7a'],['#d8b8a4','#e4cbb8']],th:[.24,.05,.05],fluid:'urine',cells:1},
  duct:{lay:[['#b99a5e','#cdb27a'],['#b88468','#c8987c'],['#d8bca0','#e4cdb4']],th:[.10,.08,.08],fluid:'bile'},
  bowel:{lay:[['#cf7a6c','#e39a88'],['#b2564c','#c4685c'],['#dcb0a0','#e8c6b8']],th:[.14,.12,.06],fluid:'food'}};
S.tube=function(q){
  const K=TK[q.kind]||TK.artery,g=new THREE.Group(),L=3.4,open=2.05,OC=.72,PC=-1.02,P={},DEF={plaque:0,rupture:0,clot:0,narrow:0,wide:0,flow:1,wbc:0,leak:0,thick:0,bulge:0,germs:0,sickle:0,stone:0,mucus:0,rbc:1,plt:.2,dead:0,ulcer:0,tint:0,back:0};Object.assign(P,DEF);reseed(5);const at=(x,r,a)=>v3(x,Math.sin(a)*r,Math.cos(a)*r),far=(x,a)=>.5+.5*Math.cos(a-PC);
  const mats=K.lay.map((c,i)=>bio({c:c[0],c2:c[1],rough:i?.55:.32,wet:i?.25:.75,bump:i===1?.05:.025,f:i===1?3:2,fibre:i===1?.0:.3,sss:.6,vein:i===2?.35:0}));
  // plaque sits on the wall that faces the viewer's opening
  const bump=(x,a)=>Math.exp(-x*x/1.1)*Math.pow(far(x,a),1.3);
  const lum=(x,a)=>{let r=1;const n=fbm(x*1.3,Math.cos(a)*1.2,Math.sin(a)*1.2);r+=.03*n;
    r*=1-.62*P.narrow*(.35+.65*Math.exp(-x*x/3.2))*(1+.10*Math.cos(a*7)*(K.fluid==='air'||K.fluid==='food'?1:0));r*=1+.32*P.wide;r+=1.0*P.bulge*Math.exp(-x*x/.9)*(.45+.55*far(x,a));
    r-=.86*P.plaque*bump(x,a)*(1+.18*n);r-=.24*P.thick*(1+.35*n);if(K.cells)r-=.05*Math.abs(Math.sin(x*4.2))*Math.abs(Math.sin(a*4))*(1-P.dead)-.10*P.dead*(.5+.5*n);
    r+=.55*P.ulcer*Math.exp(-x*x/.10)*Math.pow(far(x,a),6);if(K.fluid==='food')r-=.10*(1-P.wide*.7)*Math.pow(Math.abs(Math.sin(x*2.6+.3*Math.sin(a))),3);return Math.max(r,.07)};
  const a0=OC-open/2,ang=v=>a0+open+v*(TAU-open);
  const off=(k,x,a)=>{let t=0;for(let i=0;i<k;i++)t+=K.th[i]*(1-.45*P.bulge*Math.exp(-x*x/.9))*(i===1?1+1.1*P.thick:1);const base=lum(x,a);return k?Math.max(base+t,(1+.32*P.wide+1.0*P.bulge*Math.exp(-x*x/.9)*(.45+.55*far(x,a)))*(1-.45*P.narrow)+t):base};
  const layerFn=k=>(u,v,o)=>{const x=(u-.5)*2*L,a=ang(v),r=off(k,x,a);o.set(x,Math.sin(a)*r,Math.cos(a)*r)};
  const lays=[0,1,2,3].map(k=>mesh(surf(150,k?60:80,layerFn(k)),k===0?mats[0]:mats[Math.min(2,k-1)]));lays.forEach(m=>g.add(m));
  const lips=[];for(let k=0;k<3;k++)for(const s of[0,1])lips.push(mesh(surf(150,6,(u,v,o)=>{const x=(u-.5)*2*L,a=ang(s),r=mix(off(k,x,a),off(k+1,x,a),v);o.set(x,Math.sin(a)*r,Math.cos(a)*r)}),mats[k]));
  for(let k=0;k<3;k++)for(const s of[0,1])lips.push(mesh(surf(60,5,(u,v,o)=>{const x=(s-.5)*2*L,a=ang(u),r=mix(off(k,x,a),off(k+1,x,a),v);o.set(x,Math.sin(a)*r,Math.cos(a)*r)}),mats[k]));lips.forEach(m=>g.add(m));
  // the plaque's core shows where its cap has torn
  const tear=mesh(blob(.36,.4,2.2,4,[1.25,.28,.8]),bio({c:'#c8922c',c2:'#f2d070',rough:.35,wet:.8,bump:.12,f:6,sss:.7,sc:'#ff9030'}));g.add(tear);
  const N=K.fluid==='blood'?250:K.fluid==='air'?0:120,flow=[];let cells=null,sick=null,wb=null,pl=null;
  if(N){cells=swarm(K.fluid==='blood'?rbcGeo():blob(1,.35,1.6,2),bio(K.fluid==='blood'?RED:K.fluid==='bile'?{c:'#6d7a1c',c2:'#a2ac3a',op:.75,wet:.8}:K.fluid==='food'?{c:'#a9804c',c2:'#cfae76',bump:.08,f:4}:{c:'#d9b548',c2:'#eccf72',op:.55,wet:.9}),N);g.add(cells);for(let i=0;i<N;i++)flow.push({x:R(-L,L),a:R(0,TAU),r:Math.sqrt(rnd())*.86,s:R(.85,1.15),t:[R(0,6),R(0,6),R(0,6)],w:[R(-1,1),R(-1,1)]})}
  if(K.fluid==='blood'){sick=swarm(rbcGeo(true),cells.material,70);g.add(sick);wb=swarm(wbcGeo(),bio(WBC),16);g.add(wb);pl=swarm(plateletGeo(),bio(PLT),90);g.add(pl)}
  const clot=new THREE.Group();g.add(clot);const cr=swarm(rbcGeo(),bio(Object.assign({},RED,{c:'#7c1210',c2:'#98221a'})),150),cf=[];for(let i=0;i<150;i++){const a=R(0,TAU),r=Math.pow(rnd(),.5)*.92;cr.put(i,R(-.85,.85)*(1-r*.3),Math.sin(a)*r,Math.cos(a)*r,R(.13,.17),R(0,6),R(0,6),R(0,6))}cr.done();clot.add(cr);const fm=bio(FIBRIN);for(let i=0;i<34;i++){const p=[];let x=R(-1,1),a=R(0,TAU),r=R(.2,.95);for(let k=0;k<5;k++){p.push(v3(x,Math.sin(a)*r,Math.cos(a)*r));x+=R(-.5,.5);a+=R(-1.2,1.2);r=cl(r+R(-.4,.4),.05,.98)}const m=mesh(tube(p,R(.010,.024),24,5),fm);clot.add(m)}const cp=swarm(plateletGeo(),bio(PLT),60);for(let i=0;i<60;i++){const a=R(0,TAU),r=Math.sqrt(rnd())*.9;cp.put(i,R(-.8,.8),Math.sin(a)*r,Math.cos(a)*r,R(.05,.09),R(0,6),R(0,6),R(0,6))}cp.done();clot.add(cp);
  const goo=mesh(blob(1,.30,1.6,5),bio({c:'#c8c08a',c2:'#e6e0b4',rough:.16,wet:1,bump:.03,f:2,op:.86,sss:.6,sc:'#d0c060'}));g.add(goo);
  const germs=swarm(rodGeo(),bio({c:'#6d8f58',c2:'#9dbb7a',bump:.05,f:6,rough:.5}),70),gp=[];for(let i=0;i<70;i++){const a=ang(rnd());gp.push([R(-L*.8,L*.8),a,R(0,6),R(.05,.08)])}g.add(germs);
  const drops=swarm(new THREE.SphereGeometry(1,12,10),bio({c:'#e2c27a',c2:'#f2dfa6',op:.7,wet:1,rough:.1,sss:.6}),90),dp=[];for(let i=0;i<90;i++)dp.push([R(-L*.85,L*.85),ang(rnd()),rnd(),R(.03,.07)]);g.add(drops);
  const stone=mesh(blob(.62,.42,2.4,5),bio({c:'#8f7a4e',c2:'#c9b888',rough:.6,wet:.35,bump:.14,f:4,sss:.2}));g.add(stone);
  // the fatty core, seen where the wall is cut through
  const core=mesh(surf(70,8,(u,v,o)=>{const x=(u-.5)*3.4,a=ang(1)+.012,i=lum(x,a),e=off(1,x,a),w=Math.max(0,e-i-.16)*sm(1.7,1.2,Math.abs(x));o.set(x,Math.sin(a)*(i+.07+w*v),Math.cos(a)*(i+.07+w*v))}),bio({c:'#d0a044',c2:'#f4dd96',rough:.35,wet:.8,bump:.12,f:5,sss:.7,sc:'#ff9030'}));g.add(core);
  let gt=0;
  return {g,P,DEF,cam:[[.5,3.9,4.7],[0,-.1,0]],
    shape(){core.visible=P.plaque>.12;if(core.visible)reshape(core.geometry);lays.forEach(m=>reshape(m.geometry));lips.forEach(m=>reshape(m.geometry));tear.visible=P.rupture>.02;const x=.12;tear.position.copy(at(x,lum(x,PC)+.03,PC));tear.rotation.x=-(PC-Math.PI*1.5)+Math.PI;tear.scale.setScalar(.35+.75*P.rupture);
      clot.visible=P.clot>.02;const lp=lum(0,PC),room=(1.0*(1-.62*P.narrow)+lp)/2;clot.position.copy(at(0,P.plaque>.2?-(1-lp)/2:(1-P.clot)*.6,PC));clot.scale.set(.6+.6*P.clot,room*(.3+.66*P.clot),room*(.3+.66*P.clot));
      goo.visible=P.mucus>.02;goo.scale.set(1.1+1.1*P.mucus,(1-.62*P.narrow-.24*P.thick)*(.3+.62*P.mucus),(1-.62*P.narrow-.24*P.thick)*(.4+.5*P.mucus));goo.position.copy(at(0,(1-P.mucus)*.5*(1-.6*P.narrow),PC));
      stone.visible=P.stone>.02;stone.scale.setScalar(.5+.75*P.stone);stone.position.copy(at(.1,.14,PC));
      mats[0].userData.u.uBad.value=P.dead;setC(mats[0],P.tint>.5?'#a83428':K.lay[0][0])},
    tick(t,dt){const stop=P.clot>.9||P.stone>.9||P.plaque>1.05?0:1-.75*Math.max(P.clot,P.stone*.9),sp=1.9*P.flow*stop*(P.back>.5?-.5:1);gt+=dt;
      if(cells){const nS=P.sickle*70|0;let si=0;for(let i=0;i<N;i++){const f=flow[i];const loc=lum(f.x,f.a);f.x+=dt*sp*(1.25-f.r*f.r*.7)/Math.max(.35,loc);if(f.x>L)f.x-=2*L;if(f.x<-L)f.x+=2*L;f.t[0]+=dt*f.w[0]*sp;f.t[1]+=dt*f.w[1]*sp;const blocked=(P.clot>.6||P.stone>.7)&&Math.abs(f.x)<.95;let rr=f.r*(loc-.13);const s=(K.fluid==='blood'?.145:K.fluid==='food'?.16:.05)*f.s,on=i<N*P.rbc*(P.clot>.9&&f.x>0?.18:1)&&!blocked&&!(P.plaque>.15&&Math.cos(f.a-OC)>.05&&f.r>.3&&Math.abs(f.x)<1.9);const x=f.x,y=Math.sin(f.a)*rr,z=Math.cos(f.a)*rr;if(on&&sick&&si<nS&&i%3===0){sick.put(si++,x,y,z,s*1.05,...f.t);cells.put(i,0,0,0,0)}else cells.put(i,x,y,z,on?s:0,...f.t)}cells.done();if(sick){for(;si<70;si++)sick.put(si,0,0,0,0);sick.done()}}
      if(wb){for(let i=0;i<16;i++){const f=flow[i+100],on=i<P.wbc*16+1,stick=P.wbc>.25&&i>1,x=stick?((i*1.37+t*.05)%(2*L))-L:((f.x*1.0+i)%L),a=stick?ang((i*.137)%1):f.a,r=stick?lum(x,a)-.17:f.r*(lum(x,a)-.24);wb.put(i,x,Math.sin(a)*r,Math.cos(a)*r,on?.215:0,t*.3+i,i,0)}wb.done()}
      if(pl){for(let i=0;i<90;i++){const f=flow[i+110],on=i<P.plt*90,near=(P.rupture>.2||P.clot>.1)&&i%2===0,x=near?Math.sin(i*2.4)*.62:-L+((f.x+L+i*.31)%(2*L)),a=near?PC+Math.sin(i*1.7)*.7:f.a,r=near?lum(x,a)-.06-.05*(i%4):f.r*(lum(x,a)-.1);pl.put(i,x,Math.sin(a)*r,Math.cos(a)*r,on?.058:0,i+t*(near?0:1),i*2,i)}pl.done()}
      for(let i=0;i<70;i++){const q=gp[i],on=i<P.germs*70,r=lum(q[0],q[1])-.07-.03*Math.sin(t*2+i);germs.put(i,q[0]+.05*Math.sin(t+i),Math.sin(q[1])*r,Math.cos(q[1])*r,on?q[3]*1.6:0,q[2],t*.4+i,q[2])}germs.done();
      for(let i=0;i<90;i++){const q=dp[i],k=(q[2]+t*.16)%1,r=mix(lum(q[0],q[1])-.1,off(3,q[0],q[1])+.55,k);drops.put(i,q[0],Math.sin(q[1])*r,Math.cos(q[1])*r,i<P.leak*90?q[3]*Math.sin(k*3.14):0)}drops.done()},
    labels(){const l=[],w=(x,k,a)=>{const q=a==null?PC:a;return at(x,lum(x,q)*(k==null?1:k),q).toArray()};if(K.fluid==='blood')l.push(['Red blood cells',[-2.1,.1,.2]]);if(P.plaque>.25)l.push(['Fatty plaque inside the wall',at(-.75,(lum(-.75,ang(1))+off(1,-.75,ang(1)))/2,ang(1)+.02).toArray()]);if(P.rupture>.3)l.push(['Torn cap',at(.3,lum(.3,PC+.35),PC+.35).toArray()]);if(P.clot>.3)l.push(['Clot: platelets, fibrin, trapped cells',at(.5,.25,OC).toArray()]);if(P.wbc>.3)l.push(['White cells sticking to the wall',w(1.7,.8)]);if(P.mucus>.3)l.push([K.fluid==='air'?'Mucus plug':'Thick secretion',at(.5,.1,OC).toArray()]);if(P.narrow>.35)l.push([K.fluid==='air'||K.fluid==='food'?'Smooth muscle clamped down':'Vessel in spasm',at(-.2,lum(-.2,ang(0))+.2,ang(.01)).toArray()]);if(P.thick>.35)l.push([K.fluid==='air'?'Swollen lining':'Thickened wall',at(1.9,lum(1.9,ang(1))+.1,ang(.99)).toArray()]);if(P.germs>.3)l.push(['Bacteria',w(1.2,.85)]);if(P.stone>.3)l.push(['Stone',at(.1,.25,OC).toArray()]);if(P.sickle>.3)l.push(['Sickled cells',[1.2,.2,.3]]);if(P.leak>.3)l.push(['Fluid leaking out',at(-1.4,1.5,ang(.98)).toArray()]);if(P.bulge>.3)l.push(['Weak, bulging wall',w(0,1.1)]);if(P.dead>.4)l.push(['Dying lining cells',w(-1.5)]);if(P.ulcer>.3)l.push(['Deep sore',w(0,1.1)]);return l}};
};

// air sacs seen from inside the airway side, with the capillary mesh in their walls
S.alveoli=function(){
  const g=new THREE.Group(),P={},DEF={fluid:0,pus:0,collapse:0,wallbreak:0,fibrosis:0,membrane:0,clot:0,breathe:1,o2:1,flow:1,wbc:0,mucus:0};Object.assign(P,DEF);reseed(21);
  const hx=[];const V={},key=(x,y)=>Math.round(x*50)+','+Math.round(y*50),vj=(x,y)=>{const k=key(x,y);return V[k]||(V[k]=[x+R(-.13,.13),y+R(-.13,.13),R(-.10,.16)])};
  const s=.82;for(let r=-3;r<=3;r++)for(let q=-4;q<=4;q++){const x=(q+(r&1?.5:0))*s*1.732,y=r*s*1.5;if(Math.abs(x)>4.9)continue;const vs=[];for(let k=0;k<6;k++){const a=Math.PI/6+k*Math.PI/3;vs.push(vj(x+Math.cos(a)*s,y+Math.sin(a)*s))}hx.push({x,y,vs,d:R(.85,1.25),id:hx.length,sz:R(0,1)})}
  hx.forEach((h,i)=>{const o=hx.find(b=>b.id>i&&Math.hypot(b.x-h.x,b.y-h.y)<1.6&&b.sz<.62);h.pair=h.sz<.6&&o?o:null});
  const wallM=bio({c:'#cf8f80',c2:'#e6b4a4',rough:.38,wet:.6,bump:.035,f:3.2,sss:.9,sc:'#ff5038',vein:.55});
  const rim=(h,t)=>{const n=h.vs.length,f=t*n,i=Math.floor(f)%n,u=f-Math.floor(f),a=h.vs[i],b=h.vs[(i+1)%n];return [mix(a[0],b[0],u),mix(a[1],b[1],u),mix(a[2],b[2],u)-.10*Math.sin(u*Math.PI)]};
  const cellFn=h=>(u,v,o)=>{const e=rim(h,v),a=v*TAU,inset=.07+.19*P.fibrosis+.07*P.fluid,w=u<.16?u/.16:1,k=u<.16?0:(u-.16)/.84,shr=1-.42*P.collapse;
    let r=1-inset*w;r*=Math.sqrt(Math.max(0,1-k*k));const big=1+(P.wallbreak*(h.sz>.4?.22:-.1));let x=mix(h.x,e[0],r*mix(1,shr,w)*(u<.16?1:Math.min(1,big))),y=mix(h.y,e[1],r*mix(1,shr,w)*(u<.16?1:Math.min(1,big)));const br=1+.10*P.breathe*Math.sin(tt*1.5);
    let z=e[2]*(1-k)-Math.sin(k*1.5708)*h.d*br*(1-.72*P.collapse)-(P.wallbreak*(h.sz<.55?1:.35))*.95*(1-k)*(.4+.6*w);const n=fbm(x*2.2,y*2.2,z*2);z+=.07*n+(.22*P.collapse+.10*P.fibrosis)*n*w;if(k>.3)z-=.1*Math.sin(a*3+h.id)*(1-k)*k;o.set(x,y,z)};
  let tt=0;const cs=hx.map(h=>{const m=mesh(surf(16,42,cellFn(h),true),wallM);g.add(m);return m});
  // capillaries follow the ridges
  const E={};hx.forEach(h=>h.vs.forEach((a,i)=>{const b=h.vs[(i+1)%6],k=[key(a[0],a[1]),key(b[0],b[1])].sort().join('|');E[k]=[a,b]}));const ed=Object.values(E),capM=bio({c:'#a83a34',c2:'#c25a4c',rough:.3,wet:.8,bump:.015,f:4,sss:.9,sc:'#ff4030',op:.82}),caps=ed.map(([a,b])=>{const m=mesh(tube([v3(a[0],a[1],a[2]-.05),v3((a[0]+b[0])/2+.04*Math.sin(a[0]*9),(a[1]+b[1])/2,(a[2]+b[2])/2-.12),v3(b[0],b[1],b[2]-.05)],.058,12,9),capM);g.add(m);return m});
  const rb=swarm(rbcGeo(),bio(RED),ed.length*2);g.add(rb);const col=new THREE.Color();for(let i=0;i<ed.length*2;i++)rb.setColorAt(i,col.set('#ffffff'));
  const liq=mesh(surf(60,60,(u,v,o)=>{const x=(u-.5)*10.6,y=(v-.5)*7.4;o.set(x,y,.03*Math.sin(x*3+y*2)+.05*noise(x*.8,y*.8,3))}),bio({c:'#e3b98c',c2:'#f0d2a8',rough:.08,wet:1,bump:.012,f:2,op:.72,sss:.6,sc:'#ff9060'}));g.add(liq);
  const mem=hx.map(h=>{const m=mesh(surf(9,30,(u,v,o)=>{cellFn(h)(.22+u*.7,v,o);o.z+=.05;o.x=mix(o.x,h.x,.07);o.y=mix(o.y,h.y,.07)},true),bio({c:'#d98a94',c2:'#e9aab0',rough:.3,wet:.7,op:.8,bump:.05,f:3}));m.visible=false;g.add(m);return m});
  const wb=swarm(wbcGeo(),bio(WBC),60),wp=[];for(let i=0;i<60;i++){const h=hx[(i*7)%hx.length];wp.push([h.x+R(-.45,.45),h.y+R(-.45,.45),R(0,6),h.d])}g.add(wb);
  const emb=mesh(blob(.24,.3,2.5,4,[1.6,.9,.9]),bio({c:'#5c0d0c',c2:'#7c1a14',rough:.35,wet:.7,bump:.06,f:6}));emb.position.set(.72,.42,.10);g.add(emb);
  let lastB=-1;
  return {g,P,DEF,cam:[[.6,-3.4,4.7],[0,.0,-.35]],shape(){cs.forEach(m=>reshape(m.geometry));const lv=Math.max(P.fluid,P.pus);liq.visible=lv>.02;liq.position.z=-1.05+1.0*lv;const m=liq.material;setC(m,P.pus>P.fluid?'#c9b45e':'#e3b98c');m.userData.u.uC2.value.copy(lin(P.pus>P.fluid?'#e9dc98':'#f3cfb4'));m.opacity=P.pus>P.fluid?.93:.62;mem.forEach((q,i)=>{q.visible=P.membrane>.03;if(q.visible){q.material.opacity=.3+.6*P.membrane;reshape(q.geometry)}});emb.visible=P.clot>.03;emb.scale.setScalar(.4+.9*P.clot);wallM.color.copy(lin('#cf8f80')).lerp(lin(P.fibrosis>.3?'#d9c0ac':'#8a5560'),Math.max(P.fibrosis*.7,P.clot*.55,P.collapse*.45));caps.forEach((q,i)=>{q.visible=!(P.wallbreak>.35&&(i*7919%100)/100<P.wallbreak*.7)});capM.color.copy(lin(P.o2<.5?'#6b3350':'#a83a34'))},
    tick(t,dt){tt=t;if(P.breathe>.02&&t-lastB>.06){lastB=t;cs.forEach(m=>reshape(m.geometry))}const hi=lin('#ff8a78'),lo=lin('#7a4a78');
      for(let i=0;i<ed.length*2;i++){const [a,b]=ed[i>>1],k=((t*.55*P.flow+(i&1)*.5+(i*37%100)/100)%1),dead=P.clot>.4&&Math.hypot((a[0]+b[0])/2-1.6,(a[1]+b[1])/2-.6)<2.1;rb.put(i,mix(a[0],b[0],k),mix(a[1],b[1],k),mix(a[2],b[2],k)-.05-.11*Math.sin(k*Math.PI)+.025,caps[i>>1].visible&&!dead?.062:0,1.2,i,k*3);rb.setColorAt(i,col.copy(lo).lerp(hi,cl(P.o2*1.15*(.4+k*.6),0,1)))}rb.done();if(rb.instanceColor)rb.instanceColor.needsUpdate=true;
      const lv=liq.position.z;for(let i=0;i<60;i++){const q=wp[i];wb.put(i,q[0]+.05*Math.sin(t*.7+i),q[1],Math.max(-q[3]*.55,P.pus>.1?lv+.02:-9)+.03*Math.sin(t+i),i<P.wbc*60?.135:0,q[2]+t*.2,i,0)}wb.done()},
    labels(){const l=[['Air sac',[-.05,.0,-.45]],['Capillary in the wall',[-1.35,-.62,.12]]];if(P.fluid>.3)l.push(['Fluid filling the sacs',[1.5,-1.1,liq.position.z+.05]]);if(P.pus>.3)l.push(['Pus: fluid, bacteria, white cells',[1.5,-1.1,liq.position.z+.05]]);if(P.wallbreak>.3)l.push(['Walls broken, sacs merged',[1.4,1.2,-.5]]);if(P.collapse>.3)l.push(['Collapsed sacs',[1.4,1.2,-.3]]);if(P.fibrosis>.3)l.push(['Thick, scarred walls',[1.4,.6,.1]]);if(P.membrane>.3)l.push(['Hyaline membrane',[-1.5,1.3,-.5]]);if(P.clot>.3)l.push(['Clot stops the blood here',[.72,.42,.35]]);return l}};
};

// the kidney's filter: capillary knot, capsule and the start of the tubule
S.nephron=function(){
  const g=new THREE.Group(),P={},DEF={flow:1,leak:0,blood:0,scler:0,crescent:0,deposits:0,mesang:0,swell:0,casts:0,dead:0,dilate:0,filtrate:1,sugar:0,wbc:0};Object.assign(P,DEF);reseed(44);
  const loopM=bio({c:'#b9473c',c2:'#d06a58',rough:.3,wet:.75,bump:.02,f:4,sss:.9,sc:'#ff4a30'}),capsM=bio({c:'#d6a48e',c2:'#e8c4b0',rough:.45,wet:.5,bump:.03,f:2.4,sss:.7}),tubM=bio({c:'#cf9480',c2:'#e2b4a0',rough:.4,wet:.6,bump:.05,f:3,sss:.7});
  const knot=new THREE.Group();g.add(knot);const curves=[];
  for(let i=0;i<15;i++){const th=R(0,TAU),ph=Math.acos(R(-.8,.95)),d=v3(Math.sin(ph)*Math.cos(th),Math.cos(ph)*.95,Math.sin(ph)*Math.sin(th)),p=[v3(-.55,.72,0).add(v3(R(-.1,.1),R(-.1,.1),R(-.1,.1)))];let c=v3(-.25,.35,0);for(let k=0;k<7;k++){const t=(k+1)/8,r=.88*Math.sin(t*Math.PI)*.9+.12;const q=d.clone().multiplyScalar(r).add(v3(R(-.26,.26),R(-.26,.26),R(-.26,.26)));if(q.length()>.95)q.setLength(.95);p.push(q)}p.push(v3(-.45,.82,.12));const cv=new THREE.CatmullRomCurve3(p);curves.push(cv);const m=mesh(new THREE.TubeGeometry(cv,64,R(.095,.125),9),loopM);knot.add(m)}
  const pod=swarm(blob(1,.35,2,3,[1,.55,1]),bio({c:'#d9b8a8',c2:'#efd8cc',rough:.45,wet:.5,bump:.05,f:5,sss:.7}),110),pp=[];for(let i=0;i<110;i++){const c=curves[i%15],t=R(.12,.88),q=c.getPoint(t),d=q.clone().normalize();q.addScaledVector(d,.10);pp.push([q,R(0,6)])}knot.add(pod);
  const dep=swarm(blob(1,.4,2,1),bio({c:'#4a3a58',c2:'#6c5a7a',rough:.6,wet:.2}),160),dq=[];for(let i=0;i<160;i++){const c=curves[i%15],q=c.getPoint(R(.05,.95));q.addScaledVector(v3(R(-1,1),R(-1,1),R(-1,1)).normalize(),.115);dq.push(q)}knot.add(dep);
  const caps=mesh(surf(46,70,(u,v,o)=>{const a=Math.PI/2+1.15+v*(TAU-2.3),b=.12+u*(Math.PI-.24),r=1.32+.04*noise(u*6,v*9,1);o.set(Math.cos(b)*r,Math.sin(b)*Math.cos(a)*r,Math.sin(b)*Math.sin(a)*r)}),capsM);caps.rotation.z=2.2;g.add(caps);
  const ves=(pts,r,m)=>{const x=mesh(tube(pts,r,40,14),m);g.add(x);return x};const aff=ves([v3(-3.4,1.5,.3),v3(-2.2,1.35,.2),v3(-1.3,1.05,.05),v3(-.55,.72,0)],.22,bio({c:'#a8433a',c2:'#c06252',rough:.4,wet:.6,bump:.03,f:3,vein:.2}));ves([v3(-2.6,2.7,-.4),v3(-1.7,1.9,-.1),v3(-1.0,1.3,.05),v3(-.45,.82,.1)],.16,bio({c:'#8e4a52',c2:'#a8646a',rough:.4,wet:.6,bump:.03,f:3}));
  const tp=[v3(1.05,-.75,0),v3(1.7,-1.2,.1),v3(2.6,-1.05,.3),v3(3.0,-.2,.2),v3(2.5,.55,0),v3(1.9,1.0,-.3),v3(2.4,1.7,-.4),v3(3.6,1.6,-.2),v3(4.6,1.1,0)],tc=new THREE.CatmullRomCurve3(tp),fr=tc.computeFrenetFrames(140,false);
  const tubFn=(k)=>(u,v,o)=>{const i=Math.min(140,Math.round(u*140)),c=tc.getPoint(u),N=fr.normals[i],B=fr.binormals[i];const a0=Math.atan2(B.z,N.z),a=a0+.95+v*(TAU-1.9),c1=k?1:1-.0*P.dead,r=(k?.42:.25*c1+.05*Math.abs(Math.sin(u*70))*Math.abs(Math.sin(a*3))*(1-P.dead)+.08*P.dead*(.5+.5*noise(u*30,a*2,1)))*(1+.45*P.dilate);o.copy(c).addScaledVector(N,Math.cos(a)*r).addScaledVector(B,Math.sin(a)*r)};
  const t0=mesh(surf(140,30,tubFn(0)),tubM),t1=mesh(surf(140,30,tubFn(1)),bio({c:'#c98a78',c2:'#dba896',rough:.55,wet:.3,bump:.03,f:3,vein:.4}));g.add(t0,t1);const lip=[0,1].map(s=>{const m=mesh(surf(140,3,(u,v,o)=>{const a=v3(),b=v3();tubFn(0)(u,s,a);tubFn(1)(u,s,b);o.copy(a).lerp(b,v)}),tubM);g.add(m);return m});
  const rb=swarm(rbcGeo(),bio(RED),120);g.add(rb);const affC=new THREE.CatmullRomCurve3([v3(-3.4,1.5,.3),v3(-2.2,1.35,.2),v3(-1.3,1.05,.05),v3(-.55,.72,0)]);
  const prot=swarm(blob(1,.35,2,2),bio({c:'#dcb964',c2:'#f0d898',rough:.35,wet:.6,sss:.6}),110),fil=swarm(new THREE.SphereGeometry(1,8,6),bio({c:'#e8d27a',c2:'#f6eab0',op:.75,wet:1,rough:.1}),200),leakR=swarm(rbcGeo(),bio(RED),40);g.add(prot,fil,leakR);const fp=[];for(let i=0;i<200;i++)fp.push([v3(R(-1,1),R(-1,1),R(-1,1)).normalize(),rnd(),R(-.13,.13),R(-.13,.13)]);
  const cres=mesh(surf(26,40,(u,v,o)=>{const a=Math.PI/2+1.2+v*2.2,b=.5+u*2.0,w=Math.sin(v*Math.PI)*Math.sin(u*Math.PI),r=1.27-.42*w*P.crescent;o.set(Math.cos(b)*r,Math.sin(b)*Math.cos(a)*r,Math.sin(b)*Math.sin(a)*r)}),bio({c:'#c79a86',c2:'#e0beaa',rough:.5,wet:.35,bump:.16,f:4,sss:.6}));cres.rotation.z=2.2;g.add(cres);
  const cast=swarm(blob(1,.22,1.8,3,[1.7,1,1]),bio({c:'#8a5b3a',c2:'#a97b52',rough:.6,wet:.3,bump:.12,f:5}),16);g.add(cast);const wb=swarm(wbcGeo(),bio(WBC),26);g.add(wb);
  return {g,P,DEF,cam:[[.7,.9,6.6],[.55,.15,0]],shape(){knot.scale.setScalar((1-.34*P.scler)*(1+.14*P.swell));loopM.color.copy(lin('#b9473c')).lerp(lin('#cdb29e'),P.scler*.85).lerp(lin('#7a1a18'),P.blood*.4);loopM.userData.u.uC2.value.copy(lin('#d06a58')).lerp(lin('#dcc8b6'),P.scler*.85);cres.visible=P.crescent>.04;if(cres.visible)reshape(cres.geometry);reshape(t0.geometry);reshape(t1.geometry);lip.forEach(m=>reshape(m.geometry));tubM.userData.u.uBad.value=P.dead;tubM.color.copy(lin('#cf9480')).lerp(lin('#a58a72'),P.dead*.6);
      for(let i=0;i<110;i++){const q=pp[i],gone=i<P.leak*66||i<P.scler*100;pod.put(i,q[0].x,q[0].y,q[0].z,gone?0:.11,q[1],q[1],0)}pod.done();for(let i=0;i<160;i++){const q=dq[i];dep.put(i,q.x,q.y,q.z,i<P.deposits*160?R(.03,.055):0)}dep.done();for(let i=0;i<16;i++){const u=.12+i*.055,c=tc.getPoint(u),d=tc.getTangent(u);cast.put(i,c.x,c.y,c.z,i<P.casts*16?.20*(1+.4*P.dilate):0,0,0,Math.atan2(d.y,d.x))}cast.done()},
    tick(t,dt){for(let i=0;i<120;i++){const inA=i<34,k=((t*(inA?.35:.16)*P.flow+i*.0719)%1);let q;if(inA){q=affC.getPoint(k);rb.put(i,q.x+R(-.04,.04)*0+.09*Math.sin(i*2.1),q.y+.09*Math.cos(i*1.7),q.z+.23,.105,t+i,i,0)}else{q=curves[i%15].getPoint(k).multiplyScalar(knot.scale.x);const d=q.clone().normalize();rb.put(i,q.x+d.x*.07,q.y+d.y*.07,q.z+d.z*.07,P.scler>.7?0:.075,i,i*2,t)}}rb.done();
      const go=(m,n,s,amt,sp,o)=>{for(let i=0;i<n;i++){const f=fp[(i+o)%200],k=(f[1]+t*sp)%1;let q;if(k<.3){const r=.95+.27*k/.3;q=f[0].clone().multiplyScalar(r)}else if(k<.42){q=f[0].clone().multiplyScalar(1.22).lerp(tp[0],(k-.3)/.12)}else{q=tc.getPoint((k-.42)/.58);q.x+=f[2];q.y+=f[3]}m.put(i,q.x,q.y,q.z,i<amt*n?s:0,i+t,i,0)}m.done()};go(fil,200,.026+.012*P.sugar,P.filtrate*P.flow,.05,0);go(prot,110,.055,P.leak,.045,40);go(leakR,40,.095,P.blood,.045,90);
      for(let i=0;i<26;i++){const c=curves[i%15].getPoint(.2+(i*.13)%.6),d=c.clone().normalize();wb.put(i,c.x+d.x*.17,c.y+d.y*.17,c.z+d.z*.17,i<P.wbc*26?.16:0,t*.2+i,i,0)}wb.done()},
    labels(){const l=[['Capillary knot (glomerulus)',[.1,.3,.95]],['Capsule',[.55,-1.18,.55]],['Blood arriving',[-2.5,1.6,.4]],['Tubule: filtrate becomes urine',[2.95,-.3,.6]]];if(P.leak>.3)l.push(['Protein slipping through',[1.5,-1.0,.5]]);if(P.blood>.3)l.push(['Red cells in the filtrate',[2.1,-1.5,.4]]);if(P.deposits>.3)l.push(['Immune deposits',[-.5,-.4,.85]]);if(P.scler>.3)l.push(['Scarred, closed loops',[-.4,-.35,.75]]);if(P.crescent>.3)l.push(['Crescent of cells crushing the knot',[-.6,-.95,.75]]);if(P.casts>.3)l.push(['Cast blocking the tubule',[2.5,.6,.4]]);if(P.dead>.3)l.push(['Tubule cells dying',[1.9,1.0,.2]]);return l}};
};

// two nerve endings and the gap between them
S.synapse=function(q){
  const g=new THREE.Group(),P={},DEF={release:.7,receptors:1,block:0,vesicles:1,reuptake:1,enzyme:1,firing:.6,plaque:0,toxin:0,dead:0};Object.assign(P,DEF);reseed(71);
  const preM=bio({c:'#c9a27e',c2:'#dfc3a2',rough:.4,wet:.5,bump:.04,f:2.2,sss:.7,sc:'#ff8a50'}),postM=bio({c:'#b98476',c2:'#d0a294',rough:.42,wet:.5,bump:.05,f:2.2,sss:.7});
  const prof=v=>{const y=v*3.6;const r=y<.25?1.62*Math.sqrt(y/.25)*.98+.02:y<1.5?1.62-.06*(y-.25):mix(1.545,.46,sm(1.5,2.7,y));return [r,y+.32]};
  const pre=mesh(surf(70,70,(u,v,o)=>{const [r,y]=prof(u),a=1.0+v*(TAU-2.0)+.57-.0,k=r*(1+.03*noise(Math.cos(a)*2,y*2,Math.sin(a)*2))*(1-.25*P.dead);o.set(Math.cos(a)*k,y,Math.sin(a)*k)}),preM);pre.rotation.y=-.55;g.add(pre);
  const pre2=mesh(surf(70,70,(u,v,o)=>{const [r,y]=prof(u),a=1.0+v*(TAU-2.0)+.57,k=Math.max(.01,r-.09)*(1-.25*P.dead);o.set(Math.cos(a)*k,y+(u<.12?.08:0),Math.sin(a)*k)}),preM);pre2.rotation.y=-.55;g.add(pre2);
  const post=mesh(surf(70,90,(u,v,o)=>{const r=u*3.3,a=v*TAU,y=-.12-.10*Math.pow(r/1.7,2)-.55*Math.pow(Math.max(0,r-1.75),1.6)+.05*noise(Math.cos(a)*r*1.4,2,Math.sin(a)*r*1.4)-.13*Math.pow(Math.max(0,Math.sin(r*7)),2)*(r<1.6?1:0)*(q&&q.kind==='muscle'?1:0);o.set(Math.cos(a)*r,y,Math.sin(a)*r)},true),postM);g.add(post);
  const vesM=bio({c:'#d8b25c',c2:'#f0d692',rough:.25,wet:.8,bump:.02,f:4,sss:.8,sc:'#ffb040'}),ves=swarm(blob(1,.08,2,3),vesM,54),vp=[];for(let i=0;i<54;i++){const a=R(0,TAU),r=Math.sqrt(rnd())*1.2;vp.push([Math.cos(a)*r,R(.75,2.0),Math.sin(a)*r,R(.13,.17),rnd()])}g.add(ves);
  const mito=swarm(blob(1,.12,1.6,3,[1.9,1,1]),bio({c:'#a8604a',c2:'#c6826a',rough:.4,wet:.5,bump:.10,f:6}),3);mito.put(0,.1,2.5,-.1,.2,0,.5,1.2);mito.put(1,-.35,2.15,-.5,.2,.4,0,.7);mito.put(2,.45,2.05,-.6,.19,0,1,.2);mito.done();g.add(mito);
  const nt=swarm(new THREE.SphereGeometry(1,10,8),bio({c:'#f2c84a',c2:'#ffe08a',rough:.2,wet:.8,glow:.35,glowC:'#ffb020',sss:.8}),360),np=[];for(let i=0;i<360;i++){const a=R(0,TAU),r=Math.sqrt(rnd())*1.42;np.push([Math.cos(a)*r,Math.sin(a)*r,rnd(),R(-.2,.2)])}g.add(nt);
  const recM=bio({c:'#5f8fa8',c2:'#93b9c8',rough:.35,wet:.6,bump:.05,f:6,sss:.4,sc:'#60a0c0'}),rec=swarm(surf(10,14,(u,v,o)=>{const a=v*TAU,r=.55+.35*Math.sin(u*Math.PI)*(1+.25*Math.cos(a*5));o.set(Math.cos(a)*r*(1-.0*u),(u-.5)*2.2,Math.sin(a)*r)},true),recM,46),rp=[];for(let i=0;i<46;i++){const a=i*2.39996,r=1.46*Math.sqrt((i+.5)/46);rp.push([Math.cos(a)*r,Math.sin(a)*r])}g.add(rec);
  const ab=swarm(abGeo(),bio({c:'#a8485a',c2:'#cc7080',rough:.4,wet:.5,bump:.06,f:6}),46);g.add(ab);
  const pump=swarm(blob(1,.15,2,3,[.7,1.2,.7]),bio({c:'#7f9a5c',c2:'#a8bd84',rough:.4,wet:.5,bump:.05,f:5}),8);for(let i=0;i<8;i++){const a=i*.62-.9+1.6;pump.put(i,Math.cos(a)*1.62,.52,Math.sin(a)*1.62,.13)}pump.done();g.add(pump);
  const plq=mesh(blob(.8,.6,2.4,5,[1.2,.35,1]),bio({c:'#8c7a62',c2:'#b8a486',rough:.7,wet:.15,bump:.2,f:5,fibre:.2}));plq.position.set(.4,.10,.6);g.add(plq);
  return {g,P,DEF,cam:[[1.2,1.25,6.4],[0,.95,0]],shape(){reshape(pre.geometry);reshape(pre2.geometry);preM.userData.u.uBad.value=P.dead;plq.visible=P.plaque>.04;plq.scale.setScalar(.3+.8*P.plaque);for(let i=0;i<46;i++){const on=((i*29)%46)<P.receptors*46,b=((i*17)%46)<P.block*46;rec.put(i,rp[i][0],-.03,rp[i][1],on?.10:0,0,i,0);ab.put(i,rp[i][0],.22,rp[i][1],b?.18:0,0,i,Math.PI)}rec.done();ab.done()},
    tick(t,dt){const beat=(t*.9)%1;for(let i=0;i<54;i++){const v=vp[i],on=i<P.vesicles*54,dock=i%5===0&&P.release>.05&&P.toxin<.5,k=dock?((t*.35*(.4+P.release)+v[4])%1):0;const y=dock?mix(v[1],.50,sm(0,.75,k)):v[1]+.03*Math.sin(t+i);ves.put(i,v[0]+.02*Math.sin(t*.8+i),y,v[2],on?v[3]*(dock&&k>.8?1-(k-.8)*4:1):0,i,t*.1,0)}ves.done();
      for(let i=0;i<360;i++){const n=np[i],k=(n[2]+t*(.42))%1,on=i<360*P.release*P.vesicles*(1-P.toxin)*(1+.6*(1-P.reuptake)+.6*(1-P.enzyme))*.62;let y=mix(.30,.03,Math.min(1,k*1.35)),x=n[0]+n[3]*k*.5,z=n[1];if(P.block>.5)y=mix(.30,.18,k);nt.put(i,x,y+.02*Math.sin(i+t*5),z,on?.026*(1+.2*Math.sin(i)):0)}nt.done();
      const hit=P.release*P.vesicles*(1-P.toxin)*P.receptors*(1-P.block);postM.userData.u.uGlow.value=.38*hit*P.firing*Math.pow(.5+.5*Math.sin(t*(3+6*P.firing)),3);preM.userData.u.uGlow.value=.16*P.firing*Math.pow(.5+.5*Math.sin(t*(3+6*P.firing)+1.2),3)},
    labels(){const l=[['Sending nerve ending',[-.6,2.6,.5]],['Vesicles full of transmitter',[.35,1.35,.7]],['Receptors',[-.9,.05,1.25]],[q&&q.kind==='muscle'?'Muscle fibre':'Receiving cell',[1.9,-.35,1.2]]];if(P.block>.3)l.push(['Antibodies block the receptors',[.7,.3,1.2]]);if(P.vesicles<.5)l.push(['Few vesicles left',[-.1,1.7,.9]]);if(P.plaque>.3)l.push(['Protein plaque in the gap',[.7,.25,1.2]]);if(P.toxin>.5)l.push(['Release is blocked',[0,.55,1.3]]);return l}};
};

// a nerve cell with its insulated axon
S.neuron=function(){
  const g=new THREE.Group(),P={},DEF={myelin:1,fire:.5,swell:0,dead:0,amyloid:0,tangles:0,lewy:0,wbc:0,calcium:0,germs:0,sync:0};Object.assign(P,DEF);reseed(83);
  const cm=bio({c:'#c9a58c',c2:'#e2c6ae',rough:.42,wet:.5,bump:.05,f:2.4,sss:.7,sc:'#ff9060',glowC:'#ffd060'}),mm=bio({c:'#e6d8bc',c2:'#f4ebd8',rough:.32,wet:.55,bump:.03,f:2.4,sss:.6,sc:'#ffd090'}),axM=bio({c:'#c79a80',c2:'#dab49c',rough:.4,wet:.5,bump:.03,f:3,sss:.7,glowC:'#ffd060'});
  const soma=mesh(blob(.92,.28,1.3,5,[1.1,.95,.95]),cm);soma.position.x=-2.5;g.add(soma);const branch=(p,d,r,n)=>{if(n<0||r<.012)return;const pts=[p.clone()];let c=p.clone(),dd=d.clone();for(let i=0;i<4;i++){dd.add(v3(R(-.3,.3),R(-.3,.3),R(-.3,.3))).normalize();c=c.clone().addScaledVector(dd,.42*(n+2)/4);pts.push(c)}const cv=new THREE.CatmullRomCurve3(pts),fr=cv.computeFrenetFrames(26,false);const m=mesh(surf(26,9,(u,v,o)=>{const i=Math.min(26,Math.round(u*26)),a=v*TAU,k=mix(r,r*.62,u)*(1+.12*noise(u*9,a,r*40));o.copy(cv.getPoint(u)).addScaledVector(fr.normals[i],Math.cos(a)*k).addScaledVector(fr.binormals[i],Math.sin(a)*k)},true),cm);g.add(m);branch(c,dd.clone().add(v3(R(-.8,.8),R(-.8,.8),R(-.8,.8))).normalize(),r*.62,n-1);branch(c,dd.clone().add(v3(R(-.8,.8),R(-.8,.8),R(-.8,.8))).normalize(),r*.55,n-1)};
  [[-1,.5,.2],[-.9,-.55,.3],[-.2,1,-.2],[-.1,-1,.1],[-.6,.1,.9],[-.7,.2,-.8],[.2,.8,.55]].forEach(d=>{const n=v3(...d).normalize();branch(v3(-2.5,0,0).addScaledVector(n,.75),n,.20,3)});
  const ax=new THREE.CatmullRomCurve3([v3(-1.75,-.05,0),v3(-.8,-.15,.1),v3(.6,.05,.15),v3(2.2,-.12,.05),v3(3.8,.1,.1),v3(5.6,0,0)]),axm=mesh(new THREE.TubeGeometry(ax,120,.115,12),axM);g.add(axm);
  const segs=[];for(let i=0;i<5;i++){const a=.13+i*.175,b=a+.158,fr=ax.computeFrenetFrames(200,false);const m=mesh(surf(46,30,(u,v,o)=>{const t=mix(a,b,u),k=Math.min(200,Math.round(t*200)),e=Math.pow(Math.sin(cl(u*1.04-.02,0,1)*Math.PI),.28),loss=1-P.myelin,n=noise(u*5+i*3,v*4,i),n2=noise(u*13,v*9+i,3),an=v*TAU;let r=.125+.21*e*(1-loss*cl(.75+1.1*n,0,1));r+=.07*loss*n2*(loss<.95?1:0);o.copy(ax.getPoint(t)).addScaledVector(fr.normals[k],Math.cos(an)*r).addScaledVector(fr.binormals[k],Math.sin(an)*r)},true),mm);segs.push(m);g.add(m)}
  const wb=swarm(wbcGeo(),bio(WBC),18),fl=swarm(blob(1,.5,2.5,2),mm,40),am=swarm(blob(1,.6,2.6,4),bio({c:'#8e7a5e',c2:'#b5a07c',rough:.7,wet:.15,bump:.2,f:5}),7),lw=swarm(blob(1,.1,2,3),bio({c:'#a2506a',c2:'#c67a8e',rough:.4,wet:.5}),4),tg=new THREE.Group();g.add(wb,fl,am,lw,tg);const tm=bio({c:'#3d2f3a',c2:'#5c4a58',rough:.6,wet:.2});for(let i=0;i<16;i++){const p=[];let c=v3(-2.5+R(-.5,.5),R(-.45,.45),.55+R(-.1,.35));for(let k=0;k<4;k++){p.push(c);c=c.clone().add(v3(R(-.35,.35),R(-.3,.3),R(-.1,.12)))}tg.add(mesh(tube(p,.028,18,5),tm))}
  const gm=swarm(blob(1,.05,2,2),bio({c:'#7a8f58',c2:'#a2b57c',rough:.5}),60);g.add(gm);const amp=[];for(let i=0;i<7;i++)amp.push([R(-4.2,.5),R(-1.7,1.7),R(-.6,1.2),R(.22,.42)]);const gp=[];for(let i=0;i<60;i++)gp.push([R(-4,5),R(-1.6,1.6),R(-.8,1.2)]);
  const spark=swarm(new THREE.SphereGeometry(1,12,10),bio({c:'#ffe9a0',c2:'#fff6d0',glow:1.6,glowC:'#ffd050',op:.85}),6);g.add(spark);
  return {g,P,DEF,cam:[[-.7,1.9,8.8],[-.75,0,0]],shape(){segs.forEach(m=>reshape(m.geometry));soma.scale.setScalar((1+.28*P.swell)*(1-.34*P.dead));cm.userData.u.uBad.value=P.dead;axM.userData.u.uBad.value=P.dead*.8;cm.color.copy(lin('#c9a58c')).lerp(lin('#6e5a58'),P.dead*.8);tg.visible=P.tangles>.05;tg.children.forEach((c,i)=>c.visible=i<P.tangles*16);for(let i=0;i<7;i++)am.put(i,...amp[i].slice(0,3),i<P.amyloid*7?amp[i][3]:0,i,i,0);am.done();for(let i=0;i<4;i++)lw.put(i,-2.5+[.3,-.3,.05,-.1][i],[.25,-.2,-.35,.3][i],.72,i<P.lewy*4?[.24,.19,.16,.13][i]:0);lw.done()},
    tick(t,dt){const sp=.55+1.6*P.sync,loss=1-P.myelin;for(let i=0;i<6;i++){let k=(t*sp*.34+i/6*(P.sync>.4?1:.0)+(P.sync>.4?0:i*2))%1.3;const on=P.fire>.05&&(P.sync>.4||i===0),fade=loss>.4?1-sm(.18,.5,k)*loss:1;if(k>1)k=1;const q=ax.getPoint(k);spark.put(i,q.x,q.y,q.z,on&&fade>.05?(loss>.4||true?.17:.2)*fade*(k>=1?0:1):0)}spark.done();cm.userData.u.uGlow.value=P.fire*.35*Math.pow(.5+.5*Math.sin(t*(2.2+9*P.sync)),4)+.25*P.calcium;axM.userData.u.uGlow.value=.12*P.fire;
      for(let i=0;i<18;i++){const q=ax.getPoint(.15+((i*.11)%.75)),a=i*2.4;wb.put(i,q.x+.1*Math.sin(t*.4+i),q.y+Math.cos(a)*(.42+.06*Math.sin(t+i)),q.z+Math.sin(a)*.42,i<P.wbc*18?.21:0,t*.25+i,i,0)}wb.done();for(let i=0;i<40;i++){const q=ax.getPoint(.13+((i*.137)%.85)),a=i*1.9,d=.36+((i*.07+t*.03)%.5);fl.put(i,q.x,q.y+Math.cos(a)*d,q.z+Math.sin(a)*d,loss>.15&&i<loss*40?.05:0,i,t*.3,0)}fl.done();for(let i=0;i<60;i++){const q=gp[i];gm.put(i,q[0],q[1],q[2]+.1*Math.sin(t+i),i<P.germs*60?.085:0,0,0,0)}gm.done()},
    labels(){const l=[['Cell body',[-2.4,.75,.6]],['Dendrites: incoming signals',[-3.6,1.1,.4]],['Axon: outgoing signal',[4.9,.15,.15]]];if(P.myelin>.5)l.push(['Myelin insulation',[1.3,.4,.35]]);else l.push(['Myelin stripped off',[1.3,.45,.35]]);if(P.wbc>.3)l.push(['Immune cells attacking',[2.3,.75,.4]]);if(P.tangles>.3)l.push(['Tau tangles',[-2.6,-.4,.95]]);if(P.amyloid>.3)l.push(['Amyloid plaque',[amp[0][0],amp[0][1]+.35,amp[0][2]]]);if(P.lewy>.3)l.push(['Lewy body',[-2.2,.3,.95]]);if(P.dead>.4)l.push(['Dying nerve cell',[-2.5,-.8,.5]]);return l}};
};

// striped muscle fibres, heart or skeletal, with their capillaries
S.muscle=function(q){
  const heart=!q||q.kind!=='skeletal',g=new THREE.Group(),P={},DEF={beat:heart?.7:.25,ischemia:0,dead:0,wbc:0,fibrosis:0,thick:0,thin:0,torn:0,disarray:0,leak:0,germs:0,edema:0,fat:0,flow:1};Object.assign(P,DEF);reseed(heart?91:92);
  const fm=bio({c:heart?'#a63c33':'#9c332c',c2:heart?'#c25f4e':'#bb5244',rough:.4,wet:.5,bump:.03,f:2,sss:.7,sc:'#ff4a30',bad:'#b0a07c'});fm.userData.stripe=1;
  const ob=fm.onBeforeCompile;fm.onBeforeCompile=s=>{ob(s);s.fragmentShader=s.fragmentShader.replace('vec3 dn_=fwidth(normal);','float st_=smoothstep(-.25,.35,sin(vL.x*'+(heart?'46.':'52.')+'+a_.r*2.))*(1.-smoothstep(.06,.2,length(fwidth(vL))));diffuseColor.rgb*=1.-.26*st_*(1.-uBad);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.25,1.1,1.05),(1.-st_)*.5*(1.-uBad));normal=normalize(normal+vec3(0.));vec3 dn_=fwidth(normal);')};fm.customProgramCacheKey=()=>'sfbiostripe'+heart;
  const rows=[],ms=[];for(let r=0;r<4;r++)for(let c=-3;c<=3;c++){const y=(c+(r&1?.5:0))*.86,z=-r*.74;rows.push({y,z,i:rows.length,ph:R(0,6),br:heart&&rnd()<.55&&c<3})}
  let sq=0;const fib=h=>(u,v,o)=>{const x=(u-.5)*7.4,a=v*TAU,n=noise(x*.5+h.ph,h.y,h.z);let r=.38*(1+.32*P.thick)*(1-.42*P.thin)*(1+.10*sq)*(1+.06*Math.sin(x*1.1+h.ph));const gone=P.fibrosis>.05&&(h.i*37%100)/100<P.fibrosis*.62;if(gone)r*=.42;const tear=P.torn>.05&&(h.i*53%100)/100<P.torn*.7?Math.exp(-Math.pow((x-.6*Math.sin(h.ph*3))/.42,2)):0;r*=1-.93*tear;r*=1+.05*Math.cos(a*3+x*.6);
    const dis=P.disarray*.7*Math.sin(x*.8+h.ph*2);let bx=0;o.set(x*(1-.05*sq),h.y*(1+.16*P.edema)+.10*n+Math.sin(a)*r+dis,h.z*(1+.1*P.edema)+.08*noise(x*.6,h.ph,1)+Math.cos(a)*r)};
  rows.forEach(h=>{const m=mesh(surf(90,20,fib(h),true),fm);g.add(m);ms.push(m)});
  if(heart)rows.filter(h=>h.br).forEach(h=>{const x0=R(-2.4,1.6),m=mesh(tube([v3(x0,h.y,h.z),v3(x0+.35,h.y+.25,h.z+.05),v3(x0+.8,h.y+.62,h.z+.02),v3(x0+1.15,h.y+.86,h.z)],.24,24,14),fm);g.add(m)});
  const disc=swarm(new THREE.CylinderGeometry(1,1,.12,20),bio({c:'#6c1d1a',c2:'#7f2a24',rough:.4,wet:.4}),heart?44:0);if(heart){for(let i=0;i<44;i++){const h=rows[i%28];disc.put(i,-3+((i*1.37)%6),h.y+.10*noise((-3+((i*1.37)%6))*.5+h.ph,h.y,h.z),h.z,.392,0,0,Math.PI/2,.3)}disc.done();g.add(disc)}
  const nuc=swarm(blob(1,.12,1.6,3,[1.8,.8,.7]),bio({c:'#5a3560',c2:'#7c5484',rough:.45,wet:.4,sss:.5}),40),npz=[];for(let i=0;i<40;i++){const h=rows[(i*5)%28],a=heart?R(-.6,.9):R(-.4,1.2);npz.push([R(-3.2,3.2),h,a])}g.add(nuc);
  const capM=bio({c:'#b04a40',c2:'#c86c5c',rough:.3,wet:.7,op:.72,sss:.8,bump:.01,f:3}),cl_=[-1.75,-.05,1.65].map((y,i)=>{const c=new THREE.CatmullRomCurve3([v3(-3.8,y+.4,.34),v3(-1.6,y+.52,.44),v3(.4,y+.36,.40),v3(2.1,y+.52,.44),v3(3.8,y+.42,.34)]);const m=mesh(new THREE.TubeGeometry(c,70,.135,12),capM);g.add(m);return c}),rb=swarm(rbcGeo(),bio(RED),48);g.add(rb);
  const col=[],cm=bio({c:'#ddd0bc',c2:'#f0e8da',rough:.5,wet:.3,bump:.03,f:3,fibre:.8,sss:.5});for(let i=0;i<70;i++){const y=R(-2.9,2.9),z=R(-1.4,.45),x=R(-2.6,2.6),p=[];let c=v3(x-1.4,y,z);for(let k=0;k<5;k++){p.push(c);c=c.clone().add(v3(R(.35,.8),R(-.28,.28),R(-.18,.18)))}const m=mesh(tube(p,R(.03,.07),24,6),cm);m.visible=false;g.add(m);col.push(m)}
  const wb=swarm(wbcGeo(),bio(WBC),30),wp=[];for(let i=0;i<30;i++)wp.push([R(-3,3),R(-2.6,2.6),R(.3,.62)]);g.add(wb);const lk=swarm(blob(1,.2,2,2),bio({c:'#8c4a34',c2:'#b0705a',rough:.3,wet:.7}),120),lp=[];for(let i=0;i<120;i++){const h=rows[i%14];lp.push([.6*Math.sin(h.ph*3)+R(-.6,.6),h.y+R(-.4,.4),h.z+.3,rnd()])}g.add(lk);
  const drop=swarm(new THREE.SphereGeometry(1,14,12),bio({c:'#ecd89a',c2:'#f8ecc6',rough:.15,wet:1,op:.92,sss:.7,sc:'#ffc050'}),46);g.add(drop);const dp=[];for(let i=0;i<46;i++)dp.push([R(-3.2,3.2),R(-2.6,2.6),R(.25,.5),R(.12,.3)]);let la=0;
  return {g,P,DEF,cam:[[1.3,1.1,6.4],[0,0,-.2]],shape(){ms.forEach(m=>reshape(m.geometry));fm.userData.u.uBad.value=P.dead;fm.color.copy(lin(heart?'#a63c33':'#9c332c')).lerp(lin('#6a4654'),P.ischemia*.75).lerp(lin('#b79a80'),P.dead*.6);col.forEach((c,i)=>c.visible=i<P.fibrosis*70);capM.color.copy(lin(P.flow<.4?'#6b4a5c':'#b04a40'));for(let i=0;i<46;i++)drop.put(i,...dp[i].slice(0,3),i<P.fat*46?dp[i][3]:0);drop.done()},
    tick(t,dt){const w=(t*1.13)%1,b=w<.16?w/.16:w<.42?1-(w-.16)/.26:0,n=P.beat*b*(1-P.dead*.9)*(1-P.ischemia*.6);if(Math.abs(n-sq)>.004&&t-la>.03){sq=n;la=t;g.scale.set(1-.05*n,1+.035*n,1+.035*n)}
      for(let i=0;i<48;i++){const c=cl_[i%3],k=(t*.13*P.flow+i*.0625)%1,q=c.getPoint(k);rb.put(i,q.x,q.y,q.z+.02,(P.flow<.06&&k>.45)?0:.112,1.57,i,t*.5)}rb.done();for(let i=0;i<40;i++){const [x,h,a]=npz[i];nuc.put(i,x,h.y+.10*noise(x*.5+h.ph,h.y,h.z)+Math.sin(a)*.37,h.z+Math.cos(a)*.37,P.dead>.5&&i<P.dead*40?0:.115)}nuc.done();for(let i=0;i<30;i++){const q=wp[i];wb.put(i,q[0]+.15*Math.sin(t*.3+i),q[1]+.1*Math.cos(t*.25+i*2),q[2],i<P.wbc*30?.2:0,t*.2+i,i,0)}wb.done();for(let i=0;i<120;i++){const q=lp[i],k=(q[3]+t*.14)%1;lk.put(i,q[0]+k*.4*Math.sin(i),q[1]+k*.4*Math.cos(i),q[2]+k*1.5,i<P.leak*120?.05*Math.sin(k*3.14):0)}lk.done()},
    labels(){const l=[[heart?'Heart muscle cells':'Muscle fibres',[-1.4,1.05,.45]],['Capillary',[1.7,-.02+.4,.55]]];if(heart)l.push(['Junctions that pass the beat on',[.25,-.75,.42]]);if(P.ischemia>.3)l.push(['Starved of oxygen',[-.3,-1.6,.45]]);if(P.dead>.3)l.push(['Dead cells: stripes and nuclei lost',[-.3,-1.6,.45]]);if(P.fibrosis>.3)l.push(['Collagen scar',[1.2,1.6,.5]]);if(P.wbc>.3)l.push(['Inflammatory cells',[wp[1][0],wp[1][1],.85]]);if(P.torn>.3)l.push(['Torn membranes',[.3,.1,.5]]);if(P.leak>.3)l.push([heart?'Troponin leaking out':'Myoglobin, potassium and CK leaking out',[.4,.7,1.3]]);if(P.fat>.3)l.push(['Fat replacing muscle',[dp[0][0],dp[0][1],dp[0][2]+.2]]);if(P.thick>.4)l.push(['Thickened cells',[1.5,-1.4,.5]]);return l}};
};
// ---------- stage: same renderer as the body, its own light and camera ----------
let bgT=null;
function open(kind,arg){
  const V=SFBody.V;if(!V.ren||!S[kind])return null;if(V.micro)V.micro.close();
  const sc=new THREE.Scene(),cam=new THREE.PerspectiveCamera(34,V.cam.aspect,.05,60);sc.environment=V.sc.environment;
  if(!bgT){const c=document.createElement('canvas');c.width=128;c.height=256;const x=c.getContext('2d'),g=x.createRadialGradient(64,112,8,64,128,170);g.addColorStop(0,'#5b2620');g.addColorStop(.45,'#30110f');g.addColorStop(1,'#0c0506');x.fillStyle=g;x.fillRect(0,0,128,256);bgT=new THREE.CanvasTexture(c);bgT.encoding=THREE.sRGBEncoding}
  sc.background=bgT;sc.fog=new THREE.FogExp2(lin('#2a0f0d').getHex(),.030);
  const key=new THREE.DirectionalLight(0xfff0e2,1.2);key.position.set(3.5,5.5,6);key.castShadow=true;key.shadow.mapSize.set(SFBody.phone()?1024:1536,SFBody.phone()?1024:1536);Object.assign(key.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:.5,far:18});key.shadow.bias=-.0006;key.shadow.normalBias=.02;key.shadow.radius=3;sc.add(key);
  const rim=new THREE.DirectionalLight(0xff9a80,.55);rim.position.set(-4,2,-5);sc.add(rim);
  const o=S[kind](arg||{});sc.add(o.g);const ctl=new THREE.OrbitControls(cam,V.ren.domElement);ctl.enableDamping=true;ctl.dampingFactor=.09;ctl.minDistance=1.6;ctl.maxDistance=14;ctl.enablePan=false;const was=V.ctl.enabled;V.ctl.enabled=false;
  const place=()=>{const a=cam.aspect,k=a<1?Math.min(2.1,1/Math.max(.45,a*.98)):1;const [p,t]=o.cam;ctl.target.set(...t);cam.position.set(t[0]+(p[0]-t[0])*k,t[1]+(p[1]-t[1])*k,t[2]+(p[2]-t[2])*k);ctl.update()};place();
  const T=Object.assign({},o.DEF);let time=0,wait=0,firstDone=false;
  const m=V.micro={kind,arg,o,cam,sc,place,busy:false,
    set(q,now){const n=Object.assign({},o.DEF,q||{});for(const k in o.DEF)T[k]=+n[k]||0;if(now){Object.assign(o.P,T);o.shape();firstDone=true}},
    frame(dt,live){if(live)time+=dt*(typeof anatSpeed==='number'?anatSpeed:1);let ch=!firstDone;for(const k in T){const d=T[k]-o.P[k];if(Math.abs(d)>.002){o.P[k]+=d*Math.min(1,dt*1.7);if(Math.abs(T[k]-o.P[k])<=.002)o.P[k]=T[k];ch=true}}wait+=dt;m.busy=ch;if(ch&&(wait>.045||!firstDone)){o.shape();wait=0;firstDone=true}o.tick(time,live?dt:0);ctl.update();V.ren.shadowMap.needsUpdate=true;V.ren.render(sc,cam)},
    labels(){const r=V.ren.domElement,w=r.clientWidth,h=r.clientHeight,p=v3();return o.labels().map(([t,q])=>{p.set(...q).project(cam);return {t,x:(p.x*.5+.5)*w,y:(-p.y*.5+.5)*h,on:p.z<1&&Math.abs(p.x)<1&&Math.abs(p.y)<1}})},
    close(){ctl.dispose();sc.traverse(x=>{if(x.geometry)x.geometry.dispose();if(x.material)x.material.dispose()});if(V.ctl)V.ctl.enabled=was;V.micro=null;SFBody.dirty(true)}};
  m.set({},true);return m;
}
window.SFScenes={S,open,bio,mesh,surf,reshape,blob,swarm,tube,iso,noise,fbm,rbcGeo,wbcGeo,plateletGeo,rodGeo,spikeGeo,abGeo,R,reseed,rnd,cl,sm,mix,v3,lin,setC,TAU,RED,WBC,PLT,FIBRIN};
})();
