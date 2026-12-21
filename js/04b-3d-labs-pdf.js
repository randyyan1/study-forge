// ==================== THREE.JS r128 MULTI-MODEL 3D ENGINE (HUMAN BODY, CHEMISTRY, CUSTOM GLB) ====================
let t3={ren:null,sc:null,cam:null,ctl:null,raf:null,clk:null,ro:null,layers:{},click:[],sel:null,prevE:0,clips:[],dvtEmb:null,dvtCurve:null,heart:null,chemGrp:null,customGrp:null,root:null,t:0,bodyMeshes:[]};

function dispose3DObject(obj){
  if(!obj)return;
  obj.traverse(node=>{
    if(node.geometry&&typeof node.geometry.dispose==='function'){try{node.geometry.dispose()}catch(_){}}
    if(node.material){
      const mats=Array.isArray(node.material)?node.material:[node.material];
      mats.forEach(m=>{try{if(m&&typeof m.dispose==='function')m.dispose()}catch(_){}});
    }
  });
}

function unmount3D(){
  if(t3.raf){cancelAnimationFrame(t3.raf);t3.raf=null}
  if(t3.ro){try{t3.ro.disconnect()}catch(_){}t3.ro=null}
  if(t3.sc){dispose3DObject(t3.sc)}
  if(t3.ctl&&typeof t3.ctl.dispose==='function'){try{t3.ctl.dispose()}catch(_){}}
  if(t3.ren){try{t3.ren.dispose()}catch(_){}t3.ren=null}
  t3.sc=null;t3.ctl=null;t3.root=null;t3.chemGrp=null;t3.customGrp=null;t3.sel=null;
}
function mount3D(box){
  if(!box)return;
  if(window.THREE&&THREE.OrbitControls)return mount3Dnow(box);
  box.innerHTML='<div class="m" style="padding:16px;color:#cfd6df">Loading 3D engine…</div>';
  loadThree().then(()=>{const b=$('v3dBox');if(b&&sec=='study'&&sub=='anat')mount3Dnow(b)})
    .catch(()=>{const b=$('v3dBox');if(b)b.innerHTML='<div class="m" style="padding:16px;color:#fecaca">The 3D engine needs internet the first time. Reconnect and reopen this screen.</div>'});
}

