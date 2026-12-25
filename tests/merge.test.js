'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../src/merge');
const cell=v=>typeof v==='object'?v:{type:typeof v==='number'?'n':'text',value:String(v)};
function sheet(...rows){
  return {rows:new Map(rows.map((row,i)=>[i+1,new Map(row.map((v,j)=>[j+1,cell(v)]))])),ranges:[]};
}
const h=['工号','姓名','数量','备注'];
const t=sheet(h,['001','陈明',5,'甲'],['002','周元',8,'乙']);
const calc=(...returns)=>M.run(t,returns,1,'工号');
test('行列乱序、只回一部分行，原值不能覆盖新值',()=>{
  const a=sheet(['数量','工号'],[0,'002'],[6,'001']);
  const b=sheet(h,['001','陈明',5,'甲']);
  const out=calc(b,a);
  assert.deepEqual(out.items.map(x=>[x.row,x.col,M.pick(x).value]),[[2,3,'6'],[3,3,'0']]);
});
test('重复新值合一次，来源要留全，空白不清除',()=>{
  const a=sheet(h,['001','陈明',7,'']);
  const r=calc(a,a);
  assert.equal(r.items.length,1);
  assert.equal(r.items[0].options[0].refs.length,2);
});
test('不同回表冲突可保留、选择或拼接',()=>{
  const a=sheet(h,['001','陈明',5,'一']);
  const b=sheet(h,['001','陈明',5,'二']);
  const [x]=calc(a,b).items;
  assert.equal(x.choice,null);
  x.choice=1;assert.equal(M.pick(x).value,'二');
  x.choice=-1;assert.equal(M.pick(x),null);
  x.choice='combine';assert.equal(M.pick(x).value,'一；二');
});
test('原表主键重复阻断，回表重复或无对应项跳过',()=>{
  const bad=sheet(h,['001','张',7],['001','李',9],['003','周',1]);
  assert.throws(()=>M.run(bad,[t],1,'工号'),/重复/);
  assert.equal(calc(bad).items.length,0);
  assert.equal(calc(bad).alerts.length,2);
  assert.throws(()=>M.fields(sheet(['x','x']),1),/重复/);
});
test('公式和合并区域保护，数字与文本不自动等同',()=>{
  const a=sheet(h,['001','陈明',{type:'formula',value:'=1+1'},'新'],['002','周元','8','']);
  a.ranges=[[{row:2,col:4},{row:2,col:5}]];
  const out=calc(a);assert.equal(out.alerts.length,2);
  assert.equal(out.items.length,1);assert.equal(M.pick(out.items[0]).type,'text');
});
test('只合入勾选的字段，绝不自动去掉前导零',()=>{
  const a=sheet(h,['001','张',0,'好'],['1','周',9,'']);
  const r=M.run(t,[a],1,'工号',new Set(['数量']));
  assert.equal(r.items.length,1);assert.equal(r.alerts.length,1);assert.equal(r.items[0].field,'数量');
});
test('随机重排 500 次，对照独立生成的预期坐标和值',()=>{
  let seed=8611;
  const rand=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
  function shuffle(a){for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
  for(let round=0;round<500;round++){
    const list=Array.from({length:16},(_,i)=>['ID'+i,'同名',i,'']);
    const master=sheet(h,...list);
    const expected=new Map();
    const returns=Array.from({length:4},()=>{
      const order=shuffle([0,1,2,3]);
      const rows=shuffle(list.map((row,i)=>{
        const n=rand(12);
        const v=n%4?n:row[2];
        if(v!==i){
          if(!expected.has(i+2))expected.set(i+2,new Set());
          expected.get(i+2).add(v);
        }
        return order.map(j=>j===2?v:row[j]);
      }));
      return sheet(order.map(j=>h[j]),...rows);
    });
    const {items}=M.run(master,returns,1,'工号');
    assert.equal(items.length,expected.size);
    for(const x of items){
      assert.equal(x.col,3);
      assert.deepEqual(new Set(x.options.map(c=>Number(c.value))),expected.get(x.row));
      assert.equal(x.choice===null,expected.get(x.row).size>1);
    }
  }
});
