'use strict';
// Restricted, single-disk ZIP reader for ordinary XLSX. Copy untouched parts
// as compressed byte streams, avoiding recompression of images and media.
const Zip = (()=>{
  const decoder=new TextDecoder('utf-8',{fatal:true}),encoder=new TextEncoder();
  const bytes=(n)=>new Uint8Array(n);
  const view=(b)=>new DataView(b.buffer,b.byteOffset,b.byteLength);
  const table=Uint32Array.from({length:256},(_,c)=>{
    for(let i=0;i<8;i++) c=(c&1)?0xedb88320^(c>>>1):c>>>1;
    return c>>>0;
  });
  function crc(data){
    let c=0xffffffff;
    for(const byte of data)c=table[(c^byte)&255]^(c>>>8);
    return (c^0xffffffff)>>>0;
  }
  function open(data){
    const dv=view(data);
    const u16=o=>dv.getUint16(o,true),u32=o=>dv.getUint32(o,true);
    let tail=data.length-22;
    while(tail>=Math.max(0,data.length-65557) && u32(tail)!==0x06054b50)tail--;
    if(tail<0 || tail<data.length-65557)throw Error('请使用未加密的 .xlsx 工作簿');
    const n=u16(tail+10);
    if(!n||n>4000||u16(tail+4)||u16(tail+6))throw Error('不支持分卷或超大工作簿');
    let pos=u32(tail+16),expanded=0;
    const entries=new Map();
    for(let i=0;i<n;i++){
      if(u32(pos)!==0x02014b50)throw Error('压缩目录不完整');
      const flag=u16(pos+8),method=u16(pos+10),size=u32(pos+24),packed=u32(pos+20);
      const start=u32(pos+42),namelen=u16(pos+28);
      const name=decoder.decode(data.subarray(pos+46,pos+46+namelen));
      if(entries.has(name)||name.startsWith('/')||name.split('/').includes('..')||name.includes('\\'))throw Error('文件结构异常');
      if(flag&1||![0,8].includes(method)||u32(start)!==0x04034b50)throw Error('不支持此压缩方式或加密文件');
      if(/(^_xmlsignatures\/|vbaproject\.bin$)/i.test(name))throw Error('不修改已签名或含宏的工作簿');
      const at=start+30+u16(start+26)+u16(start+28);
      expanded+=size;
      if(at+packed>data.length || expanded>120*1024*1024)throw Error('工作簿过大或已损坏');
      entries.set(name,{name,method,size,crc:u32(pos+16),body:data.subarray(at,at+packed),time:u16(pos+12),date:u16(pos+14)});
      pos+=46+namelen+u16(pos+30)+u16(pos+32);
    }
    return entries;
  }
  async function text(entries,name){
    const e=entries.get(name);
    if(!e)throw Error('找不到工作簿部件 '+name);
    if(e.size>12*1024*1024)throw Error('单个数据表解压后超过 12 MB，请缩小范围');
    let raw=e.body;
    if(e.method===8){
      const stream=new Blob([e.body]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      raw=bytes(e.size);let offset=0;
      while(true){
        const {done,value}=await stream.read();
        if(done)break;
        if(offset+value.length>raw.length){await stream.cancel();throw Error('压缩长度异常');}
        raw.set(value,offset);offset+=value.length;
      }
      if(offset!==raw.length)throw Error('工作簿数据缺失');
    }
    if(e.size!==raw.length||crc(raw)!==e.crc)throw Error('工作簿校验失败');
    return decoder.decode(raw);
  }
  async function part(name,source){
    const raw=encoder.encode(source);
    const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return {name,method:8,size:raw.length,crc:crc(raw),body:new Uint8Array(await new Response(stream).arrayBuffer()),time:0,date:33};
  }
  async function write(entries,changes){
    const parts=new Map(entries);
    for(const [name,data] of changes)parts.set(name,await part(name,data));
    const local=[],catalog=[];let offset=0,length=0;
    for(const e of parts.values()){
      const name=encoder.encode(e.name);
      const h=bytes(30),d=view(h);
      d.setUint32(0,0x04034b50,true);d.setUint16(4,20,true);d.setUint16(6,2048,true);
      d.setUint16(8,e.method,true);d.setUint16(10,e.time,true);d.setUint16(12,e.date,true);
      d.setUint32(14,e.crc,true);d.setUint32(18,e.body.length,true);d.setUint32(22,e.size,true);
      d.setUint16(26,name.length,true);
      const c=bytes(46),v=view(c);c.set(h.subarray(4),6);
      v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint32(42,offset,true);
      local.push(h,name,e.body);catalog.push(c,name);
      offset+=h.length+name.length+e.body.length;length+=c.length+name.length;
    }
    const end=bytes(22),v=view(end);v.setUint32(0,0x06054b50,true);
    v.setUint16(8,parts.size,true);v.setUint16(10,parts.size,true);v.setUint32(12,length,true);v.setUint32(16,offset,true);
    return new Blob([...local,...catalog,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  return {open,text,write};
})();
