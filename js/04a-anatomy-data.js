const ANAT_INFO={
  'Cranium':'Protects the brain; composed of frontal, parietal, temporal, occipital, sphenoid, and ethmoid bones.',
  'Vertebral Column':'33 vertebrae supporting posture and protecting the spinal cord.',
  'Rib Cage':'12 pairs of ribs and sternum protecting thoracic viscera and assisting ventilation.',
  'Pelvis':'Transmits upper body weight to lower limbs and protects pelvic organs.',
  'Femur':'Longest, strongest bone; adjacent to deep femoral veins (key DVT site).',
  'Humerus':'Upper arm bone articulating with the scapula at the shoulder and radius/ulna at the elbow.',
  'Heart':'Four-chambered muscular pump driving pulmonary and systemic circulation; site of SA/AV electrical conduction.',
  'Aorta':'Largest systemic artery delivering oxygenated blood from left ventricle via the aortic arch.',
  'Inferior Vena Cava':'Returns deoxygenated blood from lower extremities to right atrium; primary path for DVT emboli.',
  'Deep Femoral Vein':'Deep lower-limb vein prone to Deep Vein Thrombosis (Virchow’s triad: stasis, endothelial injury, hypercoagulability).',
  'Pulmonary Artery':'Transports deoxygenated blood from right ventricle to lungs; occlusion causes Pulmonary Embolism (PE).',
  'Lungs':'Paired respiratory organs performing alveolar O2/CO2 gas exchange across the respiratory membrane.',
  'Trachea':'Cartilaginous airway conducting air from larynx to primary bronchi.',
  'Pituitary Gland':'Master endocrine gland secreting TSH, ACTH, GH, LH, FSH, ADH, and oxytocin.',
  'Thyroid Gland':'Butterfly-shaped gland regulating basal metabolic rate via T3 and T4.',
  'Adrenal Glands':'Secrete cortisol, aldosterone, and catecholamines (stress & fluid-electrolyte balance).',
  'Pancreas':'Endocrine islets regulate glucose via insulin and glucagon; exocrine enzymes aid digestion.',
  'Liver':'Metabolic hub for drug biotransformation, bile production, albumin synthesis, and clotting factors.',
  'Stomach':'Muscular J-shaped organ performing mechanical mixing and acid-pepsin digestion.',
  'Kidneys':'Filter blood (~125 mL/min GFR), regulate electrolytes (Na+, K+, Ca2+), acid-base balance, and BP via RAAS.',
  'Brain':'Central nervous system command center for cognition, motor control, and autonomic regulation.',
  'Spinal Cord':'Conducts ascending sensory and descending motor neural pathways.',
  'Deltoid':'Shoulder muscle that abducts the arm; common intramuscular injection landmark.',
  'Quadriceps':'Anterior thigh muscle group that extends the knee and stabilizes gait.',
  'Intestine':'Absorbs nutrients and water; obstruction or ischemia is a surgical emergency.',
  'Bladder':'Stores urine; retention can back up and injure the kidneys.',
  'Lymph Nodes':'Filter lymph and house immune surveillance; enlargement can signal infection or malignancy.',
  'Eye':'Captures light on the retina; acute pressure or detachment threatens vision.',
  'Ear':'Hearing and vestibular organ; inner-ear crisis causes vertigo and fall risk.'
};

