import {rmSync, mkdirSync, cpSync, readdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
const paths=['index.html','booth.css','mark.svg','src','classic','LICENSE','PROVENANCE.json']
rmSync('dist',{recursive:true,force:true})
mkdirSync('dist')
for(const p of paths)cpSync(p,join('dist',p),{recursive:true,filter:s=>!/^classic\/(docs|tests|README)/.test(s.replaceAll('\\','/'))})
writeFileSync('dist/.nojekyll','')
console.log('Static site built in dist/')
