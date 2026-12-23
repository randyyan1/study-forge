// ==================== THREE.JS r128 MULTI-MODEL 3D ENGINE (ANATOMY, CHEMISTRY, PHYSICS, ENGINEERING, CLAY MORPH, CUSTOM GLB) ====================
let t3={ren:null,sc:null,cam:null,ctl:null,raf:null,clk:null,ro:null,layers:{},click:[],sel:null,prevE:0,clips:[],dvtEmb:null,dvtCurve:null,heart:null,chemGrp:null,physGrp:null,engGrp:null,customGrp:null,root:null,t:0,bodyMeshes:[],morphCache:[]};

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
  t3.sc=null;t3.ctl=null;t3.root=null;t3.heart=null;t3.nihHeart=null;t3.chemGrp=null;t3.physGrp=null;t3.engGrp=null;t3.customGrp=null;t3.sel=null;t3.morphCache=[];
}
function mount3D(box){
  if(!box)return;
  const go=target=>{
    try{mount3Dnow(target)}
    catch(err){
      if(window.sfLogBgError)sfLogBgError('3d-mount',err);
      renderOffline3DFallback(target);
    }
  };
  if(window.THREE&&THREE.OrbitControls)return go(box);
  box.innerHTML='<div class="m" style="padding:16px;color:#cfd6df">Loading 3D engine…</div>';
  loadThree().then(()=>{const b=$('v3dBox');if(b&&sec=='study'&&sub=='anat')go(b)})
    .catch(()=>{const b=$('v3dBox');if(b&&sec=='study'&&sub=='anat')renderOffline3DFallback(b)});
}

function loadNihOrgans(){
  if(!t3.sc||!window.THREE||!THREE.GLTFLoader||typeof NIH_ORGANS==='undefined')return;
  const loader=new THREE.GLTFLoader();
  let loaded=0, settled=0;
  const total=NIH_ORGANS.length;
  NIH_ORGANS.forEach(spec=>{
    loader.load(spec.file,gltf=>{
      settled++;
      if(!t3.sc||!t3.layers||!t3.layers[spec.layer])return;
      const grp=gltf.scene;
      const box=new THREE.Box3().setFromObject(grp);
      const sz=box.getSize(new THREE.Vector3());
      const maxDim=Math.max(sz.x,sz.y,sz.z)||1;
      const sc=spec.targetSize/maxDim;
      const ctr=box.getCenter(new THREE.Vector3());
      grp.scale.setScalar(sc);
      grp.userData.baseScale=sc;
      grp.position.set(spec.pos[0]-ctr.x*sc,spec.pos[1]-ctr.y*sc,spec.pos[2]-ctr.z*sc);
      grp.traverse(n=>{
        if(!n.isMesh)return;
        if(n.material){
          const ms=Array.isArray(n.material)?n.material:[n.material];
          ms.forEach(m=>{
            m.clippingPlanes=t3.clips;
            m.side=THREE.DoubleSide;
            if(m.roughness!==undefined)m.roughness=0.38;
            if(m.metalness!==undefined)m.metalness=0.04;
            if(m.emissive)n.userData.baseEmissive=m.emissive.getHex();
            n.userData.baseOpacity=m.opacity;
          });
        }
        n.userData.anatName=spec.name;
        n.userData.anatInfo=spec.info;
        n.userData.isNih=true;
        t3.click.push(n);
        t3.bodyMeshes.push(n);
      });
      if(spec.id==='heart')t3.nihHeart=grp;
      t3.layers[spec.layer].add(grp);
      loaded++;
      if($('nihStatusBadge'))$('nihStatusBadge').textContent=`NIH 3D HRA · ${loaded}/${total} organs`;
      // Hide procedural stand-in once real NIH organ loads cleanly
      const standIn=t3.layers[spec.layer].getObjectByName('standin_'+spec.id);
      if(standIn)standIn.visible=false;
    },undefined,()=>{
      settled++;
      if(settled===total&&loaded===0&&$('nihStatusBadge'))$('nihStatusBadge').textContent='Procedural 3D active';
    });
  });
}