function buildHumanBody(){
  const mkMat=(col,o={})=>new THREE.MeshStandardMaterial({
    color:col,roughness:o.r??0.45,metalness:o.m??0.06,
    transparent:!!o.tr,opacity:o.op??1,clippingPlanes:t3.clips,side:o.ds?THREE.DoubleSide:THREE.FrontSide
  });
  t3.root=new THREE.Group(); t3.click=[]; t3.bodyMeshes=[];
  t3.layers={skeletal:new THREE.Group(),cardio:new THREE.Group(),resp:new THREE.Group(),endo:new THREE.Group(),nervous:new THREE.Group(),visceral:new THREE.Group()};
  Object.entries(t3.layers).forEach(([k,g])=>{g.visible=(anatLayerVis[k]!==false);t3.root.add(g)});

  const shellMat=new THREE.MeshStandardMaterial({color:0x64748b,roughness:0.85,transparent:true,opacity:0.09,depthWrite:false,clippingPlanes:t3.clips});
  const torso=new THREE.Mesh(new THREE.CylinderGeometry(0.30,0.24,1.16,24),shellMat);torso.position.set(0,0.48,0);torso.scale.set(1.08,1,0.68);t3.root.add(torso);
  const headS=new THREE.Mesh(new THREE.SphereGeometry(0.22,20,20),shellMat);headS.position.set(0,1.42,0.01);headS.scale.set(0.88,1.08,0.95);t3.root.add(headS);

  const addP=(g,geo,mat,name,pos,rot,sc)=>{
    const m=new THREE.Mesh(geo,mat);
    if(pos)m.position.set(...pos);if(rot)m.rotation.set(...rot);if(sc)m.scale.set(...sc);
    m.userData.anatName=name;m.userData.baseEmissive=mat.emissive?mat.emissive.getHex():0;
    g.add(m);t3.click.push(m);t3.bodyMeshes.push(m);return m;
  };

  // Skeletal
  const bm=()=>mkMat(0xe8e2d5,{r:0.42});
  addP(t3.layers.skeletal,new THREE.SphereGeometry(0.19,20,20),bm(),'Cranium',[0,1.45,0],null,[0.9,1.02,1.04]);
  addP(t3.layers.skeletal,new THREE.CylinderGeometry(0.09,0.07,0.11,14),bm(),'Cranium',[0,1.29,0.06],null,[1,1,0.85]);
  for(let i=0;i<16;i++)addP(t3.layers.skeletal,new THREE.CylinderGeometry(0.048,0.052,0.055,12),bm(),'Vertebral Column',[0,1.18-i*0.078,-0.10]);
  addP(t3.layers.skeletal,new THREE.BoxGeometry(0.065,0.46,0.025),bm(),'Rib Cage',[0,0.72,0.19]);
  for(let i=0;i<7;i++)addP(t3.layers.skeletal,new THREE.TorusGeometry(0.25-Math.abs(i-2.5)*0.014,0.015,8,28,Math.PI*1.55),bm(),'Rib Cage',[0,0.92-i*0.072,0.01],[Math.PI/2,0,-Math.PI*0.27]);
  addP(t3.layers.skeletal,new THREE.TorusGeometry(0.23,0.062,10,22),bm(),'Pelvis',[0,-0.04,0],[Math.PI/2,0,0],[1.06,0.78,1]);
  [-0.18,0.18].forEach(x=>addP(t3.layers.skeletal,new THREE.CylinderGeometry(0.042,0.036,0.92,12),bm(),'Femur',[x,-0.60,0]));
  [-0.36,0.36].forEach(x=>addP(t3.layers.skeletal,new THREE.CylinderGeometry(0.032,0.028,0.58,12),bm(),'Humerus',[x,0.68,-0.02],[0,0,x<0?0.12:-0.12]));

  // Cardiovascular
  const am=()=>mkMat(0xd9383a,{r:0.32}),vm=()=>mkMat(0x2563eb,{r:0.32}),hm=()=>mkMat(0xb91c1c,{r:0.28});
  t3.heart=addP(t3.layers.cardio,new THREE.SphereGeometry(0.135,24,24),hm(),'Heart',[0.05,0.68,0.11],[0,0,-0.25],[0.92,1.18,0.84]);
  addP(t3.layers.cardio,new THREE.TorusGeometry(0.075,0.024,10,20,Math.PI),am(),'Aorta',[0.01,0.82,0.06],[0,Math.PI/2,0]);
  addP(t3.layers.cardio,new THREE.CylinderGeometry(0.028,0.026,0.88,12),am(),'Aorta',[-0.03,0.36,0.01]);
  addP(t3.layers.cardio,new THREE.CylinderGeometry(0.032,0.032,0.92,12),vm(),'Inferior Vena Cava',[0.07,0.28,0.04]);
  addP(t3.layers.cardio,new THREE.CylinderGeometry(0.020,0.018,0.96,12),vm(),'Deep Femoral Vein',[0.15,-0.58,0.05],[0,0,0.09]);
  addP(t3.layers.cardio,new THREE.CylinderGeometry(0.024,0.022,0.34,12),vm(),'Pulmonary Artery',[0.02,0.79,0.09],[0,0,Math.PI/2]);
  t3.dvtCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.19,-0.95,0.05),new THREE.Vector3(0.14,-0.34,0.05),
    new THREE.Vector3(0.07,0.22,0.05),new THREE.Vector3(0.06,0.64,0.11),
    new THREE.Vector3(0.03,0.79,0.10),new THREE.Vector3(-0.21,0.77,0.05)
  ]);
  t3.dvtEmb=new THREE.Mesh(new THREE.SphereGeometry(0.056,16,16),new THREE.MeshStandardMaterial({color:0xf59e0b,emissive:0xff6b00,emissiveIntensity:0.95}));
  t3.dvtEmb.visible=false; t3.root.add(t3.dvtEmb);

  // Respiratory
  addP(t3.layers.resp,new THREE.CylinderGeometry(0.028,0.028,0.34,14),mkMat(0xcbd5e1,{r:0.5}),'Trachea',[0,0.99,0.04]);
  [-0.20,0.20].forEach(x=>addP(t3.layers.resp,new THREE.SphereGeometry(0.175,20,20),mkMat(0xe5989b,{tr:true,op:0.72,r:0.55}),'Lungs',[x,0.73,0.03],null,[0.80,1.40,0.82]));

  // Endocrine
  addP(t3.layers.endo,new THREE.SphereGeometry(0.032,12,12),mkMat(0xeab308,{r:0.35}),'Pituitary Gland',[0,1.35,0.06]);
  addP(t3.layers.endo,new THREE.TorusGeometry(0.058,0.020,8,18,Math.PI),mkMat(0xfacc15,{r:0.35}),'Thyroid Gland',[0,1.08,0.07],[0,0,Math.PI]);
  [-0.12,0.12].forEach(x=>addP(t3.layers.endo,new THREE.ConeGeometry(0.036,0.055,10),mkMat(0xeab308,{r:0.35}),'Adrenal Glands',[x,0.29,-0.03]));
  addP(t3.layers.endo,new THREE.CylinderGeometry(0.032,0.026,0.22,12),mkMat(0xf59e0b,{r:0.4}),'Pancreas',[0.01,0.34,0.08],[0,0,Math.PI/2.2]);

  // Visceral
  addP(t3.layers.visceral,new THREE.SphereGeometry(0.135,18,18),mkMat(0x8b4513,{r:0.42}),'Liver',[-0.12,0.44,0.08],[0,0,0.22],[1.22,0.68,0.78]);
  addP(t3.layers.visceral,new THREE.SphereGeometry(0.095,16,16),mkMat(0xd97757,{r:0.45}),'Stomach',[0.10,0.41,0.09],[0,0,-0.35],[0.88,1.12,0.72]);
  [-0.12,0.12].forEach(x=>addP(t3.layers.visceral,new THREE.SphereGeometry(0.056,14,14),mkMat(0x9b2c2c,{r:0.4}),'Kidneys',[x,0.21,-0.04],null,[0.74,1.25,0.62]));

  // Nervous
  addP(t3.layers.nervous,new THREE.SphereGeometry(0.155,20,20),mkMat(0xa855f7,{r:0.45}),'Brain',[0,1.46,0],null,[0.98,0.88,1.10]);
  addP(t3.layers.nervous,new THREE.CylinderGeometry(0.018,0.014,1.28,10),mkMat(0xc084fc,{r:0.45}),'Spinal Cord',[0,0.68,-0.10]);

  t3.sc.add(t3.root);
}

