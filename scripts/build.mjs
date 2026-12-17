import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';

await mkdir('dist',{recursive:true});
await build({entryPoints:['src/client.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:'dist/app.js',minify:true,legalComments:'eof'});
await copyFile('src/index.html','dist/index.html');
console.log('Built dist/index.html and dist/app.js. Vercel serves api/index.js separately.');