function buildHumanBody(){
  const mkMat=(col,o={})=>new THREE.MeshStandardMaterial({
    color:col,roughness:o.r??0.38,metalness:o.m??0.05,
    transparent:!!o.tr,opacity:o.op??1,clippingPlanes:t3.clips,side:o.ds?THREE.DoubleSide:THREE.FrontSide
  });
  t3.root=new THREE.Group(); t3.click=[]; t3.bodyMeshes=[]; t3.nihHeart=null;
  t3.layers={skeletal:new THREE.Group(),musculo:new THREE.Group(),cardio:new THREE.Group(),resp:new THREE.Group(),endo:new THREE.Group(),nervous:new THREE.Group(),visceral:new THREE.Group(),digestive:new THREE.Group(),urogenital:new THREE.Group(),lymphatic:new THREE.Group(),sensory:new THREE.Group()};
  Object.entries(t3.layers).forEach(([k,g])=>{g.visible=(anatLayerVis[k]!==false);t3.root.add(g)});

  // Smooth organic translucent human torso contour via LatheGeometry (no boxy cylinders)
  const shellPts=[
    [0.01,-0.16],[0.18,-0.12],[0.24,0.02],[0.22,0.28],[0.26,0.52],
    [0.31,0.82],[0.30,1.02],[0.12,1.10],[0.09,1.22],[0.14,1.32],
    [0.18,1.44],[0.16,1.56],[0.08,1.63],[0.01,1.64]
  ].map(([r,y])=>new THREE.Vector2(r,y));
  const shellGeo=new THREE.LatheGeometry(shellPts,36);
  const shellMat=new THREE.MeshStandardMaterial({color:0x94a3b8,roughness:0.75,transparent:true,opacity:0.08,depthWrite:false,clippingPlanes:t3.clips});
  const bodyShell=new THREE.Mesh(shellGeo,shellMat);
  bodyShell.scale.set(1.06,1,0.72);
  t3.root.add(bodyShell);

  const addP=(g,geo,mat,name,pos,rot,sc,tag)=>{
    const m=new THREE.Mesh(geo,mat);
    if(pos)m.position.set(...pos);if(rot)m.rotation.set(...rot);if(sc)m.scale.set(...sc);
    if(tag)m.name=tag;
    m.userData.anatName=name;m.userData.baseEmissive=mat.emissive?mat.emissive.getHex():0;m.userData.baseOpacity=mat.opacity;
    g.add(m);t3.click.push(m);t3.bodyMeshes.push(m);return m;
  };

  // Sculpted Anatomical Skeleton (curved S-spine, curved rib arches, cranial vault, tapered limbs)
  const boneMat=()=>mkMat(0xeae3d2,{r:0.42});
  addP(t3.layers.skeletal,new THREE.SphereGeometry(0.18,28,24),boneMat(),'Cranium',[0,1.46,0],null,[0.88,1.03,1.05]);
  const spineCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,1.26,-0.06),new THREE.Vector3(0,1.05,-0.10),
    new THREE.Vector3(0,0.70,-0.13),new THREE.Vector3(0,0.30,-0.09),new THREE.Vector3(0,-0.06,-0.11)
  ]);
  addP(t3.layers.skeletal,new THREE.TubeGeometry(spineCurve,32,0.036,12,false),boneMat(),'Vertebral Column');
  // Curved anatomical ribs via CatmullRomCurve3
  for(let i=0;i<8;i++){
    const ry=0.98-i*0.068, rw=0.21+Math.sin((i/7)*Math.PI)*0.075, rd=0.14+Math.sin((i/7)*Math.PI)*0.04;
    const rc=new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.02,ry,-0.12),new THREE.Vector3(-rw,ry-0.02,-0.01),
      new THREE.Vector3(-rw*0.55,ry-0.04,rd),new THREE.Vector3(0,ry-0.045,rd*1.08),
      new THREE.Vector3(rw*0.55,ry-0.04,rd),new THREE.Vector3(rw,ry-0.02,-0.01),new THREE.Vector3(0.02,ry,-0.12)
    ]);
    addP(t3.layers.skeletal,new THREE.TubeGeometry(rc,28,0.011,8,false),boneMat(),'Rib Cage');
  }
  addP(t3.layers.skeletal,new THREE.TorusGeometry(0.22,0.052,14,32),boneMat(),'Pelvis',[0,-0.06,0],[Math.PI/2,0,0],[1.08,0.76,1]);
  [-0.17,0.17].forEach(x=>{
    const fCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(x,-0.10,0),new THREE.Vector3(x*1.02,-0.55,0.01),new THREE.Vector3(x*0.92,-1.00,0)]);
    addP(t3.layers.skeletal,new THREE.TubeGeometry(fCurve,16,0.032,12,false),boneMat(),'Femur');
  });
  [-0.33,0.33].forEach(x=>{
    const hCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(x,0.96,-0.02),new THREE.Vector3(x*1.08,0.62,0),new THREE.Vector3(x*1.12,0.32,0.02)]);
    addP(t3.layers.skeletal,new THREE.TubeGeometry(hCurve,14,0.026,10,false),boneMat(),'Humerus');
  });

  // Cardiovascular (organic vascular tubes + aortic arch + NIH heart stand-in replaced asynchronously)
  const artMat=()=>mkMat(0xc8282b,{r:0.28}), veinMat=()=>mkMat(0x2255b8,{r:0.32});
  t3.heart=addP(t3.layers.cardio,new THREE.SphereGeometry(0.11,24,24),mkMat(0xa61c24,{r:0.26}),'Heart',[0.03,0.68,0.10],[0,0,-0.25],[0.92,1.16,0.85],'standin_heart');
  const aortaCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.02,0.73,0.09),new THREE.Vector3(0.01,0.89,0.07),
    new THREE.Vector3(-0.04,0.86,-0.02),new THREE.Vector3(-0.03,0.42,-0.03),new THREE.Vector3(-0.02,-0.08,-0.02)
  ]);
  addP(t3.layers.cardio,new THREE.TubeGeometry(aortaCurve,28,0.022,12,false),artMat(),'Aorta');
  const ivcCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.07,-0.10,0.02),new THREE.Vector3(0.06,0.34,0.03),new THREE.Vector3(0.05,0.66,0.07)
  ]);
  addP(t3.layers.cardio,new THREE.TubeGeometry(ivcCurve,18,0.024,12,false),veinMat(),'Inferior Vena Cava');
  const dfvCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.16,-0.98,0.04),new THREE.Vector3(0.14,-0.45,0.04),new THREE.Vector3(0.07,-0.10,0.02)
  ]);
  addP(t3.layers.cardio,new THREE.TubeGeometry(dfvCurve,18,0.016,10,false),veinMat(),'Deep Femoral Vein');
  const pulmCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.03,0.72,0.09),new THREE.Vector3(-0.02,0.79,0.08),new THREE.Vector3(-0.18,0.76,0.04)
  ]);
  addP(t3.layers.cardio,new THREE.TubeGeometry(pulmCurve,16,0.019,10,false),veinMat(),'Pulmonary Artery');

  t3.dvtCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.16,-0.95,0.05),new THREE.Vector3(0.14,-0.34,0.05),
    new THREE.Vector3(0.07,0.22,0.05),new THREE.Vector3(0.05,0.64,0.10),
    new THREE.Vector3(0.02,0.79,0.09),new THREE.Vector3(-0.18,0.76,0.04)
  ]);
  t3.dvtEmb=new THREE.Mesh(new THREE.SphereGeometry(0.048,16,16),new THREE.MeshStandardMaterial({color:0xf59e0b,emissive:0xff6b00,emissiveIntensity:0.95}));
  t3.dvtEmb.visible=false; t3.root.add(t3.dvtEmb);

  // Respiratory (organic translucent lobed lungs + NIH trachea/larynx/bronchus)
  [-0.18,0.18].forEach((x,idx)=>{
    const lungGeo=new THREE.SphereGeometry(0.16,28,24);
    const lp=lungGeo.attributes.position;
    for(let i=0;i<lp.count;i++){
      const vx=lp.getX(i),vy=lp.getY(i),vz=lp.getZ(i);
      const taper=vy>0?1-vy*1.2:1+Math.abs(vy)*0.35;
      lp.setXYZ(i,vx*0.78*taper,vy*1.42,vz*0.84*taper);
    }
    lungGeo.computeVertexNormals();
    addP(t3.layers.resp,lungGeo,mkMat(0xdca0a4,{tr:true,op:0.62,r:0.52}),'Lungs',[x,0.72,0.02],[0,0,idx===0?0.06:-0.06]);
  });

  // Endocrine
  addP(t3.layers.endo,new THREE.SphereGeometry(0.028,14,14),mkMat(0xeab308,{r:0.35}),'Pituitary Gland',[0,1.36,0.05]);
  const thyCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(-0.06,1.03,0.08),new THREE.Vector3(0,1.00,0.095),new THREE.Vector3(0.06,1.03,0.08)]);
  addP(t3.layers.endo,new THREE.TubeGeometry(thyCurve,16,0.018,10,false),mkMat(0xd99b26,{r:0.36}),'Thyroid Gland');
  [-0.13,0.13].forEach(x=>addP(t3.layers.endo,new THREE.ConeGeometry(0.032,0.048,12),mkMat(0xeab308,{r:0.35}),'Adrenal Glands',[x,0.32,-0.04]));
  const panCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(-0.04,0.34,0.06),new THREE.Vector3(0.06,0.36,0.05),new THREE.Vector3(0.16,0.39,0.02)]);
  addP(t3.layers.endo,new THREE.TubeGeometry(panCurve,14,0.024,10,false),mkMat(0xeba144,{r:0.42}),'Pancreas');

  // Visceral (smooth liver, curved stomach, stand-in kidneys replaced by NIH GLBs)
  const livGeo=new THREE.SphereGeometry(0.135,28,24);
  livGeo.scale(1.28,0.65,0.76);
  addP(t3.layers.digestive,livGeo,mkMat(0x7c3824,{r:0.36}),'Liver',[-0.10,0.43,0.07],[0,0,0.20]);
  const stomCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(0.04,0.52,0.06),new THREE.Vector3(0.13,0.44,0.08),new THREE.Vector3(0.11,0.33,0.07),new THREE.Vector3(0.01,0.31,0.06)]);
  addP(t3.layers.digestive,new THREE.TubeGeometry(stomCurve,20,0.048,14,false),mkMat(0xc46b57,{r:0.38}),'Stomach');
  const gutCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(-0.08,0.22,0.06),new THREE.Vector3(0.08,0.16,0.08),new THREE.Vector3(-0.06,0.08,0.05),new THREE.Vector3(0.04,0.02,0.04)]);
  addP(t3.layers.digestive,new THREE.TubeGeometry(gutCurve,22,0.028,10,false),mkMat(0xc9846a,{r:0.4}),'Intestine');
  addP(t3.layers.urogenital,new THREE.SphereGeometry(0.05,16,16),mkMat(0x8a2c2c,{r:0.35}),'Kidneys',[0.13,0.22,-0.04],null,[0.74,1.25,0.62],'standin_kidney-l');
  addP(t3.layers.urogenital,new THREE.SphereGeometry(0.05,16,16),mkMat(0x8a2c2c,{r:0.35}),'Kidneys',[-0.13,0.20,-0.04],null,[0.74,1.25,0.62],'standin_kidney-r');
  addP(t3.layers.urogenital,new THREE.SphereGeometry(0.055,16,14),mkMat(0xd4a017,{r:0.4,tr:true,op:0.75}),'Bladder',[0,0.02,0.05],null,[1,0.8,0.9]);
  addP(t3.layers.lymphatic,new THREE.SphereGeometry(0.045,14,12),mkMat(0x7c3aed,{r:0.4}),'Spleen',[0.22,0.40,-0.02],null,null,'standin_spleen');
  [[-0.16,0.92,0.04],[0.16,0.92,0.04],[-0.12,0.18,0.05],[0.12,0.18,0.05]].forEach(pos=>addP(t3.layers.lymphatic,new THREE.SphereGeometry(0.018,10,10),mkMat(0x8b5cf6,{r:0.35}),'Lymph Nodes',pos));
  [-0.33,0.33].forEach(x=>addP(t3.layers.musculo,new THREE.SphereGeometry(0.055,14,12),mkMat(0xb4534a,{r:0.45}),'Deltoid',[x,0.98,0.02],null,[1.1,0.8,0.9]));
  [-0.17,0.17].forEach(x=>addP(t3.layers.musculo,new THREE.CylinderGeometry(0.045,0.052,0.36,12),mkMat(0x9f3d3d,{r:0.46}),'Quadriceps',[x,-0.42,0.04]));
  [-0.055,0.055].forEach(x=>addP(t3.layers.sensory,new THREE.SphereGeometry(0.028,14,12),mkMat(0xf8fafc,{r:0.2}),'Eye',[x,1.48,0.12]));
  [-0.16,0.16].forEach(x=>addP(t3.layers.sensory,new THREE.SphereGeometry(0.03,12,10),mkMat(0xe7c6a5,{r:0.4}),'Ear',[x,1.46,0],null,[0.45,1,0.7]));

  // Nervous (bilobed sculpted cerebral hemispheres with cortical folds)
  [-0.062,0.062].forEach(hx=>{
    const bGeo=new THREE.SphereGeometry(0.105,32,26);
    const bp=bGeo.attributes.position;
    for(let i=0;i<bp.count;i++){
      const x=bp.getX(i),y=bp.getY(i),z=bp.getZ(i);
      const fold=1+0.048*Math.sin(x*42)*Math.cos(y*36)*Math.sin(z*38);
      bp.setXYZ(i,x*0.76*fold,y*0.92*fold,z*1.16*fold);
    }
    bGeo.computeVertexNormals();
    addP(t3.layers.nervous,bGeo,mkMat(0xd19ea6,{r:0.46}),'Brain',[hx,1.48,0]);
  });
  const cordCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,1.35,-0.05),new THREE.Vector3(0,0.72,-0.12),new THREE.Vector3(0,0.05,-0.10)]);
  addP(t3.layers.nervous,new THREE.TubeGeometry(cordCurve,24,0.014,8,false),mkMat(0xe5c882,{r:0.42}),'Spinal Cord');

  t3.sc.add(t3.root);
  loadNihOrgans();
}