function buildChemScene(){
  if(!t3.sc)return;
  if(t3.chemGrp){t3.sc.remove(t3.chemGrp);t3.chemGrp=null}
  t3.chemGrp=new THREE.Group();
  t3.chemGrp.userData.els=[];
  t3.chemGrp.userData.click=[];
  if(anatChemMode=='atom'){
    const info=CHEM_ATOMS[anatAtom]||CHEM_ATOMS.Na;
    const nuc=new THREE.Mesh(new THREE.SphereGeometry(0.24,24,24),new THREE.MeshStandardMaterial({color:info.col,emissive:info.col,emissiveIntensity:0.28,roughness:0.3}));
    nuc.userData.anatName=`${info.name} (${anatAtom}, Z=${info.z})`;
    nuc.userData.anatInfo=`Shells: ${info.shells.join(', ')} · ${info.role}`;
    t3.chemGrp.add(nuc);t3.chemGrp.userData.click.push(nuc);
    info.shells.forEach((cnt,si)=>{
      const rad=0.56+si*0.32;
      const ring=new THREE.Mesh(new THREE.TorusGeometry(rad,0.011,8,64),new THREE.MeshBasicMaterial({color:0x94a3b8}));
      ring.rotation.x=Math.PI/2+si*0.38; ring.rotation.y=si*0.52;
      t3.chemGrp.add(ring);
      for(let i=0;i<cnt;i++){
        const e=new THREE.Mesh(new THREE.SphereGeometry(0.052,12,12),new THREE.MeshBasicMaterial({color:0x38bdf8}));
        t3.chemGrp.add(e);
        t3.chemGrp.userData.els.push({m:e,rad,a:(i/cnt)*Math.PI*2,sp:1.6-si*0.22,tx:ring.rotation.x,ty:ring.rotation.y});
      }
    });
  }else{
    const mol=CHEM_MOLS[anatMol]||CHEM_MOLS.H2O;
    const pts=mol.atoms.map(a=>new THREE.Vector3(a[1],a[2],a[3]));
    mol.atoms.forEach((a,i)=>{
      const sym=a[0], st=CPK[sym]||{c:0x94a3b8,r:0.18};
      const m=new THREE.Mesh(new THREE.SphereGeometry(st.r,22,22),new THREE.MeshStandardMaterial({color:st.c,roughness:0.32,metalness:0.08}));
      m.position.copy(pts[i]);
      const ai=CHEM_ATOMS[sym];
      m.userData.anatName=`${mol.name} — ${ai?ai.name+' ('+sym+')':sym}`;
      m.userData.anatInfo=`${mol.formula} (${mol.geom}, ${mol.polarity}). ${ai?ai.role:mol.bio}`;
      t3.chemGrp.add(m);t3.chemGrp.userData.click.push(m);
    });
    const bMat=new THREE.MeshStandardMaterial({color:0xcbd5e1,roughness:0.4});
    mol.bonds.forEach(([ia,ib,ord])=>{
      const p1=pts[ia],p2=pts[ib],dir=new THREE.Vector3().subVectors(p2,p1),len=dir.length();
      const mid=new THREE.Vector3().addVectors(p1,p2).multiplyScalar(0.5);
      const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.clone().normalize());
      const offsets=ord==2?[-0.045,0.045]:[0];
      offsets.forEach(off=>{
        const cyl=new THREE.Mesh(new THREE.CylinderGeometry(ord==2?0.026:0.036,ord==2?0.026:0.036,len,10),bMat);
        cyl.position.copy(mid);cyl.quaternion.copy(q);
        if(off)cyl.position.z+=off;
        t3.chemGrp.add(cyl);
      });
    });
  }
  t3.chemGrp.visible=(anatModel=='chem');
  t3.sc.add(t3.chemGrp);
}