const CHEM_ATOMS={
  H:{name:'Hydrogen',z:1,shells:[1],col:0xe2e8f0,role:'Forms polar covalent bonds & hydrogen bonds; H+ concentration sets blood pH (7.35–7.45).'},
  He:{name:'Helium',z:2,shells:[2],col:0x93c5fd,role:'Inert noble gas with a full 1s² valence shell.'},
  C:{name:'Carbon',z:6,shells:[2,4],col:0x475569,role:'Tetravalent (4 bonds) backbone of all organic biomolecules: carbs, lipids, proteins, DNA.'},
  N:{name:'Nitrogen',z:7,shells:[2,5],col:0x3b82f6,role:'Key element of amino acids, peptides, nucleotides, and nitrogenous wastes (urea/ammonia).'},
  O:{name:'Oxygen',z:8,shells:[2,6],col:0xef4444,role:'Highly electronegative terminal electron acceptor in aerobic cellular respiration (ATP).'},
  Na:{name:'Sodium',z:11,shells:[2,8,1],col:0xa855f7,role:'Major extracellular cation (135–145 mmol/L); drives fluid osmolality and nerve action potentials.'},
  Mg:{name:'Magnesium',z:12,shells:[2,8,2],col:0x10b981,role:'Essential cofactor for ATP enzymes and myocardial/neuromuscular stability.'},
  P:{name:'Phosphorus',z:15,shells:[2,8,5],col:0xf97316,role:'Core of ATP high-energy bonds, cell membrane phospholipids, and bone hydroxyapatite.'},
  S:{name:'Sulfur',z:16,shells:[2,8,6],col:0xeab308,role:'Forms disulfide bridges (-S-S-) stabilizing 3D protein folding (e.g., insulin).'},
  Cl:{name:'Chloride',z:17,shells:[2,8,7],col:0x22c55e,role:'Major extracellular anion (98–106 mmol/L); balances Na+ and participates in gastric HCl.'},
  K:{name:'Potassium',z:19,shells:[2,8,8,1],col:0xc084fc,role:'Major intracellular cation (3.5–5.0 mmol/L); tightly controls cardiac repolarization.'},
  Ca:{name:'Calcium',z:20,shells:[2,8,8,2],col:0x14b8a6,role:'Drives muscle contraction, synaptic release, coagulation cascade, and bone mineralization.'}
};

const CPK={H:{c:0xf8fafc,r:0.13},C:{c:0x334155,r:0.22},O:{c:0xef4444,r:0.20},N:{c:0x3b82f6,r:0.21},Na:{c:0xa855f7,r:0.25},Cl:{c:0x22c55e,r:0.24}};

