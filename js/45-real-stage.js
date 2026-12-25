// ==================== REAL-LOOKING STAGE FOR CHEMISTRY, PHYSICS, ENGINEERING AND IMPORTED MODELS ====================
// One live stage with measured light, real textures and refracting glass. Scenes register themselves in SFReal.scenes
// (js/46 chemistry, js/47 physics, js/48 engineering). Assets are CC0: Poly Haven (lab glassware, cannon, surfaces,
// sky) and the Smithsonian Institution (Space Shuttle Discovery, Apollo 11 command module).
(function(){
'use strict';
const DIR='./models/real/',V='?v=1',scenes={},P={};
let W=null;
const lin=c=>new THREE.Color(c).convertSRGBToLinear(),clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t;
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rng(s){return()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

// ---------- shared assets ----------
const glbs={},texs={};
// the desktop app's security policy lets pictures load from memory but not through fetch, so textures inside a model use plain images
const reader=()=>new THREE.GLTFLoader().register(q=>{q.textureLoader=new THREE.TextureLoader(q.options.manager);q.textureLoader.setCrossOrigin(q.options.crossOrigin);return {name:'SF_plain_images'}});
function glb(n){return glbs[n]||(glbs[n]=new Promise((ok,no)=>reader().load(DIR+n+'.glb'+V,g=>{g.scene.updateMatrixWorld(true);ok(g.scene)},undefined,()=>{delete glbs[n];no(new Error('model '+n))})))}
function tex(n,rx,ry,colour){const k=[n,rx,ry].join();if(texs[k])return texs[k];const t=new THREE.TextureLoader().load(DIR+n+'.jpg'+V);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx||1,ry||rx||1);t.anisotropy=8;if(colour)t.encoding=THREE.sRGBEncoding;return texs[k]=t}
function surface(n,rx,ry,o){const m=new THREE.MeshStandardMaterial(Object.assign({map:tex(n+'-diff',rx,ry,true),normalMap:tex(n+'-nor',rx,ry),roughnessMap:tex(n+'-arm',rx,ry),roughness:1,metalness:0,envMapIntensity:.6},o));if(m.metalness)m.metalnessMap=m.roughnessMap;
  // a wide field shows its tiles, so grass is mixed with itself at larger scales and broken up by patches
  if(n==='grass')m.onBeforeCompile=q=>{q.fragmentShader=q.fragmentShader.replace('#include <map_fragment>',`vec3 g1_=mapTexelToLinear(texture2D(map,vUv)).rgb,g2_=mapTexelToLinear(texture2D(map,mat2(.8,-.6,.6,.8)*vUv*.131)).rgb,g3_=mapTexelToLinear(texture2D(map,mat2(.6,.8,-.8,.6)*vUv*.0171)).rgb;
float far_=smoothstep(.02,.35,length(fwidth(vUv)));vec3 av_=vec3(dot(g3_,vec3(.33)));diffuseColor.rgb*=mix(g1_,g2_,.35+.35*far_)*(.55+.45*clamp(av_/.16,.3,2.2))*mix(vec3(1.),vec3(.92,1.03,.86),smoothstep(.1,.24,g2_.g));`)};
  return m}
// one tileable noise picture gives scratches, grain and castings their small bumps
let noiseT=null,roughT=null;
function noise(rep,soft){if(!noiseT){const n=256,c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d'),d=x.createImageData(n,n),r=rng(4),g=[];[8,16,32,64,128].forEach(s=>{const a=new Float32Array(s*s);for(let i=0;i<a.length;i++)a[i]=r();g.push([s,a])});
  for(let y=0;y<n;y++)for(let i=0;i<n;i++){let v=0,w=.5;for(const [s,a] of g){const fx=i/n*s,fy=y/n*s,X=fx|0,Y=fy|0,u=fx-X,q=fy-Y,U=u*u*(3-2*u),Q=q*q*(3-2*q),X1=(X+1)%s,Y1=(Y+1)%s;v+=w*mix(mix(a[Y*s+X],a[Y*s+X1],U),mix(a[Y1*s+X],a[Y1*s+X1],U),Q);w*=.62}const k=clamp(v/1.2*255,0,255),o=(y*n+i)*4;d.data[o]=d.data[o+1]=d.data[o+2]=k;d.data[o+3]=255}
  x.putImageData(d,0,0);noiseT=c;const e=document.createElement('canvas');e.width=e.height=n;const y=e.getContext('2d');for(let i=0;i<d.data.length;i++)if(i%4!==3)d.data[i]=178+d.data[i]*.3;y.putImageData(d,0,0);roughT=e}const t=new THREE.CanvasTexture(soft?roughT:noiseT);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep||1,rep||1);t.anisotropy=4;return t}

// ---------- materials ----------
function mat(o){o=Object.assign({c:'#cccccc',r:.5,m:0,env:.8},o);const M=new THREE.MeshPhysicalMaterial({color:lin(o.c),roughness:o.r,metalness:o.m,envMapIntensity:o.env,clearcoat:o.coat||0,clearcoatRoughness:o.coatR??.06,side:o.side||THREE.FrontSide,flatShading:!!o.flat});
  if(o.bump){M.bumpMap=noise(o.rep||4);M.bumpScale=o.bump*.16}if(o.grain){M.roughnessMap=noise(o.rep||4,true)}if(o.glow){M.emissive=lin(o.glow);M.emissiveIntensity=o.glowI??1}if(o.vc)M.vertexColors=true;if(o.op!=null){M.transparent=true;M.opacity=o.op}return M}
const METAL={steel:{c:'#c9ccd0',r:.28,m:1},iron:{c:'#8d8b88',r:.45,m:1},brass:{c:'#e0bd6b',r:.2,m:1},copper:{c:'#e09a72',r:.25,m:1},alu:{c:'#dfe2e5',r:.34,m:1},titan:{c:'#b9b5ae',r:.3,m:1},dark:{c:'#4b4e53',r:.42,m:1},gold:{c:'#ffd27a',r:.18,m:1},inconel:{c:'#a89a86',r:.38,m:1}};
const metal=(n,o)=>mat(Object.assign({env:1.1,grain:true,rep:3},METAL[n],o));
// glass: bends the picture behind it (taken just before the glass is drawn) and reflects the room
function glass(o){o=Object.assign({tint:'#f4fbfa',bend:.05,rough:.03,env:1.25,milk:0,c:'#ffffff'},o);
  const m=new THREE.MeshPhysicalMaterial({color:lin(o.c),roughness:o.rough,metalness:0,reflectivity:.62,envMapIntensity:o.env,transparent:true,toneMapped:false,flatShading:!!o.flat,side:o.side||THREE.FrontSide});if(o.bump){m.bumpMap=noise(o.rep||3);m.bumpScale=o.bump}
  const u={uTint:{value:lin(o.tint)},uBend:{value:o.bend},uMilk:{value:o.milk},uWet:{value:new THREE.Vector4(-1e6,0,0,0)}};/* uWet: liquid level, how strongly it bends light, tint strength */m.userData.glass=true;m.userData.u=u;
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,u,{uBack:W.uBack,uRes:W.uRes});
    s.uniforms.uWetC=u.uWetC||(u.uWetC={value:lin('#ffffff')});
    s.vertexShader='varying float vWY;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWY=(modelMatrix*vec4(transformed,1.)).y;');
    s.fragmentShader='varying float vWY;uniform sampler2D uBack;uniform vec2 uRes;uniform vec3 uTint,uWetC;uniform float uBend,uMilk;uniform vec4 uWet;\n'+s.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',`