function buildChemScene(){
  if(!t3.sc)return;
  if(t3.chemGrp){dispose3DObject(t3.chemGrp);t3.sc.remove(t3.chemGrp);t3.chemGrp=null}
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

function buildPhysicsScene(){
  if(!t3.sc)return;
  if(t3.physGrp){dispose3DObject(t3.physGrp);t3.sc.remove(t3.physGrp);t3.physGrp=null}
  t3.physGrp=new THREE.Group();
  t3.physGrp.userData.sim=anatPhysSim;
  t3.physGrp.userData.click=[];
  const grid=new THREE.GridHelper(3.4,14,0x334155,0x1e293b);
  grid.position.y=-1.05;
  t3.physGrp.add(grid);

  if(anatPhysSim==='pendulum'){
    const bar=new THREE.Mesh(new THREE.BoxGeometry(1.6,0.06,0.08),new THREE.MeshStandardMaterial({color:0x94a3b8}));
    bar.position.y=1.15;
    t3.physGrp.add(bar);
    const piv=new THREE.Group();piv.position.set(0,1.12,0);
    const rod=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.018,1.55,10),new THREE.MeshStandardMaterial({color:0xcbd5e1}));
    rod.position.y=-0.775;
    const bob=new THREE.Mesh(new THREE.SphereGeometry(0.18,24,24),new THREE.MeshStandardMaterial({color:0x38bdf8,roughness:0.25,metalness:0.2}));
    bob.position.y=-1.55;
    bob.userData.anatName='Harmonic Pendulum Bob';
    bob.userData.anatInfo='T = 2π √(L/g). Max velocity occurs at equilibrium bottom; max PE at swing peaks.';
    piv.add(rod);piv.add(bob);t3.physGrp.add(piv);
    t3.physGrp.userData.piv=piv;t3.physGrp.userData.click.push(bob);
  }else if(anatPhysSim==='projectile'){
    const cannon=new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.11,0.38,14),new THREE.MeshStandardMaterial({color:0x64748b}));
    cannon.position.set(-1.35,-0.92,0);cannon.rotation.z=-Math.PI/4;
    t3.physGrp.add(cannon);
    const ball=new THREE.Mesh(new THREE.SphereGeometry(0.12,20,20),new THREE.MeshStandardMaterial({color:0xf59e0b,emissive:0xd97706,emissiveIntensity:0.25}));
    ball.userData.anatName='Projectile Mass';
    ball.userData.anatInfo='vx stays constant while vy changes by −g·t. Parabolic path.';
    t3.physGrp.add(ball);
    t3.physGrp.userData.proj=ball;t3.physGrp.userData.click.push(ball);
  }else if(anatPhysSim==='wave'){
    const pts=[];
    for(let ix=-6;ix<=6;ix++)for(let iz=-6;iz<=6;iz++){
      const s=new THREE.Mesh(new THREE.SphereGeometry(0.052,12,12),new THREE.MeshStandardMaterial({color:0x2dd4bf,roughness:0.3}));
      s.position.set(ix*0.24,0,iz*0.24);
      s.userData.baseX=ix*0.24;s.userData.baseZ=iz*0.24;
      s.userData.anatName='Wave Node';s.userData.anatInfo='y(r,t) = A·sin(kr − ωt). Radial wave superposition.';
      t3.physGrp.add(s);pts.push(s);
    }
    t3.physGrp.userData.nodes=pts;t3.physGrp.userData.click.push(pts[Math.floor(pts.length/2)]);
  }else{
    const posQ=new THREE.Mesh(new THREE.SphereGeometry(0.2,22,22),new THREE.MeshStandardMaterial({color:0xef4444,emissive:0xb91c1c,emissiveIntensity:0.35}));
    posQ.position.set(-0.65,0,0);posQ.userData.anatName='Positive Charge (+q)';posQ.userData.anatInfo='Electric field lines radiate outward; potential decreases with distance.';
    const negQ=new THREE.Mesh(new THREE.SphereGeometry(0.2,22,22),new THREE.MeshStandardMaterial({color:0x3b82f6,emissive:0x1d4ed8,emissiveIntensity:0.35}));
    negQ.position.set(0.65,0,0);negQ.userData.anatName='Negative Charge (−q)';negQ.userData.anatInfo='Field lines terminate here; E = k·q / r².';
    const testQ=new THREE.Mesh(new THREE.SphereGeometry(0.08,16,16),new THREE.MeshStandardMaterial({color:0xfacc15,emissive:0xeab308,emissiveIntensity:0.4}));
    const ring=new THREE.Mesh(new THREE.TorusGeometry(0.85,0.01,8,48),new THREE.MeshBasicMaterial({color:0x64748b}));
    ring.rotation.x=Math.PI/2;
    t3.physGrp.add(posQ,negQ,testQ,ring);
    t3.physGrp.userData.testQ=testQ;t3.physGrp.userData.click.push(posQ,negQ);
  }
  t3.physGrp.visible=(anatModel=='phys');
  t3.sc.add(t3.physGrp);
}