const CHEM_MOLS={
  H2O:{name:'Water',formula:'H₂O',geom:'Bent (104.5°)',polarity:'Polar covalent',
    bio:'Universal biological solvent; hydrogen bonding creates high heat capacity and surface tension.',
    atoms:[['O',0,0.12,0],['H',-0.55,-0.32,0],['H',0.55,-0.32,0]],bonds:[[0,1,1],[0,2,1]]},
  CO2:{name:'Carbon Dioxide',formula:'CO₂',geom:'Linear (180°)',polarity:'Nonpolar (symmetric polar bonds)',
    bio:'Waste product of cellular respiration; combines with H₂O to form carbonic acid (H₂CO₃) regulating blood pH.',
    atoms:[['C',0,0,0],['O',-0.78,0,0],['O',0.78,0,0]],bonds:[[0,1,2],[0,2,2]]},
  O2:{name:'Molecular Oxygen',formula:'O₂',geom:'Linear diatomic',polarity:'Nonpolar covalent (double bond)',
    bio:'Binds reversibly to hemoglobin iron (Fe²⁺) for systemic tissue oxygen delivery.',
    atoms:[['O',-0.44,0,0],['O',0.44,0,0]],bonds:[[0,1,2]]},
  CH4:{name:'Methane',formula:'CH₄',geom:'Tetrahedral (109.5°)',polarity:'Nonpolar covalent',
    bio:'Simplest alkane illustrating sp³ carbon hybridization found across biological lipids.',
    atoms:[['C',0,0,0],['H',0.52,0.52,0.52],['H',-0.52,-0.52,0.52],['H',-0.52,0.52,-0.52],['H',0.52,-0.52,-0.52]],
    bonds:[[0,1,1],[0,2,1],[0,3,1],[0,4,1]]},
  NH3:{name:'Ammonia',formula:'NH₃',geom:'Trigonal pyramidal (107°)',polarity:'Polar covalent (weak base)',
    bio:'Toxic byproduct of amino acid deamination converted to urea by the liver; rises in hepatic encephalopathy.',
    atoms:[['N',0,0.22,0],['H',0.55,-0.25,0.22],['H',-0.55,-0.25,0.22],['H',0,-0.25,-0.55]],
    bonds:[[0,1,1],[0,2,1],[0,3,1]]},
  NaCl:{name:'Sodium Chloride',formula:'NaCl (Ionic Lattice)',geom:'Cubic crystal lattice',polarity:'Ionic (electrostatic Na⁺/Cl⁻)',
    bio:'0.9% NaCl (Normal Saline) is isotonic to human plasma (~308 mOsm/L) for IV fluid resuscitation.',
    atoms:[['Na',-0.45,-0.45,-0.45],['Cl',0.45,-0.45,-0.45],['Cl',-0.45,0.45,-0.45],['Na',0.45,0.45,-0.45],
           ['Cl',-0.45,-0.45,0.45],['Na',0.45,-0.45,0.45],['Na',-0.45,0.45,0.45],['Cl',0.45,0.45,0.45]],
    bonds:[[0,1,1],[0,2,1],[0,4,1],[1,3,1],[1,5,1],[2,3,1],[2,6,1],[3,7,1],[4,5,1],[4,6,1],[5,7,1],[6,7,1]]},
  Ethanol:{name:'Ethanol',formula:'C₂H₅OH',geom:'Tetrahedral carbons + bent -OH',polarity:'Amphipathic (polar hydroxyl + nonpolar tail)',
    bio:'70% ethanol denatures microbial proteins for antisepsis; metabolized in liver via alcohol dehydrogenase.',
    atoms:[['C',-0.65,0,0],['C',0.15,0.28,0],['O',0.88,-0.2,0],['H',1.35,0.12,0],
           ['H',-0.95,-0.45,0.35],['H',-0.95,-0.45,-0.35],['H',-0.88,0.52,0],['H',0.15,0.75,0.42],['H',0.15,0.75,-0.42]],
    bonds:[[0,1,1],[1,2,1],[2,3,1],[0,4,1],[0,5,1],[0,6,1],[1,7,1],[1,8,1]]},
  Glucose:{name:'Glucose (Pyranose Ring)',formula:'C₆H₁₂O₆',geom:'6-membered ring (chair)',polarity:'Highly polar (5 -OH groups, water-soluble)',
    bio:'Primary cellular energy substrate; normal fasting blood glucose is 4.0–5.5 mmol/L (70–100 mg/dL).',
    atoms:[['C',0.65,0,0.15],['C',0.32,-0.18,-0.52],['C',-0.38,0.08,-0.52],['C',-0.70,-0.10,0.15],['C',-0.32,0.16,0.72],['O',0.35,-0.02,0.68],
           ['O',1.22,0.12,0.28],['O',0.64,-0.35,-1.05],['O',-0.70,0.28,-1.05],['O',-1.26,-0.22,0.18],['C',-0.62,0.58,1.25],['O',-0.22,0.96,1.62]],
    bonds:[[0,1,1],[1,2,1],[2,3,1],[3,4,1],[4,5,1],[5,0,1],[0,6,1],[1,7,1],[2,8,1],[3,9,1],[4,10,1],[10,11,1]]},
  Glycine:{name:'Glycine (Amino Acid)',formula:'NH₂-CH₂-COOH',geom:'Amine + α-Carbon + Carboxyl',polarity:'Zwitterion at blood pH 7.4',
    bio:'Simplest amino acid and inhibitory CNS neurotransmitter; shows the peptide-bond backbone of all proteins.',
    atoms:[['N',-1.05,0.15,0],['C',-0.25,-0.15,0],['C',0.58,0.18,0],['O',0.68,0.88,0],['O',1.22,-0.32,0],
           ['H',-1.45,-0.25,0.3],['H',-1.35,0.58,-0.25],['H',-0.25,-0.62,0.42],['H',-0.25,-0.62,-0.42],['H',1.72,-0.08,0]],
    bonds:[[0,1,1],[1,2,1],[2,3,2],[2,4,1],[0,5,1],[0,6,1],[1,7,1],[1,8,1],[4,9,1]]}
};

