'use strict';
const Merge=(()=>{
  const empty={type:'text',value:''};
  const norm=v=>String(v).trim().normalize('NFC');
  const valueId=c=>JSON.stringify([c.type,c.type==='n'?Number(c.value):c.value]);
  const columnNames=/^(工号|编号|学号|员工编号|门店编码|物料编码|门店编号|序号|订单号|编码|人员编号|商品编码|id|sku)$/i;
  function fields(table,n){
    const cols=new Map();
    for(const [col,c] of table.rows.get(n)||[]){
      const label=norm(c.value);
      if(!label)continue;
      if(cols.has(label))throw Error('表头“'+label+'”重复，请指定唯一的一行表头');
      if(c.type==='formula'||c.type==='e')throw Error('表头不能使用公式或错误值');
      cols.set(label,col);
    }
    if(cols.size<2)throw Error('第 '+n+' 行未找到有效的单行表头');
    if(cols.size>200)throw Error('当前最多支持 200 列');
    return cols;
  }
  function guess(table){
    let best=-1,guess=1;
    for(const [n,row] of table.rows){
      if(n>30)continue;
      const labels=[...row.values()].filter(c=>c.type==='text'&&c.value.trim());
      const score=labels.length+(labels.some(c=>columnNames.test(norm(c.value)))?300:0);
      if(score>best){best=score;guess=n;}
    }
    return guess;
  }
  function defaultKey(fields){
    return [...fields.keys()].find(k=>columnNames.test(k)&&k!=='序号')||fields.keys().next().value;
  }
  // Build a row index once for normal merged ranges. Extremely tall
  // ranges stay in a small separate list so their area is never expanded.
  const rangeIndex=new WeakMap();
  function protectedAt(table,row,col){
    if(!table.ranges.length)return false;
    if(!rangeIndex.has(table)){
      const rows=new Map(),tall=[];
      let size=0;
      for(const [a,b] of table.ranges){
        if(b.row-a.row>500){tall.push([a,b]);continue;}
        size+=b.row-a.row+1;
        if(size>300000||tall.length>1000)throw Error('合并区域过多，请先简化表格');
        for(let n=a.row;n<=b.row;n++){
          if(!rows.has(n))rows.set(n,[]);
          rows.get(n).push([a.col,b.col]);
        }
      }
      if(tall.length>1000)throw Error('合并区域过多，请先简化表格');
      rangeIndex.set(table,{rows,tall});
    }
    const {rows,tall}=rangeIndex.get(table);
    return !!rows.get(row)?.some(([lo,hi])=>col>=lo&&col<=hi)
      ||tall.some(([a,b])=>row>=a.row&&row<=b.row&&col>=a.col&&col<=b.col);
  }
  function index(table,column,header,source,alerts){
    const map=new Map();
    for(const [row,cells] of table.rows){
      if(row<=header)continue;
      const c=cells.get(column),id=norm(c?.value??'');
      if(!id||['formula','e'].includes(c.type)||protectedAt(table,row,column)){
        if([...cells.values()].some(x=>x.value.trim()))alerts.push({source,row,id:'',msg:'缺少有效标识或标识为公式、合并单元格，跳过该行'});
        continue;
      }
      if(c.type==='n'&&/^\d{16,}$/.test(id)) {
        alerts.push({source,row,id,msg:'数字编号超过 15 位，可能已丢失精度，请改用文本'});continue;
      }
      if(map.has(id)){
        if(source===-1)throw Error('原表标识“'+id+'”重复，请选择不重复的标识列');
        alerts.push({source,row,id,msg:'同一张回表有重复标识，相关行均跳过'});
        map.set(id,null);
      }else map.set(id,{row,cells});
    }
    return map;
  }
  function run(base,returns,header,key,selected){
    const fields0=fields(base,header),alerts=[],edits=new Map(),sources=[];
    if(!fields0.has(key))throw Error('请指定用于匹配的标识列');
    const original=index(base,fields0.get(key),header,-1,alerts);
    if(!original.size)throw Error('原表没有可匹配的记录');
    const names=[...fields0.keys()].filter(k=>k!==key&&(!selected||selected.has(k)));
    if(!names.length)throw Error('至少选择一个要合入的字段');
    let seen=0;
    for(const [source,table] of returns.entries()){
      const meta={matched:0,changed:0};
      sources.push(meta);
      if(table.error){alerts.push({source,msg:table.error});continue;}
      let head;
      try{head=fields(table,header);}catch(e){alerts.push({source,msg:e.message});continue;}
      if(!head.has(key)){alerts.push({source,msg:'找不到标识列“'+key+'”，跳过整表'});continue;}
      const extra=[...head.keys()].filter(k=>!fields0.has(k));
      if(extra.length)alerts.push({source,msg:'忽略新增列：'+extra.join('、')});
      const include=names.filter(k=>head.has(k));
      if(!include.length){alerts.push({source,msg:'没有同名的可合入字段'});continue;}
      const returned=index(table,head.get(key),header,source,alerts);
      for(const [id,entry] of returned){
        if(!entry)continue;
        const {row:sr,cells}=entry;
        const old=original.get(id);
        if(!old){alerts.push({source,row:sr,id,msg:'原表没有这个标识，未新增行'});continue;}
        meta.matched++;
        for(const field of include){
          const from=head.get(field),cell=cells.get(from);
          if(!cell || !cell.value.trim())continue;
          const col=fields0.get(field),row=old.row,before=old.cells.get(col)||empty;
          if(valueId(before)===valueId(cell))continue;
          const issue={source,row:sr,id,field};
          if(before.type==='formula'||cell.type==='formula'||cell.type==='e'||before.type==='e'){
            alerts.push({...issue,msg:'包含公式或错误值，维持原表'});continue;
          }
          if(protectedAt(base,row,col)||protectedAt(table,sr,from)){
            alerts.push({...issue,msg:'涉及合并区域或数组公式，维持原表'});continue;
          }
          if(cell.value.length>32767){alerts.push({...issue,msg:'文字过长，未写入'});continue;}
          const pos=row+':'+col;
          if(!edits.has(pos))edits.set(pos,{row,col,id,field,before,choices:new Map()});
          const choices=edits.get(pos).choices,k=valueId(cell);
          if(!choices.has(k))choices.set(k,{...cell,refs:[]});
          choices.get(k).refs.push({source,row:sr,col:from});
          meta.changed++;seen++;
          if(seen>50000)throw Error('有效改动超过 5 万条，请分批处理');
        }
      }
    }
    const items=Array.from(edits.values(),x=>{
      const options=[...x.choices.values()];
      return {row:x.row,col:x.col,id:x.id,field:x.field,before:x.before,options,choice:options.length===1?0:null};
    }).sort((a,b)=>(b.options.length>1)-(a.options.length>1)||a.row-b.row||a.col-b.col);
    return {items,alerts,sources,rows:original.size};
  }
  function pick(item){
    if(item.choice===null||item.choice===-1)return null;
    if(item.choice==='combine')return {type:'text',value:item.options.map(c=>c.value).join('；')};
    return item.options[item.choice];
  }
  return {fields,guess,defaultKey,run,pick};
})();
if(typeof module!=='undefined')module.exports=Merge;
