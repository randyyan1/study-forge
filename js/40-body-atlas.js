// ==================== REAL BODY ATLAS (SCAN-BASED ANATOMY, PEELABLE LAYERS, LIVING TISSUE SHADING) ====================
// Geometry: BodyParts3D 4.0, (c) The Database Center for Life Science, CC BY 4.0, simplified and repacked. Lungs, face muscles,
// thyroid, peripheral nerves and lymph nodes are modelled to fit it. Light: Poly Haven "Monochrome Studio 02", CC0.
(function(){
'use strict';
const DIR='models/body/';
const K=5,SW=256; // texels of state per part, state texture width
const CHUNKS=['skin','eye','muscle','bone','heart','artery','vein','organs','resp','nerve','female'];
// tissue ids are fixed here because the shader branches on them
const TIS={skin:1,lip:2,hair:3,muscle:4,tendon:5,bone:6,tooth:7,cartilage:8,mucosa:9,artery:10,vein:11,myocard:12,valve:13,lung:14,airway:15,liver:16,stomach:17,bowel:18,colon:19,mesentery:20,pancreas:21,bile:22,kidney:23,bladder:24,repro:25,gland:26,spleen:27,lymph:28,brain:29,white:30,cord:31,nerve:32,csf:33,dura:34,sclera:35,cornea:36,iris:37,lens:38};
const PATTERN={none:0,necrosis:1,inflame:2,bleed:3,fibrosis:4,consolidate:5,emphysema:6,tumor:7,plaque:8,ischemia:9,edema:10,electric:11,porous:12,crack:13,patches:14,petechiae:15,ulcer:16,fatty:17,pus:18,atrophy:19,cysts:20};
let M=null,loading=null,geoCache={};

// ---------- data ----------
async function gunzip(res){
  const buf=await res.arrayBuffer(),u=new Uint8Array(buf);
  if(!(u[0]===0x1f&&u[1]===0x8b))return buf; // some hosts already unpack .gz bodies
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function loadManifest(){
  if(M)return Promise.resolve(M);
  return loading||(loading=fetch(DIR+'manifest.json').then(r=>{if(!r.ok)throw new Error('manifest '+r.status);return r.json()}).then(m=>{
    const parts=[];let gid=0;
    for(const k of CHUNKS){const c=m.chunks[k];if(!c)continue;c.first=gid;let v=0,i=0;
      c.parts=c.parts.map(p=>{const o={id:gid++,name:p[0],tissue:m.tissues[p[1]],tid:TIS[m.tissues[p[1]]]||9,nv:p[2],nt:p[3],level:p[4],modelled:!!p[5],c:[p[6],p[7],p[8]],h:[p[9]/2,p[10]/2,p[11]/2],layer:p[12],chunk:k,v0:v,i0:i};o.key=o.name.toLowerCase();v+=p[2];i+=p[3]*3;parts.push(o);return o})}
    m.parts=parts;M=m;return m;
  }).catch(e=>{loading=null;throw e}));
}
function decodeChunk(c,ab){
  const u=new Uint8Array(ab),n=c.nv;let o=0;
  const plane16=()=>{const hi=u.subarray(o,o+n);o+=n;const lo=u.subarray(o,o+n);o+=n;return [hi,lo]};
  const un=(z)=>(z>>>1)^-(z&1);
  const P=[plane16(),plane16(),plane16()],plane8=()=>{const q=u.subarray(o,o+n);o+=n;return q},FB=c.fib?[plane8(),plane8(),plane8()]:null;
  const pos=new Uint16Array(n*4),nor=new Int8Array(n*4),dat=new Uint8Array(n*4),fib=c.fib?new Int8Array(n*4):null;
  const N0=u.subarray(o,o+n);o+=n;const N1=u.subarray(o,o+n);o+=n;
  const A0=u.subarray(o,o+n);o+=n;const A1=u.subarray(o,o+n);o+=n;let MK=null;if(c.mask){MK=u.subarray(o,o+n);o+=n}
  let a0=0,a1=0,mk=0;
  for(const p of c.parts){
    let x=0,y=0,z=0,nu=0,nv=0,fa=0,fb=0,fc=0;const e=p.v0+p.nv;
    for(let i=p.v0;i<e;i++){
      x=(x+un(P[0][0][i]<<8|P[0][1][i]))&65535;y=(y+un(P[1][0][i]<<8|P[1][1][i]))&65535;z=(z+un(P[2][0][i]<<8|P[2][1][i]))&65535;
      pos[i*4]=x;pos[i*4+1]=y;pos[i*4+2]=z;pos[i*4+3]=p.id;
      nu=(nu+un(N0[i]))<<24>>24;nv=(nv+un(N1[i]))<<24>>24;
      let ex=nu/127,ey=nv/127,ez=1-Math.abs(ex)-Math.abs(ey);if(ez<0){const t=ex;ex=(1-Math.abs(ey))*(t>=0?1:-1);ey=(1-Math.abs(t))*(ey>=0?1:-1)}
      const l=127/(Math.hypot(ex,ey,ez)||1);nor[i*4]=ex*l;nor[i*4+1]=ey*l;nor[i*4+2]=ez*l;
      a0=(a0+un(A0[i]))&255;a1=(a1+un(A1[i]))&255;dat[i*4]=a0*4.05;dat[i*4+1]=a1*4.05;
      if(MK){mk=(mk+un(MK[i]))&255;dat[i*4+2]=mk*4.05}
      if(fib){fa=(fa+un(FB[0][i]))<<24>>24;fb=(fb+un(FB[1][i]))<<24>>24;fc=(fc+un(FB[2][i]))<<24>>24;fib[i*4]=fa;fib[i*4+1]=fb;fib[i*4+2]=fc}
    }
  }
  const idx=new Uint32Array(c.ni);let k=0;
  for(const p of c.parts){let hw=0;const e=k+p.nt*3;for(;k<e;k++){let v=0,s=0,b;do{b=u[o++];v|=(b&127)<<s;s+=7}while(b&128);idx[k]=p.v0+hw-v;if(!v)hw++}}
  return {pos,nor,dat,fib,idx};
}
async function loadChunk(k){
  const c=M.chunks[k];if(!c)return null;
  const d=decodeChunk(c,await gunzip(await fetch(DIR+k+'.bin?v='+M.v).then(r=>{if(!r.ok)throw new Error(k+' '+r.status);return r})));
  const g=new THREE.BufferGeometry();
  const pb=new THREE.InterleavedBuffer(d.pos,4);
  g.setAttribute('position',new THREE.InterleavedBufferAttribute(pb,3,0,true));
  g.setAttribute('aPart',new THREE.InterleavedBufferAttribute(pb,1,3,false));
  g.setAttribute('normal',new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(d.nor,4),3,0,true));
  g.setAttribute('aData',new THREE.BufferAttribute(d.dat,4,true));
  if(d.fib)g.setAttribute('aFib',new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(d.fib,4),3,0,true));
  g.setIndex(new THREE.BufferAttribute(d.idx,1));
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.8,.05),2);
  g.userData={dat:d};
  return g;
}

// ---------- noise volume: r soft noise, g cell distance, b cell border, a fine grain ----------
let noiseTex=null;
function noiseVolume(){
  if(noiseTex)return noiseTex;
  const S=64,d=new Uint8Array(S*S*S*4);let s=7;const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
  const lat=n=>{const a=new Float32Array(n*n*n);for(let i=0;i<a.length;i++)a[i]=rnd();return a};
  const L=[[4,lat(4)],[8,lat(8)],[16,lat(16)],[32,lat(32)]];
  const sm=t=>t*t*(3-2*t);
  const vn=(n,a,x,y,z)=>{const fx=x*n/S,fy=y*n/S,fz=z*n/S,ix=fx|0,iy=fy|0,iz=fz|0,tx=sm(fx-ix),ty=sm(fy-iy),tz=sm(fz-iz),jx=(ix+1)%n,jy=(iy+1)%n,jz=(iz+1)%n,q=(p,r,t)=>a[(t*n+r)*n+p];
    const l=(u,v,t)=>u+(v-u)*t;return l(l(l(q(ix,iy,iz),q(jx,iy,iz),tx),l(q(ix,jy,iz),q(jx,jy,iz),tx),ty),l(l(q(ix,iy,jz),q(jx,iy,jz),tx),l(q(ix,jy,jz),q(jx,jy,jz),tx),ty),tz)};
  const C=8,cp=new Float32Array(C*C*C*3);for(let i=0;i<cp.length;i++)cp[i]=.12+.76*rnd();
  let o=0;
  for(let z=0;z<S;z++)for(let y=0;y<S;y++)for(let x=0;x<S;x++){
    const f=.5*vn(4,L[0][1],x,y,z)+.3*vn(8,L[1][1],x,y,z)+.2*vn(16,L[2][1],x,y,z);
    const px=x*C/S,py=y*C/S,pz=z*C/S,cx=px|0,cy=py|0,cz=pz|0;let d1=9,d2=9;
    for(let k=-1;k<2;k++)for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const gx=(cx+i+C)%C,gy=(cy+j+C)%C,gz=(cz+k+C)%C,q=((gz*C+gy)*C+gx)*3,ax=cx+i+cp[q]-px,ay=cy+j+cp[q+1]-py,az=cz+k+cp[q+2]-pz,e=ax*ax+ay*ay+az*az;if(e<d1){d2=d1;d1=e}else if(e<d2)d2=e}
    d1=Math.sqrt(d1);d2=Math.sqrt(d2);
    d[o++]=Math.min(255,Math.max(0,(f-.5)*2.1*127+128));d[o++]=Math.min(255,d1*235);d[o++]=Math.min(255,(d2-d1)*330);d[o++]=255*(.6*vn(16,L[2][1],x,y,z)+.4*vn(32,L[3][1],x,y,z));
  }
  const t=new THREE.DataTexture3D(d,S,S,S);t.format=THREE.RGBAFormat;t.type=THREE.UnsignedByteType;t.wrapS=t.wrapT=t.wrapR=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.unpackAlignment=4;t.needsUpdate=true;
  return noiseTex=t;
}

