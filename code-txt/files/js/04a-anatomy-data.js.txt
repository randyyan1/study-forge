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
  'Spinal Cord':'Conducts ascending sensory and descending motor neural pathways.'
};

const PATH_SYSTEMS=[
  {id:'cardio',label:'Cardiovascular'},
  {id:'resp',label:'Respiratory'},
  {id:'neuro',label:'Neurological'},
  {id:'endo',label:'Endocrine & Metabolic'},
  {id:'renal',label:'Renal & Hepatic'}
];

const PATHOLOGIES=[
  {id:'dvt',sys:'cardio',name:'DVT → Pulmonary Embolism',organs:['Deep Femoral Vein','Inferior Vena Cava','Heart','Pulmonary Artery'],
    mech:'Thrombus forms in deep lower-limb vein (Virchow’s triad), dislodges up IVC through right heart, and obstructs a pulmonary artery.',
    signs:'Unilateral calf swelling/warmth → sudden dyspnea, pleuritic chest pain, tachycardia, hypoxemia.',
    nursing:'Elevate affected leg, never massage calf, apply O2, prepare anticoagulation, monitor SpO2 & hemodynamics.'},
  {id:'arrhythmia',sys:'cardio',name:'Cardiac Arrhythmias + ECG',organs:['Heart'],
    mech:'Disordered SA/AV impulse formation or conduction impairs ventricular filling and cardiac output.',
    signs:'Palpitations, dizziness, irregular or rapid pulse, hypotension, chest discomfort.',
    nursing:'Assess patient before monitor (ABC & pulse), obtain 12-lead ECG, monitor K+/Mg2+, prepare rate/rhythm control.'},
  {id:'hf',sys:'cardio',name:'Heart Failure (Left vs. Right)',organs:['Heart','Lungs','Liver'],
    mech:'Impaired myocardial pumping causes backward congestion (Left → pulmonary edema; Right → systemic venous congestion).',
    signs:'Left: crackles, orthopnea, pink frothy sputum. Right: JVD, peripheral edema, hepatomegaly, weight gain.',
    nursing:'High-Fowler’s position, strict I&O & daily weights, oxygen, loop diuretics, monitor K+ and renal function.'},
  {id:'mi',sys:'cardio',name:'Myocardial Infarction (ACS)',organs:['Heart','Aorta'],
    mech:'Coronary artery plaque rupture and thrombosis halt oxygen delivery, causing myocardial ischemia and necrosis.',
    signs:'Crushing substernal chest pain radiating to jaw/left arm, diaphoresis, nausea, ST elevation, elevated troponin.',
    nursing:'MONA-B protocol (O2 if SpO2<90%, nitro, aspirin, pain control), 12-lead ECG within 10 min, prep for PCI.'},
  {id:'asthma',sys:'resp',name:'Asthma / Bronchospasm',organs:['Trachea','Lungs'],
    mech:'Airway hyperresponsiveness triggers bronchoconstriction, mucosal edema, and thick mucus plugging.',
    signs:'Expiratory wheezing, dyspnea, chest tightness, accessory muscle use; silent chest signals impending arrest.',
    nursing:'Administer short-acting beta-2 agonist (salbutamol/albuterol), systemic corticosteroids, O2, monitor peak flow.'},
  {id:'pneumo',sys:'resp',name:'Pneumothorax (Tension/Simple)',organs:['Lungs','Rib Cage','Trachea'],
    mech:'Air enters the pleural space, eliminating negative intrapleural pressure and collapsing the affected lung.',
    signs:'Sudden unilateral pleuritic pain, absent breath sounds on affected side, hypotension & tracheal deviation (tension).',
    nursing:'High-flow O2, emergency needle decompression for tension, assist with chest tube insertion & water-seal care.'},
  {id:'copd',sys:'resp',name:'COPD (Emphysema / Bronchitis)',organs:['Lungs','Trachea'],
    mech:'Progressive alveolar destruction and airway inflammation cause air trapping, CO2 retention, and V/Q mismatch.',
    signs:'Chronic productive cough, barrel chest, pursed-lip breathing, prolonged expiration, chronic hypoxemia.',
    nursing:'Titrate O2 cautiously (target SpO2 88–92%), pursed-lip breathing coaching, bronchodilators, monitor ABGs.'},
  {id:'stroke',sys:'neuro',name:'Stroke (Ischemic vs. Hemorrhagic)',organs:['Brain'],
    mech:'Cerebral vessel occlusion (ischemic ~85%) or rupture (hemorrhagic) causes focal neuronal hypoxia and cell death.',
    signs:'FAST: facial droop, unilateral arm weakness, slurred speech/aphasia, sudden vision or balance loss.',
    nursing:'Establish Last Known Well time, stat non-contrast CT head to rule out bleed before thrombolytics, airway & swallow screen.'},
  {id:'icp',sys:'neuro',name:'Increased Intracranial Pressure',organs:['Brain','Cranium'],
    mech:'Rigid cranium limits volume expansion (Monro-Kellie doctrine); rising ICP compresses cerebral vessels and brainstem.',
    signs:'Early: decreasing LOC, restlessness. Late (Cushing’s triad): widening pulse pressure, bradycardia, irregular respirations.',
    nursing:'HOB 30° neutral midline neck, avoid straining/hip flexion, osmotic diuretics (mannitol), frequent neuro/GCS checks.'},
  {id:'dka',sys:'endo',name:'Diabetic Ketoacidosis (DKA)',organs:['Pancreas','Kidneys','Lungs'],
    mech:'Absolute insulin deficiency causes severe hyperglycemia, osmotic diuresis, lipolysis, and metabolic acidosis from ketones.',
    signs:'Polyuria, polydipsia, fruity breath, Kussmaul deep/rapid respirations, abdominal pain, serum glucose >14 mmol/L.',
    nursing:'IV isotonic fluids first, regular insulin IV drip, monitor K+ closely before/during insulin (shifts K+ into cells).'},
  {id:'thyroid',sys:'endo',name:'Hyper- vs. Hypothyroidism',organs:['Thyroid Gland','Pituitary Gland'],
    mech:'Excess or deficient T3/T4 alters basal metabolic rate, sympathetic sensitivity, and thermoregulation.',
    signs:'Hyper: heat intolerance, tachycardia, weight loss, exophthalmos. Hypo: cold intolerance, bradycardia, fatigue, myxedema.',
    nursing:'Monitor cardiac rhythm & vitals; watch for thyroid storm (fever/tachycardia) or myxedema coma (airway/hypothermia).'},
  {id:'aki',sys:'renal',name:'Acute Kidney Injury (AKI)',organs:['Kidneys'],
    mech:'Abrupt drop in GFR from prerenal hypoperfusion, intrarenal tubular injury, or postrenal obstruction.',
    signs:'Oliguria (<0.5 mL/kg/hr), rising creatinine/BUN, fluid overload, hyperkalemia (peaked T waves), metabolic acidosis.',
    nursing:'Strict I&O, daily weights, monitor K+ & ECG, avoid nephrotoxins (NSAIDs/contrast), adjust renally cleared meds.'},
  {id:'cirrhosis',sys:'renal',name:'Hepatic Cirrhosis & Portal HTN',organs:['Liver','Inferior Vena Cava'],
    mech:'Chronic hepatocyte fibrosis obstructs portal blood flow and impairs detoxification, albumin, and clotting synthesis.',
    signs:'Jaundice, ascites, esophageal varices, asterixis & confusion (hepatic encephalopathy), prolonged INR/bleeding.',
    nursing:'Monitor ammonia & mental status (lactulose), measure abdominal girth, bleeding precautions, low-sodium fluid balance.'}
];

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