function buildEngScene(){
  if(!t3.sc)return;
  if(t3.engGrp){dispose3DObject(t3.engGrp);t3.sc.remove(t3.engGrp);t3.engGrp=null}
  t3.engGrp=new THREE.Group();
  t3.engGrp.userData.click=[];
  const grid=new THREE.GridHelper(3.6,14,0x334155,0x1e293b);
  grid.position.y=-1.05;
  t3.engGrp.add(grid);

  const subM=(typeof engSubModel!=='undefined'?engSubModel:'rocket');
  const addE=(mesh,name,info)=>{mesh.userData.anatName=name;mesh.userData.anatInfo=info;t3.engGrp.add(mesh);t3.engGrp.userData.click.push(mesh);return mesh};

  if(subM==='car'){
    const body=addE(new THREE.Mesh(new THREE.BoxGeometry(1.9,0.34,0.86),new THREE.MeshStandardMaterial({color:0x145343,roughness:0.35,metalness:0.4})),'Monocoque Body','Low-drag aluminum/CFRP chassis body with crumple zones.');
    body.position.set(0,-0.45,0);
    const cabin=addE(new THREE.Mesh(new THREE.BoxGeometry(0.95,0.32,0.74),new THREE.MeshStandardMaterial({color:0x38bdf8,roughness:0.2,transparent:true,opacity:0.75})),'Safety Cell Canopy','Tempered canopy glass + roll-cage frame.');
    cabin.position.set(-0.08,-0.16,0);
    const bat=addE(new THREE.Mesh(new THREE.BoxGeometry(1.25,0.12,0.68),new THREE.MeshStandardMaterial({color:0xf59e0b,roughness:0.4,metalness:0.5})),'Floor Battery Pack','Low-CG structural lithium pack (800V architecture).');
    bat.position.set(0,-0.62,0);
    const wheels=[];
    [[-0.62,-0.68,0.48],[0.62,-0.68,0.48],[-0.62,-0.68,-0.48],[0.62,-0.68,-0.48]].forEach(([x,y,z])=>{
      const w=addE(new THREE.Mesh(new THREE.CylinderGeometry(0.24,0.24,0.14,20),new THREE.MeshStandardMaterial({color:0x1e293b,roughness:0.7})),'Wheel Assembly','τ_wheel = τ_motor · gear_ratio.');
      w.rotation.x=Math.PI/2;w.position.set(x,y,z);wheels.push(w);
    });
    t3.engGrp.userData.wheels=wheels;
  }else if(subM==='truss'){
    const matBeam=new THREE.MeshStandardMaterial({color:0x94a3b8,roughness:0.35,metalness:0.7});
    const matNode=new THREE.MeshStandardMaterial({color:0xf59e0b,roughness:0.3});
    const topB=addE(new THREE.Mesh(new THREE.BoxGeometry(2.6,0.08,0.5),matBeam),'Top Compression Chord','Carries axial compressive stress along bridge deck.');
    topB.position.set(0,0.45,0);
    const botB=addE(new THREE.Mesh(new THREE.BoxGeometry(3.0,0.09,0.56),matBeam),'Bottom Tension Chord','Resists bottom-fiber flexural tension.');
    botB.position.set(0,-0.45,0);
    [-1.2,-0.6,0,0.6,1.2].forEach(x=>{
      const j=addE(new THREE.Mesh(new THREE.SphereGeometry(0.08,14,14),matNode),'Gusset Pin Joint','Pin connection: ΣFₓ = 0, ΣFᵧ = 0.');
      j.position.set(x,-0.45,0);
    });
    [-0.9,-0.3,0.3,0.9].forEach((x,idx)=>{
      const diag=addE(new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.035,1.08,10),matBeam),'Web Diagonal Member','Alternating tension/compression diagonal carrying shear.');
      diag.position.set(x,0,0);diag.rotation.z=(idx%2===0?-1:1)*0.55;
    });
  }else if(subM==='turbofan'){
    const cowl=addE(new THREE.Mesh(new THREE.CylinderGeometry(0.68,0.62,1.65,24,1,true),new THREE.MeshStandardMaterial({color:0x64748b,roughness:0.3,metalness:0.65,side:THREE.DoubleSide})),'Bypass Intake Nacelle','Channels high-mass bypass airflow for thrust.');
    cowl.rotation.z=Math.PI/2;
    const core=addE(new THREE.Mesh(new THREE.CylinderGeometry(0.24,0.18,1.55,18),new THREE.MeshStandardMaterial({color:0x334155,roughness:0.35,metalness:0.8})),'Compressor & Core','High-pressure compressor + combustor + turbine.');
    core.rotation.z=Math.PI/2;
    const fanGrp=new THREE.Group();
    fanGrp.position.x=-0.72;
    const hub=new THREE.Mesh(new THREE.ConeGeometry(0.18,0.32,16),new THREE.MeshStandardMaterial({color:0xe2e8f0,metalness:0.6}));
    hub.rotation.z=Math.PI/2;fanGrp.add(hub);
    for(let i=0;i<10;i++){
      const b=new THREE.Mesh(new THREE.BoxGeometry(0.04,0.52,0.14),new THREE.MeshStandardMaterial({color:0x94a3b8,metalness:0.75}));
      const a=(i/10)*Math.PI*2;
      b.position.set(0,Math.cos(a)*0.32,Math.sin(a)*0.32);b.rotation.x=a;
      b.userData.anatName='Titanium Fan Blade';b.userData.anatInfo='Accelerates bypass air: F = ṁ(Vₑ − V₀).';
      fanGrp.add(b);t3.engGrp.userData.click.push(b);
    }
    t3.engGrp.add(fanGrp);t3.engGrp.userData.fan=fanGrp;
  }else{
    // Default: Orbital Rocket Stage
    const core=addE(new THREE.Mesh(new THREE.CylinderGeometry(0.24,0.26,1.35,24),new THREE.MeshStandardMaterial({color:0xf1f5f9,roughness:0.32,metalness:0.25})),'Propellant Tankage (LOX / RP-1)','Cryogenic oxidizer and kerosene tanks under hoop stress.');
    core.position.y=0.05;
    const inter=addE(new THREE.Mesh(new THREE.CylinderGeometry(0.245,0.245,0.22,24),new THREE.MeshStandardMaterial({color:0x1e293b,roughness:0.5})),'Stage Separation Interstage','Pneumatic separation collars & avionics bay.');
    inter.position.y=0.72;
    const fair=addE(new THREE.Mesh(new THREE.ConeGeometry(0.25,0.62,24),new THREE.MeshStandardMaterial({color:0xe2e8f0,roughness:0.3})),'Payload Fairing','Aerodynamic nose cone protecting satellite from max-Q.');
    fair.position.y=1.14;
    const nozzle=addE(new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.21,0.34,20,1,true),new THREE.MeshStandardMaterial({color:0x475569,metalness:0.8,roughness:0.3,side:THREE.DoubleSide})),'De Laval Bell Nozzle','Expands supersonic combustion gas (Δv = Isp·g₀·ln(m₀/mf)).');
    nozzle.position.y=-0.78;
    const plume=addE(new THREE.Mesh(new THREE.ConeGeometry(0.18,0.65,16),new THREE.MeshStandardMaterial({color:0xf97316,emissive:0xf59e0b,emissiveIntensity:0.9,transparent:true,opacity:0.82})),'Exhaust Plume','Regeneratively cooled supersonic thrust plume.');
    plume.rotation.x=Math.PI;plume.position.y=-1.24;
    t3.engGrp.userData.plume=plume;
    [0,1,2,3].forEach(i=>{
      const fin=addE(new THREE.Mesh(new THREE.BoxGeometry(0.03,0.32,0.24),new THREE.MeshStandardMaterial({color:0x145343,metalness:0.4})),'Grid / Aerodynamic Fin','Provides pitch/yaw control during ascent and entry.');
      const a=i*(Math.PI/2);
      fin.position.set(Math.sin(a)*0.31,-0.52,Math.cos(a)*0.31);fin.rotation.y=a;
    });
  }
  t3.engGrp.visible=(anatModel=='eng');
  t3.sc.add(t3.engGrp);
}