// ---------- shaders ----------
const COMMON=`
uniform highp sampler2D uState;uniform highp sampler3D uNoise;uniform float uTime,uBeat,uBreath,uGhost,uSplit,uWipe,uFat,uPeeled;uniform float uDrape,uLift,uUnder;uniform vec4 uPlane;uniform vec3 uMin;uniform float uScale;uniform vec3 uHeart;
vec4 st(float part,int k){int i=int(part+.5)*${K}+k;return texelFetch(uState,ivec2(i%${SW},i/${SW}),0);}
`;
const VPARS=`
attribute float aPart;attribute vec4 aData;
#ifdef HAS_FIB
attribute vec3 aFib;varying vec3 vFib;
#endif
varying vec3 vW,vRest,vWN;varying vec4 vData;varying float vPart;
`+COMMON+`
float focusMask(vec3 w,vec4 f){return f.w<=0.?1.:1.-smoothstep(f.w*.55,f.w*1.25,distance(w,f.xyz));}
vec3 moved(vec3 q,vec3 n,out float show){
  vec3 w=q*uScale+uMin;vRest=w;vPart=aPart;vData=aData;
  vec4 s0=st(aPart,0),s2=st(aPart,2),s3=st(aPart,3),s4=st(aPart,4);
  show=s0.w<.02?0.:1.;bool gh=s4.y>.02;if(uGhost>.5!=gh)show=0.;
  float fm=focusMask(w,s3);float sw=s2.z*fm;float pat=floor(s2.x+.5);
  if(pat==4.){float c=texture(uNoise,w*11.).g;sw+=(.55-c)*(s4.z>33.5&&s4.z<34.5?.0035:.010)*s2.y*fm;}
  if(pat==20.){float c=texture(uNoise,w*10.).g;sw+=sqrt(max(0.,1.-c*c*5.2))*.0085*s2.y*fm;}
  if(pat==7.){float c=texture(uNoise,w*14.).r;sw+=(.35+c)*s3.w*.62*s2.y*pow(max(0.,1.-distance(w,s3.xyz)/max(s3.w*1.25,.001)),.7);}
  if(pat==16.){sw-=.004*s2.y*(1.-smoothstep(0.,s3.w*.7,distance(w,s3.xyz)));}
  if(s3.w<0.)w=s3.xyz+(w-s3.xyz)*(1.+s3.w);
  w+=n*sw;
  #ifdef FAT_LAYER
    w-=n*min(.0032,aData.z*.012*.45);
  #endif
  float mode=s2.w; // 1 beats with the heart, 2 breathes, 3 quivers
  if(mode>.5&&mode<1.5){float b=uBeat;w=uHeart+(w-uHeart)*(1.-.055*b);w+=n*.0012*(1.-b);}
  else if(mode>1.5&&mode<2.5){vec3 c=vec3(0.,1.245,.06);w=c+(w-c)*(1.+vec3(.020,.012,.034)*uBreath);}
  else if(mode>2.5){w+=n*.0011*sin(uTime*46.+w.y*420.)*sin(uTime*31.+w.x*380.);}
  return w+s0.xyz;
}
`;
const FPARS=`
varying vec3 vW,vRest,vWN;varying vec4 vData;varying float vPart;
#ifdef HAS_FIB
varying vec3 vFib;
#endif
uniform float uReveal;
`+COMMON+`
vec4 nz(vec3 p){return texture(uNoise,p);}
float gH,gAO,gWet,gRough,gSub,gPx;vec3 gSubC;
float fine(float m){return 1.-smoothstep(.22,.75,gPx/m);}
float sq(float x){return x*x;}
float gauss(vec3 p,vec3 c,vec3 r){vec3 d=(p-c)/r;return exp(-dot(d,d));}
vec3 lin(float r,float g,float b){return pow(vec3(r,g,b)/255.,vec3(2.2));}
float vesselNet(vec3 p,float f,float w){vec3 q=p*f;q+=(nz(p*f*.45).rgb-.5)*.55;float a=nz(q*.5).b,b=nz(q*1.25+.37).b;return max(1.-smoothstep(.01,w*2.4,a),.6*(1.-smoothstep(.01,w*2.2,b)));}
float lipMask(vec3 p);
#ifndef SET_GHOST
vec3 tissue(int t,vec3 p,vec3 N){
  float part=floor(vPart+.5);float id=fract(part*.61803);vec3 q=p+id*3.;vec4 a=nz(q*9.),b=nz(q*47.),f=nz(q*210.);vec3 c;gH=0.;gWet=.5;gRough=.45;gSub=.35;gSubC=vec3(.8,.18,.1);
  float shade=.86+.28*id;
#if defined(SET_SKIN)
  if(t==1||t==2){
    vec3 s=vec3(abs(p.x+.0007),p.yz);
    float red=.9*gauss(s,vec3(.045,1.487,.17),vec3(.022,.018,.03))+.8*gauss(s,vec3(0.,1.487,.205),vec3(.014,.012,.02))+.7*gauss(s,vec3(.075,1.51,.075),vec3(.012,.03,.03));
    red+=.55*smoothstep(.80,.70,p.y)*smoothstep(.19,.23,s.x)+.45*gauss(s,vec3(.075,.40,.13),vec3(.05,.04,.05))+.5*gauss(s,vec3(.215,1.035,.04),vec3(.03,.04,.03))+.5*smoothstep(-.02,-.07,p.y);
    float beard=smoothstep(1.475,1.462,p.y)*smoothstep(1.405,1.425,p.y)*smoothstep(.095,.125,p.z)*(1.-.0*s.x);beard=max(beard,.9*gauss(s,vec3(0.,1.4715,.19),vec3(.026,.0045,.03)));
    c=mix(lin(188.,136.,108.),lin(212.,164.,135.),a.r);c=mix(c,lin(172.,106.,84.),.32*smoothstep(.42,.8,b.r));c=mix(c,lin(186.,132.,96.),.25*smoothstep(.45,.75,nz(p*3.3).r));
    c=mix(c,lin(188.,92.,76.),clamp(red,0.,1.)*.50);
    float areola=gauss(s,vec3(.098,1.262,.155),vec3(.014,.014,.03));c=mix(c,lin(150.,88.,74.),smoothstep(.25,.7,areola)*.85);
    float v=1.-smoothstep(.0,.045,nz(p*vec3(5.,2.4,5.)+(a.rgb-.5)*.16).b);c=mix(c,lin(150.,146.,150.),v*.16*(.35+.65*smoothstep(.19,.24,s.x)+.3*smoothstep(.2,.0,p.y)));
    float mole=smoothstep(.055,.03,nz(p*3.1+.21).g)*step(.62,a.a);c=mix(c,lin(96.,58.,44.),mole*.0);
    c=mix(c,lin(120.,100.,94.),beard*(.34+.25*f.a));
    float hs=vData.y;if(p.y>1.40&&hs>.01){bool bw=p.z>.13&&p.y<1.552;float sx=sign(p.x);float n1=bw?nz(vec3(p.x*80.-sx*p.y*50.,p.y*16.+abs(p.x)*12.,.3)).a:nz(vec3(p.x*30.,p.y*8.,p.z*24.)).a,n2=bw?nz(vec3(p.x*24.-sx*p.y*15.,p.y*7.+abs(p.x)*5.,.7)).a:b.a;float hk=bw?smoothstep(.40,.72,n1*.5+n2*.35+(hs-.80)*.75)*smoothstep(.45,.85,hs):clamp(hs*1.25-.1+(n1-.5)*1.1*(1.-hs),0.,1.);c=mix(c,lin(44.,31.,24.),hk*(bw?.74:.80));}
    vec4 g=nz(p*420.),g2=nz(p*150.);float fade=1.-smoothstep(.35,1.3,-(viewMatrix*vec4(p,1.)).z);gH=(g.g*.00010+g2.b*.00012*-1.+b.a*.00006)*fade;c*=.94+.12*g.g*fade+.03;gRough=.50-.10*gauss(s,vec3(0.,1.55,.18),vec3(.04,.05,.05))-.08*gauss(s,vec3(0.,1.49,.2),vec3(.02,.03,.03));gWet=.05;gSub=.75;gSubC=vec3(.95,.28,.16);
    #ifdef FAT_LAYER
      vec4 l=nz(p*17.+(a.rgb-.5)*.2);float lob=smoothstep(.02,.32,l.b);c=mix(lin(196.,140.,72.),lin(238.,200.,122.),lob);c=mix(c,lin(214.,150.,96.),.5*a.r);float bv=vesselNet(p,7.,.05);c=mix(c,lin(150.,44.,36.),bv*.75);gH=lob*.0011+b.r*.0003;gRough=.34;gWet=.55;gSub=.55;gSubC=vec3(.9,.5,.16);
    #endif
    #ifndef FAT_LAYER
      float lm=lipMask(p);if(lm>.001){float l=nz(vec3(p.x*95.,p.y*12.,p.z*12.)).r;float mid=1.-smoothstep(.0,.0016,abs(p.y-1.4566+.0012*cos(s.x*170.)));vec3 lc=mix(lin(158.,84.,78.),lin(180.,106.,96.),b.r*.5+l*.5);lc=mix(lc,lin(84.,36.,36.),mid*.55);c=mix(c,lc,lm*.86);gH=mix(gH,l*.00016,lm);gRough=mix(gRough,.36,lm);gWet=mix(gWet,.16,lm);}
    #endif
  }
  else{bool brow=p.z>.13&&p.y<1.55;float an=brow?p.x*22.:atan(p.x,p.z-.055)*3.2;float al=brow?p.y*20.+abs(p.x)*9.:p.y*2.2+p.z*2.;float s1=nz(vec3(an+p.y*1.5,al,id)).a,s2=nz(vec3(an*(brow?3.:4.)+p.y*4.,al*2.2,p.z*5.)).a,s3=nz(vec3(an*11.,al*2.,.4)).a;
    c=mix(lin(20.,14.,11.),lin(66.,45.,32.),s1*.5+s2*.35+s3*.3);gH=(s1*.0010+s2*.0008+s3*.0003);gRough=.62;gWet=.0;gSub=.0;
    if(brow){c=lin(50.,35.,27.)*(.7+.6*s3);if(s2*.55+s3*.6>.30+vData.z*.75)discard;}
    else{if(s3*.55+s2*.5>.22+vData.z*1.5)discard;float ed=1.-abs(dot(normalize(N),normalize(cameraPosition-p)));if(s3*.6+s2*.5<ed*ed*.62)discard;}}
#elif defined(SET_MUSCLE)
  // fibres: grain smeared along the direction the muscle pulls
  float ten=vData.z;vec3 g=normalize(vFib+vec3(1e-5));vec4 m=vec4(0.);float ws=0.;vec3 o3=vec3(id*1.7,id*.9,id*2.3);
  for(int i=-FIBN;i<=FIBN;i++){float e=float(i),w=1.-abs(e)*.085,d=e*(.0009+.00022*abs(e));m+=w*nz(p*27.+g*d*27.+o3);ws+=w;}m/=ws;vec4 m2=vec4(0.);ws=0.;
  for(int i=-3;i<=3;i++){float e=float(i),d=e*.0045;m2+=nz(p*6.5+g*d*6.5+o3);}m2/=7.;
  float k1=fine(.0040),k2=fine(.0014);float bundle=clamp(.5+(m.g-.45)*2.6*k1,0.,1.),strand=clamp(.5+(m.a-.5)*4.2*k2+(m.r-.5)*1.6*k1,0.,1.),wide=clamp(.5+(m2.r-.5)*2.4,0.,1.);
  c=mix(lin(82.,25.,23.),lin(142.,56.,46.),strand*.6+wide*.4);c=mix(c,lin(98.,30.,27.),.45*a.r);c*=.9+.2*id;
  float sept=smoothstep(.62,1.25,.5+(m.g-.45)*2.6);c=mix(c,lin(176.,120.,100.),sept*.5*k1);
  float film=smoothstep(.62,.92,nz(p*5.+id).r);c=mix(c,lin(180.,138.,122.),film*.16);
  gH=(1.-bundle)*.00050*k1+strand*.00026;gRough=.44+.10*strand;gWet=.36;gSub=.35;gSubC=vec3(.8,.10,.05);
  if(t==5)ten=1.;
  float tj=smoothstep(.30,.72,ten+(strand-.5)*.75*(1.-smoothstep(.72,1.,ten)*.75));vec3 tc=mix(lin(178.,160.,134.),lin(228.,216.,196.),strand);tc=mix(tc,lin(200.,158.,132.),.3*a.r);c=mix(c,tc,tj);gRough=mix(gRough,.36,tj);gH*=mix(1.,.5,tj);
#elif defined(SET_BONE)
  if(t==6){c=mix(lin(186.,160.,120.),lin(228.,210.,176.),a.r*.6+b.r*.4);c=mix(c,lin(164.,114.,82.),.38*smoothstep(.52,.85,nz(q*21.).r));float pore=smoothstep(.16,.06,nz(p*95.).g);c=mix(c,lin(120.,84.,60.),pore*.40);
    c=mix(c,lin(168.,120.,88.),(1.-vData.x)*.35);gH=b.r*.0007+f.r*.00016-pore*.00035;gRough=.50+.16*b.a;gWet=.16;gSub=.4;gSubC=vec3(.9,.55,.3);
    if(p.y>1.42){float su=nz(p*7.5+(b.rgb-.5)*.09).b;}
  }else if(t==7){c=mix(lin(228.,216.,190.),lin(246.,240.,226.),a.r);gRough=.16;gWet=.7;gSub=.5;gSubC=vec3(.9,.7,.45);}
  else if(t==8){c=mix(lin(196.,206.,204.),lin(226.,230.,222.),a.r);gH=b.r*.0003;gRough=.28;gWet=.55;gSub=.6;gSubC=vec3(.5,.65,.7);}
  else{c=mix(lin(196.,112.,104.),lin(218.,140.,128.),b.r);gH=f.g*.0001;gRough=.25;gWet=.8;}
#elif defined(SET_VESSEL)
  float ln=nz(vec3(q.xz*60.,q.y*9.)).r;
  if(t==10){c=mix(lin(150.,34.,30.),lin(196.,70.,58.),ln*.7+.3*a.r);c=mix(c,lin(214.,140.,118.),.18*smoothstep(.5,.8,b.r));}
  else{c=mix(lin(44.,44.,72.),lin(82.,82.,112.),ln*.6+.4*a.r);c=mix(c,lin(104.,70.,86.),.35*b.r);}
  gH=ln*.00018;gRough=.30;gWet=.7;gSub=.4;
#elif defined(SET_HEART)
  if(t==12){vec3 h=p-uHeart;vec3 ax=normalize(vec3(.62,-.62,.48));float al=dot(h,ax);vec3 rd=h-ax*al;float an=atan(dot(rd,normalize(cross(ax,vec3(0.,1.,0.)))),dot(rd,normalize(cross(ax,cross(ax,vec3(0.,1.,0.))))));
    float s1=nz(vec3(an*1.3+al*13.,al*2.2,id)).r,s2=nz(vec3(an*4.2+al*42.,al*6.,id)).r;c=mix(lin(98.,28.,26.),lin(158.,58.,48.),s1*.5+s2*.5);gH=s2*.0005+s1*.0006;
    float fat=smoothstep(.50,.92,vData.z+(b.r-.5)*.5+(a.r-.5)*.25);vec3 fc=mix(lin(206.,154.,84.),lin(240.,204.,132.),smoothstep(.03,.3,nz(p*38.).b));c=mix(c,fc,fat*.92);gH+=fat*(.0009+nz(p*38.).b*.0008);
    float net=vesselNet(p,16.,.035)*(1.-fat);c=mix(c,lin(90.,16.,22.),net*.5);gRough=.26;gWet=.9;gSub=.35;}
  else{c=mix(lin(206.,176.,150.),lin(236.,214.,190.),b.r);gH=b.r*.0002;gRough=.22;gWet=.9;gSub=.6;}
#elif defined(SET_RESP)
  if(t==14){vec3 w=p*10.5+(nz(p*5.).rgb-.5)*.20;float e=nz(w).b,e2=nz(p*23.).b;c=mix(lin(188.,112.,102.),lin(220.,156.,142.),a.r*.6+b.r*.4);float line=1.-smoothstep(.02,.16,e);c=mix(c,lin(142.,84.,84.),line*.34);
    float carbon=smoothstep(.36,.78,nz(q*13.).r*.7+line*.42)*smoothstep(.30,.65,a.a);c=mix(c,lin(58.,46.,50.),carbon*.62);c=mix(c,lin(184.,96.,90.),.25*(1.-smoothstep(0.,.10,e2)));gH=smoothstep(0.,.16,e)*.00035*fine(.0025);gRough=.36;gWet=.62;gSub=.65;gSubC=vec3(.95,.3,.24);}
  else if(t==8){c=mix(lin(200.,204.,196.),lin(230.,230.,218.),a.r);gH=b.r*.0003;gRough=.28;gWet=.6;gSub=.6;gSubC=vec3(.5,.65,.7);}
  else{c=mix(lin(196.,142.,126.),lin(226.,190.,168.),a.r);c=mix(c,lin(176.,80.,74.),vesselNet(p,24.,.05)*.4);gH=b.r*.0003;gRough=.28;gWet=.7;}
#elif defined(SET_NERVE)
  if(t==29){c=mix(lin(196.,146.,130.),lin(222.,182.,164.),a.r*.5+b.r*.5);float net=vesselNet(p,15.,.05);c=mix(c,lin(132.,28.,34.),net*.70);c=mix(c,lin(150.,60.,56.),(1.-vData.y)*.42);gH=b.r*.0002+net*.0002;gRough=.24;gWet=.95;gSub=.6;gSubC=vec3(.95,.32,.22);}
  else if(t==30){c=mix(lin(222.,206.,184.),lin(240.,230.,212.),b.r);gRough=.32;gWet=.6;gH=b.r*.0002;}
  else if(t==33){c=lin(120.,150.,168.);gRough=.15;gWet=1.;}
  else if(t==34){c=mix(lin(196.,176.,160.),lin(220.,206.,190.),b.r);gRough=.35;gWet=.5;}
  else{float ln=nz(vec3(q.xz*80.,q.y*7.)).r;c=mix(lin(204.,178.,124.),lin(240.,224.,178.),ln);c=mix(c,lin(180.,90.,74.),.35*vesselNet(p,40.,.05));gH=ln*.00025;gRough=.30;gWet=.55;gSub=.5;gSubC=vec3(.9,.6,.3);}
#elif defined(SET_EYE)
  if(t==35){vec3 d=p-vec3(sign(p.x)*.03045-.00065,1.5178,.152);float r=length(d.xy);c=mix(lin(226.,216.,206.),lin(240.,234.,228.),a.r);float v=1.-smoothstep(0.,.05,nz(p*55.+(b.rgb-.5)*.4).b);c=mix(c,lin(196.,70.,60.),v*.5*smoothstep(.0055,.013,abs(d.x)));gRough=.12;gWet=1.;gSub=.4;if(dot(p-cameraPosition,p-vec3(sign(p.x)*.03045-.00065,1.5178,.150))>0.){c=vec3(.002);gWet=0.;gRough=1.;gSub=0.;}}
  else if(t==37){vec3 d=p-vec3(sign(p.x)*.03045-.00065,1.5178,0.);float r=length(d.xy)*1000.,an=atan(d.y,d.x);float fi=nz(vec3(cos(an),sin(an),r*.05)*2.2).a*.6+nz(vec3(cos(an),sin(an),.3)*5.).a*.4;c=mix(lin(70.,44.,24.),lin(158.,108.,62.),fi);c=mix(c,lin(24.,16.,12.),smoothstep(4.7,5.9,r));c=mix(c,vec3(.004),1.-smoothstep(1.7,2.1,r));gRough=.2;gWet=1.;gSub=.0;}
  else if(t==36){c=vec3(.02);gRough=.05;gWet=1.;}
  else{c=mix(lin(176.,118.,98.),lin(198.,142.,118.),b.r);float up=p.y-1.5178;float mg=smoothstep(.0085,.0060,abs(up-(up>0.?.0:-.001)))*smoothstep(.1625,.1655,p.z);c=mix(c,lin(70.,40.,32.),mg*(up>0.?.75:.35));gRough=.42;gWet=.12;gSub=.6;}
#else
  if(t==16){c=mix(lin(92.,34.,24.),lin(124.,52.,36.),a.r);float lob=smoothstep(.0,.22,nz(p*62.).b);c*=.86+.18*lob;c=mix(c,lin(140.,70.,48.),.18*b.r);gH=b.r*.00010;gRough=.24;gWet=.85;gSub=.2;}
  else if(t==17||t==18||t==19||t==24){vec3 c0=t==17?lin(196.,120.,102.):t==18?lin(204.,126.,110.):t==19?lin(194.,140.,112.):lin(206.,150.,126.);vec3 c1=t==17?lin(226.,160.,138.):t==18?lin(230.,164.,146.):t==19?lin(222.,176.,146.):lin(230.,184.,158.);c=mix(c0,c1,a.r*.5+b.r*.5);float net=vesselNet(p,12.,.06),n2=vesselNet(p+.31,34.,.05);c=mix(c,lin(166.,46.,44.),net*.55+n2*.22);gH=b.r*.0004+net*.0003;gRough=.24;gWet=.95;gSub=.55;gSubC=vec3(.95,.3,.2);}
  else if(t==20){c=mix(lin(214.,160.,104.),lin(238.,200.,142.),smoothstep(.0,.3,nz(p*30.).b));c=mix(c,lin(160.,42.,40.),vesselNet(p,10.,.07)*.7);gH=nz(p*30.).b*.0008;gRough=.3;gWet=.8;}
  else if(t==21){float l=smoothstep(.0,.30,nz(p*30.).b);c=mix(lin(176.,112.,78.),lin(226.,176.,130.),l*.7+.3*a.r);gH=l*.0013;gRough=.34;gWet=.7;gSub=.4;}
  else if(t==22){c=mix(lin(58.,78.,40.),lin(104.,118.,58.),a.r);gH=b.r*.0002;gRough=.18;gWet=1.;}
  else if(t==23){c=mix(lin(104.,42.,34.),lin(142.,66.,52.),a.r*.6+b.r*.4);c=mix(c,lin(80.,24.,24.),vesselNet(p,30.,.05)*.5);gH=b.r*.0002;gRough=.22;gWet=.95;}
  else if(t==27){c=mix(lin(74.,26.,38.),lin(108.,46.,58.),a.r);c=mix(c,lin(150.,96.,104.),.2*smoothstep(.55,.8,b.r));gH=b.r*.0003;gRough=.24;gWet=.9;}
  else if(t==28){c=mix(lin(150.,112.,92.),lin(196.,158.,126.),a.r);gH=b.r*.0002;gRough=.32;gWet=.7;}
  else if(t==26){float l=smoothstep(.0,.28,nz(p*52.).b);bool ad=p.y<1.2;c=ad?mix(lin(198.,146.,66.),lin(230.,186.,104.),l):mix(lin(140.,58.,48.),lin(178.,88.,70.),l);c=mix(c,lin(120.,24.,26.),vesselNet(p,34.,.05)*.5);gH=l*.0005;gRough=.28;gWet=.85;}
  else{c=mix(lin(196.,122.,110.),lin(222.,156.,140.),b.r);c=mix(c,lin(160.,54.,50.),vesselNet(p,26.,.05)*.4);gH=b.r*.0003;gRough=.28;gWet=.8;}
#endif
  return c;
}
float lipMask(vec3 p){float x=abs(p.x+.0006);float top=1.4632+.0022*exp(-sq((x-.0065)/.0045))-.0012*exp(-sq(x/.0025))-.0050*sq(x/.024),bot=1.4465+.0080*sq(x/.024);return smoothstep(-.0016,.0010,min(top-p.y,p.y-bot))*(1.-smoothstep(.0225,.0265,x))*smoothstep(.125,.14,p.z);}
vec3 disease(vec3 c,vec3 p,vec4 s1,vec4 s2,vec4 s3,inout vec3 em){
  float id=floor(s2.x+.5),k=clamp(s2.y,0.,1.);bool lungT=int(st(vPart,4).z+.5)==14;
  if(id>.5){
    float d=s3.w>0.?distance(p,s3.xyz)/s3.w:0.;vec4 a=nz(p*11.),b=nz(p*38.),f=nz(p*120.);float wob=d+(a.r-.5)*.7+(b.r-.5)*.25;float m=s3.w>0.?1.-smoothstep(.82,1.0,wob):1.;float hard=m*k;
    if(id==1.){float rim=s3.w>0.?smoothstep(.62,.9,wob)*(1.-smoothstep(1.0,1.28,wob)):0.;vec3 n=mix(mix(vec3(.13,.02,.025),vec3(.42,.27,.12),smoothstep(.35,1.,k)),vec3(.05,.012,.015),b.r*.5);c=mix(c,n,hard*.95);c=mix(c,vec3(.62,.03,.03),rim*k*.75);gWet*=1.-.6*hard;gRough=mix(gRough,.55,hard);}
    else if(id==2.){float r=m*k;c=mix(c,mix(vec3(.60,.055,.035),vec3(.74,.15,.10),b.r),r*(.55+.35*a.r));c=mix(c,vec3(.32,.0,.01),vesselNet(p,20.,.10)*r*.8);gWet=mix(gWet,1.,r);gRough=mix(gRough,.18,r);em+=vec3(.10,.008,.0)*r*(.6+.4*sin(uTime*2.4));}
    else if(id==3.){float e=smoothstep(1.-k*1.05,1.12-k*.95,1.-clamp(wob*.85,0.,1.)+.15*b.r);if(s3.w<=0.)e=smoothstep(1.-k,1.15-k,a.r);c=mix(c,mix(vec3(.17,.0,.004),vec3(.36,.006,.008),b.r),e);gWet=mix(gWet,1.,e);gRough=mix(gRough,.10,e);gH+=e*.0006;}
    else if(id==4.){float e=nz(p*11.).b;float scar=1.-smoothstep(.03,.17,e);c=mix(c,lungT?mix(vec3(.40,.20,.17),vec3(.52,.32,.28),b.r):mix(vec3(.46,.19,.07),vec3(.60,.33,.12),b.r),hard*.75);c=mix(c,lungT?vec3(.60,.50,.46):vec3(.66,.52,.40),scar*hard*(lungT?.45:.85));gRough=mix(gRough,.42,hard);gH+=(1.-scar)*.0014*hard;}
    else if(id==5.){float s=smoothstep(.95-k*.85,1.2-k*.8,a.r*.75+b.r*.35+(s3.w>0.?(1.-wob)*.6:.0));if(s3.w>0.)s*=1.-smoothstep(1.,1.2,wob);c=mix(c,mix(vec3(.52,.13,.09),vec3(.72,.52,.32),smoothstep(.4,.7,b.r)),s*.92);gRough=mix(gRough,.4,s);}
    else if(id==6.){float e=nz(p*26.+(b.rgb-.5)*.1).g,e2=nz(p*13.).g;float hole=max(smoothstep(.60*k,.42*k,e),smoothstep(.55*k,.44*k,e2));c=mix(mix(c,vec3(.62,.50,.46),k*.6),vec3(.05,.022,.022),hole*k*m);gH-=hole*.0022*k;}
    else if(id==7.){float r=s3.w>0.?1.-smoothstep(.75,1.15,d+(a.r-.5)*.35):1.-smoothstep(.08+.14*k,.12+.15*k,nz(p*12.+.2).g+(b.r-.5)*.10);r*=smoothstep(0.,.25,k);vec3 t=mix(vec3(.62,.40,.31),vec3(.80,.66,.54),b.r);t=mix(t,vec3(.42,.02,.03),vesselNet(p,24.,.09));t=mix(t,vec3(.16,.03,.02),smoothstep(.62,.8,a.r)*.7);c=mix(c,t,r);gH+=nz(p*34.).b*.0014*r;}
    else if(id==8.){float s=smoothstep(.9-k*.7,1.1-k*.6,a.r*.6+b.r*.6);c=mix(c,vec3(.80,.60,.22),s*m*.9);gH+=s*.0008*m;}
    else if(id==9.){float g=dot(c,vec3(.3,.5,.2));c=mix(c,mix(vec3(g),vec3(.20,.17,.27),.65)*1.0,hard*.85);gWet*=1.-.35*hard;}
    else if(id==10.){c=mix(c,c*.55+vec3(.42,.29,.25),hard*.62);gWet=mix(gWet,1.,hard);gRough=mix(gRough,.10,hard);gH*=1.-.7*hard;}
    else if(id==11.){float r=s3.w>0.?distance(p,s3.xyz):p.y;float w=pow(.5+.5*sin(r*150.-uTime*11.+a.r*5.),6.);float net=max(vesselNet(p,22.,.08),.25);em+=vec3(1.,.72,.25)*w*net*k*1.5;c*=1.-.25*k;}
    else if(id==12.){float e=nz(p*60.).g;float hole=smoothstep(.30+.34*k,.18+.30*k,e);c=mix(c,vec3(.17,.075,.05),hole*hard*.92);gH-=hole*.0016*hard;c=mix(c,vec3(.72,.60,.44),.2*hard);}
    else if(id==13.){float cr=abs(p.y-s3.y-(nz(vec3(p.xz*30.,.2)).r-.5)*.022-(p.x-s3.x)*.55);float g=1.-smoothstep(.0008,.0019,cr);c=mix(c,vec3(.09,.005,.008),g*k);gH-=g*.003*k;c=mix(c,vec3(.45,.02,.02),k*.6*(1.-smoothstep(.0,.016,cr)));}
    else if(id==14.){float s=smoothstep(.62-.18*k,.70-.16*k,nz(p*19.+.3).r)*m;c=mix(c,vec3(.46,.38,.33),s*k*.95);gRough=mix(gRough,.5,s*k);gH-=s*.0004*k;}
    else if(id==15.){float s=smoothstep(.13+.10*k,.09+.08*k,nz(p*34.).g)+smoothstep(.16+.07*k,.11+.06*k,nz(p*13.+.4).g)*.9;c=mix(c,vec3(.27,.012,.035),clamp(s,0.,1.)*hard*.82);}
    else if(id==16.){float cr=1.-smoothstep(.52,.70,wob),rm=smoothstep(.45,.75,wob)*(1.-smoothstep(1.0,1.35,wob));c=mix(c,vec3(.58,.035,.03),rm*k*.85);c=mix(c,mix(vec3(.66,.52,.30),vec3(.18,.02,.02),smoothstep(.45,.7,b.r)),cr*k);gRough=mix(gRough,.5,cr*k);}
    else if(id==17.){c=mix(c,mix(vec3(.60,.36,.14),vec3(.74,.52,.22),b.r),hard*(.55+.4*smoothstep(.3,.7,b.r)));gRough=mix(gRough,.16,hard);}
    else if(id==18.){float s=smoothstep(.72-k*.32,.86-k*.3,a.r*.6+b.r*.5);c=mix(c,mix(vec3(.60,.05,.04),vec3(.78,.70,.38),smoothstep(.2,.7,s)),max(s,.35)*hard);gWet=1.;gH+=s*.0006*k;}
    else if(id==20.){float e=nz(p*10.).g;float dome=1.-smoothstep(.12,.44,e);c=mix(c,mix(vec3(.27,.075,.05),mix(vec3(.60,.38,.24),vec3(.70,.56,.42),b.r),dome),hard*.9);c=mix(c,vec3(.36,.02,.02),vesselNet(p,24.,.06)*dome*.5);gWet=mix(gWet,1.,hard);gRough=mix(gRough,.12,hard*dome);}
    else if(id==19.){c=mix(c,vec3(dot(c,vec3(.33)))*vec3(1.05,.92,.82),hard*.5);gH*=1.+hard;}
  }
  float ta=s1.a*(s3.w>0.?1.-smoothstep(.72,1.12,distance(p,s3.xyz)/s3.w+(nz(p*16.).r-.5)*.25):1.);
#ifdef SET_EYE
  if(int(st(vPart,4).z+.5)==37)ta*=1.-smoothstep(1.7,2.3,length(p.xy-vec2(sign(p.x)*.03045-.00065,1.5178))*1000.);// a colour on the iris is seen through the pupil: a cloudy lens
#endif
  c=mix(c,s1.rgb,ta);return c;
}
#endif
vec3 bumped(vec3 pos,vec3 n,float h,float fd){vec3 sx=vec3(dFdx(pos.x),dFdx(pos.y),dFdx(pos.z)),sy=vec3(dFdy(pos.x),dFdy(pos.y),dFdy(pos.z));vec3 r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1)*fd;vec2 d=vec2(dFdx(h),dFdy(h));vec3 g=sign(det)*(d.x*r1+d.y*r2);return normalize(abs(det)*n-g);}
`;
const CUTCOL=`
vec3 cutTissue(int t,vec3 p,vec3 ax){vec4 a=nz(p*14.),b=nz(p*55.),f=nz(p*130.);
  if(t==6){float tr=f.b;return mix(vec3(.34,.10,.06),vec3(.70,.55,.38),1.-smoothstep(.04,.34,tr))*(.85+.3*a.r);}
  if(t==4||t==5){float e=smoothstep(.0,.13,nz(p*46.).b),e2=smoothstep(.0,.10,nz(p*15.).b);return mix(vec3(.46,.27,.19),mix(vec3(.20,.036,.027),vec3(.32,.070,.052),b.r),min(e*.5+.5,e2));}
  if(t==1){return mix(vec3(.66,.42,.17),vec3(.88,.68,.38),smoothstep(.0,.28,nz(p*30.).b))*(.88+.24*a.r);}
  if(t==14){return mix(vec3(.13,.026,.022),vec3(.44,.16,.13),smoothstep(.15,.5,nz(p*85.).g));}
  if(t==16)return mix(vec3(.13,.034,.017),vec3(.21,.062,.032),b.r*.6+a.r*.4);
  if(t==29){float w=smoothstep(.45,.62,nz(p*24.).r);return mix(vec3(.46,.29,.22),vec3(.68,.55,.44),w);}if(t==30||t==32||t==31)return vec3(.76,.66,.50);
  if(t==10)return vec3(.20,.012,.012);if(t==11)return vec3(.075,.010,.020);if(t==12)return mix(vec3(.17,.030,.026),vec3(.28,.060,.046),b.r);
  if(t==8)return vec3(.60,.64,.64)*(.9+.2*b.r);if(t==7)return vec3(.80,.74,.60);if(t==23)return mix(vec3(.17,.035,.026),vec3(.32,.095,.07),a.r);if(t==27)return vec3(.11,.014,.026)*(.8+.4*b.r);
  if(t==17||t==18||t==19)return mix(vec3(.30,.16,.07),vec3(.44,.26,.13),b.r);if(t==20)return vec3(.80,.60,.30);if(t==22)return vec3(.12,.17,.03);if(t==24)return vec3(.55,.42,.12);
  return mix(vec3(.36,.12,.09),vec3(.50,.21,.16),b.r);}
`;
function makeMat(U,chunk,o){
  const SET={skin:'SET_SKIN',muscle:'SET_MUSCLE',bone:'SET_BONE',artery:'SET_VESSEL',vein:'SET_VESSEL',heart:'SET_HEART',resp:'SET_RESP',nerve:'SET_NERVE',eye:'SET_EYE'}[chunk]||'SET_ORGAN';
  const m=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.5,metalness:0,clearcoat:1,clearcoatRoughness:.22,side:THREE.DoubleSide,envMapIntensity:.62});
  m.defines=Object.assign(m.defines||{},{[SET]:1});if(chunk==='muscle'){m.defines.HAS_FIB=1;m.defines.FIBN=phone()?4:6}if(o.fat)m.defines.FAT_LAYER=1;if(o.ghost){delete m.defines[SET];m.defines.SET_GHOST=1;delete m.defines.HAS_FIB;m.defines.GHOST=1;m.transparent=true;m.depthWrite=false;m.side=THREE.FrontSide}
  m.defines.WETFILM=chunk==='muscle'?'.6':chunk==='organs'||chunk==='heart'?'.30':'.4';
  const own={uMin:{value:new THREE.Vector3(...M.chunks[chunk].min)},uScale:{value:M.chunks[chunk].scale},uGhost:{value:o.ghost?1:0},uUnder:chunk==='muscle'?V.U.uUnder:V.U.uNoUnder,uSplit:chunk==='skin'?(o.fat?U.uSplitFat:U.uSplitSkin):chunk==='muscle'?U.uSplitMuscle:U.uNoSplit,uWipe:chunk==='skin'?(o.fat?U.uWipeFat:U.uWipeSkin):chunk==='muscle'?U.uWipeMuscle:U.uNoWipe};
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,U,own);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+VPARS)
      .replace('#include <begin_vertex>','float show_;vec3 transformed=moved(position,normalize(normal),show_);vW=transformed;vWN=normalize(normal);\n#ifdef HAS_FIB\nvFib=aFib;\n#endif')
      .replace('#include <project_vertex>',`#include <project_vertex>
      #if defined(SET_SKIN)&&!defined(FAT_LAYER)
        if(uLift>0.){vec4 q=projectionMatrix*vec4(mvPosition.xyz*(1.-uLift/length(mvPosition.xyz)),1.);gl_Position.z=q.z/q.w*gl_Position.w;}
      #endif
      // cut-away material fails the depth test early instead of being shaded and thrown away
      if(max(dot(vW,uPlane.xyz)-uPlane.w,vW.x-uSplit)>.05)gl_Position.z=gl_Position.w*.99999;
      if(show_<.5)gl_Position=vec4(2.,2.,2.,1.);`);
    let f=s.fragmentShader.replace('#include <common>','#include <common>\n'+FPARS);
    f=f.replace('#include <map_fragment>',`
      int tis=int(st(vPart,4).z+.5);vec3 P=vRest;
      if(vW.x>uSplit||vW.x<uUnder)discard;if(uDrape>.5&&tis==1&&vW.y<.955&&vW.y>.645&&abs(vW.x)<.176-max(0.,vW.y-.9)*.12)discard;
      if(uWipe>.001){float w=(1.7-vW.y)/1.85+(nz(vW*6.).r-.5)*.10+(nz(vW*30.).r-.5)*.02;if(w<uWipe*1.12)discard;}
      if(dot(vW,uPlane.xyz)>uPlane.w)discard;
    `);
    f=f.replace('#include <normal_fragment_maps>',`
      gPx=length(fwidth(vRest));vec4 s1_=st(vPart,1),s2_=st(vPart,2),s3_=st(vPart,3),s4_=st(vPart,4);vec3 em_=vec3(0.);
      #ifdef GHOST
        gH=0.;gWet=1.;gRough=.12;gSub=0.;vec3 col=tis==36?vec3(.01):tis==4?vec3(.42,.16,.13):tis==1?vec3(.55,.42,.36):tis==10?vec3(.5,.1,.08):vec3(.50,.50,.48);col=mix(col,s1_.rgb,s1_.a);
      #else
        vec3 col=tissue(tis,P,vWN);col=disease(col,P,s1_,s2_,s3_,em_);
      #endif
      gAO=tis==1?vData.x:mix(vData.x,vData.y,clamp(max(uPeeled,s4_.w),0.,1.)*.85);
      if(tis==35||tis==36||tis==37)gAO=max(gAO,.72);
      diffuseColor.rgb=col;roughnessFactor=clamp(gRough,.05,1.);
      normal=bumped(-vViewPosition,normal,gH,1.);
      vec3 dn_=fwidth(normal);float var_=min(.30,dot(dn_,dn_)*.35);roughnessFactor=sqrt(roughnessFactor*roughnessFactor+var_);gWet*=1.-var_*2.2;
      totalEmissiveRadiance+=em_+vec3(.10,.62,.52)*s4_.x*(.10+.5*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.));
    `).replace('#include <clearcoat_normal_fragment_begin>','vec3 clearcoatNormal=normalize(mix(geometryNormal,normal,WETFILM));');
    f=f.replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
      #ifdef SET_SKIN
      if(st(vPart,4).z>2.5)material.specularColor*=.35;
      #endif
      material.clearcoat=saturate(gWet*clearcoat);material.clearcoatRoughness=min(1.,sqrt(sq(material.clearcoatRoughness)+var_));`);
    f=f.replace('#include <aomap_fragment>',`
      float ao=gAO*gAO*.35+gAO*.65;vec3 bounce=mix(vec3(ao),pow(vec3(ao),vec3(.55,.85,.95)),.6);
      reflectedLight.indirectDiffuse*=bounce;reflectedLight.indirectSpecular*=smoothstep(0.,.75,ao)*mix(.35,1.,ao);reflectedLight.directDiffuse*=mix(vec3(.45),vec3(1.),bounce);reflectedLight.directSpecular*=mix(.25,1.,ao);
      #if NUM_DIR_LIGHTS>0
        float nl=dot(normal,directionalLights[0].direction);float wrap=max(0.,(nl+.45)/1.45)-max(0.,nl);
        reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*gSubC*gSub*wrap*wrap*.55*ao;
        float bk=pow(saturate(dot(normalize(vViewPosition),-directionalLights[0].direction)),3.)*gSub;reflectedLight.directDiffuse+=directionalLights[0].color*gSubC*diffuseColor.rgb*bk*.12;
      #endif
    `);
    f=f.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );',`
      #ifdef GHOST
        float fr=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.2);float tr_=s4_.y;
        if(tis==36||tis==38){diffuseColor.a=.05+.9*saturate(linearToRelativeLuminance(reflectedLight.directSpecular+reflectedLight.indirectSpecular));}
        else{outgoingLight=mix(outgoingLight*.5+vec3(.05,.062,.075),vec3(.36,.44,.52),fr*.75);diffuseColor.a=(.035+.42*fr)*tr_;}
      #endif
      gl_FragColor=vec4(outgoingLight,diffuseColor.a);`);
    s.fragmentShader=f;
  };
  m.customProgramCacheKey=()=>'sfbody'+(o.ghost?'':SET)+(o.fat?'F':'')+(o.ghost?'G':'');
  return m;
}
function makeDepth(U,chunk,fat,pre){
  const m=new THREE.MeshDepthMaterial(pre?{side:THREE.DoubleSide,colorWrite:false,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2}:{depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});if(fat)m.defines=Object.assign(m.defines||{},{FAT_LAYER:1});
  const own={uMin:{value:new THREE.Vector3(...M.chunks[chunk].min)},uScale:{value:M.chunks[chunk].scale},uGhost:{value:0},uUnder:chunk==='muscle'?V.U.uUnder:V.U.uNoUnder,uSplit:chunk==='skin'?(fat?U.uSplitFat:U.uSplitSkin):chunk==='muscle'?U.uSplitMuscle:U.uNoSplit,uWipe:chunk==='skin'?(fat?U.uWipeFat:U.uWipeSkin):chunk==='muscle'?U.uWipeMuscle:U.uNoWipe};
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,own);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+VPARS).replace('#include <begin_vertex>','float show_;vec3 transformed=moved(position,normalize(normal),show_);vW=transformed;').replace('#include <project_vertex>','#include <project_vertex>\nif(show_<.5)gl_Position=vec4(2.,2.,2.,1.);');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vW,vRest;\n'+COMMON).replace('#include <map_fragment>','if(vW.x>uSplit||vW.x<uUnder)discard;'+(chunk==='skin'?'if(uDrape>.5&&vW.y<.955&&vW.y>.645&&abs(vW.x)<.176-max(0.,vW.y-.9)*.12)discard;':'')+'if(dot(vW,uPlane.xyz)>uPlane.w)discard;if(uWipe>.001){float w=(1.7-vW.y)/1.85+(texture(uNoise,vW*6.).r-.5)*.10+(texture(uNoise,vW*30.).r-.5)*.02;if(w<uWipe*1.12)discard;}')};
  m.customProgramCacheKey=()=>'sfbodydepth'+(fat?'F':'')+(chunk==='skin'?'S':'');
  return m;
}

// ---------- section face ----------
// Every closed part adds +1 where the view leaves it and -1 where the view enters it, so what is left at a pixel is exactly the part the plane cuts.
function makeCount(U,chunk,set){
  const m=new THREE.ShaderMaterial({side:THREE.DoubleSide,depthTest:false,depthWrite:false,transparent:true,blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,
    uniforms:Object.assign({},U,{uMin:{value:new THREE.Vector3(...M.chunks[chunk].min)},uScale:{value:M.chunks[chunk].scale},uGhost:{value:0},uSplit:U.uNoSplit,uWipe:U.uNoWipe,uUnder:U.uNoUnder}),
    vertexShader:VPARS+'void main(){float s;vec3 w=moved(position,normalize(normal),s);vW=w;gl_Position=s<.5?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.);gl_Position.z=0.;}',
    fragmentShader:'varying vec3 vW,vRest;varying float vPart;\n'+COMMON+`void main(){if(dot(vW,uPlane.xyz)>uPlane.w)discard;float s=gl_FrontFacing?-1.:1.;int t=int(st(vPart,4).z+.5);vec4 o=vec4(0.);
      ${set===0?'if(t==4||t==5)o.b=s;else if(t==6)o.a=s;else if(t==8)o.a=s*16.;else if(t==7)o.a=s*128.;else if(t!=1&&t!=2&&t!=3&&t!=10&&t!=11&&t!=32){o.r=s*float(t);o.g=s;}':'if(t==10)o.r=s;else if(t==11)o.g=s;else if(t==32)o.b=s;else if(t==1)o.a=s;'}
      gl_FragColor=o;}`});
  return m;
}
function makeCap(U){
  const m=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.7,clearcoat:.12,clearcoatRoughness:.3,reflectivity:.25,side:THREE.DoubleSide,envMapIntensity:.5});
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,{uMin:{value:new THREE.Vector3()},uScale:{value:1},uGhost:{value:0},uSplit:U.uNoSplit,uWipe:U.uNoWipe,uUnder:U.uNoUnder});
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vC;').replace('#include <begin_vertex>','#include <begin_vertex>\nvC=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vC;uniform highp sampler2D uCapA,uCapB,uPhoto;uniform vec2 uRes;uniform vec4 uPhotoBox;uniform float uPhotoOn;\n'+COMMON+'vec4 nz(vec3 p){return texture(uNoise,p);}\n'+CUTCOL).replace('#include <map_fragment>',`
      vec2 sc=gl_FragCoord.xy/uRes;vec4 A=texture2D(uCapA,sc),B=texture2D(uCapB,sc);A=floor(A+.5);B=floor(B+.5);
      int t=0;float bn=A.a;float tooth=floor((bn+4.)/128.),cart=floor((bn-tooth*128.+4.)/16.),bone=bn-tooth*128.-cart*16.;
      if(tooth>0.)t=7;else if(cart>0.)t=8;else if(bone>0.)t=6;else if(B.r>0.)t=10;else if(B.g>0.)t=11;else if(B.b>0.)t=32;else if(A.g>0.){t=int(A.r/A.g+.5);if(A.g>1.5&&A.r/A.g>27.)t=29;}else if(A.b>0.)t=4;else if(B.a>0.)t=1;
      if(t==0)discard;vec3 P=vC;diffuseColor.rgb=pow(cutTissue(t,P,uPlane.xyz),vec3(1.12))*.72;
      if(uPhotoOn>.01){vec2 q=(vec2(P.x,P.z)-uPhotoBox.xy)/uPhotoBox.zw;if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.)diffuseColor.rgb=mix(diffuseColor.rgb,pow(texture2D(uPhoto,q).rgb,vec3(2.2)),uPhotoOn);}`)};
  m.customProgramCacheKey=()=>'sfbodycap';return m;
}
function drawSection(){
  const c=view.cut;if(!V.cap){if(!c)return;V.cap=new THREE.Mesh(new THREE.PlaneBufferGeometry(1.2,2.2),makeCap(V.U));V.cap.receiveShadow=true;V.cap.renderOrder=-20;V.sc.add(V.cap);V.cnt={};V.cntScene=new THREE.Scene()}
  V.cap.visible=!!c;if(!c)return;
  const sz=V.ren.getDrawingBufferSize(new THREE.Vector2()),w=Math.max(2,sz.x),h=Math.max(2,sz.y);
  if(!V.capRT||V.capRT[0].width!==w||V.capRT[0].height!==h){if(V.capRT)V.capRT.forEach(t=>t.dispose());V.capRT=[0,1].map(()=>new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false}))}
  V.U.uCapA.value=V.capRT[0].texture;V.U.uCapB.value=V.capRT[1].texture;V.U.uRes.value.copy(sz);
  const ac=V.ren.autoClear,bg=new THREE.Color();V.ren.getClearColor(bg);const ba=V.ren.getClearAlpha(),sh=V.ren.shadowMap.needsUpdate;V.ren.shadowMap.needsUpdate=false;V.ren.setClearColor(0,0);
  [0,1].forEach(q=>{while(V.cntScene.children.length)V.cntScene.remove(V.cntScene.children[0]);
    for(const k in V.meshes){const m=V.meshes[k];if(m.kind==='ghost'||m.kind==='fat')continue;const set=q===0?!/skin|artery|vein/.test(m.chunk):/skin|artery|vein|nerve/.test(m.chunk);if(!set||(!m.mesh.visible&&m.chunk!=='skin'))continue;const key=k+q;let o=V.cnt[key];if(!o){o=V.cnt[key]=new THREE.Mesh(m.mesh.geometry,makeCount(V.U,m.chunk,q));o.frustumCulled=false}V.cntScene.add(o)}
    V.ren.setRenderTarget(V.capRT[q]);V.ren.clear();V.ren.render(V.cntScene,V.cam)});
  V.ren.setRenderTarget(null);V.ren.setClearColor(bg,ba);V.ren.shadowMap.needsUpdate=sh;
  const p=V.cap;p.rotation.set(0,0,0);if(c.axis==='x'){p.rotation.y=Math.PI/2;p.position.set(c.v,.8,.1)}else if(c.axis==='y'){p.rotation.x=-Math.PI/2;p.position.set(0,c.v,.1)}else p.position.set(0,.8,c.v);
}

// ---------- viewer ----------
const V={box:null,on:false};
let env=null;
async function loadEnv(ren){
  if(env&&env.ren===ren)return env.tex;
  const rt=await light(ren,DIR+'studio-light.png');env={ren,tex:rt.texture,rt};return rt.texture;
}
// real room or sky light, packed as colour (top half) and brightness (bottom half) in one small picture
async function light(ren,src){
  const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('env'));i.src=src});
  const W=img.width,H=img.height/2,c=document.createElement('canvas');c.width=W;c.height=H*2;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const p=x.getImageData(0,0,W,H*2).data,o=new Float32Array(W*H*3);
  for(let i=0;i<W*H;i++){const e=Math.pow(2,p[(i+W*H)*4]-128)/255;const j=((H-1-(i/W|0))*W+i%W)*3;for(let k=0;k<3;k++)o[j+k]=Math.min(28,p[i*4+k]*e)}
  const t=new THREE.DataTexture(o,W,H,THREE.RGBFormat,THREE.FloatType);t.mapping=THREE.EquirectangularReflectionMapping;t.minFilter=t.magFilter=THREE.LinearFilter;t.encoding=THREE.LinearEncoding;t.needsUpdate=true;
  const g=new THREE.PMREMGenerator(ren);const rt=g.fromEquirectangular(t);g.dispose();t.dispose();return rt;
}
const phone=()=>Math.min(screen.width||999,screen.height||999)<500;
function setup(box){
  const w=Math.max(220,box.clientWidth||360),h=Math.max(240,box.clientHeight||440);
  const ren=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:!!V.keepBuffer});
  if(!ren.capabilities.isWebGL2){ren.dispose();throw new Error('WebGL2 needed')}
  V.dpr=Math.min(window.devicePixelRatio||1,phone()?2:1.75);ren.setPixelRatio(V.dpr);ren.setSize(w,h);
  ren.outputEncoding=THREE.sRGBEncoding;ren.toneMapping=THREE.ACESFilmicToneMapping;ren.toneMappingExposure=1.02;ren.shadowMap.enabled=true;ren.shadowMap.type=THREE.PCFSoftShadowMap;ren.shadowMap.autoUpdate=false;
  const sc=new THREE.Scene(),cam=new THREE.PerspectiveCamera(28,w/h,.02,30);
  const cv=document.createElement('canvas');cv.width=16;cv.height=256;const g=cv.getContext('2d'),gr=g.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#2b3138');gr.addColorStop(.55,'#1a1e23');gr.addColorStop(1,'#0b0d10');g.fillStyle=gr;g.fillRect(0,0,16,256);sc.background=new THREE.CanvasTexture(cv);sc.background.encoding=THREE.sRGBEncoding;
  const key=new THREE.DirectionalLight(0xfff3e4,1.25);key.position.set(1.1,2.9,2.4);key.castShadow=true;key.shadow.mapSize.set(phone()?1536:2048,phone()?1536:2048);key.shadow.bias=-.00025;key.shadow.normalBias=.0016;key.shadow.radius=3;sc.add(key,key.target);
  const rim=new THREE.DirectionalLight(0xbfd6ff,.55);rim.position.set(-1.8,1.9,-2.2);sc.add(rim);
  const ctl=new THREE.OrbitControls(cam,ren.domElement);ctl.enableDamping=true;ctl.dampingFactor=.09;ctl.minDistance=.09;ctl.maxDistance=7;ctl.zoomSpeed=.9;ctl.rotateSpeed=.75;ctl.screenSpacePanning=true;
  cam.position.set(0,.95,4.1);ctl.target.set(0,.82,.05);
  Object.assign(V,{box,ren,sc,cam,ctl,key,rim});
  const vec=(x,y,z,q)=>({value:new THREE.Vector4(x,y,z,q)});
  const n=M.parts.length*K,H=Math.ceil(n/SW);V.state=new Float32Array(SW*H*4);V.stateTex=new THREE.DataTexture(V.state,SW,H,THREE.RGBAFormat,THREE.FloatType);V.stateTex.internalFormat='RGBA32F';V.stateTex.minFilter=V.stateTex.magFilter=THREE.NearestFilter;V.stateTex.generateMipmaps=false;
  V.U={uState:{value:V.stateTex},uNoise:{value:noiseVolume()},uTime:{value:0},uBeat:{value:0},uBreath:{value:0},uPlane:vec(0,1,0,99),uHeart:{value:new THREE.Vector3(.028,1.222,.13)},uPeeled:{value:0},uDrape:{value:0},uUnder:{value:-9},uNoUnder:{value:-9},uLift:{value:0},uFat:{value:0},uReveal:{value:0},uCapA:{value:null},uCapB:{value:null},uPhoto:{value:null},uPhotoOn:{value:0},uPhotoBox:vec(0,0,1,1),uRes:{value:new THREE.Vector2(1,1)},
    uSplitSkin:{value:9},uSplitFat:{value:9},uSplitMuscle:{value:9},uNoSplit:{value:9},uWipeSkin:{value:0},uWipeFat:{value:0},uWipeMuscle:{value:0},uNoWipe:{value:0}};
  V.chunk=k=>M.chunks[k];V.meshes={};V.extra=new THREE.Group();sc.add(V.extra);
  resetState();
}
// view = what the person asked to see; every part's state is derived from it, then the running mechanism is laid on top
const defaultView=()=>({peel:0,sys:{skin:true,muscle:true,bone:true,vessel:true,nerve:true,organs:true,resp:true,heart:true,lymph:true},split:9,hidden:new Set(),sel:-1,solo:null,cut:null,pulled:new Map(),drape:true,female:false});
let view=defaultView();
const PEEL=['Skin','Fat','Muscle','Deep muscle','Deepest muscle','Ribs open','Organs','Skeleton'];
function sysOf(p){return p.chunk==='skin'||p.chunk==='eye'?'skin':p.chunk==='artery'||p.chunk==='vein'?'vessel':p.layer==='lymph'?'lymph':p.chunk}
const FRONTRIB=/costal cartilage|sternum|manubrium|xiphoid|\brib\b|clavicle/i;
function visible(p){
  const s=sysOf(p),L=view.peel;
  if(view.solo)return view.solo.has(p.id)?1:0;
  if(view.hidden.has(p.id))return 0;
  if(p.chunk==='female')return view.female&&(L<7)?1:0;
  if(view.female&&(p.tissue==='repro'))return 0;

  if(!view.sys[s])return p.chunk==='eye'&&L>1&&view.sys.muscle?1:0;
  if(view.split<9&&(p.chunk==='skin'||p.chunk==='eye'))return 1;
  if(p.chunk==='skin')return L<=1?1:0;
  if(p.chunk==='eye')return L<=6?1:0;
  if(p.chunk==='muscle')return L>=5?(/diaphragm/i.test(p.name)&&L===5?1:0):p.level>=Math.max(1,L-1)?1:0;
  if(p.chunk==='bone')return L===5||L===6?(FRONTRIB.test(p.name)?(L===5?1:0):1):1;
  if(L===7)return 0;
  if(L===6&&p.c[1]>.98&&/intercostal|internal thoracic|internal mammary|subcostal|musculophrenic|epigastric|lateral thoracic|thoracodorsal/i.test(p.name))return 0;
  return 1;
}
function resetState(){
  const S=V.state;for(const p of M.parts){const o=p.id*K*4;S.fill(0,o,o+K*4);S[o+3]=1;S[o+18]=p.tid;}
  V.fx=new Map();applyView();
}
const beats=p=>p.chunk==='heart'||((p.chunk==='artery'||p.chunk==='vein')&&/coronary|cardiac vein|anterior interventricular|circumflex branch|marginal|atrial branch|conus|septal branch|posterolateral/i.test(p.name)&&Math.hypot(p.c[0]-.028,p.c[1]-1.222,p.c[2]-.13)<.075);
function applyView(){
  if(!V.state)return;const S=V.state;let any=false;const covered=view.peel===0&&view.sys.skin&&!V.focusSet&&!view.solo&&!view.cut&&view.split>=9&&!V.wiping&&!view.hidden.size&&!view.pulled.size;const deep=view.peel>=3&&view.peel<=5||view.hidden.size>0||!!view.solo;
  for(const p of M.parts){const o=p.id*K*4,fx=V.fx&&V.fx.get(p.id),pl=view.pulled.get(p.id);
    let vis=visible(p),gh=p.tissue==='cornea'?1:p.tissue==='lens'||p.tissue==='csf'?0:0;if(p.tissue==='lens'||p.tissue==='csf'||p.name==='Eyebrow'||p.name==='Parenchyma of pancreas')vis=0;
    if(covered&&p.chunk!=='skin'&&p.chunk!=='eye')vis=0;
    if(V.focusSet&&vis&&!view.solo){if(!V.focusSet.has(p.id)){if(p.chunk==='skin')vis=p.tissue==='skin'?1:0;if(p.chunk==='muscle'||p.chunk==='eye')vis=0;gh=Math.max(gh,p.chunk==='skin'?.5:p.chunk==='bone'?.55:.34)}}
    if(fx&&fx.show)vis=1;if(fx&&fx.hide)vis=0;if(fx&&fx.solid)gh=p.tissue==='cornea'?1:0;if(fx&&fx.ghost!=null)gh=fx.ghost;
    S[o]=pl?pl[0]:0;S[o+1]=pl?pl[1]:0;S[o+2]=pl?pl[2]:0;S[o+3]=vis;if(gh>0&&vis)any=true;
    const t=fx&&fx.tint;S[o+4]=t?t[0]:0;S[o+5]=t?t[1]:0;S[o+6]=t?t[2]:0;S[o+7]=t?t[3]:0;
    S[o+8]=fx&&fx.pattern||0;S[o+9]=fx?fx.amt||0:0;S[o+10]=fx?fx.swell||0:0;S[o+11]=fx&&fx.quiver?3:beats(p)?1:p.tissue==='lung'||(p.chunk==='resp'&&p.c[1]<1.36)?2:0;
    const f=fx&&fx.focus;S[o+12]=f?f[0]:0;S[o+13]=f?f[1]:0;S[o+14]=f?f[2]:0;S[o+15]=f?f[3]:0;
    S[o+16]=view.sel===p.id?1:fx&&fx.glow||0;S[o+17]=gh;S[o+18]=p.tid;S[o+19]=(pl||deep&&p.chunk!=='bone')?1:0;}
  V.stateTex.needsUpdate=true;V.anyGhost=any;V.U.uPeeled.value=view.peel>=6||view.solo?1:0;
  V.U.uSplitSkin.value=view.split;V.U.uSplitFat.value=view.split<9?view.split+.012:9;V.U.uUnder.value=view.split<9?view.split-.012:-9;V.U.uLift.value=view.split<9||view.cut?.007:0;
  syncMeshes();dirty(true);
}
// only the running mechanism changed: rewrite just those parts
function pushFx(){
  if(!V.state||!V.fx)return;const S=V.state;V.fx.forEach((fx,id)=>{const o=id*K*4,t=fx.tint;S[o+4]=t?t[0]:0;S[o+5]=t?t[1]:0;S[o+6]=t?t[2]:0;S[o+7]=t?t[3]:0;S[o+8]=fx.pattern||0;S[o+9]=fx.amt||0;S[o+10]=fx.swell||0;const f=fx.focus;S[o+12]=f?f[0]:0;S[o+13]=f?f[1]:0;S[o+14]=f?f[2]:0;S[o+15]=f?f[3]:0});
  V.stateTex.needsUpdate=true;dirty();
}
// with a focus on, the skin is real only when it is part of that focus, and then the shorts stay on
V.bareFocus=()=>{if(!V.focusSet)return false;const p=M.parts.find(q=>q.tissue==='skin'&&q.key==='skin'),e=p&&V.fx&&V.fx.get(p.id);return !p||!V.focusSet.has(p.id)||!!(e&&e.ghost)};
function syncMeshes(){
  const cut=!!view.cut;
  for(const k in V.meshes){const m=V.meshes[k];const ch=m.chunk;let on;
    if(m.kind==='ghost')on=M.chunks[ch].parts.some(p=>V.state[p.id*K*4+3]>0&&V.state[p.id*K*4+17]>0);else on=M.chunks[ch].parts.some(p=>V.state[p.id*K*4+3]>0&&(V.state[p.id*K*4+17]<=0));
    if(m.kind==='fat')on=on&&view.sys.skin&&!V.focusSet&&(view.peel===1||view.split<9||cut||V.wiping);
    if(m.kind==='skin')on=on&&(view.peel===0||view.split<9)||(m.kind==='skin'&&V.wiping==='skin');
    m.mesh.visible=!!on;if(m.pre)m.pre.visible=!!on;}
  if(V.drape)V.drape.visible=view.drape&&(view.peel===0||view.split<9)&&view.sys.skin&&!V.bareFocus()&&!view.solo&&!cut&&!V.wiping;
  V.U.uDrape.value=V.drape&&V.drape.visible?1:0;
  const c=view.cut,U=V.U.uPlane.value;if(c){const a=c.axis==='x'?[1,0,0]:c.axis==='z'?[0,0,1]:[0,1,0];U.set(a[0],a[1],a[2],c.v)}else U.set(0,1,0,99);
}
function addChunk(k,g){
  const mk=(kind,o)=>{const mat=makeMat(V.U,k,o),mesh=new THREE.Mesh(g,mat);let pre=null;if(kind==='solid'||kind==='fat'){mat.depthWrite=false;pre=new THREE.Mesh(g,makeDepth(V.U,k,!!o.fat,true));pre.frustumCulled=false;pre.renderOrder=-10;V.sc.add(pre)}mesh.frustumCulled=false;mesh.castShadow=kind!=='ghost';mesh.receiveShadow=kind!=='ghost';mesh.renderOrder=kind==='ghost'?5:kind==='skin'?-9:0;mesh.customDepthMaterial=makeDepth(V.U,k,!!o.fat);V.sc.add(mesh);V.meshes[k+':'+kind]={mesh,mat,chunk:k,kind,pre}};
  if(k==='skin'){mk('skin',{});mk('fat',{fat:true});makeDrape(g)}else mk('solid',{});
  mk('ghost',{ghost:true});
}
// plain medical shorts, so the whole body can be on screen while studying anywhere; one switch removes them
function makeDrape(g){
  const c=M.chunks.skin,p=c.parts.filter(q=>q.tissue==='skin').sort((a,b)=>b.nt-a.nt)[0],d=g.userData.dat,S=c.scale,mn=c.min;
  const top=.972,bot=.625,R=52,A=84,pts=[];
  for(let v=p.v0;v<p.v0+p.nv;v++){const y=d.pos[v*4+1]/65535*S+mn[1];if(y<bot-.02||y>top+.02)continue;const x=d.pos[v*4]/65535*S+mn[0];if(Math.abs(x)>.178-.014*Math.max(0,Math.min(1,(y-.87)/.04)))continue;pts.push([x,y,d.pos[v*4+2]/65535*S+mn[2]])}
  const P=[],idx=[];
  for(const sd of [1,-1]){const rad=[],cen=[];
    for(let r=0;r<=R;r++){const y=top+(bot-top)*r/R,H=[];let fz=-9,bz=9;
      for(const q of pts){if(Math.abs(q[1]-y)>.009||q[0]*sd<-.004)continue;const ax=Math.abs(q[0]);if(ax<.052&&q[1]<.905&&q[2]>.02)continue;H.push([q[0]*sd,q[2]]);if(ax<.085){fz=Math.max(fz,q[2]);bz=Math.min(bz,q[2])}}
      const k=Math.max(0,Math.min(1,(y-.755)/.05));if(fz>-9){const mz=(fz+bz)/2;H.push([-.002*k+.012*(1-k),mz+(fz-mz)*(.35+.65*k)+.004*k]);H.push([-.002*k+.012*(1-k),mz+(bz-mz)*(.35+.65*k)])}
      H.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo=[],up=[];for(const q of H){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q)}for(const q of H.slice().reverse()){while(up.length>1&&cr(up[up.length-2],up[up.length-1],q)<=0)up.pop();up.push(q)}
      const hu=lo.slice(0,-1).concat(up.slice(0,-1)),xs=hu.map(q=>q[0]),zs=hu.map(q=>q[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cz=(Math.min(...zs)+Math.max(...zs))/2;cen.push([cx,cz]);
      rad.push(Array.from({length:A},(_,a)=>{const t=a/A*6.28318,ux=Math.cos(t),uz=Math.sin(t);let best=.05;for(let h=0;h<hu.length;h++){const q=hu[h],w=hu[(h+1)%hu.length],ex=w[0]-q[0],ez=w[1]-q[1],dn=ux*ez-uz*ex;if(Math.abs(dn)<1e-9)continue;const px=q[0]-cx,pz=q[1]-cz,l=(px*ez-pz*ex)/dn,m=(px*uz-pz*ux)/dn;if(l>0&&m>=-.001&&m<=1.001)best=Math.max(best,l)}return best}))}
    for(let it=0;it<5;it++){const q=rad.map(a=>a.slice()),cc=cen.map(a=>a.slice());for(let r=0;r<=R;r++){const u=Math.max(0,r-1),w=Math.min(R,r+1);for(let a=0;a<A;a++)rad[r][a]=.36*q[r][a]+.16*(q[u][a]+q[w][a]+q[r][(a+1)%A]+q[r][(a+A-1)%A]);for(let e=0;e<2;e++)cen[r][e]=.5*cc[r][e]+.25*(cc[u][e]+cc[w][e])}}
    const base=P.length/3;
    for(let r=0;r<=R;r++){const y=top+(bot-top)*r/R,f=r/R;for(let a=0;a<=A;a++){const t=a/A*6.28318,ux=Math.cos(t),uz=Math.sin(t);
        const loose=.0045+.012*f*f+(r<5?.0018:0)+.0022*f*Math.sin(t*5.+sd+f*3.)*Math.min(1,f*2)+.0013*Math.sin(t*9.+f*14.+sd*2.)*Math.min(1,f*3);
        let rr=rad[r][a%A]+loose,x=cen[r][0]+ux*rr;const seam=Math.max(0,Math.min(1,(y-.752)/.03));if(x<.0005*seam&&seam>0)x=x*(1-seam)-.0006*seam;P.push(x*sd,y,cen[r][1]+uz*rr)}}
    for(let r=0;r<R;r++)for(let a=0;a<A;a++){const q=base+r*(A+1)+a,w=q+A+1;if(sd>0)idx.push(q,q+1,w,q+1,w+1,w);else idx.push(q,w,q+1,q+1,w,w+1)}}
  const b=new THREE.BufferGeometry();b.setAttribute('position',new THREE.Float32BufferAttribute(P,3));b.setIndex(idx);b.computeVertexNormals();
  const m=new THREE.MeshStandardMaterial({color:new THREE.Color(0x2f4148).convertSRGBToLinear(),roughness:.95,side:THREE.DoubleSide,envMapIntensity:.6});
  m.onBeforeCompile=s=>{s.uniforms.uNoise=V.U.uNoise;s.uniforms.uSplit=V.U.uSplitSkin;s.uniforms.uLift=V.U.uLift;s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vW;uniform float uLift;').replace('#include <begin_vertex>','#include <begin_vertex>\nvW=position;').replace('#include <project_vertex>','#include <project_vertex>\nif(uLift>0.){vec4 q=projectionMatrix*vec4(mvPosition.xyz*(1.-uLift*2.5/length(mvPosition.xyz)),1.);gl_Position.z=q.z/q.w*gl_Position.w;}');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vW;uniform highp sampler3D uNoise;uniform float uSplit;').replace('#include <map_fragment>','if(vW.x>uSplit)discard;float px=length(fwidth(vW));float wv=sin(vW.x*4200.+vW.z*3000.)*sin(vW.y*4200.)*(1.-smoothstep(.0003,.0009,px));float hem=1.-smoothstep(.0,.0011,min(abs(vW.y-.944),abs(vW.y-.638)));diffuseColor.rgb*=.92+.14*wv+.22*(texture(uNoise,vW*18.).r-.5)-.35*hem;')};
  V.drape=new THREE.Mesh(b,m);V.drape.castShadow=V.drape.receiveShadow=true;V.sc.add(V.drape);
}
function dirty(shadow){V.need=Math.max(V.need||0,3);if(shadow)V.shadow=true}
function fitShadow(){
  const d=V.cam.position.distanceTo(V.ctl.target),r=Math.min(1.05,Math.max(.14,d*.36)),c=V.key.shadow.camera,t=V.ctl.target;
  c.left=-r;c.right=r;c.top=r;c.bottom=-r;c.near=.2;c.far=7;c.updateProjectionMatrix();
  // the lamp follows the viewer loosely, the way a surgeon's lamp does
  const az=Math.atan2(V.cam.position.x-t.x,V.cam.position.z-t.z)+.62,e=.86;V.key.position.set(t.x+Math.sin(az)*3*Math.cos(e),t.y+3*Math.sin(e),t.z+Math.cos(az)*3*Math.cos(e));V.key.target.position.copy(t);
  const a2=az+2.6;V.rim.position.set(t.x+Math.sin(a2)*3,t.y+1.6,t.z+Math.cos(a2)*3);V.rim.target.position.copy(t);V.rim.target.updateMatrixWorld();V.key.target.updateMatrixWorld();
  V.key.shadow.normalBias=.0006+r*.0016;V.ren.shadowMap.needsUpdate=true;
}
let last=0,shadowAt=0;
const EASE=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
function frame(now){
  V.raf=requestAnimationFrame(frame);if(!V.ren)return;
  const gap=(now-last)/1000||0,dt=Math.min(.05,gap),mv=Math.min(.25,gap);last=now;const live=!V.paused;
  if(live){V.t=(V.t||0)+dt*(typeof anatSpeed==='number'?anatSpeed:1);V.U.uTime.value=V.t;
    const hr=V.hr||68,ph=(V.beatT=((V.beatT||0)+dt*hr/60*(V.irregular?.6+.9*Math.abs(Math.sin(V.t*1.7+Math.sin(V.t*4.1))):1)))%1;V.U.uBeat.value=(V.contract??1)*(ph<.14?Math.sin(ph/.14*1.5708):ph<.36?Math.cos((ph-.14)/.22*1.5708):0);
    const br=(V.rr||13)/60;V.breathT=(V.breathT||0)+dt*br;V.U.uBreath.value=(V.breathAmp??1)*(.5-.5*Math.cos(V.breathT*6.2832))}
  if(V.micro){V.micro.frame(dt,live);pace(dt);return}
  if(V.fly){const f=V.fly;f.t=Math.min(1,f.t+mv/f.d);const e=EASE(f.t);V.cam.position.lerpVectors(f.p0,f.p1,e);V.ctl.target.lerpVectors(f.t0,f.t1,e);if(f.t>=1)V.fly=null;dirty()}
  if(V.tick)V.tick(mv,now);
  if(V.wipeRun){const w=V.wipeRun;w.t+=mv/w.d;w.u.value=w.from+(w.to-w.from)*Math.min(1,w.t);dirty(w.t>=1);if(w.t>=1){V.wipeRun=null;w.done&&w.done()}}
  const moved=V.ctl.update();if(moved)dirty();
  const living=live&&V.living;
  if(!(V.need>0||living))return;
  if(V.need<=0&&now-(V.drawn||0)<30)return;V.drawn=now;
  if(V.shadow||moved&&now-shadowAt>90){fitShadow();shadowAt=now;V.shadow=false}
  drawSection();V.ren.render(V.sc,V.cam);if(V.need>0)V.need--;
  // hold a usable frame rate on slower devices by easing the pixel ratio down
  if(V.need>0)pace(dt);
}
function pace(dt){V.slow=(V.slow||0)*.95+(dt>.034?1:0)*.05;if(V.slow>.6&&V.dpr>1&&!V.keepBuffer){V.dpr=Math.max(1,V.dpr-.25);V.ren.setPixelRatio(V.dpr);V.slow=0;dirty()}}
async function mount(box,opt){
  unmount();V.on=true;const tok=V.tok=(V.tok||0)+1;opt=opt||{};
  const note=t=>{if(V.tok!==tok)return;const el=box.querySelector('.sfb-load');if(el)el.textContent=t};
  box.innerHTML='<div class="sfb-load" role="status">Preparing the body…</div>';
  await loadManifest();if(V.tok!==tok)return;
  setup(box);box.insertBefore(V.ren.domElement,box.firstChild);V.ren.domElement.style.touchAction='none';V.ren.domElement.setAttribute('aria-label','3D human body. Drag to turn, pinch or scroll to zoom, tap a structure for its name.');
  V.sc.environment=await loadEnv(V.ren);if(V.tok!==tok)return;
  if(typeof ResizeObserver==='function'){V.ro=new ResizeObserver(()=>{if(!V.ren||!V.box)return;const w=Math.max(200,V.box.clientWidth),h=Math.max(200,V.box.clientHeight);V.cam.aspect=w/h;V.cam.updateProjectionMatrix();if(V.micro){V.micro.cam.aspect=w/h;V.micro.cam.updateProjectionMatrix()}V.ren.setSize(w,h);dirty()});V.ro.observe(box)}
  bindPointer(V.ren.domElement);home(true);last=performance.now();V.raf=requestAnimationFrame(frame);V.living=true;
  const order=opt.order||CHUNKS;let done=0;
  for(const k of order){const g=geoCache[k]||(geoCache[k]=await loadChunk(k));if(V.tok!==tok)return;if(!g)continue;addChunk(k,g);done++;note('Loading the body… '+Math.round(done/order.length*100)+'%');syncMeshes();dirty(true)}
  const el=box.querySelector('.sfb-load');if(el)el.remove();V.ready=true;applyView();if(opt.onReady)opt.onReady();
}
function unmount(){
  if(V.micro)V.micro.close();
  V.on=false;V.ready=false;V.tok=(V.tok||0)+1;if(V.raf)cancelAnimationFrame(V.raf);V.raf=null;if(V.ro){V.ro.disconnect();V.ro=null}
  if(V.meshes)for(const k in V.meshes){const m=V.meshes[k];m.mat.dispose();m.pre&&m.pre.material.dispose();m.mesh.customDepthMaterial.dispose()}
  // geometry stays decoded for the next visit, only its GPU copy goes
  Object.values(geoCache).forEach(g=>g&&g.dispose());if(V.drape){V.drape.geometry.dispose();V.drape.material.dispose();V.drape=null}
  if(V.ctl)V.ctl.dispose();if(noiseTex){noiseTex.dispose();noiseTex.needsUpdate=true}if(env){env.rt.dispose();env=null}if(V.stateTex)V.stateTex.dispose();
  if(V.ren){V.ren.dispose();try{V.ren.forceContextLoss()}catch(_){}V.ren.domElement.remove()}
  if(V.cap){V.cap.geometry.dispose();V.cap.material.dispose();Object.values(V.cnt).forEach(o=>o.material.dispose())}if(V.capRT)V.capRT.forEach(t=>t.dispose());V.cap=V.capRT=V.cnt=null;V.ren=V.sc=V.cam=V.ctl=null;V.meshes={};V.tick=null;V.fly=null;V.wipeRun=null;V.wiping=null;V.focusSet=null;V.fx=null;
}
// ---------- picking: draw part numbers into one pixel ----------
let pickRT=null,pickMat={};
function pick(cx,cy){
  if(!V.ren||!V.ready)return null;const r=V.ren.domElement.getBoundingClientRect(),w=r.width,h=r.height,x=cx-r.left,y=cy-r.top;if(x<0||y<0||x>w||y>h)return null;
  if(!pickRT)pickRT=new THREE.WebGLRenderTarget(1,1,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  const bg=V.sc.background,en=V.sc.environment,keep=[],dv=V.drape&&V.drape.visible,ev=V.extra.visible;V.sc.background=null;if(V.drape)V.drape.visible=false;V.extra.visible=false;
  for(const k in V.meshes){const m=V.meshes[k];keep.push([m,m.mesh.material,m.mesh.visible]);if(m.pre)m.pre.visible=false;if(m.kind==='ghost'){m.mesh.visible=false;continue}if(!m.mesh.visible)continue;
    const key=k;if(!pickMat[key]||pickMat[key].U!==V.U){const own=makeDepth(V.U,m.chunk,m.kind==='fat');const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});if(m.kind==='fat')mat.defines={FAT_LAYER:1};
      mat.onBeforeCompile=s=>{const t={uniforms:{},vertexShader:'#include <common>',fragmentShader:'#include <common>'};own.onBeforeCompile(t);Object.assign(s.uniforms,t.uniforms);
        s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+VPARS).replace('#include <begin_vertex>','float show_;vec3 transformed=moved(position,normalize(normal),show_);vW=transformed;').replace('#include <project_vertex>','#include <project_vertex>\nif(show_<.5)gl_Position=vec4(2.,2.,2.,1.);');
        s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vW,vRest;varying float vPart;\n'+COMMON).replace('#include <map_fragment>','if(vW.x>uSplit)discard;if(dot(vW,uPlane.xyz)>uPlane.w)discard;').replace(/gl_FragColor = [^;]+;/,'float id_=floor(vPart+.5)+1.;gl_FragColor=vec4(mod(id_,256.)/255.,floor(id_/256.)/255.,0.,1.);').replace('#include <tonemapping_fragment>','').replace('#include <encodings_fragment>','')};
      mat.customProgramCacheKey=()=>'sfbodypick'+(m.kind==='fat'?'F':'');mat.toneMapped=false;mat.U=V.U;pickMat[key]=mat}
    m.mesh.material=pickMat[key]}
  const cc=new THREE.Color();V.ren.getClearColor(cc);const ca=V.ren.getClearAlpha();V.ren.setClearColor(0,1);V.cam.setViewOffset(w,h,x|0,y|0,1,1);V.ren.setRenderTarget(pickRT);V.ren.clear();V.ren.render(V.sc,V.cam);const px=new Uint8Array(4);V.ren.readRenderTargetPixels(pickRT,0,0,1,1,px);V.ren.setRenderTarget(null);V.cam.clearViewOffset();V.ren.setClearColor(cc,ca);
  keep.forEach(([m,mat,v])=>{m.mesh.material=mat;m.mesh.visible=v;if(m.pre)m.pre.visible=v});V.sc.background=bg;V.sc.environment=en;if(V.drape)V.drape.visible=dv;V.extra.visible=ev;dirty();
  const id=px[0]+px[1]*256-1;return id>=0&&id<M.parts.length?M.parts[id]:null;
}
function bindPointer(el){
  let d=null;const pts=new Map();
  el.addEventListener('pointerdown',e=>{pts.set(e.pointerId,1);d={x:e.clientX,y:e.clientY,t:performance.now(),multi:pts.size>1};
    if(V.pullMode&&pts.size===1){const p=pick(e.clientX,e.clientY);if(p&&p.chunk!=='skin'){V.ctl.enabled=false;const cur=view.pulled.get(p.id)||[0,0,0];d.pull=p;d.base=cur.slice();try{el.setPointerCapture(e.pointerId)}catch(_){}}}},true);
  el.addEventListener('pointermove',e=>{if(!d||!d.pull)return;const c=new THREE.Vector3(...d.pull.c),dist=V.cam.position.distanceTo(c),u=2*dist*Math.tan(V.cam.fov*Math.PI/360)/el.clientHeight,rt=new THREE.Vector3().setFromMatrixColumn(V.cam.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(V.cam.matrixWorld,1),dx=(e.clientX-d.x)*u,dy=-(e.clientY-d.y)*u;
    view.pulled.set(d.pull.id,[d.base[0]+rt.x*dx+up.x*dy,d.base[1]+rt.y*dx+up.y*dy,d.base[2]+rt.z*dx+up.z*dy]);d.moved=true;applyView()});
  const up=e=>{pts.delete(e.pointerId);const q=d;if(!pts.size)d=null;V.ctl&&(V.ctl.enabled=true);if(!q)return;
    if(q.pull&&q.moved){if(V.onPull)V.onPull(q.pull);return}
    if(q.multi||Math.hypot(e.clientX-q.x,e.clientY-q.y)>7||performance.now()-q.t>600)return;const p=pick(e.clientX,e.clientY);select(p?p.id:-1);if(V.onPick)V.onPick(p)};
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',e=>{pts.delete(e.pointerId);d=null;V.ctl&&(V.ctl.enabled=true)});
}
// ---------- moves ----------
function flyTo(t,dist,dir,secs){
  if(!V.cam)return;const t1=new THREE.Vector3(...t),v=dir?new THREE.Vector3(...dir).normalize():V.cam.position.clone().sub(V.ctl.target).normalize();const asp=V.cam.aspect;if(asp<1)dist/=Math.max(.55,Math.min(1,asp*1.25));
  V.fly={t:0,d:secs||1.1,p0:V.cam.position.clone(),t0:V.ctl.target.clone(),t1,p1:t1.clone().addScaledVector(v,dist)};if(secs===0){V.cam.position.copy(V.fly.p1);V.ctl.target.copy(t1);V.fly=null;V.shadow=true}dirty();
}
function home(now){const a=V.cam.aspect,d=a<.62?1.92/(2*Math.tan(14*Math.PI/180))/Math.min(1,a/.50):3.95;flyTo([0,.80,.06],d,[.0,.03,1],now?0:1)}
function boundsOf(ps){const lo=[9,9,9],hi=[-9,-9,-9];ps.forEach(p=>{for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],p.c[a]-p.h[a]);hi[a]=Math.max(hi[a],p.c[a]+p.h[a])}});return {c:lo.map((x,a)=>(x+hi[a])/2),r:Math.max(.02,Math.hypot(...lo.map((x,a)=>hi[a]-x))/2)}}
function frameParts(ps,dir,k,secs){if(!ps.length)return;const b=boundsOf(ps);flyTo(b.c,Math.max(.12,b.r*(k||1.25)/Math.tan(14*Math.PI/180)),dir,secs)}
function find(q){if(!M)return [];const list=Array.isArray(q)?q:[q];const out=new Set();list.forEach(x=>{const rx=x instanceof RegExp?x:null;if(rx){M.parts.forEach(p=>{if(rx.test(p.name))out.add(p)})}else if(typeof x==='object'){M.parts.forEach(p=>{if((!x.t||[].concat(x.t).includes(p.tissue))&&(!x.n||x.n.test(p.name))&&(!x.not||!x.not.test(p.name))&&(!x.side||(x.side==='L'?p.c[0]>.002:p.c[0]<-.002)))out.add(p)})}else{const s=String(x).toLowerCase();M.parts.forEach(p=>{if(p.key===s)out.add(p)})}});return [...out]}
function select(id){view.sel=id;applyView()}
function setPeel(n,anim){
  n=Math.max(0,Math.min(PEEL.length-1,n|0));const from=view.peel;view.peel=n;view.solo=null;
  if(anim&&V.ready&&from===0&&n>=1){V.wiping='skin';V.wipeRun={u:V.U.uWipeSkin,from:0,to:1,t:0,d:1.1,done:()=>{V.wiping=null;V.U.uWipeSkin.value=0;applyView()}}}
  applyView();
}
window.SFBody={V,light,section:drawSection,noise:noiseVolume,phone,TIS,PATTERN,PEEL,mount,unmount,find,frameParts,flyTo,home,select,setPeel,applyView,pushFx,resetState,pick,sysOf,boundsOf,dirty,
  get view(){return view},get parts(){return M?M.parts:[]},get ready(){return !!V.ready},manifest:loadManifest,
  setView(o){Object.assign(view,o);applyView()},resetView(){const d=view.drape;view=defaultView();view.drape=d;if(V.state)applyView()},
  setFocus(ps){V.focusSet=ps?new Set(ps.map(p=>p.id)):null;applyView()},setFx(map){V.fx=map||new Map();applyView()}};
})();