// Official NIH / HuBMAP Human Reference Atlas (Visible Human Project, CC-BY 4.0) bundled GLB organs
const NIH_ORGANS=[
  {id:'heart',    name:'Heart',           layer:'cardio',   file:'models/nih/heart.glb',    pos:[0.03,0.68,0.10],  targetSize:0.42, info:'NIH Visible Human Reference Heart — 4-chamber muscular pump with great vessels.'},
  {id:'larynx',   name:'Larynx',          layer:'resp',     file:'models/nih/larynx.glb',   pos:[0,1.08,0.06],     targetSize:0.17, info:'NIH Visible Human Reference Larynx — cartilaginous airway and vocal apparatus.'},
  {id:'trachea',  name:'Trachea',         layer:'resp',     file:'models/nih/trachea.glb',  pos:[0,0.92,0.05],     targetSize:0.28, info:'NIH Visible Human Reference Trachea — C-ring hyaline cartilage airway.'},
  {id:'bronchus', name:'Main Bronchus',   layer:'resp',     file:'models/nih/bronchus.glb', pos:[0,0.78,0.04],     targetSize:0.26, info:'NIH Visible Human Reference Main Bronchi — carinal bifurcation entering pulmonary hila.'},
  {id:'kidney-l', name:'Kidneys',         layer:'visceral', file:'models/nih/kidney-l.glb', pos:[0.13,0.22,-0.04], targetSize:0.20, info:'NIH Visible Human Reference Left Kidney — retroperitoneal filtration & RAAS hub.'},
  {id:'kidney-r', name:'Kidneys',         layer:'visceral', file:'models/nih/kidney-r.glb', pos:[-0.13,0.20,-0.04],targetSize:0.20, info:'NIH Visible Human Reference Right Kidney — positioned slightly inferior to liver.'},
  {id:'spleen',   name:'Spleen',          layer:'visceral', file:'models/nih/spleen.glb',   pos:[0.22,0.40,-0.02], targetSize:0.20, info:'NIH Visible Human Reference Spleen — lymphatic filtration and red blood cell turnover.'}
];
const NIH_EXTRA_ORGANS=[
  {id:'lung',  label:'Full NIH Lungs (10.4 MB)',       url:'https://raw.githubusercontent.com/hubmapconsortium/ccf-releases/main/v1.4/models/3d-vh-m-lung.glb', layer:'resp', pos:[0,0.72,0.02], targetSize:0.62},
  {id:'brain', label:'Allen Reference Brain (11.3 MB)',url:'https://raw.githubusercontent.com/hubmapconsortium/ccf-releases/main/v1.0/models/Allen_M_Brain.glb', layer:'nervous', pos:[0,1.46,0], targetSize:0.36},
  {id:'skin',  label:'NIH Body Surface (6.2 MB)',      url:'https://raw.githubusercontent.com/hubmapconsortium/ccf-releases/main/v1.0/models/VH_M_Skin.glb', layer:'skeletal', pos:[0,0.2,0], targetSize:2.2}
];