async function loadSavedGlb(id){
  if(!t3.sc||!window.THREE||!THREE.GLTFLoader)return;
  if(t3.customGrp){t3.sc.remove(t3.customGrp);t3.customGrp=null}
  const buf=await tget('glb_'+id);
  if(!buf){if($('v3Msg'))$('v3Msg').textContent='Saved model data not found on this device. Re-import the .glb file.';return}
  const blob=new Blob([buf]),url=URL.createObjectURL(blob);
  new THREE.GLTFLoader().load(url,gltf=>{
    URL.revokeObjectURL(url);
    if(!t3.sc)return;
    if(t3.customGrp)t3.sc.remove(t3.customGrp);
    t3.customGrp=gltf.scene;
    const box=new THREE.Box3().setFromObject(t3.customGrp),sz=box.getSize(new THREE.Vector3()).length()||1,ctr=box.getCenter(new THREE.Vector3());
    t3.customGrp.position.sub(ctr);t3.customGrp.scale.setScalar(2.1/sz);
    t3.customGrp.visible=anatModel.startsWith('custom:');
    t3.sc.add(t3.customGrp);
    if($('v3Msg'))$('v3Msg').textContent='Custom 3D model loaded offline ✓';
  },undefined,()=>{URL.revokeObjectURL(url);if($('v3Msg'))$('v3Msg').textContent='Could not parse GLB/GLTF file.'});
}

function sync3DVisibility(){
  if(!t3.sc)return;
  const isBody=(anatModel=='body'), isChem=(anatModel=='chem'), isCust=anatModel.startsWith('custom:');
  if(t3.root)t3.root.visible=isBody;
  if(t3.chemGrp)t3.chemGrp.visible=isChem;
  if(t3.customGrp)t3.customGrp.visible=isCust;
  if(isBody&&t3.cam&&t3.ctl){t3.ctl.target.set(0,0.35,0)}
  else if(t3.ctl){t3.ctl.target.set(0,0,0)}
}

