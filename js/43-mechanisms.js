// ==================== PATHOPHYSIOLOGY: FIND ANY CONDITION, THEN PLAY ITS MECHANISM ON THE BODY ====================
// models/body/mechanisms.txt holds the written mechanisms, each tied to a named medical source. models/body/conditions.txt lists
// thousands more real conditions with their source link. A step says where it happens and what changes; this file turns that into the 3D view.
(function(){
'use strict';
const DIR='models/body/';
const SYS={cardio:'Heart and vessels',resp:'Lungs',neuro:'Brain and nerves',endo:'Hormones',renal:'Kidneys and bladder',digestive:'Digestive',musculo:'Bones and muscles',repro:'Reproductive',blood:'Blood and immune',sensory:'Eyes and ears',skin:'Skin'};
const LEVEL={body:'Whole body',organ:'Organ',tissue:'Tissue',cell:'Cell'};
const SCENE={tube:'tissue',alveoli:'tissue',nephron:'tissue',muscle:'tissue',block:'tissue',liver:'tissue',bone:'tissue',joint:'tissue',blood:'tissue',cell:'cell',cells:'cell',synapse:'cell',neuron:'cell'};
const KINDS={tube:'artery vein capillary airway tubule duct bowel',synapse:'brain muscle',muscle:'heart skeletal',block:'stomach bowel colon skin bladder womb retina cartilage',joint:'knee',cell:'insulin adh thyroid cortisol histamine sodium calcium potassium acetyl virus estrogen dopamine serotonin',cells:'gland islet pancreas breast lung prostate thyroid brain adrenal node testis ovary'};
const PLACE={tube:{artery:'inside an artery',vein:'inside a vein',capillary:'inside a capillary',airway:'inside an airway',tubule:'inside a kidney tubule',duct:'inside a duct',bowel:'inside the bowel'},alveoli:'air sacs of the lung',nephron:'one filter of the kidney',synapse:'where a nerve meets the next cell',neuron:'one nerve cell',muscle:{heart:'heart muscle fibres',skeletal:'muscle fibres'},block:{stomach:'wall of the stomach',bowel:'wall of the small bowel',colon:'wall of the colon',skin:'layers of the skin',bladder:'wall of the bladder',womb:'lining of the womb',retina:'back of the eye',cartilage:'joint cartilage'},liver:'one lobule of the liver',bone:'spongy bone',joint:'inside a joint',cell:'the cell membrane',blood:'a drop of blood',cells:'a group of cells'};

// ---------- places on the body ----------
// name -> [words shown on screen, how to find the parts, optional spot inside them]
const L={side:'L'},Rt={side:'R'},n=(rx,o)=>Object.assign({n:rx},o);
const ORD='first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth';
const T={
  heart:['Heart',{t:['myocard','valve']}],atria:['Atria',n(/wall of (left|right) atrium/i)],ventricles:['Fluid spaces of the brain',n(/ventricle$/i,{t:'csf'})],
  mitral:['Mitral valve',n(/mitral valve/i)],tricuspid:['Tricuspid valve',n(/tricuspid valve/i)],aorticvalve:['Aortic valve',n(/aortic valve/i)],valves:['Heart valves',{t:'valve'}],papillary:['Papillary muscles',n(/papillary muscle/i)],
  coronary:['Coronary arteries',n(/coronary artery/i)],lad:['Left anterior descending artery',n(/trunk of anterior interventricular branch|diagonal branch of anterior descending/i)],
  sanode:['Sinus node',n(/wall of right atrium/i),[-.35,.78,-.1,.35]],avnode:['AV node',n(/wall of right atrium/i),[.55,-.5,-.1,.3]],
  aorta:['Aorta',n(/^(ascending aorta|arch of aorta|descending aorta|descending thoracic aorta|abdominal aorta)$/i)],ascaorta:['Ascending aorta',n(/^ascending aorta$/i)],arch:['Aortic arch',n(/^arch of aorta$/i)],abaorta:['Abdominal aorta',n(/^abdominal aorta$/i)],
  pulmart:['Pulmonary arteries',n(/pulmonary trunk|^(left|right) pulmonary artery/i)],pulmvein:['Pulmonary veins',n(/pulmonary vein$/i)],svc:['Superior vena cava',n(/^superior vena cava/i)],ivc:['Inferior vena cava',n(/^inferior vena cava/i)],jugular:['Jugular veins',n(/internal jugular vein/i)],
  carotid:['Carotid arteries',n(/carotid artery/i)],portal:['Portal vein',n(/portal vein|splenic vein|superior mesenteric vein/i)],gastricvein:['Stomach and esophageal veins',n(/gastric vein|gastro-?epiploic vein|azygos/i)],celiac:['Celiac artery',n(/celiac|common hepatic artery|gastric artery/i)],sma:['Superior mesenteric artery',n(/superior mesenteric artery/i)],
  renalart:['Renal arteries',n(/renal artery/i)],renalvein:['Renal veins',n(/renal vein/i)],
  legart:['Leg arteries',n(/femoral artery|popliteal artery|(anterior|posterior) tibial artery|fibular artery|dorsalis pedis|plantar arter|plantar arch/i)],femartL:['Left femoral artery',n(/^left femoral artery|^left popliteal artery/i)],
  legveins:['Deep leg veins',n(/femoral vein|popliteal vein|tibial vein|fibular vein|saphenous|external iliac vein/i)],legveinL:['Left leg veins',n(/femoral vein|popliteal vein|tibial vein|fibular vein|saphenous/i,L)],femveinL:['Left femoral vein',n(/^left (femoral|popliteal) vein/i)],saphenous:['Great saphenous veins',n(/great saphenous/i)],
  armveinsL:['Left arm veins',n(/cephalic vein|basilic vein|median cubital|antebrachial vein|medial brachial vein|dorsal venous network/i,L)],arteriesarm:['Arm arteries',n(/brachial artery|radial artery|ulnar artery|interosseous artery|palmar arch|palmar digital|digital artery.*finger|princeps|indicis|palmar metacarpal/i)],
  // lungs
  lungs:['Lungs',{t:'lung'}],lungL:['Left lung',{t:'lung',side:'L'}],lungR:['Right lung',{t:'lung',side:'R'}],lobeRU:['Right upper lobe',n(/upper lobe of right/i)],lobeRL:['Right lower lobe',n(/lower lobe of right/i)],lobeLU:['Left upper lobe',n(/upper lobe of left/i)],lobeLL:['Left lower lobe',n(/lower lobe of left/i)],
  trachea:['Windpipe',n(/^trachea$/i)],bronchi:['Airways',{t:'airway',not:/^trachea$/i}],larynx:['Larynx',n(/cricoid cart|thyroid cartilage|epiglottis|arytenoid cart|corniculate|cuneiform cart|vocal lig|conus elas|cricothyroid|thyrohyoid|thyro-epi/i)],epiglottis:['Epiglottis',n(/^epiglottis$/i)],pharynx:['Throat',n(/pharyngeal constrictor|pharyngeus/i)],tonsil:['Tonsils',n(/palatopharyngeus|superior pharyngeal constrictor/i),[0,.4,.2,.5]],diaphragm:['Diaphragm',n(/^diaphragm$/i)],ribs:['Ribs',n(/\brib$|costal cartilage|sternum|manubrium|xiphoid/i)],intercostalnerves:['Intercostal nerves',n(/intercostal nerve/i)],
  // brain and nerves
  brain:['Brain',{t:'brain'}],skull:['Skull',n(/(frontal|parietal|occipital|temporal|sphenoid|zygomatic|nasal|lacrimal|palatine) bone|ethmoid|maxilla|mandible|vomer|nasal concha/i)],
  frontal:['Frontal lobe',n(/frontal gyrus|orbital gyrus|precentral gyrus/i,{t:'brain'}),{out:[.62,.30,.78],r:.035}],frontalcortex:['Frontal lobes',n(/frontal gyrus|orbital gyrus/i,{t:'brain'})],motorcortex:['Motor strip',n(/precentral gyrus/i)],occipital:['Occipital lobe',n(/occipital lobe/i),{out:[.40,.02,-1],r:.035}],
  hippocampus:['Hippocampus',n(/hippocampus$/i)],hippoL:['Left hippocampus',n(/left hippocampus/i)],amygdala:['Amygdala',n(/amygdala/i)],basalganglia:['Basal ganglia',n(/putamen|globus pallidus|caudate nucleus/i)],thalamus:['Thalamus',n(/thalamus/i,{not:/hypothal|stria/i})],midbrain:['Midbrain',n(/^midbrain|peduncle of midbrain|colliculus$/i)],brainstem:['Brainstem',n(/^midbrain|^pons|medulla oblongata|peduncle of midbrain/i)],cerebellum:['Cerebellum',n(/cerebellum/i)],hypothalamus:['Hypothalamus',n(/^hypothalamus|tuber cinereum|mammillary/i)],pituitary:['Pituitary gland',n(/pituitary/i)],
  mca:['Middle cerebral arteries',n(/middle cerebral artery/i)],mcaL:['Left middle cerebral artery',n(/middle cerebral artery/i,L),{out:[1,.12,.22],r:.045}],acom:['Anterior communicating artery',n(/anterior communicating artery|anterior cerebral artery/i)],brainart:['Brain arteries',n(/cerebral artery|communicating artery|basilar|vertebral artery|callosomarginal|pericallosal|cerebellar artery/i)],
  cord:['Spinal cord',n(/^spinal cord$/i)],cauda:['Cauda equina',n(/cauda equina/i)],nerveroots:['Nerve roots',n(/nerve roots/i)],sciatic:['Sciatic nerve',n(/sciatic nerve/i)],tibialnerve:['Tibial nerve',n(/tibial nerve/i)],mediannerve:['Median nerve',n(/median nerve/i)],nerveslimb:['Limb nerves',n(/(brachial|lumbosacral) plexus|(median|ulnar|radial|femoral|tibial|fibular|sciatic) nerve/i)],
  facemuscles:['Face muscles',n(/orbicularis|zygomaticus|nasalis|mentalis|platysma|levator labii|depressor (anguli|labii)|buccinator|frontalis/i)],facemusclesL:['Left face muscles',n(/orbicularis oculi|zygomaticus|nasalis|mentalis|levator labii|depressor (anguli|labii)|buccinator|frontalis/i,L)],
  // eye and ear
  eyes:['Eyes',{t:['sclera','iris','cornea','lens']}],sclera:['Eye',{t:'sclera'}],cornea:['Cornea',{t:'cornea'}],iris:['Iris',{t:'iris'}],lens:['Lens',{t:'lens'}],opticnerve:['Optic nerve',n(/optic (nerve|chiasm|tract)/i)],eyemuscles:['Eye muscles',n(/^(left|right) (superior|inferior|medial|lateral) (rectus|oblique)$/i)],ears:['Ears',n(/external ear/i)],temporalbone:['Temporal bone',n(/temporal bone/i)],
  // glands
  thyroid:['Thyroid gland',n(/^thyroid gland/i)],parathyroid:['Parathyroid glands',n(/parathyroid/i)],thymus:['Thymus',n(/thymus/i)],adrenals:['Adrenal glands',n(/adrenal gland/i)],adrenalL:['Left adrenal gland',n(/left adrenal/i)],adrenalR:['Right adrenal gland',n(/right adrenal/i)],pancreas:['Pancreas',n(/^pancreas$|parenchyma of pancreas/i)],pancduct:['Pancreatic duct',n(/pancreatic duct/i)],
  // urinary
  kidneys:['Kidneys',n(/kidney$/i)],kidneyL:['Left kidney',n(/left kidney$/i)],kidneyR:['Right kidney',n(/right kidney$/i)],ureters:['Ureters',n(/ureter$/i)],ureterL:['Left ureter',n(/left ureter$/i)],bladder:['Bladder',n(/urinary bladder/i)],urethra:['Urethra',n(/urethra/i)],prostate:['Prostate',n(/^prostate/i)],
  // gut
  tongue:['Tongue',n(/^tongue$/i)],esophagus:['Esophagus',n(/^esophagus$/i)],les:['Lower esophageal sphincter',n(/^esophagus$/i),[0,-.93,0,.09]],stomach:['Stomach',n(/^stomach$/i)],duodenum:['Duodenum',n(/^duodenum$/i)],jejunum:['Jejunum',n(/jejunum/i)],ileum:['Ileum',n(/ileum|ileocecal/i)],intestine:['Small bowel',{t:'bowel'}],colon:['Colon',{t:'colon',not:/meso|append|rectum/i}],asccolon:['Ascending colon',n(/^ascending colon/i)],cecum:['Cecum',n(/^ascending colon/i),[0,-.8,0,.4]],sigmoid:['Sigmoid colon',n(/^descending colon/i),[-.2,-.8,0,.45]],rectum:['Rectum',n(/^rectum/i)],appendix:['Appendix',n(/^appendix$/i)],mesentery:['Mesentery',n(/mesentery of small|mesocolon/i)],
  liver:['Liver',n(/^liver$/i)],gallbladder:['Gallbladder',n(/^gallbladder$|cystic duct/i)],bileducts:['Bile ducts',n(/hepatic duct|cystic duct|biliary tree|duct of caudate/i)],spleen:['Spleen',n(/^spleen$/i)],abwall:['Abdominal wall',n(/external oblique$|linea alba/i)],inguinal:['Groin canal',n(/external oblique$/i),[0,-.9,.6,.22]],
  // bones, joints, muscles
  spine:['Spine',n(/vertebra$|^atlas$|^axis$|intervertebral disk|^sacrum/i)],cspine:['Neck vertebrae',n(/cervical vertebra$|^atlas$|^axis$/i)],lspine:['Lower back vertebrae',n(/lumbar vertebra$/i)],ldisc:['Lower back discs',n(/disk of (fourth|fifth) lumbar/i)],c5:['Fifth neck vertebra',n(/^fifth cervical vertebra/i)],sacrum:['Sacrum',n(/^sacrum$/i)],
  hips:['Hip bones',n(/hip bone$/i)],femurs:['Thigh bones',n(/femur$/i)],tibias:['Shin bones',n(/tibia$/i)],tibiaL:['Left shin bone',n(/left tibia$/i)],fibulaL:['Left fibula',n(/left fibula$/i)],kneebones:['Knees',n(/femur$|tibia$|patella$/i),null,'knee'],menisci:['Knee cartilage',n(/tibia$/i),[0,.97,0,.08]],humerus:['Upper arm bones',n(/humerus$/i)],radius:['Radius',n(/radius$/i)],clavicle:['Collarbones',n(/clavicle$/i)],scapula:['Shoulder blades',n(/scapula$/i)],wristbones:['Wrist bones',n(/scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate/i)],handbones:['Hand bones',n(/metacarpal bone|phalanx of .*(finger|thumb)/i)],footbonesL:['Left foot bones',n(/metatarsal bone|phalanx of .*toe|cuneiform bone|cuboid|navicular bone|talus|calcaneus|sesamoid bone of left foot/i,L)],heels:['Heels',n(/calcaneus|calcaneal tendon|plantar lig/i)],
  rotatorcuff:['Rotator cuff',n(/supraspinatus|infraspinatus|teres minor|subscapularis$/i,{t:'muscle'})],supraspinatus:['Supraspinatus',n(/supraspinatus/i,{t:'muscle'})],glutes:['Buttock muscles',n(/gluteus/i,{t:'muscle'})],calfL:['Left calf',n(/gastrocnemius|soleus|tibialis posterior|plantaris|flexor (digitorum|hallucis) longus|popliteus$|calcaneal tendon/i,L)],calfR:['Right calf',n(/gastrocnemius|soleus|tibialis posterior|plantaris|flexor (digitorum|hallucis) longus|popliteus$|calcaneal tendon/i,Rt)],calfvesselsL:['Calf vessels',n(/tibial (artery|vein)|fibular (artery|vein)|popliteal (artery|vein)|small saphenous/i,L)],thighL:['Left thigh',n(/rectus femoris|vastus|sartorius|biceps femoris|semitendinosus|semimembranosus|adductor (longus|magnus|brevis)|gracilis/i,L)],thighR:['Right thigh',n(/rectus femoris|vastus|sartorius|biceps femoris|semitendinosus|semimembranosus|adductor (longus|magnus|brevis)|gracilis/i,Rt)],forearmL:['Left forearm',n(/flexor carpi|flexor digitorum (superficialis|profundus)|palmaris longus|pronator|extensor (carpi|digitorum$|digiti|pollicis|indicis)|brachioradialis|supinator|flexor pollicis longus/i,L)],thenarL:['Thumb muscles',n(/opponens pollicis|abductor pollicis brevis|flexor pollicis brevis/i,L)],muscleleg:['Leg muscles',n(/gastrocnemius|soleus|vastus|rectus femoris|tibialis/i,{t:'muscle'})],
  handL:['Left hand',n(/^skin$/i),'handL'],footL:['Left foot',n(/^skin$/i),'footL'],toeL:['Big toe',n(/of left big toe|first metatarsal bone/i,L)],
  // reproductive and lymph
  uterus:['Uterus',n(/^uterus$/i)],cervix:['Cervix',n(/^cervix$/i)],vagina:['Vagina',n(/^vagina$/i)],ovaries:['Ovaries',n(/ovary$/i)],ovaryL:['Left ovary',n(/left ovary$/i)],ovaryR:['Right ovary',n(/right ovary$/i)],tubes:['Uterine tubes',n(/uterine tube$/i)],tubeL:['Left uterine tube',n(/left uterine tube$/i)],breasts:['Breasts',n(/mammary gland|lactiferous/i)],breastL:['Left breast',n(/left (mammary gland|lactiferous)/i)],
  testes:['Testes',n(/testis$/i)],testisL:['Left testis',n(/left testis$/i)],epididymis:['Epididymis',n(/epididymis$/i)],deferens:['Deferent ducts',n(/deferent duct/i)],seminal:['Seminal vesicles',n(/seminal vesicle/i)],
  cervnodes:['Neck lymph nodes',n(/cervical lymph/i)],axnodes:['Armpit lymph nodes',n(/axillary lymph/i)],mednodes:['Chest lymph nodes',n(/mediastinal lymph/i)],abnodes:['Abdominal lymph nodes',n(/aortic lymph/i)],ingnodes:['Groin lymph nodes',n(/inguinal lymph/i)],thoracicduct:['Thoracic duct',n(/thoracic duct/i)],
  skin:['Skin',{t:'skin',n:/^skin$/i}]
};
// parts that sit inside something: when only the inside changes, the outside turns to glass
const INNER=['hippocampus','hippoL','amygdala','basalganglia','thalamus','midbrain','hypothalamus','pituitary','ventricles','acom'];
const WRAP=[['skull',['brain','cerebellum','brainstem','frontalcortex','motorcortex','occipital','mca','mcaL','brainart','pituitary']],['spine',['cord','cauda','nerveroots']],['cspine',['cord']],['ribs',['lungs','lungL','heart','breasts','breastL','lobeRU','lobeLL']],['temporalbone',[]],['heart',['mitral','tricuspid','aorticvalve','valves','papillary']],['eyes',['opticnerve']],['lungs',['bronchi','heart','pulmart','mednodes','coronary']],['thyroid',['parathyroid']],['lobeRU',[]],['liver',['bileducts','gallbladder']],['stomach',['pancreas','pancduct']],['intestine',['abaorta','sma','abnodes','appendix','cecum','ureters','ureterL']],['pancreas',['pancduct']],['ileum',['appendix','cecum']]];

// signs are shown where the person feels or sees them
const SITE={whole:[0,1.12,.17],skin:[.09,1.30,.17],head:[0,1.62,.10],face:[-.045,1.50,.14],eyes:[.03,1.518,.155],mouth:[0,1.457,.165],jaw:[.045,1.44,.12],ears:[-.075,1.50,.05],neck:[.02,1.39,.09],throat:[0,1.38,.10],chest:[0,1.24,.18],lchest:[.085,1.24,.17],rchest:[-.085,1.24,.17],epi:[0,1.09,.17],belly:[0,1.00,.17],ruq:[-.08,1.08,.16],luq:[.08,1.08,.16],rlq:[-.07,.93,.15],llq:[.07,.93,.15],flank:[.135,1.03,.05],pelvis:[0,.87,.14],larm:[.22,1.12,.07],rarm:[-.22,1.12,.07],arms:[.24,1.06,.06],hands:[.30,.80,.08],lshoulder:[.17,1.33,.07],rshoulder:[-.17,1.33,.07],hip:[-.13,.86,.06],lthigh:[.09,.65,.12],rthigh:[-.09,.65,.12],legs:[.09,.50,.10],lcalf:[.10,.28,.02],rleg:[-.10,.35,.06],lleg:[.10,.35,.06],knee:[.095,.45,.11],feet:[.09,.02,.10],toe:[.075,-.03,.17],back:[0,1.10,-.06],lback:[.07,1.04,-.05],rback:[-.07,1.04,-.05]};
const TINT={pale:[.60,.55,.50],blue:[.17,.20,.42],yellow:[.68,.46,.06],red:[.60,.06,.045],bronze:[.24,.115,.045],purple:[.20,.05,.16],grey:[.30,.30,.30],dark:[.035,.03,.03],white:[.78,.80,.80]};
const PATS=['necrosis','inflame','bleed','fibrosis','consolidate','emphysema','tumor','plaque','ischemia','edema','electric','porous','crack','patches','petechiae','ulcer','fatty','pus','atrophy','cysts'];
const VERB={necrosis:'dead tissue',inflame:'inflamed',bleed:'bleeding',fibrosis:'scarred',consolidate:'filled solid',emphysema:'holes and cysts',tumor:'tumour',plaque:'fatty plaque',ischemia:'short of blood',edema:'swollen with fluid',electric:'disturbed signals',porous:'thinned',crack:'broken',patches:'patches of damage',petechiae:'tiny bleeds',ulcer:'ulcer',fatty:'fatty',pus:'infected',atrophy:'shrunken',cysts:'cysts'};
const WORDS={plaque:{kidney:'stones',valve:'hardened with calcium',artery:'fatty plaque'},emphysema:{lung:'large air spaces'},cysts:{repro:'small cysts'},crack:{lung:'air leak',valve:'damaged'},electric:{myocard:'rhythm disturbed',brain:'disturbed signals'},patches:{repro:'tissue where it should not be'}};
function says(op,p,txt){const w=WORDS[op]&&WORDS[op][p.tissue];if(w)return w;if(op==='ischemia')return /oxygen|blood|clot|perfus|ischem|starv/i.test(txt||'')?'short of oxygen':'affected';if(op==='pus'&&!/infect|bacteri|germ|pus|microb|abscess|virus|fung/i.test(txt||''))return 'affected';return VERB[op]}
const DIRS={front:[.12,.10,1],left:[1,.12,.25],right:[-1,.12,.25],back:[.12,.12,-1],below:[.1,-.65,1],eyefront:[.35,.08,1]};

// ---------- reading the files ----------
let MECH=[],REF=[],byId=new Map(),loading=null;
function parse(txt){
  const out=[];let m=null;
  String(txt||'').split(/\r?\n/).forEach(l=>{
    if(l.startsWith('# ')){const p=l.slice(2).split('|').map(s=>s.trim()),s=/^(.*?)\s*@(NBK|M)(\d+)$/.exec(p[4]||'');if(p.length<5)return;m={id:p[0],sys:p[1],name:p[2],aka:p[3]?p[3].split(',').map(x=>x.trim()).filter(Boolean):[],src:s?{t:s[1],code:s[2]+s[3]}:{t:p[4],code:''},steps:[],signs:[],tint:null,care:''};out.push(m)}
    else if(!m)return;
    else if(l.startsWith('- ')){const p=l.slice(2).split('|').map(s=>s.trim());if(p.length>=3)m.steps.push({t:p[0],x:p[1],v:p.slice(2).join('|')})}
    else if(l.startsWith('= ')){const p=l.slice(2).split('|');m.signs=p[0].split(';').map(q=>{const i=q.indexOf(':');return i<0?null:{at:q.slice(0,i).trim(),t:q.slice(i+1).trim()}}).filter(q=>q&&q.t);const t=(p[1]||'').trim().split(/\s+/);if(t[0])m.tint={c:t[0],k:+t[1]||.4}}
    else if(l.startsWith('+ '))m.care=l.slice(2).trim();
  });
  return out;
}
function load(){
  if(MECH.length)return Promise.resolve(MECH);
  return loading||(loading=Promise.all(['mechanisms.txt','conditions.txt'].map(f=>fetch(DIR+f).then(r=>{if(!r.ok)throw new Error(f+' '+r.status);return r.text()}))).then(([a,b])=>{
    MECH=parse(a);byId=new Map(MECH.map(m=>[m.id,m]));
    REF=b.split(/\r?\n/).map(l=>{const i=l.lastIndexOf('|');return i>0?{t:l.slice(0,i),code:'NBK'+l.slice(i+1).trim()}:null}).filter(Boolean);
    REF.forEach(r=>{r.k=norm(r.t);r.w=r.k.split(' ')});MECH.forEach(m=>{m.alt=[m.name,...m.aka,m.name.replace(/\s*\(.*$/,'')];m.k=m.alt.map(norm);m.w=m.k.map(k=>k.split(' '))});return MECH;
  }).catch(e=>{loading=null;throw e}));
}
const srcUrl=c=>/^NBK\d+$/.test(c)?`https://www.ncbi.nlm.nih.gov/books/${c}/`:/^M\d+$/.test(c)?`https://medlineplus.gov/ency/article/${c.slice(1)}.htm`:'';

// ---------- search that forgives spelling ----------
function norm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/haem/g,'hem').replace(/oedema/g,'edema').replace(/oesoph/g,'esoph').replace(/tumour/g,'tumor').replace(/anaem/g,'anem').replace(/leukaem/g,'leukem').replace(/diarrhoea/g,'diarrhea').replace(/['’]s\b/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
function near(a,b,max){ // edit distance with swaps, stopping early
  const la=a.length,lb=b.length;if(Math.abs(la-lb)>max)return 99;let p2=null,p=[...Array(lb+1).keys()];
  for(let i=1;i<=la;i++){const c=[i];let lo=i;for(let j=1;j<=lb;j++){const s=a[i-1]===b[j-1]?0:1;let v=Math.min(p[j]+1,c[j-1]+1,p[j-1]+s);if(p2&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,p2[j-2]+1);c[j]=v;lo=Math.min(lo,v)}if(lo>max)return 99;p2=p;p=c}return p[lb]}
// spelled by ear: siroses finds cirrhosis, neumonia finds pneumonia
const ear=new Map();
function sound(w){let s=ear.get(w);if(s!=null)return s;s=w.replace(/^p(?=[ns])/,'').replace(/ph/g,'f').replace(/rrh|rh/g,'r').replace(/gh/g,'g').replace(/th/g,'t').replace(/ch/g,'k').replace(/c(?=[eiy])/g,'s').replace(/[cq]/g,'k').replace(/x/g,'ks').replace(/z/g,'s').replace(/y/g,'i').replace(/(.)\1+/g,'$1').replace(/e$/,'');ear.set(w,s);return s}
const MEAN={flu:'influenza',broken:'fracture',broke:'fracture',belly:'abdominal',tummy:'stomach',womb:'uterine'};
// everyday names that share no word with the medical one
const SAID={'stomach flu':'viral gastroenteritis','stomach bug':'viral gastroenteritis','tummy bug':'viral gastroenteritis','food poisoning':'bacterial gastroenteritis','broken hip':'hip fracture overview','hip fracture':'hip fracture overview','strep throat':'streptococcal pharyngitis','sore throat':'acute pharyngitis','whooping cough':'pertussis',ibs:'irritable bowel syndrome','pink eye':'conjunctivitis overview',ringworm:'tinea corporis','athletes foot':'tinea pedis','jock itch':'tinea cruris','canker sore':'recurrent aphthous stomatitis','mouth ulcer':'recurrent aphthous stomatitis','heat stroke':'heat related illness','heat exhaustion':'heat related illness','lazy eye':'amblyopia','cross eyed':'strabismus','crossed eyes':'strabismus','water on the brain':'hydrocephalus',lockjaw:'tetanus','heart murmur':'innocent murmur',thrush:'oral candidiasis','yeast infection':'candidiasis','morning sickness':'hyperemesis gravidarum',sids:'sudden infant death syndrome','cot death':'sudden infant death syndrome',rsv:'respiratory syncytial virus infection in children','fifth disease':'erythema infectiosum','slapped cheek':'erythema infectiosum',ptsd:'posttraumatic stress disorder',ocd:'obsessive compulsive disorder',adhd:'attention deficit hyperactivity disorder',alcoholism:'alcohol use disorder',overdose:'opioid toxicity','opioid overdose':'opioid toxicity','nose bleed':'epistaxis',nosebleed:'epistaxis',bunion:'hallux valgus',hiccups:'singultus',hiccup:'singultus',dandruff:'seborrheic dermatitis','hair loss':'alopecia',pms:'premenstrual disorders','period pain':'dysmenorrhea',insomnia:'chronic insomnia',miscarriage:'early pregnancy loss','hay fever':'allergic rhinitis','tongue tie':'ankyloglossia'};
const STOP=new Set('of the and in to a an with from is on by for what how does pathophysiology physiopathology pathology mechanism disease syndrome disorder condition'.split(' '));
function score(qk,qw,k,w,loose){const min=loose?4:5;
  if(k===qk)return 100;if(k.startsWith(qk))return 86-Math.min(12,(k.length-qk.length)*.3);
  if(!qw.length)return 0;let sum=0,hit=0;
  for(const q of qw){let best=0;for(const x of w){let s=0;if(x===q)s=1;else if(q.length>=2&&x.startsWith(q))s=.86;else if(q.length>=4&&x.includes(q))s=.62;else if(q.length>=min){const m=q.length>7||loose&&q.length>5?2:1,a=sound(q),b=sound(x),d=Math.min(near(q,x,m),near(a,b,Math.min(m,a.length>6?2:1))+.2);if(d<=m+.2)s=.80-d*.12;else if(x.length>q.length+1){const e=near(q,x.slice(0,q.length),m);if(e<=m)s=.70-e*.12}}if(s>best)best=s}if(best)hit++;sum+=best}
  if(hit<qw.length&&(hit===0||qw.length<3||hit/qw.length<.6))return 0;
  return 30+48*sum/qw.length-Math.min(10,Math.max(0,w.length-qw.length)*1.6);
}
function search(q,limit){
  const n=limit||12,out=[],add=l=>l.forEach(x=>{if(!out.some(y=>y.id===x.id))out.push(x)}),plain=norm(q).split(' ').map(w=>MEAN[w]||w).join(' ');
  const said=SAID[norm(q)]||SAID[norm(String(q||'').replace(/['’]/g,''))];if(said)add(find(said,2,false));if(plain!==norm(q))add(find(plain,n,false));add(find(q,n,false));if(out.length<3)add(find(q,n,true));return out.slice(0,n);
}
function find(q,limit,loose){
  const qk=norm(q);if(!qk)return [];const all=qk.split(' '),qw=all.filter(x=>!STOP.has(x)),ws=qw.length?qw:all,kk=ws.join(' ');const out=[];
  MECH.forEach(m=>{let s=0,by='';m.k.forEach((k,i)=>{const v=score(kk,ws,k,m.w[i],loose)-(i&&i<=m.aka.length?1.5:0);if(v>s){s=v;by=i&&i<=m.aka.length?m.aka[i-1]:''}});if(s>30)out.push({full:true,id:m.id,name:m.name,sys:m.sys,also:by,s:s+9,m})});
  const top=out.reduce((a,x)=>Math.max(a,x.s),0);if(kk.length>1)REF.forEach(r=>{const s=Math.min(top>70?84:100,score(kk,ws,r.k,r.w,loose));if(s>34)out.push({full:false,id:'ref:'+r.code,name:r.t,sys:'',also:'',s,ref:r})});
  const seen=new Set();out.sort((a,b)=>b.s-a.s||a.name.length-b.name.length);const low=out.length?out[0].s-30:0;return out.filter(o=>{if(o.s<low)return false;const k=norm(o.name);if(seen.has(k))return false;seen.add(k);return true}).slice(0,limit||12);
}

// ---------- a step's view: words -> what to show ----------
function compile(v){
  v=String(v||'').trim();const w=v.split(/\s+/),err=[];
  if(SCENE[w[0]]){const o={scene:w[0],arg:{},p:{},level:SCENE[w[0]],err};w.slice(1).forEach(x=>{const i=x.indexOf('=');if(i<0){if((KINDS[w[0]]||'').split(' ').includes(x))o.arg.kind=x;else err.push('kind '+x)}else{const n=+x.slice(i+1);if(!isFinite(n))err.push('number '+x);o.p[x.slice(0,i)]=n}});
    const pl=PLACE[w[0]];o.place=typeof pl==='string'?pl:pl&&(pl[o.arg.kind]||Object.values(pl)[0])||'';return o}
  const o={level:'organ',on:[],fx:[],labels:[],hr:0,rr:0,contract:1,breath:1,irregular:false,female:false,body:false,dir:'front',k:1,err};
  const need=t=>{if(!T[t])err.push('place '+t);return t};
  v.split(';').map(s=>s.trim()).filter(Boolean).forEach(d=>{
    let label='';d=d.replace(/"([^"]*)"/,(_,a)=>{label=a;return ''}).trim();let focus=null;d=d.replace(/@(\S+)/,(_,a)=>{focus=a;return ''}).trim();
    const a=d.split(/\s+/),c=a[0];
    if(c==='on')o.on=a.slice(1).map(need);
    else if(PATS.includes(c)||c==='clot'||c==='swell'||c==='glow'||c==='quiver'||c==='pool'){o.fx.push({op:c,to:need(a[1]),k:a[2]==null?1:+a[2],focus,label});if(focus&&/^[a-z]/i.test(focus)&&!/^(top|bottom|left|right|front|back)$/.test(focus))need(focus.split(':')[0])}
    else if(c==='tint'){if(!TINT[a[2]])err.push('colour '+a[2]);o.fx.push({op:c,to:need(a[1]),c:a[2],k:+a[3]||.4,focus,label})}
    else if(c==='hr')o.hr=+a[1];else if(c==='rr')o.rr=+a[1];else if(c==='weak')o.contract=+a[1];else if(c==='breath')o.breath=+a[1];else if(c==='irregular')o.irregular=true;else if(c==='still')o.contract=0;
    else if(c==='female')o.female=true;else if(c==='body'){o.body=true;o.level='body'}
    else if(c==='from'){o.dir=DIRS[a[1]]?a[1]:(err.push('side '+a[1]),'front');o.k=+a[2]||1}
    else err.push('word '+c);
  });
  if(!o.body&&!o.on.length&&!o.fx.length)err.push('nothing to show');
  return o;
}

// ---------- showing it ----------
const cache=new Map();
function partsOf(t){if(!T[t])return [];const got=cache.get(t);if(got)return got;const l=SFBody.find([T[t][1]]);if(l.length)cache.set(t,l);return l}
const rel=(b,q)=>({p:[b.c[0]+q[0]*b.h[0],b.c[1]+q[1]*b.h[1],b.c[2]+q[2]*b.h[2]],r:q[3]*Math.max(b.h[0],b.h[1],b.h[2])});
function box(ps){const lo=[9,9,9],hi=[-9,-9,-9];ps.forEach(p=>{for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],p.c[a]-p.h[a]);hi[a]=Math.max(hi[a],p.c[a]+p.h[a])}});return {c:lo.map((x,a)=>(x+hi[a])/2),h:lo.map((x,a)=>(hi[a]-x)/2)}}
const SKINSPOT={handL:()=>{const b=box(SFBody.find([n(/metacarpal bone|phalanx of .*(finger|thumb)/i,L)]));return {p:b.c,r:.115}},footL:()=>{const b=box(partsOf('footbonesL'));return {p:b.c,r:.15}}};
// the point of a place that lies on its outside in a given direction, read from the scan itself
function surface(t,dir){
  const ps=partsOf(t),b=box(ps),l=Math.hypot(...dir),d=dir.map(x=>x/l),key=t+d.map(x=>x.toFixed(2));if(surf.has(key))return surf.get(key);let best=-9,out=b.c;
  ps.forEach(p=>{const c=SFBody.V.chunk(p.chunk),m=SFBody.V.meshes[p.chunk+':solid'],D=m&&m.mesh.geometry.userData.dat;if(!D)return;const S=c.scale/65535;for(let v=p.v0,e=p.v0+p.nv;v<e;v+=2){const x=D.pos[v*4]*S+c.min[0]-b.c[0],y=D.pos[v*4+1]*S+c.min[1]-b.c[1],z=D.pos[v*4+2]*S+c.min[2]-b.c[2],k=x*d[0]+y*d[1]+z*d[2],s=k-1.6*Math.hypot(x-d[0]*k,y-d[1]*k,z-d[2]*k);if(s>best){best=s;out=[x+b.c[0],y+b.c[1],z+b.c[2]]}}});
  if(best>-9)surf.set(key,out);return out}
const surf=new Map();
const onBrain=(d,r)=>({p:surface('brain',d),r});
function spot(t){ // where a named place is, and how wide
  const q=T[t];if(!q)return null;if(typeof q[2]==='string')return SKINSPOT[q[2]]();const ps=partsOf(t);if(!ps.length)return null;if(t==='kneebones')return {p:[.095,.448,.04],r:.09};
  if(q[2]&&q[2].out)return onBrain(q[2].out,q[2].r);
  const pair=/^(eyes|sclera|cornea|iris|lens)$/.test(t),one=/[LR]$/.test(t)||ps.length===1||!q[2]&&!pair?ps:ps.filter(p=>p.c[0]>=-.01);const b=box(one.length?one:ps);return q[2]?rel(b,q[2]):{p:b.c,r:Math.max(...b.h)}}
function focusOf(f,t,dir){
  if(!f){const q=T[t];return q&&q[2]&&!q[2].out?spot(t):t==='kneebones'?spot(t):null}
  const b=box(partsOf(t));
  if(/^-?[\d.]/.test(f)){const q=f.split(',').map(Number);return q.length===4?rel(b,q):null}
  const m={top:[0,.8,0,.5],bottom:[0,-.8,0,.5],left:[.7,0,0,.5],right:[-.7,0,0,.5],front:[0,0,.7,.6],back:[0,0,-.7,.6]}[f];if(m)return rel(b,m);
  const [w,r]=f.split(':'),s=spot(w);if(!s)return null;const q=T[w];if(r&&!q[2]&&/^(lung|lobe|liver|spleen|stomach)/.test(w))s.p=surface(w,DIRS[dir||'front']);return {p:s.p,r:+r||s.r}}
const S={fx:new Map(),now:null,labels:[],signs:null,mech:null,i:-1};
// how far a part may move when it swells: vessels by their own width, not their length
const BIGV=/aorta|vena cava|pulmonary trunk/i;
const size=p=>(p.tissue==='artery'||p.tissue==='vein')?(BIGV.test(p.name)?.026:/jugular|portal|femoral vein|iliac/i.test(p.name)?.012:.007):Math.min(Math.cbrt(Math.max(1e-9,p.h[0]*p.h[1]*p.h[2])),Math.min(...p.h)*(/ureter|urethra|duct$|biliary tree/i.test(p.name)?.8:1.7));
function build(o){
  const F=new Map(),lab=[],hot=[],put=(p,q)=>{const e=F.get(p.id)||{amt:0,swell:0,glow:0};Object.assign(e,q);F.set(p.id,e);return e};
  const touched=new Set(),deep=[],mixed=o.on.some(t=>T[t]&&typeof T[t][2]!=='string');
  o.fx.forEach(d=>{let ps=partsOf(d.to);if(!ps.length)return;
    if(typeof T[d.to][2]==='string'&&d.op==='atrophy')ps=SFBody.find([n(/(lumbrical|interosse|pollicis|digiti minimi|opponens|hallucis|digitorum brevis)/i,{t:'muscle',side:'L',not:/extensor|longus/i})]).filter(p=>d.to==='handL'?p.c[0]>.2:p.c[1]<.15);
    if(typeof T[d.to][2]==='string'&&mixed&&d.op==='glow'){lab.push({t:T[d.to][0],p:spot(d.to).p,soft:true});return}const f=d.op==='swell'&&d.to==='abaorta'?rel(box(ps),[0,-.3,0,.34]):focusOf(d.focus,d.to,o.dir);touched.add(d.to);
    const inside=d.focus&&INNER.includes(d.focus.split(':')[0])&&d.to==='brain';if(inside){deep.push(d.focus.split(':')[0]);ps=partsOf(d.focus.split(':')[0])}
    ps.forEach(p=>{const s=size(p),fo=f&&!inside?[...f.p,f.r]:null;
      if(d.op==='swell'){const e=put(p,{swell:(F.get(p.id)||{swell:0}).swell+d.k*s*(f&&d.to==='abaorta'?.8:.34)});if(fo&&!e.focus)e.focus=fo}
      else if(d.op==='glow')put(p,{glow:.6});
      else if(d.op==='quiver')put(p,{quiver:true});else if(d.op==='pool')put(p,{});
      else if(d.op==='tint')put(p,Object.assign({tint:[...TINT[d.c],d.k]},fo&&{focus:fo},p.tissue==='lens'&&{show:true}));
      else if(d.op==='clot')put(p,{tint:[.13,.004,.012,.95*d.k],swell:s*.12*d.k,glow:.35});
      else{const had=F.get(p.id),near=q=>Math.hypot(...q.slice(0,3).map((x,a)=>Math.max(0,Math.abs(x-p.c[a])-p.h[a])))<q[3]*1.2;if(had&&had.pattern&&(fo?!near(fo):had.focus&&had.focus[3]>0&&near(had.focus)))return;const e=put(p,{pattern:SFBody.PATTERN[d.op],amt:d.k});if(fo)e.focus=fo;else delete e.focus;if(d.op==='atrophy')e.focus=p.tissue==='lung'?[Math.sign(p.c[0])*.030,1.245,.045,-.44*d.k]:[...p.c,-(p.tissue==='brain'?.075:p.tissue==='nerve'||p.tissue==='cord'?.001:.20)*d.k];if(d.op==='edema'&&p.tissue!=='bone')e.swell+=s*.05*d.k}
    });
    const b=f?f.p:spot(d.to).p;hot.push(d.focus||T[d.to][2]?{c:b,r:Math.max(.02,(f||spot(d.to)).r)}:(q=>({c:q.c,r:q.r}))(SFBody.boundsOf(ps)));
    const name=T[d.to][0];if(d.label)lab.push({t:d.label,p:b,main:true});else if(d.op!=='glow'&&d.op!=='swell'&&d.op!=='quiver'&&d.op!=='tint'&&d.op!=='clot'&&d.op!=='pool')lab.push({t:name+': '+says(d.op,ps[0],o.txt),p:b});else if(d.op!=='tint'||d.to!=='iris')lab.push({t:name,p:b,soft:true})});
  // glass covers
  const ons=new Set(o.on),glass=t=>{partsOf(t).forEach(p=>put(p,{ghost:.5}))};
  if(deep.length||[...touched].some(t=>INNER.includes(t))&&!touched.has('brain')&&!touched.has('frontalcortex')){const keep=new Set();[...touched,...o.on,...deep].filter(t=>INNER.includes(t)).forEach(t=>partsOf(t).forEach(p=>keep.add(p.id)));partsOf('brain').forEach(p=>{if(!keep.has(p.id)||!F.has(p.id)&&!keep.has(p.id))put(p,{ghost:.5,pattern:0})})}
  WRAP.forEach(([w,inn])=>{if(!ons.has(w)||o.fx.some(d=>d.to===w&&d.op!=='tint'))return;if(inn.some(t=>touched.has(t)))glass(w)});
  if(o.on.some(t=>typeof T[t]?.[2]==='string')&&o.on.some(t=>T[t]&&typeof T[t][2]!=='string')&&![...touched].some(t=>typeof T[t][2]==='string'&&!o.fx.some(d=>d.to===t&&d.op==='atrophy')))glass('skin');
  F.forEach(e=>{if(e.focus==null)delete e.focus});
  // the same label twice says nothing more
  const seen=new Set(),L2=lab.sort((a,b)=>(b.main?2:b.soft?0:1)-(a.main?2:a.soft?0:1)).filter(l=>{const k=l.t.split(':')[0];if(seen.has(k))return false;seen.add(k);return true}).slice(0,4);
  return {F,lab:L2,hot};
}
// ---------- fluid around an organ: a clear shell filled up to a level ----------
function pools(o){
  const V=SFBody.V;dry();S.pools=[];if(!V.extra)return;
  o.fx.filter(d=>d.op==='pool').forEach(d=>{const ps=partsOf(d.to),b=box(ps),sac=d.to==='heart',col=sac?0x7c1a14:0xc9a24a;
    ps.filter(p=>!sac||/wall of/i.test(p.name)).forEach(p=>{const src=V.meshes[p.chunk+':solid'];if(!src)return;const g0=src.mesh.geometry,g=new THREE.BufferGeometry(),c=SFBody.V.chunk(p.chunk),k=sac?1.13:1.05;
      g.setAttribute('position',g0.attributes.position);if(g0.attributes.normal)g.setAttribute('normal',g0.attributes.normal);g.setIndex(g0.index);g.setDrawRange(p.i0,p.nt*3);
      const m=new THREE.MeshPhysicalMaterial({color:new THREE.Color(col).convertSRGBToLinear(),transparent:true,opacity:sac?.42:.66,roughness:.08,clearcoat:1,clearcoatRoughness:.05,side:THREE.DoubleSide,depthWrite:false,envMapIntensity:.8,clippingPlanes:[new THREE.Plane(new THREE.Vector3(0,-1,0),0)]});
      const q=new THREE.Mesh(g,m);q.frustumCulled=false;q.renderOrder=6;q.scale.setScalar(c.scale*k);const mid=sac?b.c:p.c;q.position.set(...c.min.map((x,a)=>mid[a]+(x-mid[a])*k));V.extra.add(q);
      S.pools.push({q,g,m,lo:p.c[1]-p.h[1]*k-.002,hi:p.c[1]-p.h[1]*k+2*p.h[1]*k*(d.k>=1?1.1:d.k)})})});
  if(S.pools.length)V.ren.localClippingEnabled=true;
}
function fill(k){(S.pools||[]).forEach(p=>{p.m.clippingPlanes[0].constant=p.lo+(p.hi-p.lo)*k})}
function dry(){const V=SFBody.V;(S.pools||[]).forEach(p=>{V.extra&&V.extra.remove(p.q);p.m.dispose()});S.pools=[]}
function ease(F){ // glide from what is on screen now to what the step asks for
  const from=S.fx,out=new Map(),ids=new Set([...from.keys(),...F.keys()]);
  ids.forEach(id=>{const a=from.get(id)||{},b=F.get(id)||{};const e=Object.assign({},b);e.a0=(b.pattern&&a.pattern===b.pattern)||!b.pattern?a.amt||0:0;if(!b.pattern&&a.pattern){e.pattern=a.pattern;e.focus=b.focus||a.focus}
    e.a1=b.amt||0;e.s0=a.swell||0;e.s1=b.swell||0;e.t0=a.tint?a.tint[3]:0;e.t1=b.tint?b.tint[3]:0;e.tc=(b.tint||a.tint||[0,0,0]).slice(0,3);e.gone=!F.has(id);e.amt=e.a0;e.swell=e.s0;e.tint=e.tc.concat(e.t0);out.set(id,e)});
  S.fx=out;S.t=0;SFBody.setFx(out);
  SFBody.V.tick=dt=>{if(S.t>=1)return;S.t=Math.min(1,S.t+dt/(S.quick?.01:1.3));const k=S.t*S.t*(3-2*S.t);fill(k);out.forEach(e=>{e.amt=e.a0+(e.a1-e.a0)*k;e.swell=e.s0+(e.s1-e.s0)*k;e.tint[3]=e.t0+(e.t1-e.t0)*k});if(S.t>=1){out.forEach((e,id)=>{if(e.gone)out.delete(id)});SFBody.applyView()}else SFBody.pushFx()};
}
function camera(o,b,now){
  const V=SFBody.V,secs=now?0:1.25;let dir=DIRS[o.dir];if(o.body&&!o.on.length)return SFBody.home(now);
  const ps=o.on.length?o.on.flatMap(partsOf):[];const all=o.on.map(t=>typeof T[t][2]==='string'||t==='kneebones'?(s=>({c:s.p,r:s.r*1.25}))(spot(t)):null);
  const solid=o.on.filter((t,i)=>!all[i]).flatMap(partsOf);let O=solid.length?SFBody.boundsOf(solid):all.find(Boolean);if(!O&&b.hot[0])O=b.hot[0];if(!O)return SFBody.home(now);
  all.filter(Boolean).forEach(s=>{if(!solid.length)O={c:s.c,r:Math.max(O.r,s.r)}});
  let H=O;if(b.hot.length){const lo=[9,9,9],hi=[-9,-9,-9];b.hot.slice(0,4).forEach(h=>{for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],h.c[a]-h.r*.7);hi[a]=Math.max(hi[a],h.c[a]+h.r*.7)}});H={c:lo.map((x,a)=>(x+hi[a])/2),r:Math.max(.045,Math.hypot(...lo.map((x,a)=>hi[a]-x))/2)}}
  // close steps lean toward what is changing, wide steps keep the whole set in view
  const k=Math.max(0,Math.min(1,(o.k-.35)/.75)),r=Math.min(O.r,H.r*1.5)*(1-k)+O.r*k,c=H.c.map((x,a)=>x*(1-k*.8)+O.c[a]*k*.8);
  if(c[0]<-.03&&dir[0]===1&&o.dir==='left')dir=DIRS.right;
  SFBody.flyTo(c,Math.max(.13,Math.min(r,.84)*1.18/Math.tan(14*Math.PI/180)),dir,secs);
}
function rhythm(o){const V=SFBody.V;V.hr=o.hr||72;V.rr=o.rr||14;V.contract=o.contract??1;V.breathAmp=o.breath||1;V.irregular=!!o.irregular}
const plain={hr:72,rr:14,contract:1,breath:1,irregular:false};
function show(o,now){
  const V=SFBody.V;S.now=o;S.signs=null;S.quick=!!now;
  if(o.scene){const same=V.micro&&V.micro.kind===o.scene&&(V.micro.arg||{}).kind===o.arg.kind;const m=same?V.micro:SFScenes.open(o.scene,o.arg);if(!m)return false;m.set(o.p,now);if(!same&&!now){m.set({},true);m.set(o.p)}rhythm(plain);return true}
  if(V.micro)V.micro.close();const b=build(o);S.labels=b.lab;
  Object.assign(SFBody.view,{peel:0,solo:null,cut:null,split:9,sel:-1,female:o.female});SFBody.view.hidden.clear();SFBody.view.pulled.clear();
  const f=new Set();o.on.concat(o.fx.map(d=>d.to)).forEach(t=>partsOf(t).forEach(p=>f.add(p)));
  V.focusSet=o.body?null:new Set([...f].map(p=>p.id));if(o.body)b.F.forEach((e,id)=>{delete e.ghost});ease(b.F);pools(o);rhythm(o);camera(o,b,now);return true;
}
function showSigns(m,now){
  const V=SFBody.V;if(V.micro)V.micro.close();dry();S.now=null;S.quick=!!now;Object.assign(SFBody.view,{peel:0,solo:null,cut:null,split:9,sel:-1,female:false});SFBody.view.hidden.clear();SFBody.view.pulled.clear();V.focusSet=null;
  const F=new Map(),t=m.tint;if(t)SFBody.find([{t:['skin','lip']}]).forEach(p=>{if(t.c==='petechiae')F.set(p.id,{pattern:SFBody.PATTERN.petechiae,amt:t.k,swell:0});else if(TINT[t.c])F.set(p.id,{amt:0,swell:0,tint:[...TINT[t.c],t.k*(p.tissue==='lip'?1:.72)]})});if(t&&t.c==='yellow')partsOf('sclera').forEach(p=>F.set(p.id,{amt:0,swell:0,tint:[...TINT.yellow,Math.min(.8,t.k*1.2)]}));
  S.signs=m.signs.map(s=>({t:s.t,p:SITE[s.at]||SITE.whole}));S.labels=[];ease(F);rhythm(plain);
  const back=S.signs.length&&S.signs.filter(s=>s.p[2]<0).length>S.signs.length/2,pts=S.signs.map(s=>s.p),top=pts.length?Math.max(...pts.map(p=>p[1])):1.6,bot=pts.length?Math.min(...pts.map(p=>p[1])):0;
  if(top-bot<.75&&pts.length){const c=(top+bot)/2;SFBody.flyTo([0,c,.05],Math.max(1.5,(top-bot+.42)/(2*Math.tan(14*Math.PI/180))),back?[.1,.05,-1]:[.12,.05,1],now?0:1.2)}else{SFBody.home(now)}
  return true;
}
// where each label sits on the screen right now
const pv=typeof THREE==='undefined'?null:new THREE.Vector3();
function labels(){
  const V=SFBody.V;if(V.micro)return V.micro.labels();if(!V.cam||!V.ren)return [];const r=V.ren.domElement,w=r.clientWidth,h=r.clientHeight,v=pv||new THREE.Vector3();
  return (S.signs||S.labels).map(l=>{v.set(...l.p).project(V.cam);return {t:l.t,x:(v.x*.5+.5)*w,y:(-v.y*.5+.5)*h,on:v.z<1&&Math.abs(v.x)<1.15&&Math.abs(v.y)<1.15,main:!!l.main}});
}
function step(m,i,now){ // the last step is always what the person feels and what a nurse sees
  S.mech=m;S.i=i;const n=m.steps.length;if(i>=n){showSigns(m,now);return {level:'body',place:'what you would see and hear'}}
  const o=m.steps[i].c||(m.steps[i].c=compile(m.steps[i].v));o.txt=m.steps[i].t+' '+m.steps[i].x;show(o,now);return {level:o.level,place:o.place||[...new Set(o.on.slice(0,3).map(t=>T[t][0].toLowerCase()))].join(', ')};
}
const count=m=>m.steps.length+(m.signs.length?1:0);
function stop(){dry();S.fx=new Map();S.labels=[];S.signs=null;S.mech=null;S.i=-1;const V=SFBody.V;if(V.micro)V.micro.close();V.tick=null;V.focusSet=null;if(V.state){SFBody.setFx(null)}rhythm(Object.assign({},plain))}

// ---------- conditions without a written mechanism: the person's own AI writes one in the same step format ----------
const okTargets=()=>Object.keys(T).join(' ');
function vocabulary(){
  const sc=window.SFScenes?Object.keys(SCENE).map(k=>{const P=paramsOf(k);return k+(KINDS[k]?' ['+KINDS[k].replace(/ /g,'|')+']':'')+': '+P.join(' ')}).join('\n'):'';
  return `Close-up scenes (settings 0 to 1):\n${sc}\nBody effects: ${PATS.join(' ')} (written "effect place amount"), swell, glow, clot, plus "hr 110", "rr 28".\nPlaces: ${okTargets()}`;
}
const PARAM={tube:'plaque rupture clot narrow wide flow wbc leak thick bulge germs sickle stone mucus rbc plt dead ulcer tint back sugar virus',alveoli:'fluid pus collapse wallbreak fibrosis membrane clot breathe o2 flow wbc mucus',nephron:'flow leak blood scler crescent deposits mesang swell casts dead dilate filtrate sugar wbc',synapse:'release receptors block vesicles reuptake enzyme firing plaque toxin dead',neuron:'myelin fire swell dead amyloid tangles lewy wbc calcium germs sync',muscle:'beat ischemia dead wbc fibrosis thick thin torn disarray leak germs edema fat flow',block:'ulcer inflam bleed mucus acid germs flat tumor edema burn blister scale thick thin pouch wbc shed scar detach polyp leak wheal necro',liver:'fat inflam fibrosis dead bile germs nodules flow congest iron',bone:'loss crack callus clasts blasts germs wbc tumor marrow soft pus dead leuk',joint:'wear pannus crystals fluid wbc germs spur tear erosion ab',cell:'signal receptors block channel resist cargo virus antibody degran inside dead pump',blood:'rbc size pale sickle sphere frag blasts wbc plt germs ab clump fibrin parasite virus big sugar air',cells:'tumor attack dead granules grow shrink vessels virus ab enzyme invade fibrosis amyloid glow water'};
const paramsOf=k=>PARAM[k].split(' ');
function check(m){ // every word of a mechanism must be something the body can show
  const err=[];m.steps.forEach((s,i)=>{const o=compile(s.v);if(o.scene)Object.keys(o.p).forEach(k=>{if(!paramsOf(o.scene).includes(k))o.err.push(o.scene+' has no '+k)});o.err.forEach(e=>err.push((i+1)+': '+e))});m.signs.forEach(s=>{if(!SITE[s.at])err.push('sign place '+s.at)});if(m.tint&&m.tint.c!=='petechiae'&&!TINT[m.tint.c])err.push('tint '+m.tint.c);return err;
}
const made=new Map();
function prompt(ref){
  return `You are a careful medical educator. Explain the pathophysiology of "${ref.t}" for a nursing student, step by step, from first cause to what the patient feels. Only state what standard medical references agree on. If you are not sure of a step, leave it out.
Reply with JSON only: {"sys":"one of ${Object.keys(SYS).join(' ')}","steps":[{"t":"short title","x":"one or two plain sentences","v":"view"}],"signs":[{"at":"place","t":"sign"}],"care":"one or two sentences of key nursing care"}
Give 4 to 6 steps. "v" says what the 3D body shows. It is ONE of:
A) a close-up scene with settings, for example "tube artery plaque=.8 clot=1"
B) body words joined by ";", for example "on heart lungs; edema lungs .7; hr 110; from front 1"
Start with a body view, then go down to tissue or cell. Use only these words:
${vocabulary()}
Sign places: ${Object.keys(SITE).join(' ')}`;
}
async function make(ref){
  if(made.has(ref.code))return made.get(ref.code);
  if(typeof hasAI==='function'&&!hasAI(true)||typeof askGemini!=='function')throw new Error('NO_AI');
  const r=await askGemini(prompt(ref),{json:true,bg:false,maxOut:2200});const d=r&&r.data;if(!d||!Array.isArray(d.steps))throw new Error('BAD_REPLY');
  const cut=(s,k)=>String(s||'').replace(/[|\r\n]+/g,' ').trim().slice(0,k);
  const m={id:'ref:'+ref.code,sys:SYS[d.sys]?d.sys:'',name:ref.t,aka:[],src:{t:ref.t+' (StatPearls)',code:ref.code},ai:true,steps:[],signs:[],tint:null,care:cut(d.care,400)};
  d.steps.slice(0,7).forEach(s=>{const x={t:cut(s&&s.t,80),x:cut(s&&s.x,360),v:cut(s&&s.v,260)};if(!x.t||!x.x)return;x.c=repair(compile(x.v),x.v);if(x.c)m.steps.push(x)});
  (Array.isArray(d.signs)?d.signs:[]).slice(0,6).forEach(s=>{const t=cut(s&&s.t,70),at=SITE[s&&s.at]?s.at:'whole';if(t)m.signs.push({at,t})});
  if(m.steps.length<2)throw new Error('BAD_REPLY');made.set(ref.code,m);return m;
}
function repair(o){ // drop what the body cannot show; a step with nothing left borrows the whole body
  if(o.scene){const k=paramsOf(o.scene);Object.keys(o.p).forEach(x=>{if(!k.includes(x)||!isFinite(o.p[x]))delete o.p[x];else o.p[x]=Math.max(0,Math.min(1.5,o.p[x]))});return o}
  o.on=o.on.filter(t=>T[t]);o.fx=o.fx.filter(d=>T[d.to]&&(d.op!=='tint'||TINT[d.c])&&(d.k=isFinite(d.k)?Math.max(-1,Math.min(1,d.k)):.6,true));o.fx.forEach(d=>{if(d.focus&&/^[a-z]/i.test(d.focus)&&!T[d.focus.split(':')[0]])d.focus=null});
  if(!o.on.length)o.on=[...new Set(o.fx.map(d=>d.to))];if(!o.on.length){o.body=true;o.level='body'}if(o.on.concat(o.fx.map(d=>d.to)).some(t=>/uter|ovar|tube|cervix|vagina|breast/.test(t)))o.female=true;return o;
}
const closest=(ref,k)=>search(ref.t,40).filter(r=>r.full).slice(0,k||3);

window.SFMech={SYS,LEVEL,SITE,T,TINT,PARAM,KINDS,load,parse,compile,check,search,norm,srcUrl,partsOf,spot,show,step,count,labels,stop,make,made,closest,vocabulary,
  get all(){return MECH},get refs(){return REF},get:id=>byId.get(id)||null,ref:code=>REF.find(r=>r.code===code)||null,get state(){return S}};
})();
