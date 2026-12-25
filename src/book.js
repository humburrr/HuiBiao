const Books=(()=>{
  const all=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag));
  const first=(node,tag)=>node.getElementsByTagNameNS('*',tag)[0];
  const parse=raw=>{
    if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('不支持带外部声明的表格');
    const dom=new DOMParser().parseFromString(raw,'application/xml');
    if(first(dom,'parsererror'))throw Error('表格 XML 无法读取');
    return dom;
  };
  const serial=doc=>new XMLSerializer().serializeToString(doc);
  const xml=async(z,key)=>parse(await Zip.text(z,key));
  const words=node=>all(node,'t').filter(t=>t.parentElement.localName!=='rPh').map(t=>t.textContent).join('');
  const colNumber=name=>Array.from(name).reduce((n,l)=>26*n+l.charCodeAt(0)-64,0);
  function letters(n){let s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
  function coord(ref){
    const m=/^([A-Z]{1,3})([1-9]\d*)$/.exec(ref);
    if(!m)throw Error('无法识别单元格地址');
    return {col:colNumber(m[1]),row:Number(m[2])};
  }
  async function open(name,data){
    const z=Zip.open(data);
    const workbook=await xml(z,'xl/workbook.xml');
    const rels=await xml(z,'xl/_rels/workbook.xml.rels');
    const sheets=all(workbook,'sheet').flatMap(s=>{
      if(['hidden','veryHidden'].includes(s.getAttribute('state')))return [];
      const id=Array.from(s.attributes).find(a=>a.localName==='id')?.value;
      const rel=all(rels,'Relationship').find(r=>r.getAttribute('Id')===id);
      if(!rel || !rel.getAttribute('Type').endsWith('/worksheet'))return [];
      const path=rel.getAttribute('Target').replace(/^\/xl\//,'').replace(/^\.\//,'');
      return [{name:s.getAttribute('name'),path:'xl/'+path}];
    });
    if(!sheets.length)throw Error('没有可见的普通工作表');
    const strings=z.has('xl/sharedStrings.xml')?all(await xml(z,'xl/sharedStrings.xml'),'si').map(words):[];
    const date1904=['1','true'].includes(first(workbook,'workbookPr')?.getAttribute('date1904'));
    return {name,z,sheets,strings,date1904};
  }
  async function read(book,sheet){
    const dom=await xml(book.z,sheet.path);
    if(first(dom,'sheetProtection'))throw Error('工作表受保护，请使用可编辑的普通工作表');
    const rows=new Map(), ranges=[];
    for(const cell of all(dom,'mergeCell')){
      const [a,b]=cell.getAttribute('ref').split(':').map(coord);
      if(b)ranges.push([a,b]);
    }
    const nodes=all(first(dom,'sheetData'),'row');
    if(nodes.length>15000)throw Error('每张工作表最多 15,000 行');
    let total=0;
    for(const row of nodes){
      const n=Number(row.getAttribute('r')),cells=new Map();
      if(!Number.isInteger(n)||n<1||rows.has(n))throw Error('行号异常');
      for(const c of Array.from(row.children)){
        if(c.localName!=='c')continue;
        if(++total>150000)throw Error('单张表最多 15 万个单元格');
        const {col,row:rn}=coord(c.getAttribute('r'));
        if(rn!==n||cells.has(col))throw Error('单元格坐标异常');
        const f=first(c,'f'),v=first(c,'v')?.textContent??'';
        let value=v,type=c.getAttribute('t')||'n';
        if(f){
          type='formula';value='='+f.textContent;
          if(f.hasAttribute('ref')){
            const [a,b]=f.getAttribute('ref').split(':').map(coord);
            if(b)ranges.push([a,b]);
          }
        }
        else if(type==='s'){
          value=book.strings[Number(v)];
          if(value===undefined)throw Error('引用了不存在的共享文本');
          type='text';
        }else if(type==='inlineStr'||type==='str'){value=type==='str'?v:words(c);type='text';}
        else if(type==='n'&&v!==''&&!Number.isFinite(Number(v)))type='e';
        else if(!['n','b','d','e'].includes(type))type='e';
        cells.set(col,{type,value});
      }
      if(cells.size)rows.set(n,cells);
    }
    return {rows,ranges,sheet};
  }
  function writeCell(doc,node,edit){
    const value=edit.value;
    if(!['n','b','d','text'].includes(edit.type)||value.length>32767)throw Error('写入内容过长或数据类型不支持');
    for(const k of Array.from(node.children)) if(['f','v','is'].includes(k.localName))k.remove();
    const create=tag=>doc.createElementNS(doc.documentElement.namespaceURI,tag);
    const data=create(edit.type==='text'?'is':'v');
    node.setAttribute('t',edit.type==='text'?'inlineStr':edit.type);
    if(edit.type==='text'){
      const t=create('t');
      t.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
      t.textContent=value;
      data.append(t);
    }else data.textContent=value;
    node.insertBefore(data,node.firstChild);
  }
  async function exportBook(book,base,patches){
    const doc=await xml(book.z,base.sheet.path);
    const rows=new Map(all(first(doc,'sheetData'),'row').map(node=>[Number(node.getAttribute('r')),node]));
    for(const {row,col,pick} of patches){
      const target=rows.get(row);
      const place=letters(col)+row;
      const items=Array.from(target.children).filter(c=>c.localName==='c');
      let node=items.find(c=>c.getAttribute('r')===place);
      if(!node){
        node=doc.createElementNS(doc.documentElement.namespaceURI,'c');
        node.setAttribute('r',place);
        target.insertBefore(node,items.find(c=>coord(c.getAttribute('r')).col>col)||first(target,'extLst')||null);
      }
      if(first(node,'f'))throw Error('禁止覆盖公式 '+place);
      writeCell(doc,node,pick);
    }
    const wb=await xml(book.z,'xl/workbook.xml');
    const calc=first(wb,'calcPr');
    if(calc){calc.setAttribute('fullCalcOnLoad','1');calc.setAttribute('forceFullCalc','1');}
    return Zip.write(book.z,[[base.sheet.path,serial(doc)],['xl/workbook.xml',serial(wb)]]);
  }
  return {open,read,letters,exportBook};
})();
