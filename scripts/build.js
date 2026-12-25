'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,'src',f),'utf8').trim().replaceAll('\r\n','\n');
const js=['merge.js','zip.js','book.js','app.js','actions.js'].map(read).join('\n');
new (require('node:vm').Script)(js);
if(/<\/script/i.test(js))throw Error('Unexpected script terminator');
const html=read('page.html').replace('@@css@@',()=>read('style.css')).replace('@@data@@',()=>read('examples.json')).replace('@@js@@',()=>js)+'\n';
const target=path.join(dir,'index.html');
if(process.argv.includes('--check')){
  if(fs.readFileSync(target,'utf8').replaceAll('\r\n','\n')!==html)throw Error('Rebuild required');
}else fs.writeFileSync(target,html);
console.log('回表  |  '+Buffer.byteLength(html)+' bytes');
