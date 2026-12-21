// ==================== ADAPTIVE KHAN-STYLE PROBLEMS & CODE SANDBOX ====================
window.SFProblems = (() => {
  const KHAN_TRACKS = {
    math: {
      id: 'math',
      label: 'Math',
      khanRef: 'Khan Academy · Algebra → Calculus & Stats',
      units: [
        'Algebra & Functions',
        'Trigonometry & Precalculus',
        'Differential Calculus',
        'Integral Calculus',
        'Probability & Biostatistics'
      ]
    },
    chem: {
      id: 'chem',
      label: 'Chemistry',
      khanRef: 'Khan Academy · General, Equilibrium & Organic',
      units: [
        'Atomic Structure & Stoichiometry',
        'Thermodynamics & Kinetics',
        'Acids, Bases & Buffers',
        'Electrochemistry & Redox',
        'Organic & Biochemistry'
      ]
    },
    phys: {
      id: 'phys',
      label: 'Physics',
      khanRef: 'Khan Academy · Mechanics, Fluids, Circuits & Optics',
      units: [
        'Kinematics & Forces',
        'Work, Energy & Momentum',
        'Fluids & Hemodynamics',
        'Circuits & Electrostatics',
        'Waves, Sound & Optics'
      ]
    },
    mcat: {
      id: 'mcat',
      label: 'MCAT',
      khanRef: 'Khan Academy · AAMC MCAT Prep',
      units: [
        'Chem/Phys Foundations',
        'Bio/Biochem Systems',
        'Psych/Soc Foundations',
        'CARS & Passage Analysis'
      ]
    },
    code: {
      id: 'code',
      label: 'Code',
      khanRef: 'Khan Academy · Computing & Clinical Algorithms',
      units: [
        'Logic & Control Flow',
        'Arrays, Strings & Maps',
        'Algorithms & Complexity',
        'Clinical & Scientific Computing'
      ]
    }
  };

  const TRACK_ORDER = ['math', 'chem', 'phys', 'mcat', 'code'];
  const LVL_NAMES = { 1: 'Foundations', 2: 'Proficient', 3: 'Advanced', 4: 'Mastery' };

  const PROBLEM_BANK = [
    // ---------- MATH ----------
    {
      id: 'm-l1-1', track: 'math', unit: 'Algebra & Functions', lvl: 1, type: 'num',
      prompt: 'Solve for x: 3(2x - 4) = 18',
      ans: 5, tol: 0.01, unitLabel: 'x =',
      hints: ['Divide both sides by 3 first to simplify the equation.', '2x - 4 = 6, so add 4 to both sides.'],
      sol: '3(2x - 4) = 18 → 2x - 4 = 6 → 2x = 10 → x = 5.'
    },
    {
      id: 'm-l1-2', track: 'math', unit: 'Probability & Biostatistics', lvl: 1, type: 'mcq',
      intertwined: true,
      prompt: 'A screening test has 90% sensitivity. In 200 patients who truly have the disease, how many true positives do you expect?',
      options: ['160', '180', '190', '200'], ans: 1,
      hints: ['Sensitivity = True Positives / (True Positives + False Negatives).', 'Multiply 200 by 0.90.'],
      sol: '0.90 × 200 = 180 true positives (and 20 false negatives).'
    },
    {
      id: 'm-l2-1', track: 'math', unit: 'Trigonometry & Precalculus', lvl: 2, type: 'num',
      prompt: 'If a bacterial population doubles every 4 hours starting from 250 cells, how many cells are present after 12 hours?',
      ans: 2000, tol: 1, unitLabel: 'cells',
      hints: ['Find the number of doubling periods: 12 / 4 = 3.', 'Compute 250 × 2³.'],
      sol: '3 doubling periods give 2³ = 8× growth: 250 × 8 = 2000 cells.'
    },
    {
      id: 'm-l2-2', track: 'math', unit: 'Differential Calculus', lvl: 2, type: 'mcq',
      prompt: 'Find the derivative f\'(x) of f(x) = 4x³ - 5x² + 7.',
      options: ['12x² - 10x', '12x² - 5x', '4x² - 10x + 7', '12x³ - 10x'], ans: 0,
      hints: ['Apply the power rule d/dx(xⁿ) = n·xⁿ⁻¹ to each term.', 'The derivative of a constant (7) is 0.'],
      sol: 'd/dx(4x³) = 12x², d/dx(-5x²) = -10x, d/dx(7) = 0 → f\'(x) = 12x² - 10x.'
    },
    {
      id: 'm-l3-1', track: 'math', unit: 'Integral Calculus', lvl: 3, type: 'num',
      intertwined: true,
      prompt: 'Drug infusion rate is r(t) = 6t + 4 mg/hr from t = 0 to t = 3 hours. Find the total mass infused (mg).',
      ans: 39, tol: 0.1, unitLabel: 'mg',
      hints: ['Integrate r(t) = 6t + 4 from 0 to 3.', 'The antiderivative is 3t² + 4t.'],
      sol: '∫₀³ (6t + 4) dt = [3t² + 4t]₀³ = 3(9) + 4(3) = 27 + 12 = 39 mg.'
    },
    {
      id: 'm-l3-2', track: 'math', unit: 'Probability & Biostatistics', lvl: 3, type: 'num',
      intertwined: true,
      prompt: 'A lab test has sensitivity 80%, specificity 90%, and disease prevalence 10%. What is the positive predictive value (PPV) in %? (Round to 1 decimal)',
      ans: 47.1, tol: 0.3, unitLabel: '%',
      hints: ['In 1,000 people: 100 diseased (80 TP), 900 healthy (90 FP at 10% false-positive rate).', 'PPV = TP / (TP + FP) × 100.'],
      sol: 'TP = 100 × 0.80 = 80. FP = 900 × (1 − 0.90) = 90. PPV = 80 / (80 + 90) = 80/170 ≈ 47.1%.'
    },
    {
      id: 'm-l4-1', track: 'math', unit: 'Differential Calculus', lvl: 4, type: 'mcq',
      intertwined: true,
      prompt: 'Drug concentration follows C(t) = 20·t·e^(-0.5t) mg/L. At what time t (hours) does peak plasma concentration (Cmax) occur?',
      options: ['0.5 hr', '1.0 hr', '2.0 hr', '4.0 hr'], ans: 2,
      hints: ['Set C\'(t) = 0 using the product rule.', '20·e^(-0.5t)·(1 − 0.5t) = 0.'],
      sol: 'C\'(t) = 20e^(-0.5t)(1 - 0.5t) = 0 → 1 - 0.5t = 0 → t = 2.0 hours.'
    },

    // ---------- CHEMISTRY ----------
    {
      id: 'c-l1-1', track: 'chem', unit: 'Atomic Structure & Stoichiometry', lvl: 1, type: 'num',
      prompt: 'How many moles of NaCl (molar mass ≈ 58.44 g/mol) are in 116.88 g of NaCl?',
      ans: 2, tol: 0.02, unitLabel: 'mol',
      hints: ['moles = mass / molar mass.', 'Divide 116.88 by 58.44.'],
      sol: 'n = 116.88 g / 58.44 g/mol = 2.0 mol.'
    },
    {
      id: 'c-l1-2', track: 'chem', unit: 'Acids, Bases & Buffers', lvl: 1, type: 'num',
      prompt: 'What is the pH of a 0.001 M aqueous HCl solution (strong acid)?',
      ans: 3, tol: 0.05, unitLabel: 'pH',
      hints: ['HCl dissociates completely, so [H⁺] = 10⁻³ M.', 'pH = −log₁₀([H⁺]).'],
      sol: '[H⁺] = 1 × 10⁻³ M → pH = −log₁₀(10⁻³) = 3.0.'
    },
    {
      id: 'c-l2-1', track: 'chem', unit: 'Thermodynamics & Kinetics', lvl: 2, type: 'mcq',
      prompt: 'A reaction has ΔH = −40 kJ/mol and ΔS = −100 J/(mol·K). At which temperature is it thermodynamically spontaneous (ΔG < 0)?',
      options: ['Below 400 K', 'Above 400 K', 'At all temperatures', 'Never spontaneous'], ans: 0,
      hints: ['Convert ΔS to kJ/(mol·K): −0.100 kJ/(mol·K).', 'Use ΔG = ΔH − TΔS < 0.'],
      sol: '−40 − T(−0.100) < 0 → 0.100T < 40 → T < 400 K.'
    },
    {
      id: 'c-l2-2', track: 'chem', unit: 'Acids, Bases & Buffers', lvl: 2, type: 'num',
      intertwined: true,
      prompt: 'Using Henderson–Hasselbalch (pKa = 6.1), find blood pH when [HCO₃⁻] = 24 mEq/L and dissolved [CO₂] = 1.2 mEq/L.',
      ans: 7.4, tol: 0.05, unitLabel: 'pH',
      hints: ['pH = pKa + log₁₀([A⁻]/[HA]).', '24 / 1.2 = 20, and log₁₀(20) ≈ 1.30.'],
      sol: 'pH = 6.1 + log₁₀(24 / 1.2) = 6.1 + log₁₀(20) ≈ 6.1 + 1.30 = 7.40.'
    },
    {
      id: 'c-l3-1', track: 'chem', unit: 'Electrochemistry & Redox', lvl: 3, type: 'num',
      prompt: 'In a galvanic cell where E°(cathode) = +0.80 V (Ag⁺/Ag) and E°(anode) = −0.76 V (Zn²⁺/Zn), what is E°cell (V)?',
      ans: 1.56, tol: 0.02, unitLabel: 'V',
      hints: ['E°cell = E°cathode − E°anode.', 'Careful with the negative sign on E°anode.'],
      sol: 'E°cell = (+0.80) − (−0.76) = +1.56 V.'
    },
    {
      id: 'c-l4-1', track: 'chem', unit: 'Organic & Biochemistry', lvl: 4, type: 'mcq',
      intertwined: true,
      prompt: 'An enzyme exhibits Vmax = 120 µM/s and Km = 4 mM. When a competitive inhibitor is added, which parameter changes and what is the reaction velocity at [S] = 4 mM without inhibitor?',
      options: ['Apparent Km increases; v = 60 µM/s', 'Vmax decreases; v = 60 µM/s', 'Both Km and Vmax decrease; v = 80 µM/s', 'Apparent Km decreases; v = 120 µM/s'], ans: 0,
      hints: ['Competitive inhibitors bind the active site and can be outcompeted at high [S].', 'At [S] = Km, v = Vmax / 2.'],
      sol: 'Competitive inhibition raises apparent Km while Vmax stays constant. Without inhibitor, at [S] = Km, v = 120 / 2 = 60 µM/s.'
    },

    // ---------- PHYSICS ----------
    {
      id: 'p-l1-1', track: 'phys', unit: 'Kinematics & Forces', lvl: 1, type: 'num',
      prompt: 'A 4 kg object accelerates uniformly at 3.5 m/s². What net force (N) acts on it?',
      ans: 14, tol: 0.05, unitLabel: 'N',
      hints: ['Use Newton’s second law: F = m·a.'],
      sol: 'F = 4 kg × 3.5 m/s² = 14 N.'
    },
    {
      id: 'p-l1-2', track: 'phys', unit: 'Circuits & Electrostatics', lvl: 1, type: 'num',
      prompt: 'A 12 V battery drives current through a 4 Ω resistor. What is the current I (in A)?',
      ans: 3, tol: 0.02, unitLabel: 'A',
      hints: ['Apply Ohm’s law: V = I·R.'],
      sol: 'I = V / R = 12 V / 4 Ω = 3.0 A.'
    },
    {
      id: 'p-l2-1', track: 'phys', unit: 'Fluids & Hemodynamics', lvl: 2, type: 'num',
      intertwined: true,
      prompt: 'Blood flows through an artery segment whose radius drops from r to r/2 due to plaque. By what factor does vascular resistance increase (Poiseuille’s law, ΔP constant)?',
      ans: 16, tol: 0.1, unitLabel: '×',
      hints: ['Resistance R is proportional to 1 / r⁴.', '(1/2)⁴ = 1/16.'],
      sol: 'R ∝ 1/r⁴ → halving the radius increases resistance by 2⁴ = 16×.'
    },
    {
      id: 'p-l2-2', track: 'phys', unit: 'Work, Energy & Momentum', lvl: 2, type: 'num',
      prompt: 'How much kinetic energy (J) does a 2 kg mass moving at 6 m/s possess?',
      ans: 36, tol: 0.1, unitLabel: 'J',
      hints: ['KE = ½ · m · v².'],
      sol: 'KE = 0.5 × 2 × 6² = 36 J.'
    },
    {
      id: 'p-l3-1', track: 'phys', unit: 'Circuits & Electrostatics', lvl: 3, type: 'num',
      prompt: 'Two resistors of 6 Ω and 3 Ω are wired in parallel. What is their equivalent resistance (Ω)?',
      ans: 2, tol: 0.02, unitLabel: 'Ω',
      hints: ['1/Req = 1/R₁ + 1/R₂ = 1/6 + 1/3.'],
      sol: '1/Req = 1/6 + 2/6 = 3/6 = 1/2 → Req = 2.0 Ω.'
    },
    {
      id: 'p-l4-1', track: 'phys', unit: 'Waves, Sound & Optics', lvl: 4, type: 'mcq',
      intertwined: true,
      prompt: 'In Doppler ultrasound, the red blood cells move directly toward the probe at speed v. Compared to the emitted frequency f₀, the reflected echo frequency detected by the probe is:',
      options: ['Lower than f₀', 'Unchanged', 'Shifted higher by roughly 2f₀v/c', 'Shifted higher by f₀v/(2c)'], ans: 2,
      hints: ['The wave experiences a Doppler shift twice: once arriving at moving RBCs, once reflected back to the stationary probe.'],
      sol: 'Moving RBCs act first as moving receiver and then as moving source, doubling the shift to Δf ≈ 2f₀v/c (higher frequency).'
    },

    // ---------- MCAT ----------
    {
      id: 'mc-l1-1', track: 'mcat', unit: 'Bio/Biochem Systems', lvl: 1, type: 'mcq',
      prompt: 'Which amino acid is most likely to sit in the hydrophobic interior of a globular protein?',
      options: ['Aspartate (D)', 'Leucine (L)', 'Lysine (K)', 'Glutamine (Q)'], ans: 1,
      hints: ['Hydrophobic residues have nonpolar hydrocarbon side chains.'],
      sol: 'Leucine (L) is nonpolar and aliphatic, so it packs stably in the hydrophobic core away from water.'
    },
    {
      id: 'mc-l2-1', track: 'mcat', unit: 'Chem/Phys Foundations', lvl: 2, type: 'mcq',
      intertwined: true,
      passage: 'A patient presents with rapid, shallow respirations after an opioid dose. Arterial blood gas shows pH 7.26, PaCO₂ 62 mmHg (normal 35–45), and HCO₃⁻ 27 mEq/L (normal 22–26).',
      prompt: 'Which primary acid–base disorder matches this presentation?',
      options: ['Metabolic acidosis', 'Respiratory acidosis', 'Respiratory alkalosis', 'Metabolic alkalosis'], ans: 1,
      hints: ['pH < 7.35 indicates acidemia.', 'Check whether elevated CO₂ (respiratory) or decreased HCO₃⁻ (metabolic) explains the low pH.'],
      sol: 'Low pH (7.26) with markedly elevated PaCO₂ (62 mmHg) indicates acute respiratory acidosis from hypoventilation.'
    },
    {
      id: 'mc-l3-1', track: 'mcat', unit: 'Psych/Soc Foundations', lvl: 3, type: 'mcq',
      prompt: 'A clinician believes a patient forgot to take insulin due to carelessness, overlooking that the patient cannot afford copays. This error best illustrates:',
      options: ['Confirmation bias', 'Fundamental attribution error', 'Self-serving bias', 'Availability heuristic'], ans: 1,
      hints: ['Think about attributing someone else’s behavior to personality traits rather than external situations.'],
      sol: 'Fundamental attribution error overemphasizes dispositional/internal causes and underweights situational constraints like cost.'
    },
    {
      id: 'mc-l4-1', track: 'mcat', unit: 'CARS & Passage Analysis', lvl: 4, type: 'mcq',
      passage: 'While algorithmic triage tools reduce average wait times in crowded clinics, researchers caution that their training datasets often underrepresent rural and non-English-speaking patients. Deploying speed-optimized models without local calibration risks reallocating attention away from precisely those groups whose baseline access is already fragile.',
      prompt: 'Which assumption most directly underlies the author’s warning?',
      options: [
        'All clinical triage should be performed without software.',
        'Aggregate efficiency gains can mask uneven care errors across patient subgroups.',
        'Wait times have no relationship to patient outcomes.',
        'Rural clinics always have superior local datasets.'
      ], ans: 1,
      hints: ['Notice the contrast between "average wait times" and "underrepresent rural and non-English-speaking patients".'],
      sol: 'The argument assumes that improving average metrics does not guarantee equitable accuracy when training data lacks subgroup representation.'
    },

    // ---------- CODE (Runnable JS Challenges) ----------
    {
      id: 'cd-l1-1', track: 'code', unit: 'Clinical & Scientific Computing', lvl: 1, type: 'code',
      intertwined: true,
      prompt: 'Write `calcMAP(sbp, dbp)` to return Mean Arterial Pressure: `(sbp + 2 * dbp) / 3`, rounded to 1 decimal place.',
      fnName: 'calcMAP',
      starter: 'function calcMAP(sbp, dbp) {\n  // Return (sbp + 2 * dbp) / 3 rounded to 1 decimal\n  \n}',
      hints: ['Formula: (sbp + 2 * dbp) / 3.', 'Round to 1 decimal with Math.round(x * 10) / 10.'],
      sol: 'function calcMAP(sbp, dbp) {\n  return Math.round(((sbp + 2 * dbp) / 3) * 10) / 10;\n}',
      tests: [
        { name: 'Normal 120/80', args: [120, 80], expected: 93.3 },
        { name: 'Hypotension 84/52', args: [84, 52], expected: 62.7 },
        { name: 'Hypertension 160/100', args: [160, 100], expected: 120 }
      ]
    },
    {
      id: 'cd-l2-1', track: 'code', unit: 'Logic & Control Flow', lvl: 2, type: 'code',
      intertwined: true,
      prompt: 'Write `classifyABG(pH, paco2, hco3)` returning `"Normal"`, `"Respiratory Acidosis"`, `"Respiratory Alkalosis"`, `"Metabolic Acidosis"`, or `"Metabolic Alkalosis"` based on primary deviation (normal pH: 7.35–7.45, PaCO₂: 35–45, HCO₃⁻: 22–26).',
      fnName: 'classifyABG',
      starter: 'function classifyABG(pH, paco2, hco3) {\n  if (pH >= 7.35 && pH <= 7.45) return "Normal";\n  // Handle acidemia (pH < 7.35) and alkalemia (pH > 7.45)\n  \n}',
      hints: ['If pH < 7.35: paco2 > 45 → Respiratory Acidosis; hco3 < 22 → Metabolic Acidosis.', 'If pH > 7.45: paco2 < 35 → Respiratory Alkalosis; hco3 > 26 → Metabolic Alkalosis.'],
      sol: 'function classifyABG(pH, paco2, hco3) {\n  if (pH >= 7.35 && pH <= 7.45) return "Normal";\n  if (pH < 7.35) {\n    if (paco2 > 45) return "Respiratory Acidosis";\n    if (hco3 < 22) return "Metabolic Acidosis";\n  }\n  if (pH > 7.45) {\n    if (paco2 < 35) return "Respiratory Alkalosis";\n    if (hco3 > 26) return "Metabolic Alkalosis";\n  }\n  return "Normal";\n}',
      tests: [
        { name: 'Normal ABG', args: [7.4, 40, 24], expected: 'Normal' },
        { name: 'Opioid hypoventilation', args: [7.26, 62, 27], expected: 'Respiratory Acidosis' },
        { name: 'DKA metabolic acidemia', args: [7.2, 28, 12], expected: 'Metabolic Acidosis' },
        { name: 'Hyperventilation', args: [7.52, 26, 23], expected: 'Respiratory Alkalosis' }
      ]
    },
    {
      id: 'cd-l2-2', track: 'code', unit: 'Arrays, Strings & Maps', lvl: 2, type: 'code',
      prompt: 'Write `twoSumIndices(nums, target)` returning the 0-based index pair `[i, j]` (`i < j`) whose values sum to `target`, or `[]` if none exists.',
      fnName: 'twoSumIndices',
      starter: 'function twoSumIndices(nums, target) {\n  const seen = new Map();\n  // Loop through nums and look up (target - nums[i])\n  \n  return [];\n}',
      hints: ['Store each seen number’s index in a Map: `seen.set(nums[i], i)`.', 'Before storing, check `seen.has(target - nums[i])`.'],
      sol: 'function twoSumIndices(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}',
      tests: [
        { name: 'Basic pair', args: [[2, 7, 11, 15], 9], expected: [0, 1] },
        { name: 'Later pair', args: [[3, 2, 4], 6], expected: [1, 2] },
        { name: 'No match', args: [[1, 2, 3], 10], expected: [] }
      ]
    },
    {
      id: 'cd-l3-1', track: 'code', unit: 'Clinical & Scientific Computing', lvl: 3, type: 'code',
      intertwined: true,
      prompt: 'Write `halfLifeRemaining(initial, halfLife, elapsed)` to calculate remaining drug dose using exponential decay, rounded to 2 decimals.',
      fnName: 'halfLifeRemaining',
      starter: 'function halfLifeRemaining(initial, halfLife, elapsed) {\n  // remaining = initial * 0.5^(elapsed / halfLife)\n  \n}',
      hints: ['Use `Math.pow(0.5, elapsed / halfLife)`.', 'Round with `Math.round(val * 100) / 100`.'],
      sol: 'function halfLifeRemaining(initial, halfLife, elapsed) {\n  return Math.round(initial * Math.pow(0.5, elapsed / halfLife) * 100) / 100;\n}',
      tests: [
        { name: '1 half-life', args: [100, 4, 4], expected: 50 },
        { name: '3 half-lives', args: [200, 6, 18], expected: 25 },
        { name: 'Fractional half-life', args: [100, 5, 2.5], expected: 70.71 }
      ]
    },
    {
      id: 'cd-l3-2', track: 'code', unit: 'Algorithms & Complexity', lvl: 3, type: 'code',
      prompt: 'Write `movingAverage(values, windowSize)` returning an array of sliding window averages (each rounded to 2 decimals).',
      fnName: 'movingAverage',
      starter: 'function movingAverage(values, windowSize) {\n  if (!windowSize || windowSize > values.length) return [];\n  const out = [];\n  // Use a running sum for O(n) time\n  \n  return out;\n}',
      hints: ['Keep a running `sum`: add `values[i]`, subtract `values[i - windowSize]` once `i >= windowSize`.', 'Push `Math.round((sum / windowSize) * 100) / 100` whenever `i >= windowSize - 1`.'],
      sol: 'function movingAverage(values, windowSize) {\n  if (!windowSize || windowSize > values.length) return [];\n  const out = [];\n  let sum = 0;\n  for (let i = 0; i < values.length; i++) {\n    sum += values[i];\n    if (i >= windowSize) sum -= values[i - windowSize];\n    if (i >= windowSize - 1) out.push(Math.round((sum / windowSize) * 100) / 100);\n  }\n  return out;\n}',
      tests: [
        { name: 'Window of 3', args: [[10, 20, 30, 40], 3], expected: [20, 30] },
        { name: 'HR trend window 2', args: [[70, 75, 80, 76], 2], expected: [72.5, 77.5, 78] },
        { name: 'Window > length', args: [[10, 20], 4], expected: [] }
      ]
    },
    {
      id: 'cd-l4-1', track: 'code', unit: 'Clinical & Scientific Computing', lvl: 4, type: 'code',
      intertwined: true,
      prompt: 'Write `michaelisMenten(vMax, km, substrate)` returning enzyme reaction velocity `v = (vMax * s) / (km + s)`, rounded to 2 decimals (return 0 if `substrate <= 0`).',
      fnName: 'michaelisMenten',
      starter: 'function michaelisMenten(vMax, km, substrate) {\n  if (substrate <= 0) return 0;\n  \n}',
      hints: ['Compute `(vMax * substrate) / (km + substrate)`.', 'Round to 2 decimals with `Math.round(v * 100) / 100`.'],
      sol: 'function michaelisMenten(vMax, km, substrate) {\n  if (substrate <= 0) return 0;\n  return Math.round(((vMax * substrate) / (km + substrate)) * 100) / 100;\n}',
      tests: [
        { name: 'Zero substrate', args: [120, 4, 0], expected: 0 },
        { name: 'Half saturation [S] = Km', args: [120, 4, 4], expected: 60 },
        { name: 'High saturation', args: [100, 2, 18], expected: 90 }
      ]
    }
  ];

  // Runtime UI state
  let curProb = null;
  let selMcq = null;
  let numVal = '';
  let codeDraft = '';
  let hintsShown = 0;
  let graded = false;
  let solvedThisProb = false;
  let lastResult = null; // { ok, delta, oldLvl, newLvl, msg, testResults, logs }
  let showSol = false;
  let genBusy = false;

  function ensureState() {
    S.problems = Object.assign({
      activeTrack: 'math',
      activeUnit: 'all',
      intertwine: false,
      tracks: {},
      daily: {},
      customQueue: [],
      seenIds: [],
      hist: []
    }, S.problems || {});
    if (!KHAN_TRACKS[S.problems.activeTrack]) S.problems.activeTrack = 'math';
    TRACK_ORDER.forEach(tk => {
      const prev = S.problems.tracks[tk] || {};
      S.problems.tracks[tk] = Object.assign({ lvl: 1, rating: 1000, streak: 0, solved: 0, attempted: 0, weakUnits: [] }, prev);
      if (!Array.isArray(S.problems.tracks[tk].weakUnits)) S.problems.tracks[tk].weakUnits = [];
    });
    if (!S.problems.daily || typeof S.problems.daily !== 'object') S.problems.daily = {};
    if (!Array.isArray(S.problems.customQueue)) S.problems.customQueue = [];
    if (!Array.isArray(S.problems.seenIds)) S.problems.seenIds = [];
    if (!Array.isArray(S.problems.hist)) S.problems.hist = [];
    return S.problems;
  }

  function lvlFromRating(r) {
    if (r < 1080) return 1;
    if (r < 1240) return 2;
    if (r < 1420) return 3;
    return 4;
  }

  function dailyGoal() {
    return Math.max(1, Math.min(15, +(S.brain && S.brain.policy && S.brain.policy.dailyProblemGoal) || 3));
  }

  function todaySolved() {
    const P = ensureState();
    return +P.daily[today()] || 0;
  }

  function topTrack() {
    const P = ensureState();
    return TRACK_ORDER.slice().sort((a, b) => (P.tracks[b].rating || 1000) - (P.tracks[a].rating || 1000))[0] || 'math';
  }

  function resetProblemUi(prob) {
    curProb = prob || null;
    selMcq = null;
    numVal = '';
    codeDraft = prob && prob.type === 'code' ? (prob.starter || '') : '';
    hintsShown = 0;
    graded = false;
    solvedThisProb = false;
    lastResult = null;
    showSol = false;
  }

  function pickNextProblem(forceNew = false) {
    const P = ensureState();
    const tk = P.activeTrack;
    const trk = P.tracks[tk];
    const unit = P.activeUnit || 'all';
    const seen = new Set(P.seenIds.slice(-14));

    if (!forceNew && curProb && curProb.track === tk && (unit === 'all' || curProb.unit === unit)) {
      return curProb;
    }

    // 1. Prioritize custom AI/Brain-seeded queued problems for this track
    const qIdx = P.customQueue.findIndex(x => x && x.track === tk && (unit === 'all' || x.unit === unit));
    if (qIdx >= 0) {
      const next = P.customQueue.splice(qIdx, 1)[0];
      save();
      resetProblemUi(next);
      return next;
    }

    let pool = PROBLEM_BANK.filter(p => p.track === tk);
    if (unit !== 'all') pool = pool.filter(p => p.unit === unit);
    if (!pool.length) pool = PROBLEM_BANK.filter(p => p.track === tk);

    // 40% bias toward weak units when browsing All Units
    if (unit === 'all' && trk.weakUnits.length && Math.random() < 0.4) {
      const weakPool = pool.filter(p => trk.weakUnits.includes(p.unit));
      if (weakPool.length) pool = weakPool;
    }

    // Prefer intertwined problems when toggle is ON
    if (P.intertwine) {
      const iwPool = pool.filter(p => p.intertwined);
      if (iwPool.length) pool = iwPool;
    }

    // Target current level (fallback ±1, then any)
    let candidates = pool.filter(p => p.lvl === trk.lvl && !seen.has(p.id));
    if (!candidates.length) candidates = pool.filter(p => Math.abs(p.lvl - trk.lvl) <= 1 && !seen.has(p.id));
    if (!candidates.length) candidates = pool.filter(p => !seen.has(p.id));
    if (!candidates.length) candidates = pool.filter(p => !curProb || p.id !== curProb.id);
    if (!candidates.length) candidates = pool;

    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || PROBLEM_BANK[0];
    resetProblemUi(chosen);
    return chosen;
  }

  function recordAttempt(prob, ok, usedHints) {
    const P = ensureState();
    const trk = P.tracks[prob.track] || P.tracks[P.activeTrack];
    const oldLvl = trk.lvl;
    const delta = ok ? (usedHints === 0 ? 45 : usedHints === 1 ? 22 : 10) : -35;
    trk.rating = Math.max(850, Math.min(1800, (trk.rating || 1000) + delta));
    trk.lvl = lvlFromRating(trk.rating);
    trk.attempted = (trk.attempted || 0) + 1;

    if (ok) {
      trk.solved = (trk.solved || 0) + 1;
      trk.streak = (trk.streak || 0) + 1;
      const d = today();
      P.daily[d] = (P.daily[d] || 0) + 1;
      trk.weakUnits = trk.weakUnits.filter(u => u !== prob.unit);
    } else {
      trk.streak = 0;
      if (prob.unit && !trk.weakUnits.includes(prob.unit)) {
        trk.weakUnits.unshift(prob.unit);
        trk.weakUnits = trk.weakUnits.slice(0, 5);
      }
    }

    if (prob.id) {
      P.seenIds.push(prob.id);
      if (P.seenIds.length > 80) P.seenIds = P.seenIds.slice(-80);
    }
    P.hist.push({
      ts: Date.now(),
      d: today(),
      id: prob.id || rid(),
      track: prob.track,
      unit: prob.unit,
      lvl: prob.lvl,
      ok: !!ok,
      hints: usedHints,
      intertwined: !!prob.intertwined
    });
    save();
    if (window.SFBus) {
      SFBus.emit('problem:solved', {
        track: prob.track,
        unit: prob.unit,
        lvl: prob.lvl,
        newLvl: trk.lvl,
        ok: !!ok,
        intertwined: !!prob.intertwined
      });
    }
    return { delta, oldLvl, newLvl: trk.lvl };
  }

  function deepEqual(a, b) {
    if (typeof a === 'number' && typeof b === 'number') {
      return Number.isFinite(a) && Math.abs(a - b) <= 1e-3;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      return a.every((v, i) => deepEqual(v, b[i]));
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const ka = Object.keys(a), kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      return ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
    }
    return a === b;
  }

  function runCodeTests(prob, codeStr) {
    const logs = [];
    const mockConsole = {
      log: (...args) => { if (logs.length < 25) logs.push(args.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(' ')); },
      warn: (...args) => { if (logs.length < 25) logs.push(args.map(String).join(' ')); },
      error: (...args) => { if (logs.length < 25) logs.push('ERROR: ' + args.map(String).join(' ')); }
    };
    const tests = Array.isArray(prob.tests) ? prob.tests : [];
    const fnName = prob.fnName;
    if (!fnName || !tests.length) {
      return { ok: false, results: [{ name: 'Suite check', pass: false, detail: 'Missing function name or tests.' }], logs };
    }
    let fn = null;
    try {
      const factory = new Function('console', `${codeStr}\n;return (typeof ${fnName} === 'function') ? ${fnName} : null;`);
      fn = factory(mockConsole);
    } catch (e) {
      return { ok: false, results: [{ name: 'Syntax / Load Error', pass: false, detail: e.message || String(e) }], logs };
    }
    if (typeof fn !== 'function') {
      return { ok: false, results: [{ name: 'Function Missing', pass: false, detail: `Expected function \`${fnName}\` to be defined.` }], logs };
    }
    const results = tests.map((t, idx) => {
      try {
        const clonedArgs = JSON.parse(JSON.stringify(t.args || []));
        const actual = fn(...clonedArgs);
        const pass = deepEqual(actual, t.expected);
        return {
          name: t.name || `Test ${idx + 1}`,
          pass,
          actual: JSON.stringify(actual),
          expected: JSON.stringify(t.expected),
          detail: pass ? 'Passed' : `Expected ${JSON.stringify(t.expected)}, got ${JSON.stringify(actual)}`
        };
      } catch (e) {
        return { name: t.name || `Test ${idx + 1}`, pass: false, detail: e.message || String(e) };
      }
    });
    return { ok: results.every(r => r.pass), results, logs };
  }

  function submitCurrent() {
    if (!curProb) return;
    if (curProb.type === 'code') {
      const ed = $('probCodeEd');
      if (ed) codeDraft = ed.value;
      const run = runCodeTests(curProb, codeDraft);
      const trk = ensureState().tracks[curProb.track];
      let outcome = { delta: 0, oldLvl: trk.lvl, newLvl: trk.lvl };
      if (!graded) {
        outcome = recordAttempt(curProb, run.ok, hintsShown);
        if (run.ok) solvedThisProb = true;
      } else if (run.ok && !solvedThisProb) {
        // Award partial credit when learner debugs and passes on retry
        outcome = recordAttempt(curProb, true, Math.max(1, hintsShown));
        solvedThisProb = true;
      }
      graded = true;
      lastResult = {
        ok: run.ok,
        delta: outcome.delta,
        oldLvl: outcome.oldLvl,
        newLvl: outcome.newLvl,
        testResults: run.results,
        logs: run.logs,
        msg: run.ok ? `All ${run.results.length} tests passed!` : `${run.results.filter(r => r.pass).length}/${run.results.length} tests passed. Refine and re-run.`
      };
      render();
      return;
    }
    if (curProb.type === 'mcq') {
      if (selMcq === null) { toast('Pick an answer option first'); return; }
      const ok = selMcq === +curProb.ans;
      const outcome = recordAttempt(curProb, ok, hintsShown);
      graded = true;
      showSol = !ok;
      lastResult = {
        ok,
        delta: outcome.delta,
        oldLvl: outcome.oldLvl,
        newLvl: outcome.newLvl,
        msg: ok ? 'Correct!' : `Not quite — correct answer is ${curProb.options[+curProb.ans]}.`
      };
      render();
      return;
    }
    // Numeric
    const raw = ($('probNumIn') ? $('probNumIn').value : numVal).trim();
    if (!raw) { toast('Enter a numeric answer'); return; }
    numVal = raw;
    const parsed = parseFloat(raw.replace(/,/g, ''));
    if (!Number.isFinite(parsed)) { toast('Please enter a valid number'); return; }
    const tol = curProb.tol != null ? +curProb.tol : Math.max(0.05, Math.abs(+curProb.ans) * 0.02);
    const ok = Math.abs(parsed - +curProb.ans) <= tol;
    const outcome = recordAttempt(curProb, ok, hintsShown);
    graded = true;
    showSol = !ok;
    lastResult = {
      ok,
      delta: outcome.delta,
      oldLvl: outcome.oldLvl,
      newLvl: outcome.newLvl,
      msg: ok ? `Correct! (${curProb.ans}${curProb.unitLabel ? ' ' + curProb.unitLabel : ''})` : `Expected ≈ ${curProb.ans}${curProb.unitLabel ? ' ' + curProb.unitLabel : ''}.`
    };
    render();
  }

  async function generateAIProblem() {
    if (!hasAI()) { toast('Configure Gemini or Ollama in Settings → AI & Voice first'); return; }
    if (genBusy) return;
    const P = ensureState();
    const tk = P.activeTrack;
    const meta = KHAN_TRACKS[tk];
    const trk = P.tracks[tk];
    const targetUnit = P.activeUnit !== 'all' ? P.activeUnit : (trk.weakUnits[0] || meta.units[Math.floor(Math.random() * meta.units.length)]);
    const courses = (S.plan && S.plan.courses || []).map(c => c.name).filter(Boolean).slice(0, 4).join(', ');
    const bg = (S.me && S.me.bg || '').trim().slice(0, 220);
    const bestTrack = topTrack();
    const interPrompt = P.intertwine
      ? `Intertwine this ${meta.label} problem with clinical/learner context${bg ? ' (' + bg + ')' : ''}${courses ? ', courses [' + courses + ']' : ''}, and cross-domain reasoning from ${KHAN_TRACKS[bestTrack].label}. Set "intertwined": true.`
      : `Keep it pure, focused Khan Academy curriculum style.`;

    const schema = tk === 'code'
      ? `{"id":"ai-${rid()}","track":"code","unit":"${targetUnit}","lvl":${trk.lvl},"type":"code","intertwined":${!!P.intertwine},"prompt":"Clear function spec","fnName":"camelCaseFn","starter":"function camelCaseFn(...) {\\n  \\n}","hints":["hint 1","hint 2"],"sol":"clean reference JS function","tests":[{"name":"case 1","args":[...],"expected":...},{"name":"case 2","args":[...],"expected":...},{"name":"case 3","args":[...],"expected":...}]}`
      : `{"id":"ai-${rid()}","track":"${tk}","unit":"${targetUnit}","lvl":${trk.lvl},"type":"mcq|num","intertwined":${!!P.intertwine},"passage":"optional short passage or empty string","prompt":"...","options":["A","B","C","D"],"ans":0,"tol":0.05,"unitLabel":"","hints":["hint 1","hint 2"],"sol":"concise worked solution"}`;

    genBusy = true; render();
    try {
      const prompt = `Generate ONE original Khan Academy–aligned practice problem for track "${meta.label}", unit "${targetUnit}", difficulty L${trk.lvl}/4 (${LVL_NAMES[trk.lvl]}).
${interPrompt}
Make sure numbers, answers, and unit tests are 100% mathematically verified.
Return ONLY valid JSON matching:
${schema}`;
      const r = await askGemini(prompt, { json: true, search: !hasOllama(), maxOut: 950 });
      const d = r.data;
      if (!d || !d.prompt) throw new Error('Incomplete problem JSON');
      if (tk === 'code') {
        if (!d.fnName || !Array.isArray(d.tests) || d.tests.length < 2) {
          throw new Error('Generated code challenge lacked valid unit tests');
        }
        d.type = 'code';
        d.track = 'code';
      } else {
        d.track = tk;
        if (d.type === 'mcq' && (!Array.isArray(d.options) || d.options.length < 2)) throw new Error('Invalid MCQ options');
        if (d.type !== 'mcq' && d.type !== 'num') d.type = Array.isArray(d.options) && d.options.length >= 2 ? 'mcq' : 'num';
      }
      d.id = d.id || 'ai-' + rid();
      d.unit = d.unit || targetUnit;
      d.lvl = Math.max(1, Math.min(4, +d.lvl || trk.lvl));
      d.hints = Array.isArray(d.hints) ? d.hints.slice(0, 3) : [];
      resetProblemUi(d);
      toast(`Generated L${d.lvl} ${meta.label} problem`);
    } catch (e) {
      toast('Problem generation failed: ' + (e.message || e));
    }
    genBusy = false; render();
  }

  function saveToCards() {
    if (!curProb) return;
    const meta = KHAN_TRACKS[curProb.track] || { label: 'Problems' };
    const back = curProb.sol || (curProb.type === 'mcq' ? curProb.options[+curProb.ans] : String(curProb.ans));
    const dk = `Problems · ${meta.label}`;
    addCard(curProb.prompt, back, dk);
    const c = S.cards[S.cards.length - 1];
    c.program = 'STEM / Practice';
    c.course = meta.label;
    c.unit = curProb.unit || 'General';
    save();
    if (window.SFBus) SFBus.emit('cards:changed', { source: 'problems', count: 1 });
    toast(`Saved concept to Cards & Notes (${dk})`);
  }

  function selectTrack(trackId, unit = 'all') {
    const P = ensureState();
    if (KHAN_TRACKS[trackId]) P.activeTrack = trackId;
    P.activeUnit = unit || 'all';
    save();
    pickNextProblem(true);
  }

  function renderView(v) {
    if (!v) return;
    const P = ensureState();
    const tk = P.activeTrack;
    const meta = KHAN_TRACKS[tk];
    const trk = P.tracks[tk];
    const goal = dailyGoal();
    const done = todaySolved();
    const prob = pickNextProblem(false);

    const trackPills = TRACK_ORDER.map(id => {
      const m = KHAN_TRACKS[id], st = P.tracks[id];
      return `<button class="b sm${id === tk ? ' pri' : ''}" data-prob="track" data-v="${id}">${esc(m.label)} <span style="opacity:.75;font-size:11.5px">L${st.lvl}</span></button>`;
    }).join('');

    const unitOpts = [`<option value="all"${P.activeUnit === 'all' ? ' selected' : ''}>All Units</option>`]
      .concat(meta.units.map(u => `<option value="${esc(u)}"${P.activeUnit === u ? ' selected' : ''}>${esc(u)}${trk.weakUnits.includes(u) ? ' • Focus' : ''}</option>`))
      .join('');

    let answerHtml = '';
    if (prob.type === 'mcq') {
      answerHtml = `<div style="margin-top:12px">${(prob.options || []).map((opt, idx) => {
        let cls = 'b opt';
        if (graded) {
          if (idx === +prob.ans) cls += ' ok';
          else if (idx === selMcq) cls += ' no';
        } else if (idx === selMcq) cls += ' pri';
        return `<button class="${cls}" data-prob="mcq" data-i="${idx}"${graded ? ' disabled' : ''}>${String.fromCharCode(65 + idx)}. ${esc(opt)}</button>`;
      }).join('')}</div>`;
    } else if (prob.type === 'num') {
      answerHtml = `<div class="sf-inline-pair" style="margin-top:12px;max-width:340px">
        <input id="probNumIn" type="text" inputmode="decimal" placeholder="Enter value${prob.unitLabel ? ' (' + prob.unitLabel + ')' : ''}" value="${esc(numVal)}"${graded ? ' disabled' : ''} style="margin:0">
        ${prob.unitLabel ? `<span class="m" style="flex-shrink:0">${esc(prob.unitLabel)}</span>` : ''}
      </div>`;
    } else if (prob.type === 'code') {
      answerHtml = `<div style="margin-top:12px">
        <div class="pillbar" style="margin-bottom:4px">
          <span class="m"><b>JavaScript Editor</b> · <code>${esc(prob.fnName || 'solution')}()</code></span>
          <div class="sf-actions-tight">
            <button class="b sm" data-prob="resetcode">Reset Starter</button>
            <span class="m" style="font-size:12px">Tab indents · ⌘/Ctrl+Enter runs</span>
          </div>
        </div>
        <textarea id="probCodeEd" class="prob-code-ed" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">${esc(codeDraft)}</textarea>
      </div>`;
    }

    const hintItems = (prob.hints || []).slice(0, hintsShown);
    const hasMoreHints = (prob.hints || []).length > hintsShown;

    const resultHtml = lastResult ? `
      <div class="notice ${lastResult.ok ? 'ok' : 'warn'} sf-study-reveal" style="margin-top:12px">
        <div class="pillbar">
          <b>${esc(lastResult.msg)}</b>
          ${lastResult.delta !== 0 ? `<span class="badge ${lastResult.delta > 0 ? 'ok' : 'warn'}">${lastResult.delta > 0 ? '+' : ''}${lastResult.delta} rating</span>` : ''}
        </div>
        ${lastResult.newLvl > lastResult.oldLvl ? `<div style="margin-top:4px;font-weight:600">Level up! ${esc(meta.label)} advanced to L${lastResult.newLvl} (${esc(LVL_NAMES[lastResult.newLvl])}).</div>` : ''}
        ${lastResult.testResults ? `<div class="prob-tests">${lastResult.testResults.map(r => `<div class="prob-test-row ${r.pass ? 'pass' : 'fail'}"><span>${r.pass ? '✓' : '✕'} <b>${esc(r.name)}</b></span><span class="m">${esc(r.detail)}</span></div>`).join('')}</div>` : ''}
        ${lastResult.logs && lastResult.logs.length ? `<pre class="evo-code" style="margin-top:8px">Console:\n${esc(lastResult.logs.join('\n'))}</pre>` : ''}
      </div>` : '';

    v.innerHTML = `<div class="sf-wide-panel" style="max-width:860px;margin:0 auto">
      <div class="prob-track-bar">${trackPills}</div>

      <div class="sf-toolbar">
        <div class="sf-actions-tight" style="flex:1;min-width:220px">
          <select id="probUnitSel" aria-label="Unit filter" style="margin:0;width:auto;min-width:190px">${unitOpts}</select>
          <button class="b sm${P.intertwine ? ' pri' : ''}" data-prob="intertwine" title="Blend cross-domain STEM & clinical context into problems">Intertwine ${P.intertwine ? 'On' : 'Off'}</button>
        </div>
        <button class="b sm" data-prob="gen"${!hasAI() || genBusy ? ' disabled' : ''} title="${hasAI() ? 'Generate a new Khan-aligned problem at your level' : 'Add Gemini key or Ollama in Settings → AI & Voice'}">${genBusy ? 'Generating…' : 'Generate Khan Problem'}</button>
      </div>

      <div class="prob-meta-bar">
        <span><b>${esc(meta.label)}</b> · Level ${trk.lvl} (${esc(LVL_NAMES[trk.lvl])})</span>
        <span>Rating <b>${trk.rating}</b></span>
        <span>Streak <b>${trk.streak}</b></span>
        <span>Today <b>${done}/${goal}</b></span>
      </div>

      <div class="c sf-study-card">
        <div class="pillbar" style="margin-bottom:8px">
          <div class="sf-actions-tight">
            <span class="badge info">${esc(prob.unit)}</span>
            <span class="badge">L${prob.lvl}</span>
            ${prob.intertwined ? '<span class="badge ok">Intertwined</span>' : ''}
          </div>
          <button class="b sm" style="margin:0" data-prob="next">Next Problem →</button>
        </div>

        ${prob.passage ? `<div class="prob-passage">${esc(prob.passage)}</div>` : ''}
        <div class="q" style="font-size:18px;line-height:1.5">${esc(prob.prompt)}</div>

        ${answerHtml}

        ${hintItems.map((h, i) => `<div class="prob-hint"><b>Hint ${i + 1}:</b> ${esc(h)}</div>`).join('')}

        <div class="pillbar" style="margin-top:14px">
          <div class="sf-actions-tight">
            ${prob.type === 'code'
              ? `<button class="b pri" data-prob="submit">Run &amp; Grade</button>`
              : (!graded ? `<button class="b pri" data-prob="submit">Check Answer</button>` : `<button class="b pri" data-prob="next">Next Problem →</button>`)}
            ${hasMoreHints ? `<button class="b sm" data-prob="hint">Hint (${hintsShown}/${prob.hints.length})</button>` : ''}
            ${prob.sol ? `<button class="b sm" data-prob="sol">${showSol ? 'Hide Solution' : 'Worked Solution'}</button>` : ''}
          </div>
          <button class="b sm" style="margin:0" data-prob="savecard">+ Save Concept to Cards</button>
        </div>

        ${resultHtml}
        ${showSol && prob.sol ? `<div class="notice info sf-study-reveal" style="margin-top:10px"><b>Worked Solution:</b><div class="sf-pre" style="margin-top:4px;font-weight:400">${esc(prob.sol)}</div></div>` : ''}
      </div>

      <div class="m" style="text-align:center;margin-top:8px;font-size:12.5px">${esc(meta.khanRef)} · ${trk.solved} solved / ${trk.attempted} attempts</div>
    </div>`;
  }

  function getSummary() {
    const P = ensureState();
    const goal = dailyGoal();
    const done = todaySolved();
    const weak = [];
    TRACK_ORDER.forEach(tk => {
      const trk = P.tracks[tk];
      if (trk.weakUnits && trk.weakUnits.length) {
        weak.push({ track: tk, label: KHAN_TRACKS[tk].label, unit: trk.weakUnits[0], lvl: trk.lvl });
      }
    });
    return {
      today: done,
      goal,
      remaining: Math.max(0, goal - done),
      activeTrack: P.activeTrack,
      weak,
      levels: TRACK_ORDER.reduce((o, tk) => { o[tk] = P.tracks[tk].lvl; return o; }, {}),
      ratings: TRACK_ORDER.reduce((o, tk) => { o[tk] = P.tracks[tk].rating; return o; }, {}),
      summary: `${done}/${goal} solved today${weak.length ? ` · Focus: ${weak[0].label} (${weak[0].unit})` : ''}`
    };
  }

  function queueCustomProblem(item) {
    if (!item || !item.prompt || !KHAN_TRACKS[item.track]) return false;
    const P = ensureState();
    const clean = Object.assign({}, item, { id: item.id || 'bm-' + rid() });
    if (clean.type === 'code' && (!clean.fnName || !Array.isArray(clean.tests) || clean.tests.length < 2)) return false;
    if (clean.type === 'mcq' && (!Array.isArray(clean.options) || clean.options.length < 2)) return false;
    if (!P.customQueue.some(x => x.prompt === clean.prompt)) {
      P.customQueue.push(clean);
      if (P.customQueue.length > 15) P.customQueue = P.customQueue.slice(-15);
      save();
      return true;
    }
    return false;
  }

  // Event delegation for Problems UI
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-prob]');
    if (!btn || btn.disabled) return;
    const act = btn.dataset.prob;
    const P = ensureState();
    if (act === 'track') {
      P.activeTrack = btn.dataset.v;
      P.activeUnit = 'all';
      save();
      pickNextProblem(true);
      render();
    } else if (act === 'intertwine') {
      P.intertwine = !P.intertwine;
      save();
      pickNextProblem(true);
      render();
    } else if (act === 'next') {
      pickNextProblem(true);
      render();
    } else if (act === 'mcq') {
      selMcq = +btn.dataset.i;
      render();
    } else if (act === 'hint') {
      hintsShown++;
      render();
    } else if (act === 'sol') {
      showSol = !showSol;
      render();
    } else if (act === 'resetcode') {
      if (curProb && curProb.type === 'code') {
        codeDraft = curProb.starter || '';
        lastResult = null;
        graded = false;
        solvedThisProb = false;
        render();
      }
    } else if (act === 'submit') {
      submitCurrent();
    } else if (act === 'gen') {
      generateAIProblem();
    } else if (act === 'savecard') {
      saveToCards();
    }
  });

  document.addEventListener('change', e => {
    if (e.target.id === 'probUnitSel') {
      const P = ensureState();
      P.activeUnit = e.target.value;
      save();
      pickNextProblem(true);
      render();
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'probNumIn') numVal = e.target.value;
    else if (e.target.id === 'probCodeEd') codeDraft = e.target.value;
  });

  document.addEventListener('keydown', e => {
    if (sec !== 'study' || sub !== 'problems') return;
    if (e.target.id === 'probCodeEd') {
      if (e.key === 'Tab') {
        e.preventDefault();
        const el = e.target;
        const s = el.selectionStart, end = el.selectionEnd;
        el.value = el.value.slice(0, s) + '  ' + el.value.slice(end);
        el.selectionStart = el.selectionEnd = s + 2;
        codeDraft = el.value;
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        submitCurrent();
      }
    } else if (e.target.id === 'probNumIn' && e.key === 'Enter' && !graded) {
      e.preventDefault();
      submitCurrent();
    }
  });

  return {
    KHAN_TRACKS,
    TRACK_ORDER,
    render: renderView,
    selectTrack,
    getSummary,
    queueCustomProblem,
    pickNextProblem
  };
})();
