// ==================== TOP-LEVEL FINANCE VIEW (BUDGET, SAVINGS, STATEMENTS, INVESTMENTS) ====================
function renderFinance(v){
  S.finance=Object.assign({cash:0,invested:0,monthlyBudget:1500,spent:0,savingsGoal:5000,savingsSaved:0,tx:[],cats:{},holdings:[],researchNote:'',tab:'budget'},S.finance||{});
  const fin=S.finance;
  fin.holdings=Array.isArray(fin.holdings)?fin.holdings:[];
  fin.tx=Array.isArray(fin.tx)?fin.tx:[];
  fin.cats=fin.cats&&typeof fin.cats==='object'?fin.cats:{};
  if(sub==='invest'||sub==='budget')fin.tab=sub;
  const fTab=fin.tab==='invest'?'invest':'budget';
  const holdingsVal=fin.holdings.reduce((a,h)=>a+(+h.shares||0)*(+h.price||0),0);
  const totalInv=holdingsVal>0?holdingsVal:(+fin.invested||0);
  const netWorth=(+fin.cash||0)+totalInv+(+fin.savingsSaved||0);
  const budgetLeft=Math.max(0,(+fin.monthlyBudget||0)-(+fin.spent||0));
  const savPct=fin.savingsGoal>0?Math.min(100,Math.round((+fin.savingsSaved||0)/(+fin.savingsGoal)*100)):0;
  const catEntries=Object.entries(fin.cats).filter(([,amt])=>amt>0).sort((a,b)=>b[1]-a[1]);
  const catMax=catEntries.length?catEntries[0][1]:1;
  const rBusy=window.SFResearch&&SFResearch.isBusy();

  v.innerHTML=`<div class="sf-wide-panel">
    <div class="mgrid m4">
      <div class="mbox"><b>$${netWorth.toFixed(0)}</b><span>Net Worth</span></div>
      <div class="mbox"><b>$${(+fin.cash||0).toFixed(0)}</b><span>Cash</span></div>
      <div class="mbox"><b>$${totalInv.toFixed(0)}</b><span>Investments</span></div>
      <div class="mbox"><b>$${budgetLeft.toFixed(0)}</b><span>Budget Left</span></div>
    </div>
    <div class="settings-tabs" role="tablist">
      <button class="b sm${fTab==='budget'?' pri':''}" data-a="fintab" data-v="budget">Budget &amp; Cash</button>
      <button class="b sm${fTab==='invest'?' pri':''}" data-a="fintab" data-v="invest">Investments &amp; Market</button>
    </div>
    ${fTab==='budget'?`<div class="grid-2">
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
        <div class="prog-bar" style="margin:4px 0 8px"><div class="prog-fill" style="width:${fin.monthlyBudget?Math.min(100,Math.round((+fin.spent||0)/fin.monthlyBudget*100)):0}%"></div></div>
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
    </div>`:`<div class="grid-2">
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
        <div class="pillbar">
          <h2>Market Research</h2>
          <button class="b pri sm" style="margin:0" data-a="finresearch"${!hasAI()||rBusy?' disabled':''}>${rBusy?'Searching…':'Deep Search'}</button>
        </div>
        ${fin.researchNote?`<div class="sf-pre" style="margin-top:8px">${esc(fin.researchNote)}</div>`:''}
      </div>
    </div>`}
  </div>`;
}