// ==================== NURSING LABS (REALISTIC PATIENT CHARTS + BLIND OSCE) ====================
const DEFAULT_LABS=[
  {
    id:'sterile',
    title:'Sterile Dressing Change',
    chart:{
      patientName:'Marc-André Gagnon',
      ageSex:'58 M',
      mrn:'MRN-482910',
      allergies:'Penicillin (rash)',
      dx:'Post-op Day 2 — Open Appendectomy',
      vitals:'T 37.2°C · HR 82 · BP 126/78 · RR 16 · SpO₂ 98% RA',
      orders:'Daily sterile normal saline dressing change; inspect wound edges, exudate, and document.',
      hpi:'Alert and oriented ×3. Reports incisional pain 4/10 with movement. Surgical site covered by intact dry outer dressing from OR.'
    },
    scenario:'Post-op abdominal incision requiring sterile dressing change. Perform and verbalize the complete procedure.',
    steps:['Verify order & two patient identifiers','Perform hand hygiene & don clean gloves','Remove old dressing & assess wound','Perform hand hygiene & open sterile field','Don sterile gloves & clean center-to-outward','Apply sterile dressing & document'],
    verbal:['Introduce self & explain procedure','Confirm two patient identifiers','Verbalize sterility maintained throughout','State wound assessment findings']
  },
  {
    id:'iv',
    title:'Peripheral IV Insertion',
    chart:{
      patientName:'Claire Tremblay',
      ageSex:'42 F',
      mrn:'MRN-519042',
      allergies:'No Known Drug Allergies (NKDA)',
      dx:'Dehydration secondary to viral gastroenteritis',
      vitals:'T 37.8°C · HR 104 · BP 98/64 · RR 18 · SpO₂ 99% RA',
      orders:'Insert 20G peripheral IV in non-dominant forearm; infuse 0.9% NaCl 1000 mL over 4 h.',
      hpi:'Complains of lightheadedness on standing, dry mucous membranes, and 24 h poor oral intake. No prior mastectomy or AV fistula.'
    },
    scenario:'Adult patient ordered for 0.9% NS maintenance infusion. Insert a 20G peripheral IV safely.',
    steps:['Verify order & gather IV start kit','Apply tourniquet & palpate vein','Cleanse with chlorhexidine & let dry','Insert bevel-up at 15–30° until flashback','Advance catheter, release tourniquet & secure','Flush with normal saline & label date/time'],
    verbal:['Check allergies & two identifiers','Warn patient of brief pinch','Confirm blood return and patency']
  },
  {
    id:'med6',
    title:'Medication Admin (6 Rights)',
    chart:{
      patientName:'Robert Singh',
      ageSex:'67 M',
      mrn:'MRN-603418',
      allergies:'Sulfa drugs (hives)',
      dx:'Essential Hypertension & Stable CAD',
      vitals:'T 36.8°C · HR 58 · BP 138/84 · RR 16 · SpO₂ 97% RA',
      orders:'Metoprolol tartrate 25 mg PO BID (Hold if HR < 60 or SBP < 100).',
      hpi:'Admitted for telemetry observation after mild chest discomfort yesterday (troponin negative ×2). Denies dizziness or chest pain this morning.'
    },
    scenario:'Administer scheduled oral antihypertensive to a patient on a medical ward.',
    steps:['Perform hand hygiene','Check 6 Rights: Patient, Drug, Dose, Route, Time, Documentation','Perform 3 label checks against MAR','Check apical pulse/BP before giving','Administer safely & stay until swallowed','Document immediately in MAR'],
    verbal:['State patient name & DOB aloud','Explain medication purpose & side effects','Verify allergies before administration']
  }
];
const allLabs=()=>[...DEFAULT_LABS,...S.labs];

