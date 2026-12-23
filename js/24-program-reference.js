// Sanitized program/course reference derived from a sample transcript.
// Contains no student identity, grades, transcript dates, or contact information.
window.SFProgramReference = (() => {
  const programs = [{
    code: '81780',
    name: 'Baccalauréat en sciences infirmières',
    categories: {
      SAN: 'Sciences infirmières',
      SCI: 'Sciences',
      FRA: 'Français et communication',
      SSC: 'Sciences sociales',
      STG: 'Stages cliniques'
    },
    courses: [
      ['28418','SAN','Alliance thérapeutique',3],
      ['28353','SCI','Anatomie & physiologie I',3],
      ['28401','SCI','Anatomie & physiologie II',3],
      ['28412','SCI','Anatomie et physiologie III',3],
      ['28349','SAN','Introduction aux sciences infirmières',3],
      ['28387','SCI','Microbiologie',3],
      ['28362','SAN','Physiopathologie I',3],
      ['28406','SAN','Physiopathologie II',3],
      ['28892','SAN','Physiopathologie III',3],
      ['28441','SCI','Pharmacologie',3],
      ['28446','SAN','Nutrition et santé',3],
      ['28450','SSC','Psychologie du développement humain',3],
      ['28907','SAN','Soins de santé au Canada',3],
      ['28445','SAN','Évaluation holistique du client',3],
      ['29583','FRA','Français - rédaction scientifique',3],
      ['29574','FRA','Français - communication orale et scientifique',3],
      ['28436','SAN',"Laboratoire de soins infirmiers d'une clientèle âgée",3],
      ['28395','SAN',"Soins infirmiers d'une clientèle âgée",3],
      ['28911','SAN','Éthique et déontologie en sciences infirmières',3],
      ['28887','STG','Stage en gériatrie',1.5],
      ['28896','SAN','Recherche en sciences infirmières',3],
      ['28919','SAN','Soins infirmiers en santé mentale',3],
      ['28915','SAN','Soins palliatifs et gestion de la douleur',3],
      ['29469','SCI','Statistiques et tableurs',3],
      ['28888','SAN','Collaboration interprofessionnelle',3],
      ['28904','SAN','Laboratoire de soins infirmiers en médecine et chirurgie I',3.5],
      ['28454','SAN','Santé communautaire et promotion de la santé',3],
      ['28900','SAN','Soins infirmiers en médecine et chirurgie',3],
      ['28458','STG','Stage en santé communautaire',1.5],
      ['28927','STG','Stage en santé mentale',1.5],
      ['29188','SAN','Soins infirmiers en pédiatrie',3],
      ['29184','SAN','Soins infirmiers en périnatalité',3],
      ['28367','SAN','Sciences infirmières et leadership',3],
      ['31822','SAN','Intégration des concepts en sciences infirmières',2],
      ['29192','SAN','Laboratoire de soins en périnatalité et pédiatrie',3],
      ['28923','SAN','Laboratoire de soins infirmiers en médecine et chirurgie II',3.5],
      ['28906','STG','Stage en chirurgie',1.5]
    ].map(([code, category, name, credits]) => ({ code, category, name, credits }))
  }];
  const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function findProgram(codeOrName) {
    const q = norm(codeOrName);
    return programs.find(p => p.code === String(codeOrName || '').trim() || norm(p.name) === q) || null;
  }
  function findCourse(programCode, code, name) {
    const program = findProgram(programCode);
    if (!program) return null;
    const q = norm(name);
    return program.courses.find(c => c.code === String(code || '').trim() || norm(c.name) === q) || null;
  }
  const gradePoints = { 'A+':4, A:4, 'A-':3.7, 'B+':3.3, B:3, 'B-':2.7, 'C+':2.3, C:2, 'C-':1.7, 'D+':1.3, D:1, 'D-':0.7, F:0 };
  function parseTranscriptText(text, sourceName) {
    const rawText=String(text||'');
    const officialGpaMatch=rawText.match(/(?:Moyenne\s+pond[eé]r[eé]e\s+cumulative|cumulative\s+(?:weighted\s+)?average|cumulative\s+GPA)\s*:?\s*(\d+(?:[.,]\d+)?)/i);
    const officialGpa=officialGpaMatch?Number(officialGpaMatch[1].replace(',','.')):null;
    const rows=[]; let term='Transcript', programCode='';
    const termKeys=['Automne','Hiver','Été','Fall','Winter','Spring'];
    rawText.split(/\r?\n/).forEach(raw=>{
      const line=raw.replace(/\s+/g,' ').trim();
      const tm=line.match(new RegExp(`\\b(${termKeys.join('|')})\\s+(20\\d{2})\\b`,'i'));
      if(tm){term=`${tm[1]} ${tm[2]}`;return}
      const pm=line.match(/(?:programme|program|prog\.)\s*:?\s*(\d{4,6})\s*[-–:]?\s*(.*)/i);
      if(pm){programCode=pm[1];return}
      const cm=line.match(/^\s*(\d{4,6})\s+([A-Z]{2,4})\s+(.+?)\s+(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)(?:\s+([A-F](?:[+-])?|CR|EX|EC))?\s*$/i);
      if(!cm)return;
      const code=cm[1], category=cm[2].toUpperCase(), name=cm[3].trim();
      const official=programCode?findCourse(programCode,code,name):null;
      rows.push({code,category,name:official?official.name:name,credits:Number(cm[5].replace(',','.'))||0,grade:(cm[6]||'').toUpperCase(),term,programCode:programCode||(programs.length===1?programs[0].code:''),categoryLabel:(findProgram(programCode)||programs[0]).categories[category]||category,referenceMatch:!!official,sourceName:String(sourceName||'Transcript').slice(0,100)});
    });
    const program=findProgram(programCode);
    const graded=rows.filter(r=>Object.prototype.hasOwnProperty.call(gradePoints,r.grade)&&r.credits>0);
    const credits=graded.reduce((sum,r)=>sum+r.credits,0);
    const points=graded.reduce((sum,r)=>sum+gradePoints[r.grade]*r.credits,0);
    return {programCode:programCode||(programs.length===1?programs[0].code:''),programName:program?program.name:(programs.length===1?programs[0].name:'Unknown Program'),sourceName:String(sourceName||'Transcript').slice(0,100),courses:rows,gpa:officialGpa!=null?officialGpa:(credits?Math.round(points/credits*100)/100:null),gpaSource:officialGpa!=null?'transcript cumulative':'calculated from graded courses',gradedCredits:credits,excludedCount:rows.length-graded.length,importedAt:new Date().toISOString()};
  }
  async function readPdf(file) {
    if(typeof loadPdfJs!=='function')throw new Error('PDF reader is unavailable.');
    await loadPdfJs();
    const doc=await pdfjsLib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
    const lines=[];
    for(let pageNo=1;pageNo<=doc.numPages;pageNo++){
      const page=await doc.getPage(pageNo), content=await page.getTextContent(), grouped=new Map();
      for(const item of content.items||[]){
        const y=Math.round((item.transform&&item.transform[5])||0), row=grouped.get(y)||[];
        row.push({x:(item.transform&&item.transform[4])||0,text:item.str||''});grouped.set(y,row);
      }
      [...grouped.entries()].sort((a,b)=>b[0]-a[0]).forEach(([,items])=>lines.push(items.sort((a,b)=>a.x-b.x).map(x=>x.text).join(' ').replace(/\s+/g,' ').trim()));
    }
    if(!lines.some(x=>/\b\d{4,6}\s+[A-Z]{2,4}\s+.+\d+(?:[.,]\d+)?\b/i.test(x)))throw new Error('No readable course rows found. This transcript may need OCR.');
    return parseTranscriptText(lines.join('\n'),file.name);
  }
  return { programs, findProgram, findCourse, normalize: norm, gradePoints, parseTranscriptText, readPdf };
})();
