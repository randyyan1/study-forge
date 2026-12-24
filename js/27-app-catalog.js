// ==================== APP RULES, SKILLS, AND COMMANDS ====================
// One catalog the rest of Study Forge reads: companion, card generation, jobs, palette, and Settings.
window.SFCatalog = (() => {
  const lang = () => (typeof S !== 'undefined' && S && S.uiLang === 'fr') ? 'fr' : 'en';
  const pick = (en, fr) => lang() === 'fr' ? fr : en;

  const RULES = [
    { id: 'chat-conversation', en: 'Conversation', fr: 'Conversation' },
    { id: 'companion-adhd', en: 'ADHD therapist', fr: 'Thérapeute TDAH' },
    { id: 'close-wording', en: 'Close wording counts', fr: 'Le sens proche compte' },
    { id: 'real-study', en: 'Real study only', fr: 'Étude réelle seulement' },
    { id: 'search-query', en: 'Search stays on the query', fr: 'La recherche reste sur la requête' },
    { id: 'pay-floor', en: 'Pay above $26/hour', fr: 'Salaire au-dessus de 26 $/h' },
    { id: 'one-fact-card', en: 'One fact per card', fr: 'Un fait par carte' },
    { id: 'phone-ipad', en: 'Phone and iPad', fr: 'Téléphone et iPad' }
  ];

  const SKILLS = [
    { id: 'review', en: 'Flashcard Review', fr: 'Révision', sec: 'study', sub: 'review' },
    { id: 'notes', en: 'Notes', fr: 'Notes', sec: 'study', sub: 'notes' },
    { id: 'problems', en: 'Problems', fr: 'Problèmes', sec: 'study', sub: 'problems' },
    { id: 'test', en: 'Test', fr: 'Test', sec: 'study', sub: 'qm' },
    { id: 'models', en: 'Models', fr: 'Modèles', sec: 'study', sub: 'anat' },
    { id: 'labs', en: 'Labs', fr: 'Labos', sec: 'study', sub: 'labs' },
    { id: 'library', en: 'Library', fr: 'Bibliothèque', sec: 'study', sub: 'library' },
    { id: 'reader', en: 'Reader', fr: 'Lecteur', sec: 'read', sub: 'reader' },
    { id: 'books', en: 'Book Log', fr: 'Carnet de lecture', sec: 'read', sub: 'books' },
    { id: 'journal', en: 'Journal', fr: 'Journal', sec: 'journal', sub: 'write' },
    { id: 'literature', en: 'Literature', fr: 'Littérature', sec: 'journal', sub: 'daily' },
    { id: 'words', en: 'Words', fr: 'Base de mots', sec: 'mind', sub: 'words' },
    { id: 'wordhunt', en: 'Word Hunt', fr: 'Chasse aux mots', sec: 'mind', sub: 'wordhunt' },
    { id: 'coach', en: 'Speak & Read', fr: 'Coach oral', sec: 'mind', sub: 'coach' },
    { id: 'eye', en: 'Eye Training', fr: 'Entraînement visuel', sec: 'mind', sub: 'eye' },
    { id: 'focus', en: 'Focus', fr: 'Focus', sec: 'mind', sub: 'focus' }
  ];

  const COMMANDS = [
    { id: 'jump', en: 'Jump', fr: 'Aller', hint: '⌘K', run: 'palette' },
    { id: 'quick-card', en: 'Quick card', fr: 'Carte rapide', hint: '⌘⇧F', run: 'qc-card' },
    { id: 'quick-journal', en: 'Quick note', fr: 'Note rapide', hint: '⌘⇧F', run: 'qc-journal' },
    { id: 'home', en: 'Home', fr: 'Accueil', hint: '⌂', run: 'home' },
    { id: 'back', en: 'Back', fr: 'Retour', hint: '←', run: 'back' },
    { id: 'theme', en: 'Theme', fr: 'Thème', hint: 'UI', run: 'theme' },
    { id: 'brief', en: 'Daily brief', fr: 'Brief du jour', hint: 'Brain', run: 'brief' },
    { id: 'backup', en: 'Backup', fr: 'Sauvegarde', hint: 'JSON', run: 'backup' },
    { id: 'settings', en: 'Settings', fr: 'Paramètres', hint: 'Tab', run: 'settings' },
    { id: 'import', en: 'Import', fr: 'Importer', hint: 'Tab', run: 'import' }
  ];

  const SHORTCUTS = [
    { id: 'jump', keys: '⌘K / Ctrl+K', en: 'Jump', fr: 'Aller' },
    { id: 'quick', keys: '⌘⇧F / Ctrl+Shift+F', en: 'Quick capture', fr: 'Capture rapide' },
    { id: 'flip', keys: 'Space', en: 'Flip or speak', fr: 'Retourner ou écouter' },
    { id: 'rate', keys: '1–4', en: 'Rate recall', fr: 'Noter le rappel' },
    { id: 'page', keys: '← →', en: 'Reader pages', fr: 'Pages du lecteur' },
    { id: 'reader-fs', keys: 'F', en: 'Reader full screen', fr: 'Lecteur plein écran' },
    { id: 'save-card', keys: '⌘Enter', en: 'Save card', fr: 'Enregistrer la carte' },
    { id: 'escape', keys: 'Esc', en: 'Close', fr: 'Fermer' }
  ];

  const PAY_FLOOR = 26;
  const DEFAULT_COMPANION = 'adhd';
  const DEFAULT_CARD_RULES = 'One fact per card. No yes/no questions.';
  const CHAT_MAX_QUESTIONS = 1;

  const labelOf = item => pick(item.en, item.fr);
  const rules = () => RULES.map(r => ({ id: r.id, label: labelOf(r) }));
  const skills = () => SKILLS.map(s => ({ id: s.id, label: labelOf(s), sec: s.sec, sub: s.sub }));
  const commands = () => COMMANDS.map(c => ({ id: c.id, label: labelOf(c), hint: c.hint, run: c.run }));
  const shortcuts = () => SHORTCUTS.map(s => ({ id: s.id, keys: s.keys, label: labelOf(s) }));
  const rule = id => RULES.find(r => r.id === id) || null;
  const hasRule = id => RULES.some(r => r.id === id);

  function companionDefault() {
    return DEFAULT_COMPANION;
  }

  function cardRulesText() {
    const user = (typeof S !== 'undefined' && S && typeof S.cardRules === 'string') ? S.cardRules.trim() : '';
    return user || DEFAULT_CARD_RULES;
  }

  function promptGuidance() {
    const app = RULES.map(r => r.en).join('. ') + '.';
    const extra = (typeof S !== 'undefined' && S && S.brain && S.brain.policy && S.brain.policy.promptRules)
      ? String(S.brain.policy.promptRules).trim()
      : '';
    return extra ? `${app}\n${extra}` : app;
  }

  function isYesNoFront(front) {
    return /^(is|are|was|were|do|does|did|can|could|will|would|should|has|have|had)\b/i.test(String(front || '').trim());
  }

  function applyCardRules(cards, rulesText) {
    const text = String(rulesText == null ? cardRulesText() : rulesText).toLowerCase();
    const noYesNo = /no yes\/no|pas de (oui\/non|questions oui)/i.test(text) || hasRule('one-fact-card');
    const oneFact = /one fact|un fait/i.test(text) || hasRule('one-fact-card');
    const askFr = /ask in french|en français|en francais/i.test(text);
    return (Array.isArray(cards) ? cards : []).filter(c => {
      const front = String(c && c.front || '').trim();
      const back = String(c && c.back || '').trim();
      if (!front || !back) return false;
      if (noYesNo && isYesNoFront(front)) return false;
      if (oneFact && (front.split(/[.!?]+/).filter(Boolean).length > 2 || back.split(/[.!?]+/).filter(Boolean).length > 3)) return false;
      return true;
    }).map(c => {
      if (!askFr) return c;
      const front = String(c.front || '');
      if (/[àâäéèêëïîôùûüç]/i.test(front) || /^(quel|quelle|quels|quelles|où|comment|pourquoi|quand)\b/i.test(front)) return c;
      return Object.assign({}, c, { front: front.replace(/^What /i, 'Que ').replace(/^Where /i, 'Où ').replace(/^Why /i, 'Pourquoi ').replace(/^How /i, 'Comment ') });
    });
  }

  function runCommand(id) {
    const cmd = COMMANDS.find(c => c.id === id);
    if (!cmd) return false;
    if (cmd.run === 'palette' && window.SFPalette) { SFPalette.open(); return true; }
    if (cmd.run === 'qc-card' && window.SFQuickCapture) { SFQuickCapture.open('card'); return true; }
    if (cmd.run === 'qc-journal' && window.SFQuickCapture) { SFQuickCapture.open('journal'); return true; }
    if (cmd.run === 'home' && typeof setRoute === 'function') { setRoute('plan', ''); return true; }
    if (cmd.run === 'back') {
      const btn = typeof $ === 'function' ? $('navBackBtn') : null;
      if (btn && !btn.disabled) { btn.click(); return true; }
      if (typeof setRoute === 'function') { setRoute('plan', ''); return true; }
    }
    if (cmd.run === 'theme') {
      if (typeof themeMode === 'undefined') return false;
      themeMode = themeMode === 'auto' ? 'light' : themeMode === 'light' ? 'dark' : 'auto';
      try { localStorage.setItem('sf-theme', themeMode); } catch (_) {}
      if (typeof applyTheme === 'function') applyTheme();
      if (typeof toast === 'function') toast('Theme: ' + themeMode);
      if (typeof sec !== 'undefined' && sec === 'settings' && typeof render === 'function') render();
      return true;
    }
    if (cmd.run === 'brief' && window._sfRunSynth) { window._sfRunSynth(); return true; }
    if (cmd.run === 'backup') {
      const b = new Blob([JSON.stringify(typeof S !== 'undefined' ? S : {})], { type: 'application/json' });
      const u = URL.createObjectURL(b);
      const l = document.createElement('a');
      l.href = u;
      l.download = 'studyforge-backup.json';
      l.click();
      setTimeout(() => URL.revokeObjectURL(u), 1e3);
      if (typeof toast === 'function') toast('Backup downloaded');
      return true;
    }
    if (cmd.run === 'settings' && typeof setRoute === 'function') {
      if (typeof settingsTab !== 'undefined') settingsTab = 'app';
      setRoute('settings', '');
      return true;
    }
    if (cmd.run === 'import' && typeof setRoute === 'function') {
      if (typeof settingsTab !== 'undefined') settingsTab = 'import';
      setRoute('settings', '');
      return true;
    }
    return false;
  }

  function openSkill(id) {
    const skill = SKILLS.find(s => s.id === id);
    if (!skill || typeof setRoute !== 'function') return false;
    setRoute(skill.sec, skill.sub);
    return true;
  }

  function paletteItems() {
    const items = [];
    commands().forEach(c => {
      items.push({ group: pick('Commands', 'Commandes'), label: c.label, hint: c.hint, run: () => runCommand(c.id) });
    });
    skills().forEach(s => {
      items.push({ group: pick('Skills', 'Habiletés'), label: s.label, hint: pick('Skill', 'Habileté'), run: () => openSkill(s.id) });
    });
    return items;
  }

  function settingsHTML() {
    const escFn = typeof esc === 'function' ? esc : (s => String(s || ''));
    const ruleChips = rules().map(r => `<span class="catalog-chip">${escFn(r.label)}</span>`).join('');
    const skillBtns = skills().map(s => `<button type="button" class="b sm" data-a="catalogskill" data-id="${escFn(s.id)}">${escFn(s.label)}</button>`).join('');
    const cmdRows = commands().map(c => `<button type="button" class="catalog-cmd" data-a="catalogcmd" data-id="${escFn(c.id)}"><span>${escFn(c.label)}</span><span class="cmd-kbd">${escFn(c.hint)}</span></button>`).join('');
    const keyRows = shortcuts().map(s => `<div class="catalog-key"><span>${escFn(s.label)}</span><span class="cmd-kbd">${escFn(s.keys)}</span></div>`).join('');
    return `<div class="c catalog-panel" id="sfCatalog">
      <h2>${escFn(pick('Rules', 'Règles'))}</h2>
      <div class="catalog-chips">${ruleChips}</div>
      <h2>${escFn(pick('Skills', 'Habiletés'))}</h2>
      <div class="catalog-skills">${skillBtns}</div>
      <h2>${escFn(pick('Commands', 'Commandes'))}</h2>
      <div class="catalog-cmds">${cmdRows}</div>
      <div class="catalog-keys">${keyRows}</div>
    </div>`;
  }

  return {
    rules, skills, commands, shortcuts, rule, hasRule,
    companionDefault, cardRulesText, promptGuidance, applyCardRules,
    runCommand, openSkill, paletteItems, settingsHTML,
    PAY_FLOOR, DEFAULT_COMPANION, DEFAULT_CARD_RULES, CHAT_MAX_QUESTIONS
  };
})();
