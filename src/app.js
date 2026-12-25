const originalPage='<!doctype html>\n'+document.documentElement.outerHTML;
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
  lock:'M12 2L4 5v7q0 6 8 10 8-4 8-10V5z M8 12l3 3 5-6',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17h.01',
  plus:'M4 12h16M12 4v16',close:'M5 5l14 14M5 19L19 5',check:'M4 12l5 5L20 6',
  play:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2 M10 8l6 4-6 4z',
  upload:'M12 16V3L6 9m6-6 6 6M3 15v5h18v-5',down:'M12 3v13l-6-6m6 6 6-6M3 16v5h18v-5',
  back:'M21 12H3l6-6m-6 6 6 6',sliders:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  merge:'M4 4v2q0 6 8 6h9l-4-4m4 4-4 4M4 20v-2q0-6 8-6',
  list:'M9 4h12M9 12h12M9 20h12M2 4l2 2 3-4M2 12l2 2 3-4M2 20l2 2 3-4',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0m-3 6 6 6',
  share:'M10 5H4v15h16v-6M10 14L21 3h-7m7 0v7',
  warn:'M12 3L2 21h20ZM12 10v4m0 3h.1',sheet:'M5 3h14v18H5zM5 9h14M5 15h14M11 9v12'
};
const icon=(name,size=17)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
for(const node of document.querySelectorAll('i[data-i]'))node.outerHTML=icon(node.dataset.i);
const fileIcon=`<svg width="25" height="29" viewBox="0 0 26 30" aria-hidden="true"><path fill="#bcead9" d="M4 1h13l7 7v20H4Z"/><path d="M17 1v7h7" fill="#5fb89a"/><rect x="1" y="8" width="18" height="18" rx="4" fill="#16825b"/><path stroke="white" stroke-width="2.2" d="M6 12l8 10m0-10-8 10"/></svg>`;
const dialog=$('dialog'), perPage=12;
let base=null,inputs=[],table=null,selected=new Set(),out=null,mode='blank',busy=false,active='todo',page=0,query='',timer;
const fileName=i=>i===-1?base.name:inputs[i].name;
const cellName=x=>Books.letters(x.col)+x.row;
const unresolved=()=>out?.items.filter(i=>i.choice===null).length||0;
const opt=(v,text)=>`<option value="${esc(v)}">${esc(text)}</option>`;
const button=(a,text,cls='btn plain')=>`<button data-a="${a}" class="${cls}">${text}</button>`;
function toast(msg){
  const el=$('toast');clearTimeout(timer);el.textContent=msg;
  timer=setTimeout(()=>el.textContent='',3500);
}
function show(title,body){
  dialog.innerHTML=`<div class="row dlgtitle"><h2 id="dialogTitle">${esc(title)}</h2><button data-a="close" aria-label="关闭">${icon('close',21)}</button></div>${body}`;
  if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
}
function explain(){
  show('怎样把回表合回去？',`<h3>先找出最初发出去的那一版</h3><p>原表用于识别哪些值真的被改过。把后续所有修改版（包括你自己的）都作为回表。支持普通、未加密 .xlsx。文件合计不超过 30 MB，最多 30 份回表。</p>
  <h3>按稳定的编号匹配</h3><p>选同一张工作表和相同的表头行。第一列不一定是标识列。建议选不重复、不随排序变化的工号、学号或门店编码。带前导零的编号请在原文件中存成文本。原表和回表的列顺序可以不同。</p>
  <h3>空白不删除，公式不替换</h3><p>不同回表都沿用原值时什么也不做。只有一个新值就自动采用。改成不同值时由你选一个、保留原值，或将多份文字用分号拼接。可在“合入列”里排除不应改动的字段。</p>
  <h3>导出前再看一眼跳过项</h3><p>不新增行、不同步删除、不计算公式。跳过合并区域、公式和无效标识。保留原表样式，数值与日期依赖原表格式，请勿混用日期系统、不同单位或用显示格式补零的编号。只支持单行唯一表头。导出请用 WPS 或 Excel 检查。</p>
  <p>所有内容只在页面内存里处理。核对清单含内部数据。要把工具发给别人，请用底部的“保存空白工具给同事”。</p>${button('close','知道了','btn primary wide')}`);
}
function save(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function filesUI(){
  $('mode').textContent=mode==='demo'?'示例任务':mode==='blank'?'新任务':'我的任务';
  $('baseList').innerHTML=base?`<div class="file base">${fileIcon}<span>${esc(base.name)}</span></div>`:'';
  $('baseLabel').textContent=base?'更换':'选择或拖入原表';
  $('nfiles').textContent=inputs.length?'已添加 '+inputs.length+' 份':'多选或拖入 .xlsx';
  $('returnList').innerHTML=inputs.map((f,i)=>`<div class="file chip">${fileIcon}<span title="${esc(f.name)}">${esc(f.name)}</span><button data-remove="${i}" aria-label="移除${esc(f.name)}">${icon('close',14)}</button></div>`).join('');
  $('scan').disabled=!inputs.length||!table;
  $('fieldBtn').disabled=!table;
  $('fieldBtn').innerHTML=icon('sliders')+'合入列'+(table?' · '+selected.size:'');
  $('sheet').disabled=!base;
  for(const id of ['head','key'])$(id).disabled=!table;
}
function invalidate(message='文件或设置已更改，请重新核对'){
  out=null;$('review').hidden=true;$('pending').hidden=false;
  $('hint').textContent=message;$('error').textContent='';
}
function empty(){
  base=null;table=null;inputs=[];mode='blank';selected.clear();
  $('sheet').innerHTML='';$('head').value=1;$('key').innerHTML='';
  invalidate('先放入原表和收回的文件，或点击右上角「示例」看看效果。');filesUI();
}
function columns(guessKey=true){
  invalidate();selected.clear();
  if(!Number.isInteger(Number($('head').value))||Number($('head').value)<1||Number($('head').value)>1000)throw Error('表头行请输入 1 到 1000 之间的整数');
  const cols=Merge.fields(table,Number($('head').value));
  if(guessKey){
    $('key').innerHTML=[...cols].map(([label])=>opt(label,label)).join('');
    $('key').value=Merge.defaultKey(cols);
  }
  const formulas=new Set(), values=new Set(),header=Number($('head').value);
  for(const [n,cells] of table.rows){
    if(n<=header)continue;
    for(const [col,c] of cells){
      if(c.value.trim())(c.type==='formula'?formulas:values).add(col);
    }
  }
  for(const [name,col] of cols){
    if(name===$('key').value)continue;
    if(formulas.has(col)&&!values.has(col))continue;
    selected.add(name);
  }
  filesUI();
}
async function selectSheet(){
  invalidate();
  const chosen=base.sheets[Number($('sheet').value)];
  table=null;
  $('key').innerHTML='';
  table=await Books.read(base,chosen);
  $('head').value=Merge.guess(table);
  columns();
}
async function demo(){
  empty();
  const samples=JSON.parse($('examples').textContent),books=[];
  for(const [name,b64] of samples){
    books.push(await Books.open(name,Uint8Array.from(atob(b64),c=>c.charCodeAt(0))));
  }
  base=books.shift();inputs=books;mode='demo';
  $('sheet').innerHTML=base.sheets.map((s,i)=>opt(i,s.name)).join('');
  await selectSheet();await scan();
}
async function upload(files,isBase){
  const list=Array.from(files).filter(f=>!f.name.startsWith('~$'));
  if(!list.length)return;
  if(isBase&&list.length!==1)throw Error('请选择一份原始底表');
  if(list.some(f=>!/\.xlsx$/i.test(f.name)))throw Error('目前支持 .xlsx，请在 WPS 或 Excel 另存后再试');
  const kept=mode==='demo'?[]:isBase?inputs:[...inputs,...(base?[base]:[])];
  if(!isBase&&list.length+(mode==='demo'?0:inputs.length)>30)throw Error('最多添加 30 份回表');
  if([...kept,...list].reduce((n,f)=>n+(f.size||0),0)>30*1024*1024)throw Error('总文件大小超过 30 MB，请分批处理');
  const loaded=[];
  for(const f of list){
    try{
      const b=await Books.open(f.name,new Uint8Array(await f.arrayBuffer()));
      b.size=f.size;loaded.push(b);
    }catch(e){throw Error(f.name+' · '+e.message);}
  }
  if(mode==='demo')empty();
  invalidate();mode='real';
  if(isBase){
    base=loaded[0];
    $('sheet').innerHTML=base.sheets.map((s,i)=>opt(i,s.name)).join('');
    await selectSheet();
  }else{
    for(const b of loaded){
      const name=b.name;let n=2;
      while(inputs.some(f=>f.name===b.name))b.name=name.replace(/\.xlsx$/i,' ('+(n++)+').xlsx');
      inputs.push(b);
    }
  }
  filesUI();
  if(!base||!inputs.length) $('hint').textContent=base?'再添加收回的文件，即可开始核对。':'回表已就绪，请再选择原始底表。';
}
async function scan(){
  invalidate('正在按编号核对每个单元格…');
  if(!table||!inputs.length)return;
  const returns=[];
  let count=0;
  for(const b of inputs){
    const sheet=b.sheets.find(s=>s.name===table.sheet.name);
    if(!sheet){returns.push({error:'找不到同名工作表“'+table.sheet.name+'”'});continue;}
    if(b.date1904!==base.date1904){returns.push({error:'日期系统不一致，未合入'});continue;}
    try{
      const data=await Books.read(b,sheet);
      for(const cells of data.rows.values())count+=cells.size;
      returns.push(data);
    }catch(e){returns.push({error:e.message});}
    if(count>450000)throw Error('回表单元格总数超过 45 万，请分批处理');
  }
  out=Merge.run(table,returns,Number($('head').value),$('key').value,selected);
  active=unresolved()?'todo':out.alerts.length?'skip':'auto';
  page=0;query='';$('query').value='';$('pending').hidden=true;$('review').hidden=false;
  render();
}
function fieldsDialog(){
  const names=[...Merge.fields(table,Number($('head').value)).keys()].filter(k=>k!==$('key').value);
  show('选择允许修改的列',`<p>只合入勾选的字段。标识列固定不变，公式格始终保留。</p><div class="checks">${names.map(k=>`<label><input type="checkbox" value="${esc(k)}" ${selected.has(k)?'checked':''}>${esc(k)}</label>`).join('')}</div>${button('apply','应用并重新核对','btn primary wide')}`);
}
const categories={todo:'待确认',auto:'自动合入',done:'已处理',skip:'已跳过'};
const kind=x=>x.choice===null?'todo':x.options.length===1&&x.choice===0?'auto':'done';
function textValue(c){return c.value===''?'空白':c.value;}
function choiceBtn(x,index,c,i,desc){
  const string=textValue(c);
  return `<button class="choice ${x.choice===i?'selected':''}" data-idx="${index}" data-pick="${i}" aria-pressed="${x.choice===i}"><strong>${esc(string)}</strong><small>${esc(desc)}</small>${x.choice===i?icon('check',16):''}</button>`;
}
function line(x,i){
  const same=x.options.some((c,j)=>x.options.some((v,t)=>j!==t&&c.value===v.value));
  const types={text:'文本',n:'数字',b:'布尔',d:'日期'};
  const fields=x.options.map((c,j)=>choiceBtn(x,i,c,j,(same?types[c.type]+' · ':'')+c.refs.map(r=>fileName(r.source).replace(/\.xlsx$/i,'')+' · '+cellName(r)).join('、'))).join('');
  const canJoin=x.options.length>1&&x.options.every(c=>c.type==='text')&&x.options.map(c=>c.value).join('；').length<=32767;
  const opt=canJoin?`<button data-idx="${i}" data-pick="combine" class="link ${x.choice==='combine'?'chosen':''}">${x.choice==='combine'?'✓ 已合并文字':'合并文字'}</button>`:'';
  const result=Merge.pick(x);
  return `<div class="entry"><div class="position"><strong>${esc(x.id)}</strong><span>${esc(x.field)} · ${cellName(x)}</span></div>
    <div class="old"><span>${esc(textValue(x.before))}</span><button data-idx="${i}" data-pick="-1" class="link">${x.choice===-1?'✓ 已保留':'保留原值'}</button></div>
    <div class="choices">${fields}</div><div class="decision">${x.choice===null?'<span class="waiting">待选择</span>':`<strong>${esc(textValue(result||x.before))}</strong>`}${opt}
    ${kind(x)==='done'?`<button class="link" data-idx="${i}" data-pick="undo">撤销</button>`:''}</div></div>`;
}
function render(){
  if(!out)return;
  const counts={todo:0,auto:0,done:0,skip:out.alerts.length};
  out.items.forEach(x=>counts[kind(x)]++);
  $('rowCount').textContent='原表 '+out.rows+' 行 · '+out.items.length+' 个格子有变动';
  $('download').disabled=!!counts.todo||!out.items.length;
  $('request').disabled=!counts.todo;
  $('tabs').innerHTML=Object.keys(categories).map(k=>`<button data-tab="${k}" class="${k===active?'active':''}" aria-pressed="${k===active}">${categories[k]} <b>${counts[k]}</b></button>`).join('');
  const tips={todo:counts.todo?'同一格有不同改法。点击采用一个值，或保留原值。':'冲突已全部处理，可以导出。',auto:'只有一种改法的格子会自动合入。可逐格改回原值。',done:'这里是手动确认过的格子，可随时撤销。',skip:'以下内容不会写入原表。导出前请核查来源。'};
  $('notice').textContent=tips[active];
  const skip=active==='skip';
  const list=(skip?out.alerts:out.items).map((x,i)=>({x,i})).filter(({x})=>skip||kind(x)===active).filter(({x})=>{
    if(!query)return true;
    const content=skip?[x.id,x.field,x.msg,fileName(x.source)]:[x.id,x.field,cellName(x),x.before.value,...x.options.flatMap(c=>[c.value,...c.refs.map(r=>fileName(r.source))])];
    return content.join(' ').toLowerCase().includes(query);
  });
  const pages=Math.max(1,Math.ceil(list.length/perPage));
  page=Math.min(page,pages-1);
  const small=list.slice(page*perPage,(page+1)*perPage);
  const heads=skip?['来源文件','行号','标识与字段','跳过原因']:[$('key').value+' / 原位置','原表值','回填值及来源','合入结果'];
  const rows=small.map(({x,i})=>skip?`<div class="entry skip"><strong>${esc(fileName(x.source))}</strong><span>${x.row||'—'}</span><span>${esc([x.id,x.field].filter(Boolean).join(' · ')||'—')}</span><span>${esc(x.msg)}</span></div>`:line(x,i)).join('');
  $('grid').innerHTML=list.length?`<div class="entry head ${skip?'skip':''}">${heads.map(h=>'<span>'+esc(h)+'</span>').join('')}</div>${rows}`:
    `<div class="empty">${query?'没有符合条件的记录':active==='todo'?'所有冲突已确认，可到「已处理」查看或撤销。':'暂无记录'}</div>`;
  $('range').textContent='共 '+list.length+' 条';
  $('pageno').textContent=(page+1)+' / '+pages;
  document.querySelector('[data-a=prev]').disabled=page===0;
  document.querySelector('[data-a=next]').disabled=page>=pages-1;
}