function applyClayAndSpec(targetGroup){
  if(!targetGroup)return;
  const sc=Math.max(0.4,Math.min(2.2,+anatScale||1.0));
  const sig=`${sc}|${anatWire?1:0}|${anatTint||''}`;
  const isMorphing=anatMorph>0;
  const needsRestore=!isMorphing&&!!targetGroup.userData._wasMorphed;
  if(!isMorphing&&!needsRestore&&targetGroup.userData._claySig===sig)return;
  targetGroup.userData._claySig=sig;
  targetGroup.userData._wasMorphed=isMorphing;
  targetGroup.scale.setScalar(targetGroup===t3.customGrp?(targetGroup.userData.baseScale||1)*sc:sc);
  const recomputeNorm=!isMorphing||((t3._normTick=((t3._normTick||0)+1)%3)===0);
  targetGroup.traverse(node=>{
    if(!node.isMesh||!node.material)return;
    const mats=Array.isArray(node.material)?node.material:[node.material];
    mats.forEach(m=>{
      if(m.wireframe!==undefined)m.wireframe=!!anatWire;
      if(anatTint&&/^#[0-9a-f]{6}$/i.test(anatTint)&&m.color){
        if(!m.userData._origColor)m.userData._origColor=m.color.getHex();
        m.color.set(anatTint);
      }else if(m.userData._origColor!=null&&m.color){
        m.color.setHex(m.userData._origColor);
      }
    });
    if(isMorphing&&node.geometry&&node.geometry.attributes&&node.geometry.attributes.position){
      const pos=node.geometry.attributes.position;
      if(!node.geometry.userData._origPos){
        node.geometry.userData._origPos=new Float32Array(pos.array);
      }
      const orig=node.geometry.userData._origPos;
      for(let i=0;i<pos.count;i++){
        const ox=orig[i*3], oy=orig[i*3+1], oz=orig[i*3+2];
        const wave=1+anatMorph*0.22*Math.sin(ox*7+oy*5+t3.t*2.4)*Math.cos(oz*6+t3.t*1.6);
        pos.setXYZ(i,ox*wave,oy*wave,oz*wave);
      }
      pos.needsUpdate=true;
      if(recomputeNorm)node.geometry.computeVertexNormals();
    }else if(node.geometry&&node.geometry.userData._origPos){
      const pos=node.geometry.attributes.position;
      pos.array.set(node.geometry.userData._origPos);
      pos.needsUpdate=true;
      delete node.geometry.userData._origPos;
      node.geometry.computeVertexNormals();
    }
  });
}

