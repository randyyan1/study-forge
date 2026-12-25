// ==================== TOP-LEVEL FINANCE VIEW (BUDGET SVG GRAPH, INVESTMENTS & RESEARCH/RECOMMENDATIONS) ====================
function renderFinanceBudgetGraph(fin, netWorth, cash, totalInv, savNow, bud, spent){
  const maxBar=Math.max(100,netWorth,bud,spent,savNow,cash,totalInv);
  const pct=v=>Math.max(2,Math.min(100,Math.round((v/maxBar)*100)));
  const rows=[
    {label:'Net Worth',val:netWorth,col:'#145343'},
    {label:'Cash + Savings',val:cash+savNow,col:'#2563eb'},
    {label:'Investments',val:totalInv,col:'#7c3aed'},
    {label:'Monthly Budget',val:bud,col:'#64748b'},
    {label:'Spent This Month',val:spent,col:spent>bud?'#dc2626':'#d97706'}
  ];
  const barSvg=rows.map((r,i)=>{
    const y=14+i*30;
    const w=Math.round((Math.max(0,r.val)/maxBar)*420);
    return `<g>
      <text x="4" y="${y+13}" font-size="11.5" fill="currentColor" opacity="0.82">${esc(r.label)}</text>
      <rect x="135" y="${y}" width="420" height="17" rx="3" fill="rgba(148,163,184,0.16)"/>
      <rect x="135" y="${y}" width="${Math.max(2,w)}" height="17" rx="3" fill="${r.col}"/>
      <text x="564" y="${y+13}" font-size="11.5" font-weight="600" fill="currentColor">$${Math.round(r.val).toLocaleString()}</text>
    </g>`;
  }).join('');

  // Allocation donut/stacked strip for categories if present
  const catEntries=Object.entries(fin.cats||{}).filter(([,amt])=>+amt>0).sort((a,b)=>b[1]-a[1]);
  const catTot=catEntries.reduce((s,[,v])=>s+(+v||0),0)||1;
  const catCols=['#145343','#2563eb','#d97706','#7c3aed','#dc2626','#0891b2'];
  let sx=0;
  const stackRects=catEntries.map(([c,v],i)=>{
    const w=(+v/catTot)*620;
    const x=sx; sx+=w;
    return `<rect x="${x.toFixed(1)}" y="0" width="${Math.max(2,w).toFixed(1)}" height="16" fill="${catCols[i%catCols.length]}"><title>${esc(c)}: $${Number(v).toFixed(0)}</title></rect>`;
  }).join('');

  return `<div class="c" style="margin-bottom:12px">
    <div class="pillbar" style="margin-bottom:8px"><h3>Budget &amp; Allocation Overview</h3><span class="m">${bud>0?Math.round((spent/bud)*100):0}% monthly spend</span></div>
    <svg viewBox="0 0 640 168" style="width:100%;height:auto;display:block" role="img" aria-label="Budget and Net Worth Chart">${barSvg}</svg>
    ${catEntries.length?`<div style="margin-top:10px">
      <div class="m" style="margin-bottom:4px">Spending Mix</div>
      <svg viewBox="0 0 620 16" style="width:100%;height:14px;display:block;border-radius:3px;overflow:hidden">${stackRects}</svg>
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:6px">${catEntries.map(([c,v],i)=>`<span class="m" style="font-size:12px"><span style="display:inline-block;width:9px;height:9px;background:${catCols[i%catCols.length]};margin-right:4px"></span>${esc(c)} $${Number(v).toFixed(0)}</span>`).join('')}</div>
    </div>`:''}
  </div>`;
}