float fr_=1.-abs(dot(normal,normalize(vViewPosition)));float wet_=step(vWY,uWet.x);vec2 uv_=gl_FragCoord.xy/uRes-normal.xy*vec2(1.,uRes.x/uRes.y)*(uBend+wet_*uWet.y)*(.3+fr_*fr_*1.7);
vec3 bk_=texture2D(uBack,clamp(uv_,vec2(.003),vec2(.997))).rgb;vec3 sp_=reflectedLight.directSpecular+reflectedLight.indirectSpecular;sp_/=1.+sp_*.6;
bk_*=mix(vec3(1.),uWetC,wet_*uWet.z*(1.-.45*fr_*fr_));bk_+=wet_*.05*uWetC*exp(-min(40.,abs(vWY-uWet.x)*900.));

#ifdef USE_COLOR
bk_*=mix(vec3(1.),vColor*1.4,.8);
#endif
vec3 df_=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;df_/=1.+df_*.35;
gl_FragColor=vec4(mix(bk_*mix(vec3(1.),uTint,.3+.7*fr_)*(1.-.5*pow(fr_,4.)),df_,uMilk)+sp_,1.);`)};
  return m}
// the far wall of a glass vessel: only its reflections show
function glassBack(o){const m=new THREE.MeshPhysicalMaterial({color:0,roughness:.05,reflectivity:.6,envMapIntensity:.9,transparent:true,side:THREE.BackSide,depthWrite:false});
  m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );','float a_=clamp(max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b))*.9+.35*pow(1.-abs(dot(normal,normalize(vViewPosition))),3.),0.,.8);gl_FragColor=vec4(outgoingLight+vec3(.25),a_);')};return m}
function vessel(geo,o){const g=new THREE.Group(),a=new THREE.Mesh(geo,glass(o)),b=new THREE.Mesh(geo,glassBack());b.renderOrder=-1;g.add(b,a);a.castShadow=false;return g}
// see-through glow whose strength follows the depth you look through: flames, gases, plasma
function glow(o){o=Object.assign({c:'#4f8dff',c2:null,a:.7,pow:1.4,add:true,flick:0,up:0,low:0,h:1},o);
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:o.add?THREE.AdditiveBlending:THREE.NormalBlending,side:o.side||THREE.FrontSide,uniforms:{uC:{value:lin(o.c)},uC2:{value:lin(o.c2||o.c)},uA:{value:o.a},uT:{value:0},uK:{value:new THREE.Vector4(o.pow,o.flick,o.up,o.low)},uH:{value:o.h}},
    vertexShader:`varying vec3 vN,vV;varying float vH;uniform float uT,uH;uniform vec4 uK;void main(){vec3 p=position;vH=uv.y;float s=uK.y*vH*vH;p.x+=s*(sin(uT*9.+vH*5.)+.6*sin(uT*17.+vH*9.))*uH*.06;p.z+=s*sin(uT*11.+vH*6.+1.)*uH*.05;p.y*=1.+s*.12*sin(uT*13.);vec4 w=modelViewMatrix*vec4(p,1.);vN=normalMatrix*normal;vV=-w.xyz;gl_Position=projectionMatrix*w;}`,
    fragmentShader:`uniform vec3 uC,uC2;uniform float uA;uniform vec4 uK;varying vec3 vN,vV;varying float vH;void main(){float d=pow(abs(dot(normalize(vN),normalize(vV))),uK.x);float a=uA*d*mix(1.,1.-vH,uK.z)*mix(1.,smoothstep(0.,.25,vH),uK.w);gl_FragColor=vec4(mix(uC,uC2,vH),a);
#include <encodings_fragment>
}`});m.userData.time=m.uniforms.uT;return m}

// ---------- shapes ----------
const lathe=(pts,seg)=>new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),seg||64);
function box(w,hh,d,r){r=Math.min(r||.004,w/2.01,hh/2.01,d/2.01);const s=new THREE.Shape(),x=w/2-r,y=hh/2-r;s.moveTo(-x,-hh/2+0);s.absarc(x,-y,r,-Math.PI/2,0);s.absarc(x,y,r,0,Math.PI/2);s.absarc(-x,y,r,Math.PI/2,Math.PI);s.absarc(-x,-y,r,Math.PI,Math.PI*1.5);
  const g=new THREE.ExtrudeGeometry(s,{depth:d-2*r,bevelEnabled:true,bevelThickness:r,bevelSize:r*.0+.00001,bevelSegments:2,curveSegments:4});g.translate(0,0,-(d-2*r)/2);const u=g.attributes.uv,p=g.attributes.position,n=g.attributes.normal;for(let i=0;i<u.count;i++){const ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i));if(ay>.6)u.setXY(i,p.getX(i),p.getZ(i));else if(ax>.6)u.setXY(i,p.getZ(i),p.getY(i));else u.setXY(i,p.getX(i),p.getY(i))}return g}
function merge(list){// [geometry, matrix, colour?] with shared normals and uvs
  let nv=0,ni=0;const G=list.map(l=>{let g=l[0];if(!g.index){const n=g.attributes.position.count,ix=new Uint32Array(n);for(let i=0;i<n;i++)ix[i]=i;g=g.clone();g.setIndex(new THREE.BufferAttribute(ix,1))}nv+=g.attributes.position.count;ni+=g.index.count;return g});
  const p=new Float32Array(nv*3),n=new Float32Array(nv*3),u=new Float32Array(nv*2),c=list.some(l=>l[2])?new Float32Array(nv*3):null,I=new Uint32Array(ni);let o=0,q=0;const v=new THREE.Vector3(),N=new THREE.Matrix3();
  G.forEach((g,k)=>{const M=list[k][1]||new THREE.Matrix4(),P_=g.attributes.position,Q=g.attributes.normal,U=g.attributes.uv,cl=list[k][2]&&lin(list[k][2]);N.getNormalMatrix(M);for(let i=0;i<P_.count;i++){v.fromBufferAttribute(P_,i).applyMatrix4(M).toArray(p,(o+i)*3);v.fromBufferAttribute(Q,i).applyMatrix3(N).normalize().toArray(n,(o+i)*3);if(U){u[(o+i)*2]=U.getX(i);u[(o+i)*2+1]=U.getY(i)}if(c){const w=cl||{r:1,g:1,b:1};c[(o+i)*3]=w.r;c[(o+i)*3+1]=w.g;c[(o+i)*3+2]=w.b}}
    for(let i=0;i<g.index.count;i++)I[q+i]=g.index.getX(i)+o;o+=P_.count;q+=g.index.count});
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('normal',new THREE.BufferAttribute(n,3));g.setAttribute('uv',new THREE.BufferAttribute(u,2));if(c)g.setAttribute('color',new THREE.BufferAttribute(c,3));g.setIndex(new THREE.BufferAttribute(I,1));return g}
const at=(x,y,z,rx,ry,rz,s)=>new THREE.Matrix4().compose(new THREE.Vector3(x||0,y||0,z||0),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx||0,ry||0,rz||0)),typeof s==='object'&&s?s:new THREE.Vector3(s||1,s||1,s||1));
function rod(a,b,r,seg){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A),g=new THREE.CylinderGeometry(r,r,d.length(),seg||16);g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5),new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()),new THREE.Vector3(1,1,1)));return g}
const mesh=(g,m,o)=>{const x=new THREE.Mesh(g,m);x.castShadow=x.receiveShadow=true;if(o){if(o.p)x.position.set(...o.p);if(o.r)x.rotation.set(...o.r);if(o.s)x.scale.set(...(Array.isArray(o.s)?o.s:[o.s,o.s,o.s]))}return x};
// soft drifting puffs for cold fog, smoke and dust
let puffT=null;
function puffs(o){o=Object.assign({n:90,size:.05,c:'#eef4f8',a:.2,life:2.5,spawn:()=>[0,0,0,0,.05,0],drag:.6,g:0,grow:2,floor:-1e9},o);
  if(!puffT){const n=128,c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d'),r=rng(8);for(let i=0;i<26;i++){const a=r()*6.28,d=r()*n*.23,R=n*(.1+r()*.17),X=n/2+Math.cos(a)*d,Y=n/2+Math.sin(a)*d,g=x.createRadialGradient(X,Y,0,X,Y,R);g.addColorStop(0,'rgba(255,255,255,.16)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,n,n)}puffT=new THREE.CanvasTexture(c)}
  const g=new THREE.BufferGeometry(),p=new Float32Array(o.n*3),k=new Float32Array(o.n*2);g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('k',new THREE.BufferAttribute(k,2));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:o.add?THREE.AdditiveBlending:THREE.NormalBlending,uniforms:{uMap:{value:puffT},uC:{value:lin(o.c)},uS:W.uScale},vertexShader:'attribute vec2 k;varying float vA,vR;uniform float uS;void main(){vA=k.y;vR=k.x*37.;vec4 w=modelViewMatrix*vec4(position,1.);gl_PointSize=k.x*uS/-w.z;gl_Position=projectionMatrix*w;}',fragmentShader:'uniform sampler2D uMap;uniform vec3 uC;varying float vA,vR;void main(){vec2 q=gl_PointCoord-.5;float c=cos(vR),s=sin(vR);q=mat2(c,-s,s,c)*q*.99;gl_FragColor=vec4(uC,texture2D(uMap,q+.5).a*vA);\n#include <encodings_fragment>\n}'});
  const pts=new THREE.Points(g,m);pts.frustumCulled=false;const V=[],R=rng(3);for(let i=0;i<o.n;i++)V.push({t:R()*o.life*1.0,l:o.life*(.7+R()*.6),on:false});
  pts.userData.on=true;pts.userData.burst=null;
  pts.userData.tick=dt=>{V.forEach((q,i)=>{q.t-=dt;if(q.t<=0||!q.on){if(q.t<=0){if(!pts.userData.on){q.on=false;k[i*2+1]=0;q.t=.05;return}const s=o.spawn(R);q.p=[s[0],s[1],s[2]];q.v=[s[3],s[4],s[5]];q.l=q.t=o.life*(.7+R()*.6);q.on=true}else return}
      const f=1-q.t/q.l;q.v[1]+=o.g*dt;const dr=Math.exp(-o.drag*dt);for(let j=0;j<3;j++){q.v[j]*=dr;q.p[j]+=q.v[j]*dt}if(q.p[1]<o.floor){q.p[1]=o.floor;q.v[1]=0;q.v[0]*=1.01;q.v[2]*=1.01}
      p[i*3]=q.p[0];p[i*3+1]=q.p[1];p[i*3+2]=q.p[2];k[i*2]=o.size*(1+f*o.grow);k[i*2+1]=o.a*Math.min(1,f*6)*(1-f)});g.attributes.position.needsUpdate=true;g.attributes.k.needsUpdate=true};
  return pts}

// ---------- the stage ----------
// liquid: almost only its reflections and, if it has one, its own colour
function wet(o){o=Object.assign({c:'#ffffff',a:0},o);const m=new THREE.MeshPhysicalMaterial({color:lin(o.c),roughness:.03,reflectivity:.45,envMapIntensity:.8,transparent:true,depthWrite:false,side:THREE.DoubleSide});const u={uA:{value:o.a}};
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,u);s.fragmentShader='uniform float uA;\n'+s.fragmentShader.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );','vec3 sp_=reflectedLight.directSpecular+reflectedLight.indirectSpecular,df_=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;float l_=clamp(max(sp_.r,max(sp_.g,sp_.b))*.8,0.,.7);float a_=uA+(1.-uA)*l_;gl_FragColor=vec4((df_*uA+sp_*.9)/max(a_,.02),a_);')};return m}
const kit={wet,get W(){return W},P,lin,clamp,mix,rng,glb,tex,surface,noise,mat,metal,glass,glassBack,vessel,glow,lathe,box,merge,at,rod,mesh,puffs,h};
const isCustom=()=>String(anatModel).startsWith('custom:');
function kindOf(){return anatModel==='chem'?[anatChemMode==='atom'?'atom':'mol',anatChemMode==='atom'?anatAtom:anatMol]:anatModel==='phys'?['phys',anatPhysSim]:anatModel==='eng'?['eng',engSubModel]:isCustom()?['glb',anatModel.slice(7)]:['','']}
const keyOf=()=>{const [k,a]=kindOf();return k+':'+a+(k==='mol'||k==='atom'?':'+(P.look||'real'):'')};
function mount(host){
  if(!host)return;if(!W)make();if(W.root.parentNode!==host){host.textContent='';host.appendChild(W.root)}
  if(W.ready&&W.key!==keyOf())load();else controls();
}
function make(){
  const root=document.createElement('div');root.className='sfr';root.innerHTML='<div class="sfr-cv"></div><div class="sfr-read" hidden></div><div class="sfr-tag" hidden></div><div class="sfr-msg" role="status">Preparing the model…</div>';
  const w=W={root,cv:root.children[0],read:root.children[1],tag:root.children[2],msg:root.children[3],tok:0,key:'',t:0,ready:false,uBack:{value:null},uRes:{value:new THREE_V2()},uScale:{value:1}};
  const need=window.THREE&&THREE.OrbitControls&&THREE.GLTFLoader?Promise.resolve():loadThree();
  need.then(()=>{if(W!==w)return;return start()}).catch(e=>{if(W!==w)return;if(window.sfLogBgError)sfLogBgError('3d-models',e);say(navigator.onLine===false?'This model needs to load once online before it can open offline.':'The 3D view could not start on this device.')});
}
function THREE_V2(){this.x=1;this.y=1}
function say(t){if(!W)return;W.msg.textContent=t||'';W.msg.hidden=!t}
function start(){
  const w=W,ren=w.ren=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:!!window.__sfKeepBuffer});
  if(!ren.capabilities.isWebGL2){ren.dispose();throw new Error('WebGL2 needed')}
  w.uRes.value=new THREE.Vector2(1,1);const small=SFBody.phone();w.dpr=Math.min(window.devicePixelRatio||1,small?2:1.75);ren.setPixelRatio(w.dpr);ren.outputEncoding=THREE.sRGBEncoding;ren.toneMapping=THREE.ACESFilmicToneMapping;ren.shadowMap.enabled=true;ren.shadowMap.type=THREE.PCFSoftShadowMap;ren.setClearColor(0x0c1015);
  w.cv.appendChild(ren.domElement);w.cam=new THREE.PerspectiveCamera(32,1,.01,4000);w.ctl=new THREE.OrbitControls(w.cam,ren.domElement);w.ctl.enableDamping=true;w.ctl.dampingFactor=.08;w.ctl.screenSpacePanning=true;w.ctl.addEventListener('start',()=>{w.touched=true;w.tag.hidden=true});
  w.rt=new THREE.WebGLRenderTarget(4,4,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,type:THREE.HalfFloatType});w.uBack.value=w.rt.texture;w.env={};
  w.ro=new ResizeObserver(size);w.ro.observe(w.cv);size();
  let dn=null;ren.domElement.addEventListener('pointerdown',e=>{dn=[e.clientX,e.clientY]});ren.domElement.addEventListener('pointerup',e=>{if(dn&&Math.hypot(e.clientX-dn[0],e.clientY-dn[1])<7)pick(e);dn=null});
  w.reframe=reframe;w.ready=true;w.last=performance.now();w.raf=requestAnimationFrame(frame);return load();
}
function size(){const w=W;if(!w||!w.ren)return;const a=Math.max(200,w.cv.clientWidth||360),b=Math.max(200,w.cv.clientHeight||420);w.w=a;w.h=b;w.ren.setSize(a,b);w.cam.aspect=a/b;if(a<560)w.cam.setViewOffset(a,b,0,22,a,b);else w.cam.clearViewOffset();w.cam.updateProjectionMatrix();const q=w.ren.getDrawingBufferSize(new THREE.Vector2());w.uRes.value.copy(q);w.uScale.value=q.y/(2*Math.tan(w.cam.fov*Math.PI/360));const k=SFBody.phone()?.6:.75;w.rt.setSize(q.x*k|0,q.y*k|0);if(w.cur&&!w.touched)frameCam()}
async function envFor(n){const w=W;if(!w.env[n])w.env[n]=await SFBody.light(w.ren,n==='sky'?DIR+'sky-light.png'+V:'./models/body/studio-light.png');return w.env[n].texture}
function backdrop(n){// a plain dark room, a dark field for the molecular scale, or open sky
  if(n==='sky'){const t=new THREE.TextureLoader().load(DIR+'sky.jpg'+V);t.mapping=THREE.EquirectangularReflectionMapping;t.encoding=THREE.sRGBEncoding;return t}
  const c=document.createElement('canvas');c.width=16;c.height=256;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,256),q=n==='micro'?['#101a26','#0a1119','#04070b']:['#3a4048','#22272d','#101317'];q.forEach((v,i)=>g.addColorStop(i/2,v));x.fillStyle=g;x.fillRect(0,0,16,256);const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t}
async function load(){
  const w=W,tok=++w.tok,[k,a]=kindOf(),f=scenes[k];w.key=keyOf();w.tag.hidden=true;w.root.classList.add('busy');if(!f){say('This model is not available.');return}
  const slow=setTimeout(()=>{if(W===w&&tok===w.tok)say('Loading the model…')},350);
  try{
    const sc=new THREE.Scene(),s=await f(kit,a,sc);if(W!==w||tok!==w.tok){drop(sc);return}
    const env=await envFor(s.sky?'sky':'studio');if(W!==w||tok!==w.tok){drop(sc);return}
    sc.environment=env;sc.background=s.bg||backdrop(s.sky?'sky':s.micro?'micro':'room');
    const L=s.light||{},key=new THREE.DirectionalLight(L.c||0xfff1e0,L.i??(s.sky?2.6:1.5));key.position.set(...(L.p||[1.2,2.6,1.6]));const R=s.reach||1;key.position.multiplyScalar(R);if(s.at)key.target.position.set(...s.at),key.position.add(key.target.position);key.castShadow=true;const q=SFBody.phone()?1024:2048;key.shadow.mapSize.set(q,q);Object.assign(key.shadow.camera,{left:-R,right:R,top:R,bottom:-R,near:.01*R,far:8*R});key.shadow.bias=-.0004;key.shadow.normalBias=.004*R;key.shadow.radius=3;sc.add(key,key.target);
    if(!s.sky){const rim=new THREE.DirectionalLight(0xbcd3ff,.5);rim.position.set(-2,1.6,-2.4);sc.add(rim)}
    if(w.cur)drop(w.cur.sc);w.cur=s;s.sc=sc;s.glass=[];s.time=[];s.puff=[];sc.traverse(o=>{if(o.userData.tick)s.puff.push(o);const ms=Array.isArray(o.material)?o.material:o.material?[o.material]:[];if(ms.some(m=>m.userData.glass))s.glass.push(o);ms.forEach(m=>{if(m.userData.time)s.time.push(m.userData.time)})});
    w.ren.toneMappingExposure=s.exposure||1;w.touched=false;w.cam.near=.01*R;w.cam.far=600*R;w.t=0;s.view=s.view||{p:[0,.3,1],t:[0,0,0]};frameCam();look();w.root.classList.remove('busy');say('');controls();readOut(true);
  }catch(e){if(W!==w||tok!==w.tok)return;if(window.sfLogBgError)sfLogBgError('3d-models',e);else console.error(e);w.root.classList.remove('busy');say(e&&e.say||(navigator.onLine===false?'This model needs to load once online before it can open offline.':'This model could not load. Try again in a moment.'))}
  finally{clearTimeout(slow)}
}
// keep the whole subject in view on a narrow phone as well as a wide screen
function frameCam(){const w=W,v=w.cur.view,t=new THREE.Vector3(...v.t),d=new THREE.Vector3(...v.p).sub(t),fit=Math.max(1,(v.wide||1.05)/w.cam.aspect);w.cam.position.copy(t).addScaledVector(d,fit);w.ctl.target.copy(t);const L=d.length();w.ctl.minDistance=L*(v.min||.12);w.ctl.maxDistance=L*fit*(v.max||3);w.ctl.maxPolarAngle=v.floor===false?Math.PI:Math.PI*.497;w.ctl.update()}
function reframe(){if(W&&W.cur)frameCam()}
function drop(sc){if(!sc)return;sc.traverse(n=>{if(n.geometry)n.geometry.dispose();(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m&&m.dispose&&m.dispose())});if(sc.background&&sc.background.dispose)sc.background.dispose()}
function frame(now){
  const w=W;if(!w||!w.ren)return;w.raf=requestAnimationFrame(frame);const dt=Math.min(.05,(now-w.last)/1000||0);w.last=now;const s=w.cur;if(!s)return;
  const live=typeof anatPlaying==='undefined'||anatPlaying,sp=(typeof anatSpeed==='number'?anatSpeed:1),d=live?dt*sp:0;w.t+=d;s.time.forEach(u=>u.value=w.t);s.puff.forEach(p=>p.userData.tick(d));if(s.tick)s.tick(d,w.t,dt);w.ctl.update();draw();w.rd=(w.rd||0)+dt;if(w.rd>.15)readOut();
  w.slow=(w.slow||0)*.95+(dt>.034?1:0)*.05;if(w.slow>.7&&w.dpr>1&&!window.__sfKeepBuffer){w.dpr=Math.max(1,w.dpr-.25);w.ren.setPixelRatio(w.dpr);w.slow=0;size()}
}
function draw(){const w=W,s=w.cur;if(s.glass.length){s.glass.forEach(g=>{g.userData.v=g.visible;g.visible=false});w.ren.setRenderTarget(w.rt);w.ren.render(s.sc,w.cam);w.ren.setRenderTarget(null);s.glass.forEach(g=>{g.visible=g.userData.v});const a=w.ren.shadowMap.autoUpdate;w.ren.shadowMap.autoUpdate=false;w.ren.render(s.sc,w.cam);w.ren.shadowMap.autoUpdate=a}else w.ren.render(s.sc,w.cam)}
function readOut(force){const w=W;w.rd=0;const s=w.cur,t=s&&s.read?s.read():'';if(t!==w.rt0||force){w.rt0=t;w.read.innerHTML=t;w.read.hidden=!t}}

// ---------- tapping a part ----------
const tag=(o,name,info)=>{o.traverse(m=>{if(m.isMesh||m.isPoints||m.isInstancedMesh)m.userData.part={name,info}});return o};kit.tag=tag;
function pick(e){const w=W,s=w.cur;if(!s)return;const r=w.ren.domElement.getBoundingClientRect(),v=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),ray=new THREE.Raycaster();ray.setFromCamera(v,w.cam);
  const L=[];s.sc.traverseVisible(o=>{if((o.userData.part||o.userData.zone)&&o.isMesh)L.push(o)});const hit=ray.intersectObjects(L,false)[0];if(!hit){w.tag.hidden=true;return}
  let p=hit.object.userData.part;if(hit.object.userData.zone)p=hit.object.userData.zone(hit.object.worldToLocal(hit.point.clone()),hit)||p;if(s.tap)p=s.tap(hit,p)||p;if(!p)return;
  w.tag.textContent=p.name;w.tag.hidden=false;const W2=w.tag.offsetWidth;w.tag.style.transform=`translate(${clamp(e.clientX-r.left-W2/2,8,r.width-W2-8)}px,${Math.max(8,e.clientY-r.top-46)}px)`;
  anatSelected={name:p.name,info:p.info};const el=document.getElementById('anatInfoBox');if(el)el.innerHTML=`<div class="notice info"><div class="pillbar"><b>${h(p.name)}</b><button class="b sm pri" data-a="v3card">+ Flashcard</button></div><div class="sfr-info">${h(p.info)}</div></div>`}

// ---------- settings beside the model ----------
function controls(){const el=document.getElementById('sfrCtl');if(!el||!W)return;const s=W.cur,L=s&&s.set0&&W.key===keyOf()?s.set0:[];el.hidden=!L.length;
  el.innerHTML=L.map(c=>c.opts?`<div class="sfr-seg" role="group" aria-label="${h(c.label)}">${c.opts.map(([v,t])=>`<button class="${String(s.val(c.id))===String(v)?'on':''}" aria-pressed="${String(s.val(c.id))===String(v)}" data-real="${c.id}" data-v="${h(v)}">${h(t)}</button>`).join('')}</div>`:`<label class="sfr-sl"><span>${h(c.label)}</span><output>${h(c.show?c.show(s.val(c.id)):s.val(c.id)+(c.unit||''))}</output><input type="range" data-real="${c.id}" min="${c.min}" max="${c.max}" step="${c.step}" value="${s.val(c.id)}"></label>`).join('')}
function change(id,v){const s=W&&W.cur;if(!s||!s.set)return;s.set(id,v);readOut(true)}
document.addEventListener('input',e=>{const t=e.target;if(!t||!t.dataset||!t.dataset.real||t.type!=='range')return;change(t.dataset.real,+t.value);const c=W.cur.set0.find(x=>x.id===t.dataset.real),o=t.parentNode.querySelector('output');if(o&&c)o.textContent=c.show?c.show(+t.value):t.value+(c.unit||'')});
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button[data-real]');if(!b)return;change(b.dataset.real,b.dataset.v);controls()});
kit.reload=()=>load();

// ---------- imported .glb files, and the tint, scale, wire and morph tools for them ----------
scenes.glb=async(k,id,sc)=>{
  const buf=await tget('glb_'+id);if(!buf)throw Object.assign(new Error('missing'),{say:'Saved model data was not found on this device. Import the .glb file again.'});
  const g=await new Promise((ok,no)=>reader().parse(buf instanceof ArrayBuffer?buf:buf.buffer?buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength):buf,'',ok,()=>no(Object.assign(new Error('parse'),{say:'This .glb file could not be read.'})))),o=g.scene;
  const b=new THREE.Box3().setFromObject(o),sz=b.getSize(new THREE.Vector3()),c=b.getCenter(new THREE.Vector3()),s=1/Math.max(sz.x,sz.y,sz.z,1e-6),grp=new THREE.Group();o.position.sub(c);grp.add(o);grp.scale.setScalar(s);const hold=new THREE.Group();hold.add(grp);hold.position.y=sz.y*s/2;sc.add(hold);
  o.traverse(m=>{if(m.isMesh){m.castShadow=m.receiveShadow=true;m.userData.part={name:m.name||'Part',info:'Part of your imported model.'}}});floor(k,sc);
  return {view:{p:[1.05,1.05,2.25],t:[0,sz.y*s/2,0]},grp:hold,tick(d,t){hold.rotation.y+=d*.3}}};
function floor(k,sc,size){const m=new THREE.Mesh(new THREE.CircleGeometry(size||6,64),k.surface('floor',(size||6)*1.2));m.rotation.x=-Math.PI/2;m.receiveShadow=true;const a=document.createElement('canvas');a.width=a.height=128;const x=a.getContext('2d'),g=x.createRadialGradient(64,64,10,64,64,64);g.addColorStop(0,'#fff');g.addColorStop(.35,'#bbb');g.addColorStop(1,'#000');x.fillStyle=g;x.fillRect(0,0,128,128);m.material.alphaMap=new THREE.CanvasTexture(a);m.material.transparent=true;
  // the fade follows the disc, not the repeating tiles
  m.material.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vD;').replace('#include <begin_vertex>','#include <begin_vertex>\nvD=uv;');s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vD;').replace('#include <alphamap_fragment>','diffuseColor.a*=texture2D(alphaMap,vD).g;')};sc.add(m);return m}
kit.floor=floor;
function look(){const w=W;if(!w||!w.cur||!w.cur.grp)return;const g=w.cur.grp;g.scale.setScalar(clamp(+anatScale||1,.4,2.2));const mo=+anatMorph||0;
  g.traverse(n=>{if(!n.isMesh||!n.material)return;(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>{if(m.wireframe!==undefined)m.wireframe=!!anatWire;if(!m.color)return;if(m.userData.c0==null)m.userData.c0=m.color.getHex();if(/^#[0-9a-f]{6}$/i.test(anatTint||''))m.color.copy(lin(anatTint));else m.color.setHex(m.userData.c0)});
    let p=n.geometry&&n.geometry.attributes.position;if(!p||(!mo&&!n.geometry.userData.p0))return;
    // packed files keep whole numbers, which cannot hold a reshaped surface
    if(!(p.array instanceof Float32Array)){const u=p.normalized?1/({1:127,2:32767,4:2147483647}[p.array.BYTES_PER_ELEMENT]*(/^U/.test(p.array.constructor.name)?2:1)):1,f=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){f[i*3]=p.getX(i)*u;f[i*3+1]=p.getY(i)*u;f[i*3+2]=p.getZ(i)*u}p=new THREE.BufferAttribute(f,3);n.geometry.setAttribute('position',p)}
    const nm=n.geometry.attributes.normal;if(nm&&!(nm.array instanceof Float32Array))n.geometry.deleteAttribute('normal');
    if(!n.geometry.boundingSphere)n.geometry.computeBoundingSphere();const R=n.geometry.boundingSphere.radius||1,o=n.geometry.userData.p0||(n.geometry.userData.p0=Float32Array.from({length:p.count*3},(_,i)=>[p.getX(i/3|0),p.getY(i/3|0),p.getZ(i/3|0)][i%3]));for(let i=0;i<p.count;i++){const x=o[i*3],y=o[i*3+1],z=o[i*3+2],q=1+mo*.22*Math.sin((x*4+y*3)/R)*Math.cos(z*4/R);p.setXYZ(i,x*q,y*q,z*q)}p.needsUpdate=true;n.geometry.computeVertexNormals()})}
function reset(){if(!W||!W.cur)return;W.touched=false;frameCam();W.tag.hidden=true;if(W.cur.reset)W.cur.reset()}
function unmount(){const w=W;if(!w)return;W=null;w.tok++;if(w.raf)cancelAnimationFrame(w.raf);if(w.ro)w.ro.disconnect();if(w.ctl)w.ctl.dispose();if(w.cur)drop(w.cur.sc);Object.keys(texs).forEach(k=>{texs[k].dispose();delete texs[k]});if(w.ren){Object.values(w.env).forEach(r=>r.dispose());w.rt.dispose();w.ren.dispose();if(w.ren.forceContextLoss)w.ren.forceContextLoss()}w.root.remove()}
window.SFReal={scenes,kit,P,mount,unmount,reset,look,controls,get live(){return !!W},get stage(){return W},
  LOOK:v=>{P.look=v;if(W&&W.ready)load()}};
})();