async function loadSavedGlb(id){
  if(!t3.sc||!window.THREE||!THREE.GLTFLoader)return;
  if(t3.customGrp){dispose3DObject(t3.customGrp);t3.sc.remove(t3.customGrp);t3.customGrp=null}
  const buf=await tget('glb_'+id);
  if(!buf){if($('v3Msg'))$('v3Msg').textContent='Saved model data not found on this device. Re-import the .glb file.';return}
  const blob=new Blob([buf]),url=URL.createObjectURL(blob);
  new THREE.GLTFLoader().load(url,gltf=>{
    URL.revokeObjectURL(url);
    if(!t3.sc)return;
    if(t3.customGrp){dispose3DObject(t3.customGrp);t3.sc.remove(t3.customGrp)}
    t3.customGrp=gltf.scene;
    const box=new THREE.Box3().setFromObject(t3.customGrp),sz=box.getSize(new THREE.Vector3()).length()||1,ctr=box.getCenter(new THREE.Vector3());
    const baseScale=2.1/sz;
    t3.customGrp.userData.baseScale=baseScale;
    t3.customGrp.position.sub(ctr);t3.customGrp.scale.setScalar(baseScale*(+anatScale||1));
    t3.customGrp.visible=anatModel.startsWith('custom:');
    t3.sc.add(t3.customGrp);
    if($('v3Msg'))$('v3Msg').textContent='Custom 3D model loaded offline ✓';
  },undefined,()=>{URL.revokeObjectURL(url);if($('v3Msg'))$('v3Msg').textContent='Could not parse GLB/GLTF file.'});
}

function sync3DVisibility(){
  if(!t3.sc)return;
  const isBody=(anatModel=='body'), isChem=(anatModel=='chem'), isPhys=(anatModel=='phys'), isEng=(anatModel=='eng'), isCust=anatModel.startsWith('custom:');
  if(t3.root)t3.root.visible=isBody;
  if(t3.chemGrp)t3.chemGrp.visible=isChem;
  if(t3.physGrp)t3.physGrp.visible=isPhys;
  if(t3.engGrp)t3.engGrp.visible=isEng;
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
  buildPhysicsScene();
  buildEngScene();
  if(anatModel.startsWith('custom:'))loadSavedGlb(anatModel.slice(7));
  sync3DVisibility();

  const ray=new THREE.Raycaster(),ptr=new THREE.Vector2();
  t3.ren.domElement.addEventListener('pointerup',e=>{
    const r=t3.ren.domElement.getBoundingClientRect();
    ptr.x=((e.clientX-r.left)/r.width)*2-1; ptr.y=-((e.clientY-r.top)/r.height)*2+1;
    ray.setFromCamera(ptr,t3.cam);
    const pool=anatModel=='body'?t3.click.filter(m=>m.parent&&m.parent.visible)
      :anatModel=='chem'?(t3.chemGrp&&t3.chemGrp.userData.click)||[]
      :anatModel=='phys'?(t3.physGrp&&t3.physGrp.userData.click)||[]
      :anatModel=='eng'?(t3.engGrp&&t3.engGrp.userData.click)||[]
      :[];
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
        const hit=hiOrgans.includes(m.userData.anatName);
        if(hit){
          m.material.emissive.setHex(0xf59e0b);
          m.material.emissiveIntensity=pulse;
          if(m.material.transparent)m.material.opacity=Math.max(m.material.opacity||1,0.92);
        }else{
          m.material.emissive.setHex(m.userData.baseEmissive||0);
          m.material.emissiveIntensity=1;
          if(anatFs&&pObj&&m.material){
            m.material.transparent=true;
            m.material.opacity=0.18;
          }else if(m.material&&m.userData.baseOpacity!=null){
            m.material.opacity=m.userData.baseOpacity;
          }
        }
      });

      if(anatPathId=='dvt'&&t3.dvtEmb){
        t3.dvtEmb.visible=true;
        const u=(t3.t*0.14)%1;
        t3.dvtCurve.getPointAt(u,t3.dvtEmb.position);
        const ph=$('simPhase');
        if(ph)ph.textContent=u<0.22?'1. Thrombus forms in Deep Femoral Vein':u<0.48?'2. Embolus ascends Inferior Vena Cava':u<0.72?'3. Passes Right Atrium → Right Ventricle':'4. Lodges in Pulmonary Artery → Pulmonary Embolism (PE)';
      }else if(t3.dvtEmb)t3.dvtEmb.visible=false;

      if(anatPathId=='arrhythmia'&&(t3.nihHeart||t3.heart)){
        const rate=anatArr=='nsr'?1.2:anatArr=='afib'?2.4:anatArr=='vtach'?3.8:0.6;
        const p=1+0.11*Math.abs(Math.sin(t3.t*rate*Math.PI));
        if(t3.nihHeart){const bs=t3.nihHeart.userData.baseScale||1;t3.nihHeart.scale.setScalar(bs*p)}
        if(t3.heart)t3.heart.scale.set(0.92*p,1.18*p,0.84*p);
        drawECG(t3.t);
      }else{
        if(t3.nihHeart){const bs=t3.nihHeart.userData.baseScale||1;t3.nihHeart.scale.setScalar(bs)}
        if(t3.heart)t3.heart.scale.set(0.92,1.18,0.84);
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
      applyClayAndSpec(t3.chemGrp);
    }else if(anatModel=='phys'&&t3.physGrp){
      if(anatPhysSim==='pendulum'&&t3.physGrp.userData.piv){
        t3.physGrp.userData.piv.rotation.z=0.55*Math.sin(t3.t*2.1);
      }else if(anatPhysSim==='projectile'&&t3.physGrp.userData.proj){
        const u=(t3.t*0.55)%1;
        const x=-1.2+u*2.4;
        const y=-0.85+2.8*u*(1-u);
        t3.physGrp.userData.proj.position.set(x,y,0);
      }else if(anatPhysSim==='wave'&&t3.physGrp.userData.nodes){
        t3.physGrp.userData.nodes.forEach(n=>{
          const d=Math.hypot(n.userData.baseX,n.userData.baseZ);
          n.position.y=0.22*Math.sin(d*4.5-t3.t*3.2);
        });
      }else if(anatPhysSim==='efield'&&t3.physGrp.userData.testQ){
        t3.physGrp.userData.testQ.position.set(0.85*Math.cos(t3.t*1.6),0.2*Math.sin(t3.t*2.2),0.85*Math.sin(t3.t*1.6));
      }
      applyClayAndSpec(t3.physGrp);
    }else if(anatModel=='eng'&&t3.engGrp){
      if(anatPlaying){
        if(t3.engGrp.userData.plume){
          const f=0.85+0.25*Math.sin(t3.t*14);
          t3.engGrp.userData.plume.scale.set(1,f,1);
        }
        if(t3.engGrp.userData.wheels){
          t3.engGrp.userData.wheels.forEach(w=>{w.rotation.y=t3.t*3.5});
        }
        if(t3.engGrp.userData.fan){
          t3.engGrp.userData.fan.rotation.x=t3.t*7.5;
        }
        if(!t3.engGrp.userData.wheels&&!t3.engGrp.userData.fan)t3.engGrp.rotation.y=t3.t*0.28;
      }
      applyClayAndSpec(t3.engGrp);
    }else if(anatModel.startsWith('custom:')&&t3.customGrp){
      if(anatPlaying)t3.customGrp.rotation.y=t3.t*0.35;
      applyClayAndSpec(t3.customGrp);
    }
    if(anatModel==='body'&&t3.root){
      applyClayAndSpec(t3.root);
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

let labKineticInt=null;
function stopLabCam(){
  clearInterval(labCamInt);labCamInt=null;
  clearInterval(labKineticInt);labKineticInt=null;
  labCamOn=false;
  if(labStream){try{labStream.getTracks().forEach(t=>t.stop())}catch(e){}labStream=null}
}
function analyzeLabKinetic(){
  const v=$('labCamVid'), ov=$('labKineticCanvas');
  if(!v||!v.videoWidth||!labCamOn)return;
  const w=96,h=54;
  if(!analyzeLabKinetic._c){analyzeLabKinetic._c=document.createElement('canvas');analyzeLabKinetic._c.width=w;analyzeLabKinetic._c.height=h}
  const ctx=analyzeLabKinetic._c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(v,0,0,w,h);
  const px=ctx.getImageData(0,0,w,h).data;
  const gray=new Uint8Array(w*h);
  for(let i=0,j=0;i<px.length;i+=4,j++)gray[j]=(px[i]*3+px[i+1]*6+px[i+2])/10;
  let upperDiff=0, lowerDiff=0;
  if(labKinetic.prevGray){
    const cut=Math.floor(h*0.72);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const d=Math.abs(gray[y*w+x]-labKinetic.prevGray[y*w+x]);
      if(d>22){if(y<cut)upperDiff++;else lowerDiff++}
    }
  }
  labKinetic.prevGray=gray;
  labKinetic.samples++;
  const now=Date.now();
  const totalMove=upperDiff+lowerDiff;
  if(totalMove>14){labKinetic.lastMoveTs=now}
  else if(labKinetic.cadence&&labKinetic.lastMoveTs&&(now-labKinetic.lastMoveTs)>4500){
    labKinetic.pauses++;labKinetic.lastMoveTs=now;
  }
  const breach=(labKinetic.sterile&&lowerDiff>upperDiff*1.15&&lowerDiff>26);
  if(breach){labKinetic.breaches++;labKinetic.lastZone='breach'}
  else labKinetic.lastZone='sterile';
  const jerky=upperDiff>450?1:0;
  if(jerky)labKinetic.steers++;
  labKinetic.steadyPct=Math.max(40,Math.round(100-(labKinetic.breaches*8+labKinetic.steers*4)/Math.max(1,labKinetic.samples/8)));
  const stEl=$('labKineticStat');
  if(stEl)stEl.textContent=`Steadiness ${labKinetic.steadyPct}% · Sterile breaches: ${labKinetic.breaches} · Pauses: ${labKinetic.pauses}`;
  if(ov&&labKinetic.overlay){
    if(ov.width!==v.clientWidth||ov.height!==v.clientHeight){ov.width=v.clientWidth||320;ov.height=v.clientHeight||180}
    const oc=ov.getContext('2d'), W=ov.width, H=ov.height, cutY=Math.round(H*0.72);
    oc.clearRect(0,0,W,H);
    oc.strokeStyle=breach?'#ef4444':'#34d399';
    oc.lineWidth=2;
    oc.strokeRect(6,6,W-12,cutY-8);
    oc.fillStyle=breach?'rgba(239,68,68,0.22)':'rgba(245,158,11,0.08)';
    oc.fillRect(6,cutY,W-12,H-cutY-6);
    oc.fillStyle='#ffffff';oc.font='600 11px Lexend,sans-serif';
    oc.fillText(breach?'⚠ Motion below sterile zone':'✓ Sterile zone active',14,22);
  }else if(ov){ov.getContext('2d').clearRect(0,0,ov.width,ov.height)}
}
async function startLabCam(){
  stopLabCam();
  labKinetic=Object.assign(labKinetic,{lastZone:'sterile',steers:0,pauses:0,breaches:0,samples:0,steadyPct:100,lastMoveTs:Date.now(),prevGray:null});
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
    labKineticInt=setInterval(analyzeLabKinetic,320);
  }catch(e){
    labCamOn=false; toast('Camera unavailable — continuing with voice talk-through.');
    render();
  }
}