function mount3Dnow(box){
  if(!window.THREE||!box)return;
  unmount3D();
  t3.clk=new THREE.Clock();
  t3.sc=new THREE.Scene(); t3.sc.background=new THREE.Color(0x0f1419);
  t3.cam=new THREE.PerspectiveCamera(45,(box.clientWidth||360)/440,0.1,100);
  t3.cam.position.set(0,0.45,3.4);
  t3.ren=new THREE.WebGLRenderer({antialias:true});
  t3.ren.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  t3.ren.setSize(box.clientWidth||360,440);
  t3.ren.localClippingEnabled=true;
  box.innerHTML=''; box.appendChild(t3.ren.domElement);
  if(typeof ResizeObserver==='function'){
    t3.ro=new ResizeObserver(()=>{
      if(!t3.ren||!t3.cam||!box)return;
      const w=Math.max(220,box.clientWidth||360), h=Math.max(240,box.clientHeight||440);
      t3.cam.aspect=w/h;t3.cam.updateProjectionMatrix();
      t3.ren.setSize(w,h);
    });
    t3.ro.observe(box);
  }
  t3.ctl=new THREE.OrbitControls(t3.cam,t3.ren.domElement);
  t3.ctl.enableDamping=true; t3.ctl.target.set(0,anatModel=='body'?0.35:0,0);

  t3.sc.add(new THREE.AmbientLight(0xffffff,0.75));
  const dl1=new THREE.DirectionalLight(0xffffff,1.0);dl1.position.set(3,5,4);t3.sc.add(dl1);
  const dl2=new THREE.DirectionalLight(0x93c5fd,0.45);dl2.position.set(-3,-2,-3);t3.sc.add(dl2);

  t3.clips=[
    new THREE.Plane(new THREE.Vector3(-1,0,0),2),
    new THREE.Plane(new THREE.Vector3(0,0,-1),2),
    new THREE.Plane(new THREE.Vector3(0,-1,0),2)
  ];

  buildHumanBody();
  buildChemScene();
  if(anatModel.startsWith('custom:'))loadSavedGlb(anatModel.slice(7));
  sync3DVisibility();

  const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();
  t3.ren.domElement.addEventListener('pointerup',e=>{
    const r=t3.ren.domElement.getBoundingClientRect();
    ptr.x=((e.clientX-r.left)/r.width)*2-1; ptr.y=-((e.clientY-r.top)/r.height)*2+1;
    ray.setFromCamera(ptr,t3.cam);
    const pool=anatModel=='body'?t3.click.filter(m=>m.parent&&m.parent.visible):anatModel=='chem'?(t3.chemGrp&&t3.chemGrp.userData.click)||[]:[];
    const hits=ray.intersectObjects(pool,false);
    if(hits.length){
      const m=hits[0].object;
      if(t3.sel&&t3.sel.material&&t3.sel.material.emissive)t3.sel.material.emissive.setHex(t3.prevE||0);
      t3.sel=m; t3.prevE=(m.material&&m.material.emissive)?m.material.emissive.getHex():0;
      if(m.material&&m.material.emissive)m.material.emissive.setHex(0x2dd4bf);
      const name=m.userData.anatName||'Structure';
      const info=m.userData.anatInfo||ANAT_INFO[name]||'3D structure.';
      anatSelected={name,info};
      const el=$('anatInfoBox');
      if(el)el.innerHTML=`<div class="notice info"><div class="pillbar"><b>${esc(name)}</b><button class="b sm pri" data-a="v3card">+ Flashcard</button></div><div style="font-weight:400;margin-top:4px">${esc(info)}</div></div>`;
    }
  });

  function loop(){
    t3.raf=requestAnimationFrame(loop);
    const dt=Math.min(0.05,t3.clk.getDelta());
    if(anatPlaying)t3.t+=dt*anatSpeed;

    if(anatModel=='body'){
      const pObj=PATHOLOGIES.find(p=>p.id==anatPathId);
      const hiOrgans=pObj?pObj.organs:[];
      const pulse=0.35+0.45*Math.abs(Math.sin(t3.t*2.6));
      t3.bodyMeshes.forEach(m=>{
        if(m===t3.sel)return;
        if(hiOrgans.includes(m.userData.anatName)){
          m.material.emissive.setHex(0xf59e0b);
          m.material.emissiveIntensity=pulse;
        }else{
          m.material.emissive.setHex(m.userData.baseEmissive||0);
          m.material.emissiveIntensity=1;
        }
      });

      if(anatPathId=='dvt'&&t3.dvtEmb){
        t3.dvtEmb.visible=true;
        const u=(t3.t*0.14)%1;
        t3.dvtCurve.getPointAt(u,t3.dvtEmb.position);
        const ph=$('simPhase');
        if(ph)ph.textContent=u<0.22?'1. Thrombus forms in Deep Femoral Vein':u<0.48?'2. Embolus ascends Inferior Vena Cava':u<0.72?'3. Passes Right Atrium → Right Ventricle':'4. Lodges in Pulmonary Artery → Pulmonary Embolism (PE)';
      }else if(t3.dvtEmb)t3.dvtEmb.visible=false;

      if(anatPathId=='arrhythmia'&&t3.heart){
        const rate=anatArr=='nsr'?1.2:anatArr=='afib'?2.4:anatArr=='vtach'?3.8:0.6;
        const p=1+0.11*Math.abs(Math.sin(t3.t*rate*Math.PI));
        t3.heart.scale.set(0.92*p,1.18*p,0.84*p);
        drawECG(t3.t);
      }else if(t3.heart){
        t3.heart.scale.set(0.92,1.18,0.84);
      }
    }else if(anatModel=='chem'&&t3.chemGrp){
      if(anatChemMode=='atom'){
        (t3.chemGrp.userData.els||[]).forEach(el=>{
          const a=el.a+t3.t*el.sp;
          const v=new THREE.Vector3(Math.cos(a)*el.rad,Math.sin(a)*el.rad,0);
          v.applyEuler(new THREE.Euler(el.tx,el.ty,0));
          el.m.position.copy(v);
        });
      }else if(anatPlaying){
        t3.chemGrp.rotation.y=t3.t*0.45;
      }
    }
    t3.ctl.update(); t3.ren.render(t3.sc,t3.cam);
  }
  loop();
}

