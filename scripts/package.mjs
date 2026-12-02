import {copyFileSync,existsSync,mkdirSync,readFileSync,renameSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {basename,join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
const output=resolve('artifacts')
mkdirSync(output,{recursive:true})
function run(command,args,pipe=false) {
  const result=spawnSync(command,args,{stdio:pipe?['inherit','pipe','inherit']:'inherit',encoding:'utf8'})
  if(result.error) throw result.error
  if(result.status!==0) process.exit(result.status ?? 1)
  return result.stdout
}
const packed=JSON.parse(run(process.execPath,[process.env.npm_execpath,'pack','./plugin','--json','--pack-destination',output],true))
const archive=join(output,`nacha-v${packed[0].version}.tgz`)
renameSync(join(output,packed[0].filename),archive)
console.log(archive)
if(process.argv.includes('--install')) {
  const bundled='/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'
  const cli=process.env.DSH_CLI || (process.platform==='darwin' && existsSync(bundled)?bundled:'dsh')
  // A local file dependency must have a new path when a build changes in place.
  const digest=createHash('sha256').update(readFileSync(archive)).digest('hex')
  const directory=join(output,digest)
  mkdirSync(directory,{recursive:true})
  const installFile=join(directory,basename(archive))
  if(!existsSync(installFile)) copyFileSync(archive,installFile)
  run(cli,['plugin','--profile','desktop','add',installFile])
}