async function hydrateEchoPhotos(){
  const imgs=document.querySelectorAll('img[data-photo-id]');
  for(const img of imgs){
    const pid=img.getAttribute('data-photo-id');
    const b64=await tget('photo_'+pid);
    if(b64&&img.isConnected)img.src='data:image/jpeg;base64,'+b64;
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
  await loadJS('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',{
    integrity:'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
    localFallback:'./vendor/pdf.min.js'
  });
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}
function renderOffline3DFallback(box){
  if(!box)return;
  const label=anatModel==='chem'?'Chemistry (2D Schematic Fallback)':anatModel==='phys'?'Physics (2D Schematic Fallback)':anatModel==='eng'?'Engineering (2D Schematic Fallback)':'Anatomy (2D Schematic Fallback)';
  const parts=anatModel==='body'
    ?[['Heart',160,110,'#be123c','Pumps oxygenated blood through systemic circulation.'],['Lungs',95,95,'#0ea5e9','Gas exchange: O2 uptake and CO2 elimination.'],['Kidneys',160,185,'#b45309','Filtration, blood pressure (RAAS), and acid-base balance.']]
    :[['Core Model',160,120,'#145343','Offline 2D schematic active (3D CDN unavailable).']];
  box.innerHTML=`<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;padding:16px;text-align:center">
    <div class="m" style="margin-bottom:8px"><b>${esc(label)}</b></div>
    <canvas id="sfOffline3dCv" width="320" height="240" style="max-width:100%;border-radius:12px;background:var(--surf)"></canvas>
  </div>`;
  const cv=$('sfOffline3dCv');if(!cv)return;
  const ctx=cv.getContext('2d');
  ctx.clearRect(0,0,320,240);
  const fg=getComputedStyle(document.documentElement).getPropertyValue('--fg').trim()||'#1e293b';
  parts.forEach(([name,x,y,col])=>{
    ctx.beginPath();ctx.arc(x,y,26,0,Math.PI*2);ctx.fillStyle=col;ctx.globalAlpha=.22;ctx.fill();
    ctx.globalAlpha=1;ctx.lineWidth=2;ctx.strokeStyle=col;ctx.stroke();
    ctx.fillStyle=fg;ctx.font='600 12px Lexend,sans-serif';ctx.textAlign='center';ctx.fillText(name,x,y+4);
  });
  cv.onclick=ev=>{
    const r=cv.getBoundingClientRect();
    const mx=(ev.clientX-r.left)*(320/r.width), my=(ev.clientY-r.top)*(240/r.height);
    const hit=parts.find(([,x,y])=>Math.hypot(mx-x,my-y)<=30);
    if(hit){anatSelected={name:hit[0],info:hit[4]||''};const ib=$('anatInfoBox');if(ib)ib.innerHTML=`<div class="notice info"><b>${esc(hit[0])}</b><div style="font-weight:400;margin-top:4px">${esc(hit[4]||'')}</div></div>`;}
  };
}

// Client-side zero-dependency PPTX (ZIP + XML) & DOCX text extractor so imported slides open cleanly in Reader
async function extractZipSlidePages(buf){
  const u8=new Uint8Array(buf), dv=new DataView(buf);
  const dec=new TextDecoder('utf-8',{fatal:false});
  const slides=[];
  const inflateRaw=async comp=>{
    if(typeof DecompressionStream==='function'){
      const ds=new DecompressionStream('deflate-raw');
      const w=ds.writable.getWriter();w.write(comp);w.close();
      return dec.decode(await new Response(ds.readable).arrayBuffer());
    }
    return '';
  };
  let eocd=-1;
  for(let i=u8.length-22;i>=Math.max(0,u8.length-65558);i--){
    if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}
  }
  if(eocd<0)return [];
  const cdSize=dv.getUint32(eocd+12,true), cdOff=dv.getUint32(eocd+16,true);
  let p=cdOff;
  while(p<cdOff+cdSize&&p+46<=u8.length){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const compMethod=dv.getUint16(p+10,true), compSz=dv.getUint32(p+20,true), fnLen=dv.getUint16(p+28,true), exLen=dv.getUint16(p+30,true), cmLen=dv.getUint16(p+32,true), locOff=dv.getUint32(p+42,true);
    const fname=dec.decode(u8.subarray(p+46,p+46+fnLen));
    p+=46+fnLen+exLen+cmLen;
    if(!/^ppt\/slides\/slide\d+\.xml$/i.test(fname)&&!/^word\/document\.xml$/i.test(fname))continue;
    if(dv.getUint32(locOff,true)!==0x04034b50)continue;
    const lfn=dv.getUint16(locOff+26,true), lex=dv.getUint16(locOff+28,true), start=locOff+30+lfn+lex;
    const slice=u8.subarray(start,start+compSz);
    let xml='';
    if(compMethod===0)xml=dec.decode(slice);
    else if(compMethod===8)xml=await inflateRaw(slice);
    if(xml){
      const lines=xml.replace(/<\/a:p>/gi,'\n').replace(/<\/w:p>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/[ \t]+/g,' ').split(/\n/).map(s=>s.trim()).filter(Boolean);
      const numMatch=fname.match(/slide(\d+)\.xml/i);
      const order=numMatch?+numMatch[1]:1;
      if(lines.length)slides.push({order,txt:(numMatch?`Slide ${order}\n\n`:'')+lines.join('\n\n')});
    }
  }
  slides.sort((a,b)=>a.order-b.order);
  return slides.map(s=>s.txt);
}
let _pdfRenderGen=0;
async function ensureNotePdfLoaded(){
  if(!cd||!cd.isPdf||pdfDocObj)return !!pdfDocObj;
  try{
    const raw=await tget(cd.id+'_raw');
    if(!raw)return false;
    await loadPdfJs();
    pdfDocObj=await pdfjsLib.getDocument({data:new Uint8Array(raw)}).promise;
    return !!pdfDocObj;
  }catch(e){return false}
}
async function renderPdfPageCanvas(){
  const cv=$('pdfCanvas');if(!cv||!cd)return;
  if(!pdfDocObj){const ok=await ensureNotePdfLoaded();if(!ok)return}
  const gen=++_pdfRenderGen;
  try{
    const zoom=Math.max(0.7,Math.min(3.0,+(S.rd.pdfZoom||1.5)));
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const page=await pdfDocObj.getPage(Math.max(1,Math.min(pdfDocObj.numPages,(cd.pos||0)+1)));
    if(gen!==_pdfRenderGen)return;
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
let _pdfIo=null;
async function renderPdfContinuousCanvases(){
  if(!cd||!cd.isPdf)return;
  const stack=$('noteReaderScroll');if(!stack)return;
  if(!pdfDocObj){const ok=await ensureNotePdfLoaded();if(!ok)return}
  const gen=++_pdfRenderGen;
  if(_pdfIo){try{_pdfIo.disconnect()}catch(_){}_pdfIo=null}
  const zoom=Math.max(0.7,Math.min(3.0,+(S.rd.pdfZoom||1.5)));
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const total=pdfDocObj.numPages||cd.n||1;
  const renderOne=async p=>{
    if(gen!==_pdfRenderGen)return;
    const cv=$('pdfPageCanvas_'+p);
    if(!cv||cv.dataset.renderedZoom===String(zoom))return;
    cv.dataset.renderedZoom=String(zoom);
    try{
      const page=await pdfDocObj.getPage(p);
      if(gen!==_pdfRenderGen)return;
      const vpCss=page.getViewport({scale:zoom});
      const vp=page.getViewport({scale:zoom*dpr});
      cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
      cv.style.width=Math.round(vpCss.width)+'px';
      cv.style.height=Math.round(vpCss.height)+'px';
      const ctx=cv.getContext('2d');
      ctx.setTransform(1,0,0,1,0,0);
      await page.render({canvasContext:ctx,viewport:vp}).promise;
    }catch(err){
      delete cv.dataset.renderedZoom;
      if(window.sfLogBgError)sfLogBgError('pdf-page',err);
    }
  };
  const startP=Math.max(1,Math.min(total,(cd.pos||0)+1));
  await renderOne(startP);
  if(startP<total)renderOne(startP+1);
  if(typeof IntersectionObserver==='function'){
    _pdfIo=new IntersectionObserver(entries=>{
      if(gen!==_pdfRenderGen)return;
      entries.forEach(en=>{
        if(!en.isIntersecting)return;
        const p=+(en.target.dataset.pdfPage||0);
        if(p>=1&&p<=total)renderOne(p);
      });
    },{root:stack,rootMargin:'600px 0px'});
    for(let p=1;p<=total;p++){
      const cv=$('pdfPageCanvas_'+p);
      if(cv){cv.dataset.pdfPage=String(p);_pdfIo.observe(cv)}
    }
  }else{
    for(let p=1;p<=total;p++){
      if(gen!==_pdfRenderGen)return;
      await renderOne(p);
    }
  }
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