function drawECG(t){
  const cv=$('ecgCanvas');if(!cv)return;
  const targetW=cv.clientWidth||340;
  if(cv.width!==targetW)cv.width=targetW;
  if(cv.height!==115)cv.height=115;
  const ctx=cv.getContext('2d'),W=cv.width,H=cv.height;
  ctx.fillStyle='#09140f';ctx.fillRect(0,0,W,H);
  ctx.strokeStyle='#163626';ctx.lineWidth=1;
  for(let x=0;x<W;x+=22){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}
  for(let y=0;y<H;y+=22){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke()}
  ctx.strokeStyle='#4ade80';ctx.lineWidth=2.5;ctx.beginPath();
  for(let x=0;x<W;x++){
    const ph=((x/W)*3.5+t*0.85)%1; let y=0;
    if(anatArr=='nsr'){
      if(ph>0.1&&ph<0.18)y=-10*Math.sin(((ph-0.1)/0.08)*Math.PI);
      else if(ph>0.24&&ph<0.27)y=10;else if(ph>=0.27&&ph<0.31)y=-42;else if(ph>=0.31&&ph<0.34)y=14;
      else if(ph>0.44&&ph<0.58)y=-14*Math.sin(((ph-0.44)/0.14)*Math.PI);
    }else if(anatArr=='afib'){
      const f=((x/W)*2.8+t*1.15)%1; y=Math.sin(x*0.45+t*9)*4+(f>0.2&&f<0.25?-36:0);
    }else if(anatArr=='vtach'){
      y=-35*Math.sin((x*0.09+t*6.5)*Math.PI);
    }else{
      const pPh=((x/W)*4.2+t*0.9)%1, qPh=((x/W)*1.6+t*0.4)%1;
      y=(pPh>0.1&&pPh<0.2?-10:0)+(qPh>0.4&&qPh<0.46?-36:0);
    }
    const py=H*0.56+y; if(x===0)ctx.moveTo(x,py);else ctx.lineTo(x,py);
  }
  ctx.stroke();
}

