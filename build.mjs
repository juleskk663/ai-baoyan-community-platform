import fs from 'node:fs';
fs.mkdirSync('dist/server',{recursive:true});fs.mkdirSync('dist/.openai',{recursive:true});
const html=fs.readFileSync('index.html','utf8');const code=fs.readFileSync('worker/hiagent.js','utf8')+fs.readFileSync('worker/index.js','utf8');
fs.writeFileSync('dist/server/index.js','const PAGE='+JSON.stringify(html)+';\n'+code);
if(fs.existsSync('.openai/hosting.json'))fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Built campus Worker');

