function request(){
  const groups=new Map();
  for(const item of out.items){
    if(item.choice!==null)continue;
    for(const c of item.options)for(const ref of c.refs){
      if(!groups.has(ref.source))groups.set(ref.source,[]);
      groups.get(ref.source).push('· '+item.id+' / '+item.field+'（'+cellName(ref)+'）填了「'+c.value+'」');
    }
  }
  if(!groups.size)return;
  show('按来源分发复核',`<p>每次只显示一个文件中尚未确认的回填值。复制前请核实收件人和内容。</p>
    <select aria-label="待复核文件" id="recipient">${[...groups].map(([i,rows])=>opt(i,fileName(i)+' · '+rows.length+' 项')).join('')}</select>
    <textarea class="review-copy" id="msg" aria-label="可编辑的复核消息"></textarea>
    <div class="foot">${button('close','返回')}${button('copy','复制本份消息','btn primary')}</div>`);
  function edit(){
    const k=Number($('recipient').value);
    $('msg').value=['你好，请帮忙复核「'+fileName(k)+'」中以下内容：',...groups.get(k),'请按编号回复最终值，若无误请回复“确认原填”。谢谢！'].join('\n');
    dialog.querySelector('[data-a=copy]').textContent='复制本份消息';
  }
  $('recipient').onchange=edit;edit();
}
async function copy(){
  const field=$('msg');
  let success=false;
  try{await navigator.clipboard.writeText(field.value);success=true;}
  catch{field.focus();field.select();try{success=document.execCommand('copy');}catch{}}
  dialog.querySelector('[data-a=copy]').textContent=success?'已复制':'已选中，请手动复制';
}
function audit(){
  const csv=[['状态','标识','字段','原位置','原值','本份回填','来源文件','来源位置','最终结果或说明']];
  for(const x of out.items){
    for(const c of x.options)for(const r of c.refs){
      csv.push([categories[kind(x)],x.id,x.field,cellName(x),x.before.value,c.value,fileName(r.source),cellName(r),
        x.choice===null?'待确认':(Merge.pick(x)||x.before).value]);
    }
  }
  for(const x of out.alerts) csv.push(['跳过',x.id,x.field,'','','',fileName(x.source),x.row,x.msg]);
  // Escape formula-like prefixes in spreadsheet-facing CSV fields.
  const quote=raw=>{
    let s=String(raw??'');
    if(/^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(s)||/^0\d/.test(s)||/^\d{15,}$/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  save(new Blob(['\uFEFF'+csv.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'回表核对清单.csv');
}
function confirmExport(){
  if(unresolved())return;
  const written=out.items.filter(x=>Merge.pick(x)).length;
  show('确认导出合并表',`<p>在「${esc(base.name)}」的副本中更新 <strong>${written}</strong> 格。手动保留原值 ${out.items.length-written} 格。</p>
  ${out.alerts.length?`<p class="warn">有 ${out.alerts.length} 条跳过记录，请确认这些内容不需要合入。</p>`:''}
  <div class="stats">${out.sources.map((v,i)=>`<div class="row"><span>${esc(fileName(i))}</span><small>匹配 ${v.matched} 行 · 提出 ${v.changed} 处修改</small></div>`).join('')}</div>
  <p>回表中的空白不会删除原值。输出保留底表其他工作表、隐藏内容及链接，请按原表保密级别使用。</p><div class="foot">${button(out.alerts.length?'look':'close',out.alerts.length?'查看跳过项':'返回')}${button('commit','下载 .xlsx','btn primary')}</div>`);
}
async function exportResult(){
  if(!out||unresolved())return;
  const patches=out.items.map(x=>({row:x.row,col:x.col,pick:Merge.pick(x)})).filter(x=>x.pick);
  const blob=await Books.exportBook(base,table,patches);
  save(blob,base.name.replace(/\.xlsx$/i,'')+'-合并.xlsx');
  dialog.close();toast('已生成合并副本，原文件未修改');
}
function switchTab(k){
  if(!out)return;
  active=k;page=0;query='';$('query').value='';render();
}
let deferred=null;
function guard(fn,msg,force=false){
  if(!force&&!out?.items.some(x=>kind(x)==='done'))return fn();
  deferred=fn;
  show('更换核对内容',`<p>${msg}。继续会清除本轮选择，未下载的结果将丢失。</p><div class="foot">${button('close','取消')}${button('confirm','确认继续','btn primary')}</div>`);
}
async function run(fn){
  if(busy)return;
  busy=true;
  $('error').textContent='';
  const main=document.querySelector('main');main.setAttribute('aria-busy','true');
  try{await fn();}
  catch(e){
    dialog.close();
    $('error').textContent=e.message||'处理失败，请检查工作簿格式';
    $('error').scrollIntoView({block:'nearest'});
  }finally{busy=false;main.removeAttribute('aria-busy');filesUI();}
}
const actions={
  base:()=>$('baseInput').click(), add:()=>$('returnInput').click(), close:()=>dialog.close(),
  help:explain,request,copy,scan:()=>guard(scan,'将按当前设置重新核对'),audit,save:confirmExport,commit:exportResult,
  look:()=>{dialog.close();switchTab('skip');},
  demo:()=>guard(demo,'即将切换到内置演示',mode==='real'),
  clear:()=>guard(empty,'即将清空所有已选文件',mode==='real'),
  confirm:()=>{dialog.close();const fn=deferred;deferred=null;return fn?.();},
  fields:fieldsDialog,
  apply:()=>{
    const next=new Set(Array.from(dialog.querySelectorAll('input:checked'),n=>n.value));
    if(!next.size){dialog.querySelector('p').textContent='请至少选择一列要合入的字段。';return;}
    dialog.close();
    return guard(()=>{selected=next;filesUI();return scan();},'将改变合入列');
  },
  tool:()=>save(new Blob([originalPage],{type:'text/html;charset=utf-8'}),'回表-离线工具.html'),
  prev:()=>{page=Math.max(0,page-1);render();},next:()=>{page++;render();}
};
function decide(btn){
  const x=out.items[Number(btn.dataset.idx)];
  const v=btn.dataset.pick;
  if(v==='combine'&&x.options.map(c=>c.value).join('；').length>32767)throw Error('文字总长超出单元格限制，请单选');
  x.choice=v==='combine'?v:v==='undo'?(x.options.length===1?0:null):Number(v);
  render();
  if(active==='todo'&&!unresolved()){
    switchTab('done');toast('所有冲突已处理，可在此复核');
  }
}
document.addEventListener('click',e=>{
  if(e.target===dialog){
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  }
  const btn=e.target.closest('button');
  if(!btn||btn.disabled||busy)return;
  const d=btn.dataset;
  if(d.tab)switchTab(d.tab);
  else if(d.pick!==undefined)run(()=>decide(btn));
  else if(d.remove!==undefined)run(()=>guard(()=>{
    inputs.splice(Number(d.remove),1);invalidate();filesUI();
  },'将移除这份回表'));
  else if(Object.hasOwn(actions,d.a))run(actions[d.a]);
});
for(const b of [true,false]){
  const input=$(b?'baseInput':'returnInput'),drop=$(b?'baseDrop':'retDrop');
  const load=files=>run(()=>guard(()=>upload(files,b),'将变更文件'));
  input.onchange=()=>{const a=[...input.files];input.value='';if(a.length)load(a);};
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag');};
  drop.ondragleave=()=>drop.classList.remove('drag');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');load([...e.dataTransfer.files]);};
}
for(const e of ['dragover','drop'])window.addEventListener(e,ev=>ev.preventDefault());
let settings={};
function remember(){
  for(const k of ['head','sheet','key'])settings[k]=$(k).value;
}
for(const name of ['sheet','head','key']){
  const el=$(name);
  el.addEventListener('focus',remember);
  el.addEventListener('change',()=>{
    const value=el.value;
    el.value=settings[name]??value;
    run(()=>guard(async()=>{
      el.value=value;
      if(name==='sheet')await selectSheet();
      else {if(name==='head')$('key').innerHTML='';columns(name==='head');}
      remember();
    },'将更改匹配方式'));
  });
}
$('query').oninput=e=>{page=0;query=e.target.value.trim().toLowerCase();render();};
if(typeof DecompressionStream==='undefined'||typeof CompressionStream==='undefined'){
  empty();$('error').textContent='浏览器不支持本机解压，请使用新版 Chrome 或 Edge。';
}else run(demo);
