// ==================== UNTOUCHED IMMUTABLE CURRICULUM CATALOG & PARAMETRIC GENERATORS ====================
// Decision Matrix queries this frozen catalog via lightweight pointers rather than copying problems into state.
window.SFProblemsCatalog = (() => {
  const RESOURCE_PROVIDERS = Object.freeze([
    { id: 'mit', name: 'MIT OpenCourseWare', domains: ['math', 'phys', 'eng', 'code'] },
    { id: 'pauls', name: "Paul's Online Math Notes", domains: ['math'] },
    { id: 'libretexts', name: 'LibreTexts STEM', domains: ['chem', 'phys', 'math', 'mcat'] },
    { id: 'openstax', name: 'OpenStax University', domains: ['math', 'chem', 'phys', 'mcat'] },
    { id: 'khan', name: 'Khan Academy', domains: ['math', 'chem', 'phys', 'mcat', 'code'] },
    { id: 'nasa', name: 'NASA Glenn & Propulsion', domains: ['eng', 'phys'] },
    { id: 'statpearls', name: 'NIH / PubMed / StatPearls', domains: ['mcat', 'chem'] },
    { id: 'clrs', name: 'CLRS / Numerical Recipes / MDN', domains: ['code', 'math'] },
    { id: 'roadmap', name: 'roadmap.sh Developer Roadmaps', domains: ['code'], url: 'https://roadmap.sh/' }
  ]);

  const ROADMAP_PATHS = Object.freeze({
    'Clinical & Scientific Computing': {
      title: 'JavaScript & Scientific Computing',
      url: 'https://roadmap.sh/javascript',
      checkpoints: ['Pure numeric functions & rounding', 'Floating-point edge handling', 'Unit test verification']
    },
    'Logic, Recursion & Control Flow': {
      title: 'Computer Science Foundations',
      url: 'https://roadmap.sh/computer-science',
      checkpoints: ['Branch ordering & guards', 'Base cases & recursion depth', 'Boundary condition tables']
    },
    'Arrays, Hash Maps & Two-Pointers': {
      title: 'Data Structures & Algorithms',
      url: 'https://roadmap.sh/computer-science',
      checkpoints: ['O(1) hash lookups with Map/Set', 'Two-pointer index invariants', 'Time/space complexity tradeoffs']
    },
    'Trees, Graphs & Dynamic Programming': {
      title: 'Algorithms & Dynamic Programming',
      url: 'https://roadmap.sh/computer-science',
      checkpoints: ['State transition recurrence', 'Memoization vs bottom-up DP', 'BFS/DFS traversal patterns']
    },
    'Numerical Methods & Optimization': {
      title: 'Numerical Computing & Algorithms',
      url: 'https://roadmap.sh/computer-science',
      checkpoints: ['Step-size stability & convergence', 'Quadrature error bounds', 'Vectorized iteration']
    },
    'Frontend, DOM & State Architecture (roadmap.sh)': {
      title: 'Frontend Developer Roadmap',
      url: 'https://roadmap.sh/frontend',
      checkpoints: ['State immutability & pure reducers', 'Event delegation & XSS-safe rendering', 'Web Storage & IndexedDB quotas']
    },
    'Backend, REST APIs & Rate Limiting (roadmap.sh)': {
      title: 'Backend Developer Roadmap',
      url: 'https://roadmap.sh/backend',
      checkpoints: ['Token-bucket & sliding-window rate limiting', 'Idempotency keys & retry safety', 'HTTP status semantics & auth middleware']
    },
    'SQL, Indexing & Data Modeling (roadmap.sh)': {
      title: 'PostgreSQL / SQL DBA Roadmap',
      url: 'https://roadmap.sh/postgresql-dba',
      checkpoints: ['B-Tree composite index selectivity', 'ACID transactions & ledger double-entry', 'Query aggregation & window filtering']
    },
    'DevOps, Resilience & Circuit Breakers (roadmap.sh)': {
      title: 'DevOps & SRE Roadmap',
      url: 'https://roadmap.sh/devops',
      checkpoints: ['Closed/Open/Half-Open circuit breakers', 'Exponential backoff with jitter', 'Health probes & graceful degradation']
    },
    'Cybersecurity, Auth & Cryptography (roadmap.sh)': {
      title: 'Cyber Security Roadmap',
      url: 'https://roadmap.sh/cyber-security',
      checkpoints: ['Constant-time HMAC digest comparison', 'PBKDF2/Argon2 key stretching & salts', 'Input sanitization & origin allowlists']
    }
  });

  const TRACK_ORDER = Object.freeze(['math', 'chem', 'phys', 'eng', 'mcat', 'code']);

  const KHAN_TRACKS = Object.freeze({
    math: {
      id: 'math',
      label: 'Mathematics',
      units: [
        'Advanced Functions & Modeling',
        'Trigonometry & Analytic Geometry',
        'Differential Calculus',
        'Integral Calculus & Infinite Series',
        'Multivariable & Vector Calculus',
        'Linear Algebra & Eigen-Systems',
        'Differential Equations (ODE & PDE)',
        'Real & Complex Analysis',
        'Probability & Stochastic Processes',
        'Thesis Math: Topology & Functional Analysis'
      ]
    },
    chem: {
      id: 'chem',
      label: 'Chemistry',
      units: [
        'Stoichiometry & Solution equilibria',
        'Chemical Kinetics & Reaction Order',
        'Acids, Bases & Physiological Buffers',
        'Thermodynamics & Electrochemistry',
        'Organic Synthesis & Stereochemistry',
        'Quantum Chemistry & Spectroscopy',
        'Biochemistry & Pharmacological Kinetics'
      ]
    },
    phys: {
      id: 'phys',
      label: 'Physics',
      units: [
        'Kinematics & Newtonian Dynamics',
        'Analytical Mechanics (Lagrange & Hamilton)',
        'Electricity, Magnetism & Maxwell',
        'Circuits & Signal Networks',
        'Fluids & Clinical Hemodynamics',
        'Waves, Interference & Optics',
        'Thermodynamics, Statistical & Quantum'
      ]
    },
    eng: {
      id: 'eng',
      label: 'Engineering',
      units: [
        'Orbital Mechanics & Rocket Propulsion',
        'Aerodynamics & Thrust Cycles',
        'Structural Trusses & Stress Analysis',
        'Automotive Drivetrain & Vehicle Dynamics',
        'Feedback Control & System Stability',
        'Heat Transfer & Thermal Cycles'
      ]
    },
    mcat: {
      id: 'mcat',
      label: 'Medicine & Nursing',
      units: [
        'Cardiopulmonary Pathophysiology',
        'Renal, Electrolytes & ABG Balance',
        'Pharmacokinetics & Clinical Dosing',
        'Neurobiology & Endocrine Control',
        'Biostatistics & Trial Reasoning'
      ]
    },
    code: {
      id: 'code',
      label: 'Code Sandbox',
      units: [
        'Clinical & Scientific Computing',
        'Logic, Recursion & Control Flow',
        'Arrays, Hash Maps & Two-Pointers',
        'Trees, Graphs & Dynamic Programming',
        'Numerical Methods & Optimization',
        'Frontend, DOM & State Architecture (roadmap.sh)',
        'Backend, REST APIs & Rate Limiting (roadmap.sh)',
        'SQL, Indexing & Data Modeling (roadmap.sh)',
        'DevOps, Resilience & Circuit Breakers (roadmap.sh)',
        'Cybersecurity, Auth & Cryptography (roadmap.sh)'
      ]
    }
  });

  const rndInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const roundTo = (v, d = 2) => {
    const f = Math.pow(10, d);
    return Math.round(v * f) / f;
  };

  // Verified parametric + multi-resource generators per track & topic
  const GENERATORS = [
    // ---- MATH ----
    {
      track: 'math', unit: 'Advanced Functions & Modeling', lvl: 1, intertwined: true, source: 'OpenStax / Pauls Notes',
      build() {
        const a = rndInt(2, 6), b = rndInt(2, 9), c = rndInt(1, 5), target = a * b + c;
        const xVal = rndInt(2, 6), base = rndInt(120, 400);
        if (Math.random() < 0.5) {
          return {
            type: 'num',
            prompt: `Given the linear inverse transform f(x) = ${a}x + ${c}, find the value of f⁻¹(${target}).`,
            ans: b, tol: 0.02, unitLabel: 'x =',
            hints: [`Solve ${a}x + ${c} = ${target} for x.`],
            sol: `Subtract ${c}: ${a}x = ${target - c} → x = ${b}.`
          };
        }
        const y = base * Math.pow(2, xVal);
        return {
          type: 'num',
          prompt: `A cell culture grows by N(t) = ${base} · 2^(t / 3) per hour. After ${xVal * 3} hours, how many cells are present?`,
          ans: y, tol: 1, unitLabel: 'cells',
          hints: [`Number of doublings = ${xVal * 3} / 3 = ${xVal}.`, `Compute ${base} × 2^${xVal}.`],
          sol: `N(${xVal * 3}) = ${base} × ${Math.pow(2, xVal)} = ${y} cells.`
        };
      }
    },
    {
      track: 'math', unit: 'Trigonometry & Analytic Geometry', lvl: 2, intertwined: false, source: 'Khan / MIT OCW',
      build() {
        const cases = [
          { deg: 30, amp: rndInt(4, 12), fn: 'sin', mul: 0.5 },
          { deg: 60, amp: rndInt(4, 12), fn: 'cos', mul: 0.5 },
          { deg: 45, amp: rndInt(3, 10), fn: 'tan', mul: 1 }
        ];
        const c = pick(cases);
        if (Math.random() < 0.55) {
          const ans = roundTo(c.amp * c.mul, 2);
          return {
            type: 'num',
            prompt: `Evaluate ${c.amp} · ${c.fn}(${c.deg}°).`,
            ans, tol: 0.05, unitLabel: '',
            hints: [`Use the exact unit-circle value for ${c.fn}(${c.deg}°).`],
            sol: `${c.fn}(${c.deg}°) = ${c.mul}, so ${c.amp} × ${c.mul} = ${ans}.`
          };
        }
        const h = rndInt(5, 14), k = c.deg;
        const fx = roundTo(h * Math.cos((k * Math.PI) / 180), 2);
        return {
          type: 'num',
          prompt: `A force vector of magnitude ${h} N is inclined at θ = ${k}° above the horizontal. Compute the horizontal component Fₓ (to 2 decimals).`,
          ans: fx, tol: 0.08, unitLabel: 'N',
          hints: ['Fₓ = |F| · cos(θ).'],
          sol: `Fₓ = ${h} · cos(${k}°) = ${fx} N.`
        };
      }
    },
    {
      track: 'math', unit: 'Differential Calculus', lvl: 2, intertwined: true, source: 'MIT OCW / Pauls Notes',
      build() {
        const a = rndInt(2, 6), n = rndInt(2, 4), b = rndInt(2, 9), x0 = rndInt(1, 3);
        if (Math.random() < 0.6) {
          const deriv = a * n * Math.pow(x0, n - 1) - b;
          return {
            type: 'num',
            prompt: `Let f(x) = ${a}x^${n} − ${b}x + 9. Compute the instantaneous rate of change f'(${x0}).`,
            ans: deriv, tol: 0.05, unitLabel: '',
            hints: [`Power rule: f'(x) = ${a * n}x^${n - 1} − ${b}.`, `Plug in x = ${x0}.`],
            sol: `f'(x) = ${a * n}x^${n - 1} − ${b}. At x = ${x0}: ${a * n}(${Math.pow(x0, n - 1)}) − ${b} = ${deriv}.`
          };
        }
        const k = pick([0.25, 0.5, 1.0, 2.0]);
        const tmax = roundTo(1 / k, 2);
        return {
          type: 'num',
          prompt: `Plasma concentration follows C(t) = 24 · t · e^(−${k}t). At what time t > 0 does peak concentration Cmax occur?`,
          ans: tmax, tol: 0.05, unitLabel: 'hr',
          hints: [`Differentiate using product rule and set C'(t) = 0: 1 − ${k}t = 0.`],
          sol: `C'(t) = 24e^(−${k}t)(1 − ${k}t) = 0 → t = 1 / ${k} = ${tmax} hr.`
        };
      }
    },
    {
      track: 'math', unit: 'Integral Calculus & Infinite Series', lvl: 3, intertwined: true, source: 'Paul’s Notes / MIT OCW',
      build() {
        const a = pick([2, 4, 6]), b = rndInt(1, 6), t1 = rndInt(2, 4);
        const area = (a / 2) * t1 * t1 + b * t1;
        return {
          type: 'num',
          prompt: `Infusion flow follows r(t) = ${a}t + ${b} mg/hr from t = 0 to t = ${t1} h. Compute the definite integral ∫₀^${t1} (${a}t + ${b}) dt.`,
          ans: area, tol: 0.1, unitLabel: 'mg',
          hints: [`Antiderivative is ${a / 2}t² + ${b}t.`, `Evaluate from 0 to ${t1}.`],
          sol: `[${a / 2}t² + ${b}t]₀^${t1} = ${a / 2}(${t1 * t1}) + ${b}(${t1}) = ${area} mg.`
        };
      }
    },
    {
      track: 'math', unit: 'Multivariable & Vector Calculus', lvl: 3, intertwined: false, source: 'MIT 18.02 OCW',
      build() {
        const a = rndInt(2, 5), b = rndInt(1, 4), x = rndInt(1, 3), y = rndInt(1, 3);
        const gx = 2 * a * x + b * y;
        const gy = b * x + 2 * y;
        const dirVal = gx + 2 * gy;
        return {
          type: 'num',
          prompt: `For scalar field φ(x,y) = ${a}x² + ${b}xy + y², find the unnormalized directional inner product ∇φ(${x},${y}) · ⟨1, 2⟩.`,
          ans: dirVal, tol: 0.05, unitLabel: '',
          hints: [`∂φ/∂x = ${2 * a}x + ${b}y, ∂φ/∂y = ${b}x + 2y.`, `Compute ∂φ/∂x·(1) + ∂φ/∂y·(2) at (${x},${y}).`],
          sol: `∇φ(${x},${y}) = ⟨${gx}, ${gy}⟩. Dot ⟨1, 2⟩ = ${gx} + 2(${gy}) = ${dirVal}.`
        };
      }
    },
    {
      track: 'math', unit: 'Linear Algebra & Eigen-Systems', lvl: 3, intertwined: false, source: 'MIT 18.06 / 3B1B',
      build() {
        const l1 = rndInt(2, 7), l2 = rndInt(1, 5);
        const b = rndInt(1, 6);
        // Upper triangular matrix [[l1, b], [0, l2]] always has exact eigenvalues l1, l2 and det l1*l2
        const det = l1 * l2, tr = l1 + l2;
        if (Math.random() < 0.5) {
          return {
            type: 'num',
            prompt: `Find the determinant of the linear operator A = [[${l1}, ${b}], [0, ${l2}]] after scaling the second row by 2.`,
            ans: det * 2, tol: 0.01, unitLabel: '',
            hints: ['Determinant of upper-triangular matrix is diagonal product; scaling a row multiplies det by 2.'],
            sol: `Original det(A) = ${l1}×${l2} = ${det}; scaling one row by 2 gives 2×${det} = ${det * 2}.`
          };
        }
        return {
          type: 'mcq',
          prompt: `A 2×2 matrix M has trace tr(M) = ${tr} and determinant det(M) = ${det}. What are its eigenvalues?`,
          options: [
            `λ₁ = ${l1}, λ₂ = ${l2}`,
            `λ₁ = ${l1 + 1}, λ₂ = ${l2}`,
            `λ₁ = ${det}, λ₂ = ${tr}`,
            `λ₁ = −${l1}, λ₂ = ${l2}`
          ],
          ans: 0,
          hints: ['Trace equals λ₁ + λ₂ and determinant equals λ₁ · λ₂.'],
          sol: `λ² − ${tr}λ + ${det} = (λ − ${l1})(λ − ${l2}) = 0 → eigenvalues ${l1} and ${l2}.`
        };
      }
    },
    {
      track: 'math', unit: 'Differential Equations (ODE & PDE)', lvl: 4, intertwined: true, source: 'MIT 18.03 / Pauls Notes',
      build() {
        const k = pick([0.5, 2, 3, 4]), y0 = rndInt(10, 60);
        if (Math.random() < 0.5) {
          return {
            type: 'mcq',
            prompt: `Solve the linear IVP: dy/dt + ${k}y = 0 with y(0) = ${y0}.`,
            options: [
              `y(t) = ${y0}·e^(−${k}t)`,
              `y(t) = ${y0}·e^(${k}t)`,
              `y(t) = ${y0} − ${k}t`,
              `y(t) = ${y0}/(1 + ${k}t)`
            ],
            ans: 0,
            hints: ['Separate variables: dy/y = −k dt and integrate.'],
            sol: `Characteristic root r = −${k}, so y(t) = ${y0}·e^(−${k}t).`
          };
        }
        const b = rndInt(3, 6), c = rndInt(1, 2);
        return {
          type: 'mcq',
          prompt: `Consider the second-order ODE y'' + ${2 * b}y' + ${b * b}y = 0. What is the nature of its complementary solution?`,
          options: [
            `Critically damped: (C₁ + C₂t)e^(−${b}t)`,
            `Underdamped sinusoid: e^(−${b}t)cos(${c}t)`,
            `Unbounded exponential growth`,
            `Pure undamped oscillation`
          ],
          ans: 0,
          hints: [`Check discriminant Δ = (${2 * b})² − 4(1)(${b * b}).`],
          sol: `r² + ${2 * b}r + ${b * b} = (r + ${b})² = 0 gives a repeated root r = −${b} → (C₁ + C₂t)e^(−${b}t).`
        };
      }
    },
    {
      track: 'math', unit: 'Real & Complex Analysis', lvl: 4, intertwined: false, source: 'MIT 18.100 / Rudin',
      build() {
        const a = rndInt(2, 5), b = rndInt(2, 5);
        if (Math.random() < 0.5) {
          return {
            type: 'num',
            prompt: `In Complex Analysis, evaluate the modulus |z|² = z·z̄ for z = ${a} + ${b}i.`,
            ans: a * a + b * b, tol: 0.01, unitLabel: '',
            hints: ['For z = a + bi, |z|² = a² + b².'],
            sol: `|${a} + ${b}i|² = ${a}² + ${b}² = ${a * a + b * b}.`
          };
        }
        return {
          type: 'mcq',
          prompt: 'Which condition guarantees that a sequence of continuous functions fₙ: [a, b] → ℝ converges to a continuous limit f?',
          options: [
            'Uniform convergence on [a, b]',
            'Pointwise convergence almost everywhere',
            'Boundedness at the endpoints only',
            'Monotonicity of fₙ at rational points'
          ],
          ans: 0,
          hints: ['Think of the Uniform Limit Theorem in Real Analysis.'],
          sol: 'By the Uniform Limit Theorem, the uniform limit of continuous functions is always continuous.'
        };
      }
    },
    {
      track: 'math', unit: 'Probability & Stochastic Processes', lvl: 3, intertwined: true, source: 'MIT RES.6-012 / StatPearls',
      build() {
        const sens = pick([0.8, 0.85, 0.9]), spec = pick([0.85, 0.9, 0.95]), prev = pick([0.1, 0.2]);
        const tp = 1000 * prev * sens;
        const fp = 1000 * (1 - prev) * (1 - spec);
        const ppv = roundTo((tp / (tp + fp)) * 100, 1);
        return {
          type: 'num',
          prompt: `Diagnostic test sensitivity is ${Math.round(sens * 100)}%, specificity ${Math.round(spec * 100)}%, and prevalence ${Math.round(prev * 100)}%. Find Positive Predictive Value (PPV %) to 1 decimal.`,
          ans: ppv, tol: 0.4, unitLabel: '%',
          hints: [`In 1,000 patients: TP = ${tp}, FP = ${roundTo(fp, 1)}.`, 'PPV = TP / (TP + FP) × 100.'],
          sol: `TP = ${tp}, FP = ${roundTo(fp, 1)} → PPV = ${tp} / (${tp} + ${roundTo(fp, 1)}) = ${ppv}%.`
        };
      }
    },
    {
      track: 'math', unit: 'Thesis Math: Topology & Functional Analysis', lvl: 4, intertwined: false, source: 'Munkres / Brezis / MIT',
      build() {
        const prompts = [
          {
            prompt: 'In a Hilbert space H, the Riesz Representation Theorem establishes a canonical isometric anti-isomorphism between:',
            options: ['H and its continuous dual H*', 'Every compact operator and finite-rank projections', 'Weak topology and norm topology in infinite dim', 'Open balls and closed balls in ℝⁿ'],
            ans: 0,
            hints: ['Every continuous linear functional f(x) = ⟨x, y⟩ uniquely for some y ∈ H.'],
            sol: 'Every bounded linear functional on a Hilbert space H is uniquely represented as an inner product with a vector in H (H ≅ H*).'
          },
          {
            prompt: 'By the Heine–Borel theorem, a subset K ⊂ ℝⁿ (with standard Euclidean topology) is compact if and only if K is:',
            options: ['Closed and bounded', 'Connected and open', 'Simply connected with zero Euler characteristic', 'Complete and separable'],
            ans: 0,
            hints: ['Recall what characterizes compactness in finite-dimensional Euclidean spaces.'],
            sol: 'In ℝⁿ, compactness is equivalent to being closed and bounded (fails in infinite-dimensional Banach spaces).'
          },
          {
            prompt: 'Which spectral property holds for every bounded self-adjoint (Hermitian) operator T on a complex Hilbert space?',
            options: ['Its spectrum σ(T) is entirely real (σ(T) ⊂ ℝ)', 'Its eigenvalues are always strictly positive', 'Its kernel is always trivial', 'It must be trace-class'],
            ans: 0,
            hints: ['⟨Tx, x⟩ = ⟨x, Tx⟩ implies real expectation values.'],
            sol: 'Self-adjoint operators always have purely real spectrum σ(T) ⊂ ℝ and orthogonal eigenspaces for distinct eigenvalues.'
          }
        ];
        return Object.assign({ type: 'mcq' }, pick(prompts));
      }
    },

    // ---- CHEMISTRY ----
    {
      track: 'chem', unit: 'Stoichiometry & Solution equilibria', lvl: 1, intertwined: false, source: 'LibreTexts / OpenStax',
      build() {
        const moles = pick([0.5, 1.5, 2, 2.5, 3]);
        const grams = roundTo(moles * 58.44, 2);
        return {
          type: 'num',
          prompt: `How many moles of NaCl (58.44 g/mol) are contained in ${grams} g of pure salt?`,
          ans: moles, tol: 0.03, unitLabel: 'mol',
          hints: ['n = mass / molar mass.'],
          sol: `n = ${grams} / 58.44 = ${moles} mol.`
        };
      }
    },
    {
      track: 'chem', unit: 'Chemical Kinetics & Reaction Order', lvl: 2, intertwined: true, source: 'LibreTexts Chem',
      build() {
        const factor = pick([2, 3]);
        const rateMul = factor * factor;
        return {
          type: 'num',
          prompt: `For rate = k[A]²[B]⁰, if concentration [A] is multiplied by ${factor} at constant temperature, by what factor does initial rate increase?`,
          ans: rateMul, tol: 0.01, unitLabel: '×',
          hints: ['Rate depends on [A]² (second order in A, zero order in B).'],
          sol: `Rate ratio = (${factor})² × 1 = ${rateMul}×.`
        };
      }
    },
    {
      track: 'chem', unit: 'Acids, Bases & Physiological Buffers', lvl: 2, intertwined: true, source: 'LibreTexts / StatPearls',
      build() {
        const pco2Ratio = pick([10, 16, 20, 25]);
        const bicarb = roundTo(pco2Ratio * 1.2, 1);
        const pH = roundTo(6.1 + Math.log10(pco2Ratio), 2);
        return {
          type: 'num',
          prompt: `Using Henderson–Hasselbalch (pKa = 6.1), calculate blood pH when [HCO₃⁻] = ${bicarb} mEq/L and dissolved [CO₂] = 1.2 mEq/L.`,
          ans: pH, tol: 0.06, unitLabel: 'pH',
          hints: [`Ratio = ${bicarb} / 1.2 = ${pco2Ratio}.`, 'pH = 6.1 + log₁₀(ratio).'],
          sol: `pH = 6.1 + log₁₀(${pco2Ratio}) = ${pH}.`
        };
      }
    },
    {
      track: 'chem', unit: 'Thermodynamics & Electrochemistry', lvl: 3, intertwined: false, source: 'OpenStax Chem',
      build() {
        const ec = pick([0.80, 0.34, 1.36]), ea = pick([-0.76, -0.44, -0.25]);
        const ecell = roundTo(ec - ea, 2);
        return {
          type: 'num',
          prompt: `Find standard cell potential E°cell (V) for E°cathode = +${ec.toFixed(2)} V and E°anode = ${ea.toFixed(2)} V.`,
          ans: ecell, tol: 0.02, unitLabel: 'V',
          hints: ['E°cell = E°cathode − E°anode.'],
          sol: `E°cell = ${ec.toFixed(2)} − (${ea.toFixed(2)}) = +${ecell.toFixed(2)} V.`
        };
      }
    },
    {
      track: 'chem', unit: 'Organic Synthesis & Stereochemistry', lvl: 3, intertwined: false, source: 'LibreTexts Organic',
      build() {
        const q = pick([
          {
            prompt: 'A chiral tertiary alkyl halide reacts in protic ethanol with no strong nucleophile present. Which substitution pathway dominates?',
            options: ['SN1 via carbocation intermediate (racemization)', 'SN2 with strict backside inversion', 'Concerted E2 Zaitsev elimination only', 'Free-radical halogenation'],
            ans: 0,
            hints: ['Tertiary substrates suffer steric hindrance in SN2; polar protic solvent stabilizes carbocations.'],
            sol: 'SN1 dominates because 3° substrates block SN2 backside attack while polar protic ethanol stabilizes the carbocation.'
          },
          {
            prompt: 'Reduction of a ketone using NaBH₄ in methanol selectively yields a:',
            options: ['Secondary alcohol', 'Primary alcohol', 'Carboxylic acid', 'Alkane'],
            ans: 0,
            hints: ['NaBH₄ delivers a hydride H⁻ to the carbonyl carbon followed by protonation.'],
            sol: 'Hydride addition to a ketone produces a secondary (2°) alcohol cleanly without reducing esters.'
          }
        ]);
        return Object.assign({ type: 'mcq' }, q);
      }
    },
    {
      track: 'chem', unit: 'Quantum Chemistry & Spectroscopy', lvl: 4, intertwined: false, source: 'MIT / LibreTexts PChem',
      build() {
        const cases = [
          { peak: '1715 cm⁻¹ (strong, sharp)', ans: 'C=O carbonyl stretch (ketone/ester)' },
          { peak: '3300 cm⁻¹ (broad)', ans: 'O–H hydrogen-bonded alcohol stretch' },
          { peak: '2250 cm⁻¹ (medium, sharp)', ans: 'C≡N nitrile or internal alkyne triple bond' }
        ];
        const c = pick(cases);
        return {
          type: 'mcq',
          prompt: `In IR spectroscopy, a diagnostic absorption at ${c.peak} indicates which functional moiety?`,
          options: [c.ans, 'C–H sp³ alkane bending only', 'Aromatic C=C overtone below 600 cm⁻¹', 'S–S disulfide stretch'],
          ans: 0,
          hints: ['Compare bond stiffness k and reduced mass μ in ν̃ ∝ √(k/μ).'],
          sol: `${c.peak} is the signature IR band for ${c.ans}.`
        };
      }
    },
    {
      track: 'chem', unit: 'Biochemistry & Pharmacological Kinetics', lvl: 4, intertwined: true, source: 'StatPearls / Khan',
      build() {
        const vmax = pick([80, 100, 120, 160]), km = pick([2, 4, 5]), s = km;
        const v = vmax / 2;
        return {
          type: 'num',
          prompt: `An enzyme follows Michaelis–Menten kinetics with Vmax = ${vmax} µM/s and Km = ${km} mM. Calculate velocity v (µM/s) when [S] = ${s} mM.`,
          ans: v, tol: 0.2, unitLabel: 'µM/s',
          hints: ['At [S] = Km, substitute into v = Vmax·[S] / (Km + [S]).'],
          sol: `At [S] = Km = ${km} mM, v = Vmax / 2 = ${vmax} / 2 = ${v} µM/s.`
        };
      }
    },

    // ---- PHYSICS ----
    {
      track: 'phys', unit: 'Kinematics & Newtonian Dynamics', lvl: 1, intertwined: false, source: 'OpenStax / MIT 8.01',
      build() {
        const m = rndInt(3, 12), a = pick([2.5, 3, 4, 5.5]);
        return {
          type: 'num',
          prompt: `A ${m} kg payload undergoes uniform net acceleration of ${a} m/s². Calculate the net force (N).`,
          ans: roundTo(m * a, 2), tol: 0.05, unitLabel: 'N',
          hints: ['F_net = m · a.'],
          sol: `F = ${m} × ${a} = ${roundTo(m * a, 2)} N.`
        };
      }
    },
    {
      track: 'phys', unit: 'Analytical Mechanics (Lagrange & Hamilton)', lvl: 4, intertwined: false, source: 'MIT 8.033 / Goldstein',
      build() {
        return {
          type: 'mcq',
          prompt: 'If a Lagrangian L(q, q̇, t) has zero explicit dependence on a generalized coordinate qₖ (∂L/∂qₖ = 0, a cyclic coordinate), what quantity is conserved along the motion?',
          options: ['Its conjugate generalized momentum pₖ = ∂L/∂q̇ₖ', 'Only kinetic energy T', 'Total coordinate displacement qₖ', 'The Hessian determinant of V'],
          ans: 0,
          hints: ['Look at the Euler–Lagrange equation d/dt(∂L/∂q̇ₖ) − ∂L/∂qₖ = 0.'],
          sol: 'When ∂L/∂qₖ = 0, Euler–Lagrange gives dpₖ/dt = 0, so generalized momentum pₖ = ∂L/∂q̇ₖ is strictly conserved (Noether symmetry).'
        };
      }
    },
    {
      track: 'phys', unit: 'Electricity, Magnetism & Maxwell', lvl: 3, intertwined: false, source: 'MIT 8.02 / OpenStax',
      build() {
        const b = pick([0.4, 0.5, 0.8]), r = pick([0.1, 0.2]), w = pick([50, 100]);
        // Faraday EMF amplitude Emax = N * B * A * w, take N=1, square area A = r^2
        const a = r * r, emax = roundTo(b * a * w, 2);
        return {
          type: 'num',
          prompt: `A single planar loop of area ${a} m² rotates at ω = ${w} rad/s inside a uniform magnetic field B = ${b} T. Find the peak induced EMF (V).`,
          ans: emax, tol: 0.05, unitLabel: 'V',
          hints: ['Φ(t) = B·A·cos(ωt), so εmax = B·A·ω.'],
          sol: `εmax = ${b} × ${a} × ${w} = ${emax} V.`
        };
      }
    },
    {
      track: 'phys', unit: 'Circuits & Signal Networks', lvl: 2, intertwined: false, source: 'Khan / MIT 6.002',
      build() {
        const r = pick([6, 8, 12]), r2 = r;
        const req = r / 2;
        return {
          type: 'num',
          prompt: `Two identical ${r} Ω resistors are connected in parallel across a source. What is the equivalent resistance Req (Ω)?`,
          ans: req, tol: 0.02, unitLabel: 'Ω',
          hints: ['1/Req = 1/R₁ + 1/R₂.'],
          sol: `Req = (${r}×${r2})/(${r}+${r2}) = ${req} Ω.`
        };
      }
    },
    {
      track: 'phys', unit: 'Fluids & Clinical Hemodynamics', lvl: 3, intertwined: true, source: 'LibreTexts / Physiology',
      build() {
        const div = pick([2, 3]);
        const mul = Math.pow(div, 4);
        return {
          type: 'num',
          prompt: `Vasoconstriction reduces an arteriole's radius by a factor of ${div} (r → r/${div}) under laminar flow. By what factor does vascular resistance R increase?`,
          ans: mul, tol: 0.1, unitLabel: '×',
          hints: ['Poiseuille’s Law: R ∝ 1 / r⁴.'],
          sol: `Since R ∝ r⁻⁴, scaling radius by 1/${div} raises resistance by ${div}⁴ = ${mul}×.`
        };
      }
    },
    {
      track: 'phys', unit: 'Waves, Interference & Optics', lvl: 2, intertwined: true, source: 'OpenStax Optics',
      build() {
        const f = pick([250, 500, 680]), v = 340;
        const lam = roundTo(v / f, 2);
        return {
          type: 'num',
          prompt: `An acoustic wave travels through air at v = 340 m/s with frequency f = ${f} Hz. Calculate its wavelength λ (m, to 2 decimals).`,
          ans: lam, tol: 0.03, unitLabel: 'm',
          hints: ['Use the wave relation v = f · λ.'],
          sol: `λ = v / f = 340 / ${f} = ${lam} m.`
        };
      }
    },
    {
      track: 'phys', unit: 'Thermodynamics, Statistical & Quantum', lvl: 4, intertwined: false, source: 'MIT 8.04 / 8.044',
      build() {
        const th = pick([600, 800, 1000]), tc = 300;
        const eff = roundTo((1 - tc / th) * 100, 1);
        return {
          type: 'num',
          prompt: `An ideal Carnot heat engine operates between a hot reservoir at ${th} K and a cold reservoir at ${tc} K. What is its maximum theoretical efficiency (%)?`,
          ans: eff, tol: 0.3, unitLabel: '%',
          hints: ['η_Carnot = (1 − Tc / Th) × 100%.'],
          sol: `η = (1 − ${tc}/${th}) × 100 = ${eff}%.`
        };
      }
    },

    // ---- ENGINEERING ----
    {
      track: 'eng', unit: 'Orbital Mechanics & Rocket Propulsion', lvl: 3, intertwined: true, source: 'NASA Glenn / MIT 16.07',
      build() {
        const isp = pick([300, 350, 450]), ratio = Math.E; // mass ratio e -> ln(e)=1 for crisp calculation, or 2
        const mRatio = pick([2.718, 7.389]);
        const lnR = mRatio > 5 ? 2 : 1;
        const dv = roundTo(isp * 9.81 * lnR, 0);
        return {
          type: 'num',
          prompt: `Tsiolkovsky Rocket Equation: A stage has specific impulse Isp = ${isp} s (g₀ = 9.81 m/s²) and wet-to-dry mass ratio m₀/mf ≈ e^${lnR} (${mRatio}). Find ideal Δv (m/s).`,
          ans: dv, tol: 18, unitLabel: 'm/s',
          hints: [`Δv = Isp · g₀ · ln(m₀ / mf), where ln(${mRatio}) ≈ ${lnR}.`],
          sol: `Δv = ${isp} × 9.81 × ${lnR} ≈ ${dv} m/s.`
        };
      }
    },
    {
      track: 'eng', unit: 'Aerodynamics & Thrust Cycles', lvl: 2, intertwined: false, source: 'NASA Aerodynamics',
      build() {
        const cl = pick([0.8, 1.2]), rho = 1.2, v = pick([50, 60]), area = 10;
        const lift = roundTo(0.5 * rho * v * v * area * cl, 0);
        return {
          type: 'num',
          prompt: `An airfoil of planform area ${area} m² flies at v = ${v} m/s (air density ρ = 1.2 kg/m³) with lift coefficient CL = ${cl}. Calculate aerodynamic lift L (N).`,
          ans: lift, tol: 25, unitLabel: 'N',
          hints: ['L = ½ · ρ · v² · A · CL.'],
          sol: `L = 0.5 × 1.2 × ${v}² × ${area} × ${cl} = ${lift} N.`
        };
      }
    },
    {
      track: 'eng', unit: 'Structural Trusses & Stress Analysis', lvl: 2, intertwined: false, source: 'MIT Solids / LibreTexts',
      build() {
        const forceKn = pick([40, 60, 80]), areaCm2 = pick([4, 8, 10]);
        // 1 kN / cm² = 10 MPa
        const mpa = roundTo((forceKn / areaCm2) * 10, 1);
        return {
          type: 'num',
          prompt: `A steel truss diagonal member of cross-sectional area ${areaCm2} cm² carries an axial tension load of ${forceKn} kN. Calculate axial stress σ in MPa.`,
          ans: mpa, tol: 0.2, unitLabel: 'MPa',
          hints: ['σ = F / A. Recall 1 kN/cm² = 10 N/mm² = 10 MPa.'],
          sol: `σ = (${forceKn} × 1000 N) / (${areaCm2} × 100 mm²) = ${mpa} MPa.`
        };
      }
    },
    {
      track: 'eng', unit: 'Automotive Drivetrain & Vehicle Dynamics', lvl: 2, intertwined: false, source: 'MIT Vehicle Dynamics',
      build() {
        const torque = pick([250, 320, 400]), ratio = pick([3.5, 4.0]), radius = 0.32;
        const wheelForce = roundTo((torque * ratio) / radius, 0);
        return {
          type: 'num',
          prompt: `An EV motor produces ${torque} N·m through a final drive ratio of ${ratio}:1 onto tires of effective radius ${radius} m. Calculate tractive force at the road (N).`,
          ans: wheelForce, tol: 12, unitLabel: 'N',
          hints: ['Wheel torque = Motor torque × gear ratio; Tractive Force = Wheel torque / radius.'],
          sol: `F = (${torque} × ${ratio}) / ${radius} = ${wheelForce} N.`
        };
      }
    },
    {
      track: 'eng', unit: 'Feedback Control & System Stability', lvl: 4, intertwined: false, source: 'MIT 6.302 / Control',
      build() {
        return {
          type: 'mcq',
          prompt: 'For a continuous-time LTI feedback system, bounded-input bounded-output (BIBO) stability requires all closed-loop poles to lie in:',
          options: [
            'The open left-half s-plane (Re(s) < 0)',
            'The open right-half s-plane (Re(s) > 0)',
            'Strictly on the imaginary jω axis',
            'Outside the unit circle |z| > 1 in s-domain'
          ],
          ans: 0,
          hints: ['Transient terms e^(s·t) must decay exponentially to zero as t → ∞.'],
          sol: 'Closed-loop poles with Re(s) < 0 yield decaying exponentials e^(σt), guaranteeing BIBO stability.'
        };
      }
    },
    {
      track: 'eng', unit: 'Heat Transfer & Thermal Cycles', lvl: 3, intertwined: false, source: 'MIT 2.51 / Heat',
      build() {
        const k = 200, a = 0.05, dt = pick([40, 60, 80]), dx = 0.02;
        const q = roundTo(k * a * dt / dx, 0);
        return {
          type: 'num',
          prompt: `Fourier Conduction: An aluminum heatsink wall (k = ${k} W/m·K, area ${a} m², thickness ${dx} m) maintains ΔT = ${dt} K across it. Find steady heat transfer rate Q̇ (W).`,
          ans: q, tol: 50, unitLabel: 'W',
          hints: ['Q̇ = k · A · ΔT / Δx.'],
          sol: `Q̇ = ${k} × ${a} × ${dt} / ${dx} = ${q} W.`
        };
      }
    },

    // ---- MEDICINE & NURSING ----
    {
      track: 'mcat', unit: 'Pharmacokinetics & Clinical Dosing', lvl: 2, intertwined: true, source: 'StatPearls / Clinical Pharm',
      build() {
        const vol = pick([250, 500, 1000]), hrs = pick([2, 4, 5]), dropFactor = pick([10, 15, 20]);
        const gttMin = Math.round((vol / (hrs * 60)) * dropFactor);
        return {
          type: 'num',
          prompt: `Order: Infuse ${vol} mL 0.9% NaCl over ${hrs} hours using tubing calibrated at ${dropFactor} gtt/mL. What is the drip rate (gtt/min, nearest whole number)?`,
          ans: gttMin, tol: 1, unitLabel: 'gtt/min',
          hints: ['Drip rate = (Volume in mL × Drop Factor) / (Time in minutes).'],
          sol: `(${vol} × ${dropFactor}) / (${hrs} × 60) = ${gttMin} gtt/min.`
        };
      }
    },
    {
      track: 'mcat', unit: 'Renal, Electrolytes & ABG Balance', lvl: 3, intertwined: true, source: 'StatPearls / ABG',
      build() {
        const abgs = [
          { ph: 7.25, paco2: 64, hco3: 27, dx: 'Respiratory acidosis' },
          { ph: 7.22, paco2: 28, hco3: 11, dx: 'Metabolic acidosis' },
          { ph: 7.53, paco2: 25, hco3: 22, dx: 'Respiratory alkalosis' },
          { ph: 7.51, paco2: 46, hco3: 36, dx: 'Metabolic alkalosis' }
        ];
        const c = pick(abgs);
        return {
          type: 'mcq',
          passage: `Patient ABG: pH ${c.ph} (7.35–7.45), PaCO₂ ${c.paco2} mmHg (35–45), HCO₃⁻ ${c.hco3} mEq/L (22–26).`,
          prompt: 'Identify the primary acid–base disturbance:',
          options: ['Respiratory acidosis', 'Metabolic acidosis', 'Respiratory alkalosis', 'Metabolic alkalosis'],
          ans: ['Respiratory acidosis', 'Metabolic acidosis', 'Respiratory alkalosis', 'Metabolic alkalosis'].indexOf(c.dx),
          hints: ['First classify pH (<7.35 acidemia vs >7.45 alkalemia), then find which buffer/gas moved in the matching direction.'],
          sol: `${c.dx} matches pH ${c.ph}, PaCO₂ ${c.paco2} mmHg, HCO₃⁻ ${c.hco3} mEq/L.`
        };
      }
    },
    {
      track: 'mcat', unit: 'Cardiopulmonary Pathophysiology', lvl: 3, intertwined: true, source: 'NIH / StatPearls',
      build() {
        const sbp = pick([84, 92, 118, 148]), dbp = pick([54, 62, 76, 94]);
        const map = roundTo((sbp + 2 * dbp) / 3, 1);
        return {
          type: 'num',
          prompt: `Patient BP is ${sbp}/${dbp} mmHg. Compute Mean Arterial Pressure (MAP) to 1 decimal place.`,
          ans: map, tol: 0.4, unitLabel: 'mmHg',
          hints: ['MAP = (SBP + 2 × DBP) / 3. Ensure MAP ≥ 65 mmHg for end-organ perfusion.'],
          sol: `MAP = (${sbp} + 2×${dbp}) / 3 = ${map} mmHg.`
        };
      }
    },
    {
      track: 'mcat', unit: 'Neurobiology & Endocrine Control', lvl: 3, intertwined: false, source: 'StatPearls / OpenStax',
      build() {
        return {
          type: 'mcq',
          prompt: 'A patient presents with hyponatremia, concentrated urine (high urine osmolality), and euvolemia following CNS trauma. Which hormone excess explains this (SIADH)?',
          options: ['Antidiuretic hormone (ADH / Vasopressin)', 'Aldosterone', 'Parathyroid hormone (PTH)', 'Atrial natriuretic peptide (ANP)'],
          ans: 0,
          hints: ['Think of free-water insertion of AQP2 channels in the renal collecting duct.'],
          sol: 'Excess ADH increases collecting-duct water reabsorption via aquaporin-2, causing dilutional hyponatremia and concentrated urine.'
        };
      }
    },
    {
      track: 'mcat', unit: 'Biostatistics & Trial Reasoning', lvl: 3, intertwined: true, source: 'PubMed / Epidemiology',
      build() {
        const arr = pick([0.04, 0.05, 0.1, 0.2]);
        const nnt = Math.round(1 / arr);
        return {
          type: 'num',
          prompt: `A clinical trial reduces 1-year adverse event risk from ${(arr + 0.12).toFixed(2)} in control to 0.12 in treatment (ARR = ${arr}). Compute the Number Needed to Treat (NNT).`,
          ans: nnt, tol: 0.2, unitLabel: 'patients',
          hints: ['NNT = 1 / Absolute Risk Reduction (ARR).'],
          sol: `NNT = 1 / ${arr} = ${nnt} patients.`
        };
      }
    },

    // ---- CODE SANDBOX ----
    {
      track: 'code', unit: 'Clinical & Scientific Computing', lvl: 2, intertwined: true, source: 'Scientific Computing',
      build() {
        return pick([
          {
            type: 'code',
            prompt: 'Write `calcMAP(sbp, dbp)` returning Mean Arterial Pressure `(sbp + 2 * dbp) / 3` rounded to 1 decimal place.',
            fnName: 'calcMAP',
            starter: 'function calcMAP(sbp, dbp) {\n  // Return (sbp + 2 * dbp) / 3 rounded to 1 decimal\n  \n}',
            hints: ['Use Math.round(((sbp + 2 * dbp) / 3) * 10) / 10.'],
            sol: 'function calcMAP(sbp, dbp) {\n  return Math.round(((sbp + 2 * dbp) / 3) * 10) / 10;\n}',
            tests: [
              { name: 'Normal 120/80', args: [120, 80], expected: 93.3 },
              { name: 'Shock 84/52', args: [84, 52], expected: 62.7 },
              { name: 'HTN 160/100', args: [160, 100], expected: 120 }
            ]
          },
          {
            type: 'code',
            prompt: 'Write `halfLifeRemaining(initial, halfLife, elapsed)` computing `initial * 0.5^(elapsed / halfLife)` rounded to 2 decimals.',
            fnName: 'halfLifeRemaining',
            starter: 'function halfLifeRemaining(initial, halfLife, elapsed) {\n  \n}',
            hints: ['Math.round(initial * Math.pow(0.5, elapsed / halfLife) * 100) / 100.'],
            sol: 'function halfLifeRemaining(initial, halfLife, elapsed) {\n  return Math.round(initial * Math.pow(0.5, elapsed / halfLife) * 100) / 100;\n}',
            tests: [
              { name: '1 half-life', args: [100, 4, 4], expected: 50 },
              { name: '3 half-lives', args: [200, 6, 18], expected: 25 },
              { name: 'Half interval', args: [100, 5, 2.5], expected: 70.71 }
            ]
          }
        ]);
      }
    },
    {
      track: 'code', unit: 'Logic, Recursion & Control Flow', lvl: 2, intertwined: true, source: 'MDN / Algorithms',
      build() {
        return {
          type: 'code',
          prompt: 'Write `classifyABG(pH, paco2, hco3)` returning `"Normal"`, `"Respiratory Acidosis"`, `"Respiratory Alkalosis"`, `"Metabolic Acidosis"`, or `"Metabolic Alkalosis"`.',
          fnName: 'classifyABG',
          starter: 'function classifyABG(pH, paco2, hco3) {\n  if (pH >= 7.35 && pH <= 7.45) return "Normal";\n  \n}',
          hints: ['pH < 7.35: paco2 > 45 -> Respiratory Acidosis, hco3 < 22 -> Metabolic Acidosis.'],
          sol: 'function classifyABG(pH, paco2, hco3) {\n  if (pH >= 7.35 && pH <= 7.45) return "Normal";\n  if (pH < 7.35) return paco2 > 45 ? "Respiratory Acidosis" : "Metabolic Acidosis";\n  return paco2 < 35 ? "Respiratory Alkalosis" : "Metabolic Alkalosis";\n}',
          tests: [
            { name: 'Normal', args: [7.4, 40, 24], expected: 'Normal' },
            { name: 'Opioid hypoventilation', args: [7.26, 62, 27], expected: 'Respiratory Acidosis' },
            { name: 'DKA acidosis', args: [7.2, 28, 12], expected: 'Metabolic Acidosis' }
          ]
        };
      }
    },
    {
      track: 'code', unit: 'Arrays, Hash Maps & Two-Pointers', lvl: 2, intertwined: false, source: 'CLRS / LeetCode',
      build() {
        return {
          type: 'code',
          prompt: 'Write `twoSumIndices(nums, target)` returning `[i, j]` (`i < j`) whose values sum to `target`, or `[]`.',
          fnName: 'twoSumIndices',
          starter: 'function twoSumIndices(nums, target) {\n  const seen = new Map();\n  \n  return [];\n}',
          hints: ['Check seen.has(target - nums[i]) before inserting nums[i].'],
          sol: 'function twoSumIndices(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}',
          tests: [
            { name: 'Pair 1', args: [[2, 7, 11, 15], 9], expected: [0, 1] },
            { name: 'Pair 2', args: [[3, 2, 4], 6], expected: [1, 2] },
            { name: 'None', args: [[1, 2, 3], 10], expected: [] }
          ]
        };
      }
    },
    {
      track: 'code', unit: 'Trees, Graphs & Dynamic Programming', lvl: 4, intertwined: false, source: 'MIT 6.006 / CLRS',
      build() {
        return {
          type: 'code',
          prompt: 'Write `climbWays(n)` returning the number of distinct ways to climb `n` steps taking 1 or 2 steps at a time (`n >= 1`).',
          fnName: 'climbWays',
          starter: 'function climbWays(n) {\n  if (n <= 2) return n;\n  \n}',
          hints: ['Fibonacci recurrence: dp[i] = dp[i-1] + dp[i-2].'],
          sol: 'function climbWays(n) {\n  if (n <= 2) return n;\n  let a = 1, b = 2;\n  for (let i = 3; i <= n; i++) { const c = a + b; a = b; b = c; }\n  return b;\n}',
          tests: [
            { name: 'n = 2', args: [2], expected: 2 },
            { name: 'n = 5', args: [5], expected: 8 },
            { name: 'n = 7', args: [7], expected: 21 }
          ]
        };
      }
    },
    {
      track: 'code', unit: 'Numerical Methods & Optimization', lvl: 4, intertwined: true, source: 'MIT 18.330 / Numerical Recipes',
      build() {
        return {
          type: 'code',
          prompt: 'Write `trapezoidArea(ys, h)` computing the composite trapezoidal rule integral for uniformly spaced samples `ys` with step `h`, rounded to 2 decimals.',
          fnName: 'trapezoidArea',
          starter: 'function trapezoidArea(ys, h) {\n  if (!ys || ys.length < 2) return 0;\n  \n}',
          hints: ['Sum interior samples once, endpoints by 0.5, multiply by h.'],
          sol: 'function trapezoidArea(ys, h) {\n  if (!ys || ys.length < 2) return 0;\n  let s = 0.5 * (ys[0] + ys[ys.length - 1]);\n  for (let i = 1; i < ys.length - 1; i++) s += ys[i];\n  return Math.round(s * h * 100) / 100;\n}',
          tests: [
            { name: 'Linear ramp', args: [[0, 2, 4], 1], expected: 4 },
            { name: 'AUC samples', args: [[2, 8, 6, 4], 0.5], expected: 8.5 }
          ]
        };
      }
    },
    // ---- ROADMAP.SH DEVELOPER TRACK CHALLENGES ----
    {
      track: 'code', unit: 'Frontend, DOM & State Architecture (roadmap.sh)', lvl: 2, intertwined: false, source: 'roadmap.sh/frontend',
      build() {
        return {
          type: 'code',
          prompt: 'Write `applyImmutablePatch(state, patch)` that returns a NEW shallow copy of `state` merged with `patch` without mutating `state`, and strips dangerous keys (`"__proto__"`, `"constructor"`, `"prototype"`).',
          fnName: 'applyImmutablePatch',
          starter: 'function applyImmutablePatch(state, patch) {\n  const next = Object.assign({}, state);\n  const blocked = new Set(["__proto__", "constructor", "prototype"]);\n  \n  return next;\n}',
          hints: ['Iterate Object.keys(patch || {}) and skip any key in blocked.', 'Assign allowed keys onto `next` only; never modify `state`.'],
          sol: 'function applyImmutablePatch(state, patch) {\n  const next = Object.assign({}, state);\n  const blocked = new Set(["__proto__", "constructor", "prototype"]);\n  if (patch && typeof patch === "object") {\n    for (const k of Object.keys(patch)) {\n      if (!blocked.has(k)) next[k] = patch[k];\n    }\n  }\n  return next;\n}',
          tests: [
            { name: 'Merges safely', args: [{ theme: 'dark', font: 'lexend' }, { theme: 'light', lang: 'fr' }], expected: { theme: 'light', font: 'lexend', lang: 'fr' } },
            { name: 'Strips prototype keys', args: [{ role: 'user' }, { role: 'viewer', constructor: 'evil', prototype: 'bad' }], expected: { role: 'viewer' } },
            { name: 'Handles null patch', args: [{ ok: true }, null], expected: { ok: true } }
          ]
        };
      }
    },
    {
      track: 'code', unit: 'Backend, REST APIs & Rate Limiting (roadmap.sh)', lvl: 3, intertwined: false, source: 'roadmap.sh/backend',
      build() {
        return {
          type: 'code',
          prompt: 'Write `allowTokenBucket(capacity, refillPerSec, tokens, elapsedSec, cost)` that refills `tokens` at `refillPerSec * elapsedSec` (capped at `capacity`), allows the request if `avail >= cost`, and returns `{ allowed, remaining }` rounded to 2 decimals.',
          fnName: 'allowTokenBucket',
          starter: 'function allowTokenBucket(capacity, refillPerSec, tokens, elapsedSec, cost) {\n  const avail = Math.min(capacity, tokens + refillPerSec * Math.max(0, elapsedSec));\n  \n}',
          hints: ['If avail >= cost, subtract cost and return allowed: true.', 'Round remaining via Math.round(val * 100) / 100.'],
          sol: 'function allowTokenBucket(capacity, refillPerSec, tokens, elapsedSec, cost) {\n  const avail = Math.min(capacity, tokens + refillPerSec * Math.max(0, elapsedSec));\n  if (avail >= cost) {\n    return { allowed: true, remaining: Math.round((avail - cost) * 100) / 100 };\n  }\n  return { allowed: false, remaining: Math.round(avail * 100) / 100 };\n}',
          tests: [
            { name: 'Allows with refill', args: [10, 2, 3, 2, 5], expected: { allowed: true, remaining: 2 } },
            { name: 'Caps at capacity', args: [5, 3, 4, 10, 2], expected: { allowed: true, remaining: 3 } },
            { name: 'Rejects overflow cost', args: [5, 1, 1, 1, 4], expected: { allowed: false, remaining: 2 } }
          ]
        };
      }
    },
    {
      track: 'code', unit: 'SQL, Indexing & Data Modeling (roadmap.sh)', lvl: 3, intertwined: true, source: 'roadmap.sh/postgresql-dba',
      build() {
        return {
          type: 'code',
          prompt: 'Write `reconcileLedger(entries)` where each entry is `{ debit, credit }`. Compute `net = sum(debit) - sum(credit)` rounded to 2 decimals and return `{ balanced, net }` (`balanced` is `Math.abs(net) <= 0.01`).',
          fnName: 'reconcileLedger',
          starter: 'function reconcileLedger(entries) {\n  let net = 0;\n  \n  return { balanced: Math.abs(net) <= 0.01, net };\n}',
          hints: ['Loop over entries and add (+e.debit || 0) - (+e.credit || 0).', 'Round final net to 2 decimals.'],
          sol: 'function reconcileLedger(entries) {\n  let raw = 0;\n  for (const e of (entries || [])) {\n    raw += (+e.debit || 0) - (+e.credit || 0);\n  }\n  const net = Math.round(raw * 100) / 100;\n  return { balanced: Math.abs(net) <= 0.01, net };\n}',
          tests: [
            { name: 'Balanced transfer', args: [[{ debit: 500, credit: 0 }, { debit: 0, credit: 500 }]], expected: { balanced: true, net: 0 } },
            { name: 'Imbalance detected', args: [[{ debit: 120.5, credit: 0 }, { debit: 0, credit: 100 }]], expected: { balanced: false, net: 20.5 } },
            { name: 'Empty ledger', args: [[]], expected: { balanced: true, net: 0 } }
          ]
        };
      }
    },
    {
      track: 'code', unit: 'DevOps, Resilience & Circuit Breakers (roadmap.sh)', lvl: 3, intertwined: false, source: 'roadmap.sh/devops',
      build() {
        return {
          type: 'code',
          prompt: 'Write `evaluateCircuitBreaker(failures, threshold, openUntilMs, nowMs)` returning `"OPEN"` if `openUntilMs > nowMs`, `"HALF_OPEN"` if `openUntilMs > 0 && nowMs >= openUntilMs`, `"OPEN"` if `failures >= threshold`, else `"CLOSED"`.',
          fnName: 'evaluateCircuitBreaker',
          starter: 'function evaluateCircuitBreaker(failures, threshold, openUntilMs, nowMs) {\n  \n}',
          hints: ['Check cooldown window openUntilMs > nowMs first.', 'If cooldown elapsed (openUntilMs > 0 && nowMs >= openUntilMs), allow a single probe with "HALF_OPEN".'],
          sol: 'function evaluateCircuitBreaker(failures, threshold, openUntilMs, nowMs) {\n  if (openUntilMs > nowMs) return "OPEN";\n  if (openUntilMs > 0 && nowMs >= openUntilMs) return "HALF_OPEN";\n  if (failures >= threshold) return "OPEN";\n  return "CLOSED";\n}',
          tests: [
            { name: 'Active cooldown', args: [5, 3, 2000, 1500], expected: 'OPEN' },
            { name: 'Probe after cooldown', args: [5, 3, 2000, 2500], expected: 'HALF_OPEN' },
            { name: 'Healthy traffic', args: [1, 3, 0, 1000], expected: 'CLOSED' }
          ]
        };
      }
    },
    {
      track: 'code', unit: 'Cybersecurity, Auth & Cryptography (roadmap.sh)', lvl: 4, intertwined: false, source: 'roadmap.sh/cyber-security',
      build() {
        return {
          type: 'code',
          prompt: 'Write `constantTimeHexEqual(a, b)` that compares two hex digest strings using a bitwise XOR accumulator across the full length (no early return on mismatch), returning `false` for non-strings or unequal lengths.',
          fnName: 'constantTimeHexEqual',
          starter: 'function constantTimeHexEqual(a, b) {\n  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;\n  let diff = 0;\n  \n  return diff === 0;\n}',
          hints: ['XOR each character code: diff |= a.charCodeAt(i) ^ b.charCodeAt(i).', 'Return diff === 0 after checking every character.'],
          sol: 'function constantTimeHexEqual(a, b) {\n  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;\n  let diff = 0;\n  for (let i = 0; i < a.length; i++) {\n    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);\n  }\n  return diff === 0;\n}',
          tests: [
            { name: 'Matching digest', args: ['a1b2c3d4', 'a1b2c3d4'], expected: true },
            { name: 'Single char diff', args: ['a1b2c3d4', 'a1b2c3d5'], expected: false },
            { name: 'Length mismatch', args: ['abc', 'abcd'], expected: false }
          ]
        };
      }
    }
  ];

  // Lookup untouched generators via lightweight Decision Matrix pointer query
  function generateFor(track = 'math', unit = 'all', intertwine = false, tier = 2) {
    let pool = GENERATORS.filter(g => g.track === track);
    if (unit && unit !== 'all') {
      const exact = pool.filter(g => g.unit === unit);
      if (exact.length) pool = exact;
    }
    if (intertwine) {
      const iw = pool.filter(g => g.intertwined);
      if (iw.length) pool = iw;
    }
    if (!pool.length) pool = GENERATORS;
    // Prefer closest tier when multiple topics exist, with randomness so it stays fresh
    const near = pool.filter(g => Math.abs((g.lvl || 2) - tier) <= 1);
    const chosen = pick(near.length ? near : pool);
    const built = chosen.build();
    return Object.assign({
      id: 'gen-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      track: chosen.track,
      unit: chosen.unit,
      lvl: chosen.lvl || 2,
      intertwined: !!chosen.intertwined,
      source: chosen.source
    }, built);
  }

  return {
    RESOURCE_PROVIDERS,
    ROADMAP_PATHS,
    KHAN_TRACKS,
    TRACK_ORDER,
    GENERATORS,
    generateFor
  };
})();