function stopLabCam(){
  clearInterval(labCamInt);labCamInt=null;labCamOn=false;
  if(labStream){try{labStream.getTracks().forEach(t=>t.stop())}catch(e){}labStream=null}
}
async function startLabCam(){
  stopLabCam();
  try{
    labStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:640},height:{ideal:360}},audio:false});
    labCamOn=true; render();
    setTimeout(()=>{const v=$('labCamVid');if(v&&labStream){v.srcObject=labStream;v.play().catch(()=>{})}},50);
    const snap=()=>{
      const v=$('labCamVid');if(!v||!v.videoWidth)return;
      const c=document.createElement('canvas');c.width=320;c.height=180;
      c.getContext('2d').drawImage(v,0,0,320,180);
      const ts=new Date().toLocaleTimeString([],{minute:'2-digit',second:'2-digit'});
      labFrames.push({ts,data:c.toDataURL('image/jpeg',0.62).split(',')[1]});
      if(labFrames.length>6)labFrames.shift();
      const fc=$('labFrameCnt');if(fc)fc.textContent=labFrames.length+' snapshots captured';
    };
    setTimeout(snap,1800);
    labCamInt=setInterval(snap,3500);
  }catch(e){
    labCamOn=false; toast('Camera unavailable — continuing with voice talk-through.');
    render();
  }
}



async function extractVideoFrames(fileOrBlob,count=4){
  return new Promise(resolve=>{
    const v=document.createElement('video'),url=URL.createObjectURL(fileOrBlob);
    v.src=url;v.muted=true;v.playsInline=true;
    v.onloadedmetadata=async()=>{
      const dur=Math.max(1,v.duration||4),frames=[],c=document.createElement('canvas');
      c.width=320;c.height=180;const ctx=c.getContext('2d');
      for(let i=0;i<count;i++){
        v.currentTime=Math.min(dur-0.1,(dur/(count+1))*(i+1));
        await new Promise(ok=>v.onseeked=ok);
        ctx.drawImage(v,0,0,c.width,c.height);
        frames.push(c.toDataURL('image/jpeg',0.65).split(',')[1]);
      }
      URL.revokeObjectURL(url);resolve(frames);
    };
    v.onerror=()=>{URL.revokeObjectURL(url);resolve([])};
  });
}