// ==================== PHYSICS 3D SIMS & HIGH-TIER MODEL SOURCES ====================
const PHYSICS_SIMS={
  pendulum:{id:'pendulum',short:'Pendulum',name:'Harmonic Pendulum',formula:'T = 2π √(L / g)',summary:'Periodic energy exchange between gravitational potential (mgh) and kinetic (½mv²).',note:'Period depends on length L and gravity g, independent of mass.'},
  projectile:{id:'projectile',short:'Projectile',name:'Projectile & Gravity',formula:'y(t) = v₀y·t − ½gt²',summary:'Parabolic trajectory combining constant horizontal velocity with vertical gravitational acceleration.',note:'Maximum range in vacuum occurs at 45° launch angle.'},
  wave:{id:'wave',short:'Wave',name:'3D Wave Interference',formula:'y(r,t) = A·sin(kr − ωt)',summary:'Superposition of propagating transverse crests and troughs across a spatial mesh.',note:'Constructive interference occurs when waves arrive in phase.'},
  efield:{id:'efield',short:'Dipole',name:'Electric Dipole Field',formula:'E = k·q / r²',summary:'3D dipole charges (+q / −q) with orbiting test charge demonstrating field strength decay.',note:'Field vectors point away from positive charge toward negative charge.'}
};

const ENG_MODELS={
  rocket:{id:'rocket',short:'Rocket',name:'Orbital Rocket Stage',formula:'Δv = Isp · g₀ · ln(m₀ / mf)',summary:'Multi-stage orbital launch vehicle: payload fairing, LOX/RP-1 propellant tankage, gimballed bell nozzle, and aerodynamic fins.',note:'Tap engine bell, propellant tank, or fairing to inspect.'},
  car:{id:'car',short:'EV Car',name:'EV Drivetrain & Chassis',formula:'τ_wheel = τ_motor · r_gear',summary:'Rolling chassis showing battery floor pack, rear electric drive motor, suspension wishbones, and rotating wheels.',note:'Demonstrates unsprung mass, wheelbase stability, and regenerative torque.'},
  truss:{id:'truss',short:'Truss',name:'Warren Truss Bridge',formula:'ΣFₓ = 0,  ΣFᵧ = 0,  ΣM = 0',summary:'Triangulated structural steel chords and web diagonals distributing vertical deck loads into axial tension and compression.',note:'Zero bending moment inside ideal pin-jointed truss members.'},
  turbofan:{id:'turbofan',short:'Turbofan',name:'High-Bypass Turbofan',formula:'F = ṁ(Vₑ − V₀)',summary:'Intake cowl, rotating multi-blade fan, axial compressor stages, combustor shroud, and exhaust cone.',note:'High bypass ratio maximizes propulsive efficiency at subsonic cruise.'}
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