function renderFinance(v){
  S.finance=Object.assign({cash:0,invested:0,monthlyBudget:1500,spent:0,savingsGoal:5000,savingsSaved:0,tx:[],cats:{},holdings:[],history:[],researchNote:'',recommendations:null,tab:'budget'},S.finance||{});
  const fin=S.finance;
  fin.holdings=Array.isArray(fin.holdings)?fin.holdings:[];
  fin.tx=Array.isArray(fin.tx)?fin.tx:[];
  fin.cats=fin.cats&&typeof fin.cats==='object'?fin.cats:{};
  if(sub==='invest'||sub==='budget'||sub==='research'||sub==='auto')fin.tab=sub;
  const fTab=(fin.tab==='invest'||fin.tab==='research'||fin.tab==='auto')?fin.tab:'budget';
  const holdingsVal=fin.holdings.reduce((a,h)=>a+(+h.shares||0)*(+h.price||0),0);
  const totalInv=holdingsVal>0?holdingsVal:(+fin.invested||0);
  const cash=+fin.cash||0, savNow=+fin.savingsSaved||0, bud=+fin.monthlyBudget||1500, spent=+fin.spent||0;
  const netWorth=cash+totalInv+savNow;
  const budgetLeft=Math.max(0,bud-spent);
  const savPct=fin.savingsGoal>0?Math.min(100,Math.round((savNow/(+fin.savingsGoal))*100)):0;
  const catEntries=Object.entries(fin.cats).filter(([,amt])=>amt>0).sort((a,b)=>b[1]-a[1]);
  const catMax=catEntries.length?catEntries[0][1]:1;
  const rBusy=window.SFResearch&&SFResearch.isBusy();

  // Always run background recommendations quietly when opening Research or Finance
  if(window.SFResearch&&SFResearch.refreshRecommendationsBg)setTimeout(()=>SFResearch.refreshRecommendationsBg(false),80);
  const rec=(window.SFResearch&&SFResearch.getRecommendations)?SFResearch.getRecommendations(fin):{cuts:[],invest:[],papers:[],aiSummary:''};

  const tabsBar=`<div class="settings-tabs" role="tablist">
    <button class="b sm${fTab==='budget'?' pri':''}" data-a="fintab" data-v="budget">Budget &amp; Cash</button>
    <button class="b sm${fTab==='invest'?' pri':''}" data-a="fintab" data-v="invest">Investments &amp; Holdings</button>
    <button class="b sm${fTab==='research'?' pri':''}" data-a="fintab" data-v="research">Research &amp; Recommendations</button>
    <button class="b sm${fTab==='auto'?' pri':''}" data-a="fintab" data-v="auto">Autonomous Fund &amp; Security</button>
  </div>`;

  const kpiRow=`<div class="mgrid m4">
    <div class="mbox"><b>$${netWorth.toFixed(0)}</b><span>Net Worth</span></div>
    <div class="mbox"><b>$${cash.toFixed(0)}</b><span>Cash</span></div>
    <div class="mbox"><b>$${totalInv.toFixed(0)}</b><span>Investments</span></div>
    <div class="mbox"><b>$${budgetLeft.toFixed(0)}</b><span>Budget Left</span></div>
  </div>`;

  if(fTab==='auto'){
    const af=(window.SFAutoFund&&SFAutoFund.ensureFundState)?SFAutoFund.ensureFundState():null;
    const secMod=window.SFSecurity||null;
    if(!af){
      v.innerHTML=`<div class="sf-wide-panel">${kpiRow}${tabsBar}<div class="c sq-card"><div class="m">Autonomous Fund module not loaded.</div></div></div>`;
      return;
    }
    const brokers=SFAutoFund.BROKERS;
    const bInfo=brokers[af.broker]||brokers.paper;
    const guard=SFAutoFund.evaluateGuardrails();
    const findings=secMod?secMod.auditCurrentSetup():[];
    const vOpen=secMod?secMod.isVaultUnlocked():false;
    const sealedKeys=vOpen?secMod.listSealedKeyNames():[];
    const auditChain=(S.sec&&Array.isArray(S.sec.auditChain))?S.sec.auditChain:[];
    const chainCheck=window._lastAuditCheck||null;
    const sevLabel=s=>s==='high'?'[HIGH RISK]':s==='med'?'[REVIEW]':'[OK]';
    const sevCol=s=>s==='high'?'var(--err-fg,#dc2626)':s==='med'?'var(--warn-fg,#b45309)':'var(--ok-fg,#15803d)';

    const devId=secMod&&secMod.getDeviceId?secMod.getDeviceId():'—';
    const hasReset=!!(S.sec&&S.sec.resetHash);
    const inLockdown=!!(S.sec&&S.sec.lockdown);
    const phase=af.rolloutPhase||1;
    const autoKpi=`<div class="mgrid m4">
      <div class="mbox"><b>$${guard.equity.toFixed(0)}</b><span>Sleeve Equity</span></div>
      <div class="mbox"><b>$${af.paperCash.toFixed(0)}</b><span>Uninvested Sleeve Cash</span></div>
      <div class="mbox"><b>${guard.drawdownPct.toFixed(1)}%</b><span>Drawdown vs HWM</span></div>
      <div class="mbox"><b>${guard.ok&&!inLockdown?'ACTIVE':'HALTED'}</b><span>Guardrail Status</span></div>
    </div>`;

    v.innerHTML=`<div class="sf-wide-panel">${autoKpi}${tabsBar}
      <div class="c sq-card" style="margin-bottom:12px">
        <div class="pillbar" style="margin-bottom:6px">
          <b>Interactive Brokers Canada — 3-Phase Rollout</b>
          <span class="m">Current: <b>Phase ${phase}</b></span>
        </div>
        <div class="grid-3 sf-gap-6">
          <button class="b sm sq-btn${phase===1?' pri':''}" style="margin:0;text-align:left" data-a="afphase" data-v="1"><b>1. IBKR Paper Twin</b><div style="font-size:11.5px;opacity:.85">DU-Account sim · zero real money</div></button>
          <button class="b sm sq-btn${phase===2?' pri':''}" style="margin:0;text-align:left" data-a="afphase" data-v="2"><b>2. Human-Approved Relay</b><div style="font-size:11.5px;opacity:.85">HMAC orders · manual approve</div></button>
          <button class="b sm sq-btn${phase===3?' pri':''}" style="margin:0;text-align:left" data-a="afphase" data-v="3"><b>3. Capped Auto Daemon</b><div style="font-size:11.5px;opacity:.85">Headless VPS · hard risk caps</div></button>
        </div>
      </div>

      <div class="grid-2">
        <div class="c sq-card">
          <div class="pillbar" style="margin-bottom:8px">
            <h2>IBKR Canada Infrastructure &amp; Funding Rail</h2>
            <button class="b sm sq-btn${af.killSwitch?' pri':''}" data-a="afkill">${af.killSwitch?'Disengage Kill Switch':'KILL SWITCH'}</button>
          </div>
          <label class="m"><b>IBKR Execution Target</b>
            <select id="afBroker">
              ${Object.values(brokers).map(b=>`<option value="${esc(b.id)}"${af.broker===b.id?' selected':''}>${esc(b.name)}</option>`).join('')}
            </select>
          </label>
          <div class="sq-tile" style="margin:6px 0 10px">
            <div class="m"><b>Assets:</b> ${esc(bInfo.assets)} · <b>Custody:</b> ${esc(bInfo.custody)} · <b>Trade API:</b> Yes (IBKR Gateway / Client Portal)</div>
            <div class="m" style="margin-top:4px">${esc(bInfo.note)}</div>
          </div>
          <div class="grid-2 sf-gap-6">
            <label class="m"><b>IBKR Account ID</b>
              <input id="afAcct" placeholder="DU1234567 or U1234567" value="${esc(af.ibkrAccount||'DU0000000')}">
            </label>
            <label class="m"><b>Execution Mode</b>
              <select id="afMode">
                <option value="approval"${af.mode==='approval'?' selected':''}>Human Approval (Recommended)</option>
                <option value="auto_paper"${af.mode==='auto_paper'?' selected':''}>Auto Paper Sandbox</option>
                <option value="relay"${af.mode==='relay'?' selected':''}>Signed VPS Relay (HMAC)</option>
              </select>
            </label>
          </div>
          <label class="m"><b>Headless IBKR Relay Endpoint (VPS URL)</b>
            <div class="sf-inline-pair">
              <input id="afRelay" placeholder="https://your-vps.ts.net/ibkr/orders" value="${esc(af.relayUrl||'')}" style="margin:0">
              <button class="b sm sq-btn" style="margin:0;flex-shrink:0" data-a="afping">Ping VPS</button>
            </div>
          </label>
          <div style="border-top:1px solid var(--bd);margin:10px 0 8px;padding-top:10px">
            <h3 style="margin:0 0 6px">Non-Custodial EFT / Bill-Pay → IBKR Deposit Ledger</h3>
            <div class="m" style="margin-bottom:6px">Transfer CAD directly from your bank to <b>Interactive Brokers Canada</b> (Bill Payment / EFT). Logging it here updates your sleeve target allocation — Study Forge never holds real cash.</div>
            <div class="grid-3 sf-gap-6">
              <input id="afDepAmt" type="number" step="10" placeholder="Amount ($)" style="margin:0">
              <input id="afDepRef" placeholder="IBKR Transfer Ref" style="margin:0">
              <button class="b sm pri sq-btn" style="margin:0" data-a="afdeposit">+ Log Deposit</button>
            </div>
            ${af.fundingTransfers.length?`<div class="sf-scroll-q" style="max-height:110px;margin-top:8px">${af.fundingTransfers.slice(-5).reverse().map(d=>`<div class="row" style="padding:4px 0"><div class="row-body"><b>$${Number(d.amount).toFixed(2)}</b> <span class="m">· ${esc(d.method)} · ${esc(d.brokerRef)}</span></div><span class="m">${esc(d.d)}</span></div>`).join('')}</div>`:''}
          </div>
        </div>

        <div class="c sq-card">
          <div class="pillbar" style="margin-bottom:8px">
            <h2>Selective Fund Sleeve &amp; Circuit Breakers</h2>
            <span class="m">Weight Sum: <b>${guard.weightSum}%</b></span>
          </div>
          <div style="overflow-x:auto">
            <table class="chart-table" style="margin-bottom:8px">
              <thead><tr><th>Ticker</th><th>Class</th><th>Target %</th><th>Price</th><th>Units</th><th></th></tr></thead>
              <tbody>
                ${af.sleeve.map((row,i)=>`<tr>
                  <td><b>${esc(row.ticker)}</b></td>
                  <td>${esc(row.assetClass)}</td>
                  <td>${row.targetPct}%</td>
                  <td>$${Number(row.price).toFixed(2)}</td>
                  <td>${Number(row.units||0).toFixed(2)}</td>
                  <td><button class="b sm sq-btn" style="margin:0" data-a="afassetdel" data-i="${i}">✕</button></td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
          <div class="grid-3 sf-gap-6" style="margin-bottom:8px">
            <input id="afAddTick" placeholder="Ticker (e.g. QQQ)" style="margin:0">
            <input id="afAddCls" placeholder="Class (ETF/Forex)" value="ETF" style="margin:0">
            <div style="display:flex;gap:4px">
              <input id="afAddPct" type="number" step="1" placeholder="%" style="margin:0;width:58px">
              <input id="afAddPrc" type="number" step="0.01" placeholder="$" style="margin:0;flex:1">
              <button class="b sm sq-btn" style="margin:0" data-a="afassetadd">+</button>
            </div>
          </div>
          <div class="grid-2 sf-gap-6">
            <label class="m"><b>Max Order ($)</b><input id="afMaxOrd" type="number" value="${af.maxOrderAmt}"></label>
            <label class="m"><b>Max Daily ($)</b><input id="afMaxDay" type="number" value="${af.maxDailyAmt}"></label>
            <label class="m"><b>Max Drawdown (%)</b><input id="afMaxDD" type="number" step="0.5" value="${af.maxDrawdownPct}"></label>
            <label class="m"><b>Drift Band (%)</b><input id="afBand" type="number" step="0.5" value="${af.rebalanceBandPct}"></label>
          </div>
          <label class="row" style="border:0;padding:4px 0"><input id="afEnfRes" type="checkbox"${af.enforceReserveFloor?' checked':''}><span>Block live/rebalance orders when cash &lt; ${af.reserveMonths}-month reserve floor</span></label>
          <div class="sf-actions" style="margin-top:6px">
            <button class="b sm sq-btn" data-a="afsave">Save Config</button>
            <button class="b pri sm sq-btn" data-a="afcycle">Run Rebalance / Order Cycle</button>
          </div>
        </div>
      </div>

      <div class="grid-2" style="margin-top:12px">
        <div class="c sq-card">
          <h3>Guardrail Checks &amp; Staged Orders (${af.stagedOrders.length})</h3>
          ${guard.checks.map(c=>`<div class="row" style="padding:5px 0"><div class="row-body"><b>${c.pass?'[PASS]':'[BLOCK]'} ${esc(c.label)}</b><div class="m">${esc(c.detail)}</div></div></div>`).join('')}
          ${af.stagedOrders.length?`<div style="margin-top:10px;border-top:1px solid var(--bd);padding-top:8px">
            <b>Staged Orders Awaiting Approval</b>
            ${af.stagedOrders.map(o=>`<div class="sq-tile" style="margin-top:6px">
              <div class="pillbar"><b>${esc(o.side)} ${o.units} ${esc(o.ticker)} ($${Number(o.estAmount).toFixed(2)})</b><span class="m">${esc(o.status)}</span></div>
              <div class="m" style="margin:3px 0 6px">${esc(o.reason)}</div>
              <div class="sf-actions-tight">
                <button class="b pri sm sq-btn" data-a="afapprove" data-id="${esc(o.id)}">${guard.ticketOnly?'Log Manual Ticket':'Approve & Execute'}</button>
                <button class="b sm sq-btn" data-a="afreject" data-id="${esc(o.id)}">Reject</button>
              </div>
            </div>`).join('')}
          </div>`:'<div class="m" style="margin-top:8px">No staged orders pending.</div>'}
          ${af.orderHistory.length?`<div style="margin-top:10px;border-top:1px solid var(--bd);padding-top:8px">
            <b>Recent Executed / Logged Orders (${af.orderHistory.length})</b>
            <div class="sf-scroll-q" style="max-height:140px">${af.orderHistory.slice(-8).reverse().map(o=>`<div class="row" style="padding:4px 0"><div class="row-body">${esc(o.side)} ${o.units} <b>${esc(o.ticker)}</b> · $${Number(o.estAmount).toFixed(2)}</div><span class="m">${esc(o.status)}</span></div>`).join('')}</div>
          </div>`:''}
        </div>

        <div class="c sq-card">
          <div class="pillbar" style="margin-bottom:8px">
            <h2>Security Framework &amp; Vault</h2>
            <span class="m">${vOpen?'Vault UNLOCKED (RAM)':'Vault LOCKED'}</span>
          </div>
          <div class="sf-inline-pair" style="margin-bottom:8px">
            <input id="vaultPass" type="password" placeholder="AES-256-GCM Vault passphrase (6+ chars)" style="margin:0">
            ${vOpen
              ?`<button class="b sm sq-btn" style="margin:0" data-a="vaultlock">Lock Vault</button>`
              :`<button class="b pri sm sq-btn" style="margin:0" data-a="vaultunlock">Unlock Vault</button>`}
          </div>
          ${vOpen?`<div class="sq-tile" style="margin-bottom:10px">
            <div class="m" style="margin-bottom:6px">Sealed connector keys: <b>${sealedKeys.length?esc(sealedKeys.join(', ')):'none'}</b></div>
            <div class="grid-3 sf-gap-6">
              <input id="vaultKeyName" placeholder="Key (e.g. relay_hmac_key)" value="relay_hmac_key" style="margin:0">
              <input id="vaultKeyVal" type="password" placeholder="Secret value" style="margin:0">
              <button class="b sm pri sq-btn" style="margin:0" data-a="vaultseal">Seal in Vault</button>
            </div>
            <div class="sf-actions" style="margin-top:8px">
              <button class="b sm sq-btn" data-a="secharden">Harden Local Keys (Move Out of localStorage)</button>
            </div>
          </div>`:''}
          <h3 style="margin:8px 0 6px">Live Setup Security Posture</h3>
          ${findings.map(f=>`<div class="sq-tile" style="margin-bottom:6px">
            <div class="m"><b style="color:${sevCol(f.severity)}">${sevLabel(f.severity)}</b> <b>${esc(f.title)}</b></div>
            <div class="m" style="margin-top:2px">${esc(f.detail)}</div>
          </div>`).join('')}
          <div style="border-top:1px solid var(--bd);margin-top:10px;padding-top:8px">
            <div class="pillbar" style="margin-bottom:4px">
              <b>Tamper-Evident SHA-256 Audit Chain (${auditChain.length})</b>
              <button class="b sm sq-btn" style="margin:0" data-a="secverify">Verify Chain</button>
            </div>
            ${chainCheck?`<div class="m" style="margin-bottom:6px">Chain status: <b>${chainCheck.valid?'VALID':'TAMPERED'}</b> · ${chainCheck.count} link(s) · Head <code>${esc(String(chainCheck.headHash||'').slice(0,12))}</code></div>`:''}
            <div class="sf-scroll-q" style="max-height:110px">
              ${auditChain.slice(-6).reverse().map(e=>`<div class="m" style="padding:3px 0;border-bottom:1px solid var(--bd)"><b>${esc(e.action)}</b> — ${esc(e.detail)} <span style="opacity:.7">(${esc(String(e.hash||'').slice(0,8))})</span></div>`).join('')||'<div class="m">Audit entries appear automatically on security and fund actions.</div>'}
            </div>
          </div>
          <div style="border-top:1px solid var(--bd);margin-top:12px;padding-top:10px">
            <div class="pillbar" style="margin-bottom:6px">
              <h3>Emergency Kill Switch &amp; Phone-Breach Defense</h3>
              <span class="m">${inLockdown?'LOCKED DOWN':hasReset?'Recovery Code Armed':'No Recovery Code'}</span>
            </div>
            <div class="m" style="margin-bottom:8px">Device ID: <code>${esc(devId)}</code> · Any device can trigger lockdown. Only the Host Recovery Code clears it.</div>
            ${inLockdown?`<div class="sq-tile" style="border-left:3px solid #dc2626;margin-bottom:8px">
              <div><b>Lockdown Active:</b> ${esc(S.sec.lockdownReason||'Kill Switch engaged')}</div>
              <div class="sf-inline-pair" style="margin-top:6px">
                <input id="hostResetIn" type="password" placeholder="Enter Host Recovery Code to clear" style="margin:0">
                <button class="b pri sm sq-btn" style="margin:0" data-a="secunlockhost">Clear Lockdown</button>
              </div>
            </div>`:''}
            <div class="sf-inline-pair" style="margin-bottom:8px">
              <input id="hostResetSet" type="password" placeholder="Set out-of-band Host Recovery Code (6+ chars)" style="margin:0">
              <button class="b sm sq-btn" style="margin:0" data-a="secsetreset">Set Recovery Code</button>
            </div>
            <div class="sf-inline-pair" style="margin-bottom:8px">
              <input id="panicKeyIn" type="password" placeholder="Panic key" value="${esc((typeof localStorage!=='undefined'&&localStorage.getItem('sf-panic'))||'')}" style="margin:0">
              <input id="unfreezeKeyIn" type="password" placeholder="Unfreeze key" value="${esc((typeof localStorage!=='undefined'&&localStorage.getItem('sf-unfreeze'))||'')}" style="margin:0">
            </div>
            <div class="sf-actions">
              <button class="b sm sq-btn" style="border-color:#dc2626;color:#dc2626" data-a="secpanic">PANIC: Freeze Website &amp; Wipe Keys</button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
    return;
  }

  if(fTab==='research'){
    v.innerHTML=`<div class="sf-wide-panel">${kpiRow}${tabsBar}
      <div class="grid-2">
        <div class="c">
          <h2>Where to Cut Spending</h2>
          ${rec.cuts.map(line=>`<div class="row"><div class="row-body">${esc(line)}</div></div>`).join('')}
        </div>
        <div class="c">
          <h2>Where to Invest &amp; Allocate</h2>
          ${rec.invest.map(line=>`<div class="row"><div class="row-body">${esc(line)}</div></div>`).join('')}
        </div>
      </div>
      ${rec.aiSummary?`<div class="c"><h3>Live Market Briefing</h3><div class="sf-pre">${esc(rec.aiSummary)}</div>${window.SFFeedback?SFFeedback.bar('finance',{id:'finance',surface:'finance',text:rec.aiSummary}):''}</div>`:''}
      <div class="c">
        <div class="pillbar" style="margin-bottom:8px">
          <h2>Why · Public Academic Papers</h2>
          <span class="m">${rBusy?'Refreshing in background…':'Auto-updated'}</span>
        </div>
        ${(rec.papers||[]).map(p=>`<div class="row">
          <div class="row-body">
            <b>${esc(p.title)}</b>
            <div class="m">${esc(p.author)} · ${esc(p.source)}</div>
            <div style="margin-top:3px;font-size:13.5px">${esc(p.why)}</div>
          </div>
          <a class="b sm" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Paper ↗</a>
        </div>`).join('')}
      </div>
    </div>`;
    return;
  }

  if(fTab==='invest'){
    v.innerHTML=`<div class="sf-wide-panel">${kpiRow}${tabsBar}
      <div class="grid-2">
        <div class="c">
          <h2>Holdings</h2>
          <div class="grid-3 sf-gap-6">
            <input id="hTick" placeholder="Ticker (XEQT)" style="margin:0">
            <input id="hShr" type="number" step="0.01" placeholder="Shares" style="margin:0">
            <input id="hPrc" type="number" step="0.01" placeholder="Price" style="margin:0">
          </div>
          <div class="sf-actions" style="margin-top:8px">
            <button class="b pri sm" data-a="finhadd">+ Add Holding</button>
            <button class="b sm" data-a="finquotes"${!hasAI()||rBusy||!fin.holdings.length?' disabled':''}>${rBusy?'Updating…':'Refresh Quotes'}</button>
          </div>
          <div style="margin-top:10px">
            ${fin.holdings.map((h,i)=>`<div class="row">
              <div class="row-body"><b>${esc(h.ticker)}</b> <span class="m">· ${h.shares} @ $${Number(h.price).toFixed(2)}</span>${h.note?`<div class="m">${esc(h.note)}</div>`:''}</div>
              <div class="sf-actions-tight"><b>$${(h.shares*h.price).toFixed(2)}</b><button class="b sm" data-a="finhdel" data-i="${i}">✕</button></div>
            </div>`).join('')||'<div class="m">No holdings added yet.</div>'}
          </div>
        </div>
        <div class="c">
          <h2>Quick Portfolio Insight</h2>
          ${rec.invest.slice(0,2).map(line=>`<div class="row"><div class="row-body">${esc(line)}</div></div>`).join('')}
        </div>
      </div>
    </div>`;
    return;
  }

  v.innerHTML=`<div class="sf-wide-panel">${kpiRow}${renderFinanceBudgetGraph(fin,netWorth,cash,totalInv,savNow,bud,spent)}${tabsBar}
    <div class="grid-2">
      <div class="c">
        <h2>Budget &amp; Savings</h2>
        <div class="grid-2 sf-gap-8">
          <label class="m"><b>Cash Balance</b><input id="finCash" type="number" step="0.01" value="${esc(fin.cash||'')}"></label>
          <label class="m"><b>Monthly Budget</b><input id="finBud" type="number" step="1" value="${esc(fin.monthlyBudget||1500)}"></label>
          <label class="m"><b>Spent This Month</b><input id="finSpent" type="number" step="0.01" value="${esc(fin.spent||'')}"></label>
          <label class="m"><b>Savings Saved</b><input id="finSavNow" type="number" step="1" value="${esc(fin.savingsSaved||'')}"></label>
        </div>
        <label class="m"><b>Savings Goal ($)</b><input id="finSavGoal" type="number" step="1" value="${esc(fin.savingsGoal||5000)}"></label>
        <div class="grid-2 sf-gap-8">
          <label class="m"><b>Current job</b><input id="finJob" value="${esc((S.briefing&&S.briefing.preferences&&S.briefing.preferences.currentJob)||'')}" placeholder="Used for job urgency"></label>
          <label class="m"><b>Current pay ($/hour)</b><input id="finPay" value="${esc((S.briefing&&S.briefing.preferences&&S.briefing.preferences.currentPay)||'')}" placeholder="Optional"></label>
        </div>
        <div class="m">Monthly Spending</div>
        <div class="prog-bar" style="margin:4px 0 8px"><div class="prog-fill" style="width:${bud?Math.min(100,Math.round((spent/bud)*100)):0}%"></div></div>
        <div class="m">Savings Progress (${savPct}%)</div>
        <div class="prog-bar" style="margin:4px 0 10px"><div class="prog-fill" style="width:${savPct}%"></div></div>
        <button class="b pri sm" data-a="finsave">Save Budget</button>
      </div>
      <div class="c">
        <div class="pillbar"><h2>Statements</h2></div>
        ${catEntries.length?`<div style="margin:8px 0">${catEntries.map(([cat,amt])=>`<div style="margin-bottom:6px"><div class="pillbar"><span class="m"><b>${esc(cat)}</b></span><span class="m">$${Number(amt).toFixed(2)}</span></div><div class="prog-bar"><div class="prog-fill" style="width:${Math.round((amt/catMax)*100)}%"></div></div></div>`).join('')}</div>`:''}
        <div class="sf-scroll-q" style="margin-top:8px">
          ${fin.tx.slice(-15).reverse().map(t=>`<div class="row"><span class="row-body">${esc(t)}</span></div>`).join('')||'<div class="m">No statements imported yet.</div>'}
        </div>
      </div>
    </div>
  </div>`;
}