// ==================== PHYSICS 3D SIMS & HIGH-TIER MODEL SOURCES ====================
const PHYSICS_SIMS={
  pendulum:{id:'pendulum',short:'Pendulum',name:'Pendulum',formula:'T = 2π √(L / g)',summary:'A brass ball on a lab stand. Change its length, how far you pull it back, and the world it swings on.',note:'The formula is for small swings. Pull it back far and the real period grows longer, as the readout shows.'},
  projectile:{id:'projectile',short:'Cannon',name:'Projectile motion',formula:'y(t) = v₀y·t − ½gt²',summary:'A cannon fires an iron ball across a field, with a mark left every tenth of a second.',note:'With no air, 45° goes furthest over flat ground. From a raised mouth or through air, a little lower is better.'},
  wave:{id:'wave',short:'Water waves',name:'Wave interference',formula:'y(r,t) = A·sin(kr − ωt)',summary:'Two dippers make round waves in a tray of real water, 1 cm deep. The bright bands on the floor are focused light.',note:'Where the paths differ by a whole wavelength the waves add. Where they differ by half, they cancel.'},
  efield:{id:'efield',short:'Electric field',name:'Electric field',formula:'E = k·q / r²',summary:'Grass seeds floating in oil turn to point along the field between two charged metal balls.',note:'Tap the dish to measure the field at that point. Give both balls the same sign to see the lines push apart.'}
};

const ENG_MODELS={
  rocket:{id:'rocket',short:'Saturn V',name:'Saturn V Moon rocket',formula:'Δv = Isp · g₀ · ln(m₀ / mf)',summary:'Built to its real dimensions, 110 metres tall. Open it to see the tanks, pull the stages apart, or light the engines.',note:'Each stage throws away its empty tanks, which is why three stages reach the Moon and one could not.'},
  shuttle:{id:'shuttle',short:'Space Shuttle',name:'Space Shuttle Discovery',formula:'L = ½ · ρ · v² · S · C_L',summary:'A 3D scan of the real orbiter, made by the Smithsonian. Every tile mark and scorch is where it really is.',note:'It launched as a rocket, flew as a spacecraft and landed as a glider.'},
  apollo:{id:'apollo',short:'Apollo 11',name:'Apollo 11 command module Columbia',formula:'E = ½ · m · v²',summary:'A 3D scan of the real capsule that brought the first Moon crew home, made by the Smithsonian.',note:'The heat shield turned 11 kilometres a second of speed into heat, then carried it away by charring.'},
  car:{id:'car',short:'Electric car',name:'Electric car chassis',formula:'τ_wheel = τ_motor · r_gear',summary:'Battery, two motors, suspension, brakes and wheels at real size. Lift the cover to see the cells.',note:'The heavy battery sits in the floor, so the car stays flat in corners.'},
  truss:{id:'truss',short:'Truss bridge',name:'Warren truss bridge',formula:'ΣFₓ = 0,  ΣFᵧ = 0,  ΣM = 0',summary:'A riveted steel bridge 24 metres long. Put a load on it and the force in every member is solved and shown.',note:'Triangles cannot change shape without changing a side, so the members only stretch or squeeze.'},
  turbofan:{id:'turbofan',short:'Jet engine',name:'High-bypass turbofan',formula:'F = ṁ(Vₑ − V₀)',summary:'An airliner engine about the size of a CFM56, cut open. Follow the cold air around the core and the hot gas through it.',note:'Moving a lot of air a little faster is quieter and burns less fuel than moving a little air very fast.'}
};

const MODEL_SOURCES=[
  {name:'NIH 3D (Biomedical & Anatomy .glb)',url:'https://3d.nih.gov/',note:'Free clinical organs, proteins, and anatomical meshes'},
  {name:'Sketchfab BioMedical & Engineering',url:'https://sketchfab.com/3d-models?features=downloadable&sort_by=-likeCount&q=human+anatomy',note:'Filter for GLB format, vehicles, aerospace & anatomy'},
  {name:'Smithsonian Open Access 3D',url:'https://3d.si.edu/',note:'High-resolution skeletal & aircraft specimens (.glb)'},
  {name:'NASA 3D Resources',url:'https://nasa3d.arc.nasa.gov/models',note:'Free spacecraft, rockets, rovers & planetary .glb/.gltf'}
];

const DEFAULT_MODEL_SUBJECTS=[
  {id:'anat',label:'Anatomy',model:'body'},
  {id:'chem',label:'Chemistry',model:'chem'},
  {id:'phys',label:'Physics',model:'phys'},
  {id:'eng',label:'Engineering',model:'eng'}
];
