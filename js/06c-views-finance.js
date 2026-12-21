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
  if(sub==='invest'||sub==='budget'||sub==='research')fin.tab=sub;
  const fTab=(fin.tab==='invest'||fin.tab==='research')?fin.tab:'budget';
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
  </div>`;

  const kpiRow=`<div class="mgrid m4">
    <div class="mbox"><b>$${netWorth.toFixed(0)}</b><span>Net Worth</span></div>
    <div class="mbox"><b>$${cash.toFixed(0)}</b><span>Cash</span></div>
    <div class="mbox"><b>$${totalInv.toFixed(0)}</b><span>Investments</span></div>
    <div class="mbox"><b>$${budgetLeft.toFixed(0)}</b><span>Budget Left</span></div>
  </div>`;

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
      ${rec.aiSummary?`<div class="c"><h3>Live Market Briefing</h3><div class="sf-pre">${esc(rec.aiSummary)}</div></div>`:''}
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
        <div class="m">Monthly Spending</div>
        <div class="prog-bar" style="margin:4px 0 8px"><div class="prog-fill" style="width:${bud?Math.min(100,Math.round((spent/bud)*100)):0}%"></div></div>
        <div class="m">Savings Progress (${savPct}%)</div>
        <div class="prog-bar" style="margin:4px 0 10px"><div class="prog-fill" style="width:${savPct}%"></div></div>
        <button class="b pri sm" data-a="finsave">Save Budget</button>
      </div>
      <div class="c">
        <div class="pillbar"><h2>Statements</h2><label class="b sm" style="margin:0">Import CSV<input type="file" id="finCsv" accept=".csv,.txt" style="display:none"></label></div>
        ${catEntries.length?`<div style="margin:8px 0">${catEntries.map(([cat,amt])=>`<div style="margin-bottom:6px"><div class="pillbar"><span class="m"><b>${esc(cat)}</b></span><span class="m">$${Number(amt).toFixed(2)}</span></div><div class="prog-bar"><div class="prog-fill" style="width:${Math.round((amt/catMax)*100)}%"></div></div></div>`).join('')}</div>`:''}
        <div class="sf-scroll-q" style="margin-top:8px">
          ${fin.tx.slice(-15).reverse().map(t=>`<div class="row"><span class="row-body">${esc(t)}</span></div>`).join('')||'<div class="m">No statements imported yet.</div>'}
        </div>
      </div>
    </div>
  </div>`;
}