// ==================== PDF.JS & READING ====================
async function loadPdfJs(){
  if(window.pdfjsLib)return;
  await new Promise((ok,no)=>{const e=document.createElement('script');e.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';e.onload=ok;e.onerror=()=>no(new Error('pdf.js failed'));document.head.appendChild(e)});
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}
async function renderPdfPageCanvas(){
  const cv=$('pdfCanvas');if(!cv||!pdfDocObj||!cd)return;
  try{
    const zoom=Math.max(0.7,Math.min(3.0,+(S.rd.pdfZoom||1.5)));
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const page=await pdfDocObj.getPage(cd.pos+1);
    const vpCss=page.getViewport({scale:zoom});
    const vp=page.getViewport({scale:zoom*dpr});
    cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
    cv.style.width=Math.round(vpCss.width)+'px';
    cv.style.height=Math.round(vpCss.height)+'px';
    const ctx=cv.getContext('2d');
    ctx.setTransform(1,0,0,1,0,0);
    await page.render({canvasContext:ctx,viewport:vp}).promise;
  }catch(e){}
}
// ==================== KINDLE-INSPIRED ADAPTIVE READING PACE MODEL ====================
const MAX_IDLE_GAP_MS = 45000;

function touchReaderActivity(){
  if(!(typeof sec!=='undefined'&&sec=='read'&&cd&&!document.hidden))return;
  const now=Date.now();
  if(pageStartTs){
    const dt=Math.max(0,now-(pageLastActTs||pageStartTs));
    pageActiveMs+=Math.min(dt,MAX_IDLE_GAP_MS);
  }else{
    pageStartTs=now;
  }
  pageLastActTs=now;
}
function pauseReaderClock(){
  if(pageStartTs){
    const now=Date.now();
    const dt=Math.max(0,now-(pageLastActTs||pageStartTs));
    pageActiveMs+=Math.min(dt,MAX_IDLE_GAP_MS);
  }
  pageStartTs=0;
  pageLastActTs=0;
}
function resumeReaderClock(){
  pageStartTs=Date.now();
  pageLastActTs=pageStartTs;
}
function getActivePageSec(reset=false){
  if(pageStartTs&&!document.hidden){
    const now=Date.now();
    const dt=Math.max(0,now-(pageLastActTs||pageStartTs));
    pageActiveMs+=Math.min(dt,MAX_IDLE_GAP_MS);
    pageLastActTs=now;
  }
  const elapsed=pageActiveMs/1000;
  if(reset){
    pageActiveMs=0;
    pageStartTs=Date.now();
    pageLastActTs=pageStartTs;
  }
  return elapsed;
}

// Character-normalized word equivalents (5.5 chars/word + complexity bonus for dense clinical terms)
function pageWordEquiv(txt,isPdf){
  const clean=String(txt||'').replace(/\s+/g,' ').trim();
  if(!clean)return isPdf?140:0;
  const charUnits=clean.length/5.5;
  const toks=clean.split(' ');
  const complexBonus=toks.filter(w=>w.length>=9).length*0.35;
  const raw=Math.round(charUnits+complexBonus);
  return isPdf&&raw<35?140:raw;
}

function recordPagePace(doc,pageIdx){
  if(!doc)return;
  const elapsedSec=getActivePageSec(true);
  const effWords=pageWordEquiv(rtx[pageIdx],doc.isPdf);
  if(effWords<28||elapsedSec<5)return;
  const instWpm=effWords/(elapsedSec/60);
  if(instWpm<55||instWpm>620)return;

  doc.paceHist=Array.isArray(doc.paceHist)?doc.paceHist:[];
  doc.paceHist.push(Math.round(instWpm));
  if(doc.paceHist.length>14)doc.paceHist=doc.paceHist.slice(-14);

  const sorted=doc.paceHist.slice().sort((a,b)=>a-b);
  const trim=sorted.length>=9?2:sorted.length>=5?1:0;
  const minKept=sorted[trim];
  const maxKept=sorted[sorted.length-1-trim];
  const kept=doc.paceHist.filter(v=>v>=minKept&&v<=maxKept);

  let wSum=0, wtSum=0;
  kept.forEach((v,i)=>{const w=i+1;wSum+=v*w;wtSum+=w});
  const base=(S.rd&&S.rd.baseWpm)||210;
  const priorW=Math.max(0,3-doc.paceHist.length)*1.5;
  const blended=(wSum+base*priorW)/(wtSum+priorW);

  doc.wpm=Math.max(70,Math.min(520,Math.round(blended)));
  if(S.rd)S.rd.baseWpm=Math.round(((S.rd.baseWpm||210)*0.85)+(doc.wpm*0.15));
  save();
}

function formatDuration(mins){
  if(mins<0.7)return '< 1 min';
  const r=Math.round(mins);
  if(r<60)return `${r} min`;
  const h=Math.floor(r/60), m=r%60;
  return m?`${h}h ${m}m`:`${h}h`;
}

function readerTimeStats(doc){
  const wpm=(doc&&doc.wpm)||(S.rd&&S.rd.baseWpm)||210;
  const n=(doc&&doc.n)||1;
  const pos=(doc&&doc.pos)||0;
  const pct=n>0?Math.round(((pos+1)/n)*100):0;
  const hasDocText=(doc===cd&&Array.isArray(rtx)&&rtx.length>0);

  let remW=0, pageMinLeft=0;
  if(hasDocText){
    const curW=pageWordEquiv(rtx[pos],doc.isPdf)||220;
    const spentSec=getActivePageSec(false);
    const readOnCur=Math.min(curW*0.85,(spentSec/60)*wpm);
    const leftOnCur=Math.max(0,curW-readOnCur);
    pageMinLeft=leftOnCur/wpm;
    remW=leftOnCur;
    for(let i=pos+1;i<n;i++)remW+=pageWordEquiv(rtx[i],doc.isPdf)||220;
  }else{
    const estWordsPerPage=(doc&&doc.avgWords)||260;
    remW=Math.max(1,n-pos)*estWordsPerPage;
    pageMinLeft=estWordsPerPage/wpm;
  }

  const bookMinLeft=Math.max(0,remW/wpm);
  const calibrated=!!(doc&&Array.isArray(doc.paceHist)&&doc.paceHist.length>=2);
  return {
    wpm:Math.round(wpm),
    pct,
    calibrated,
    pageMinLeft,
    bookMinLeft,
    pageLabel:pageMinLeft<0.7?'< 1 min on page':`~${Math.max(1,Math.round(pageMinLeft))} min on page`,
    bookLabel:`${formatDuration(bookMinLeft)} left`
  };
}

function estMinutesLeft(doc){
  const ts=readerTimeStats(doc);
  return Math.max(1,Math.round(ts.bookMinLeft||1));
}
