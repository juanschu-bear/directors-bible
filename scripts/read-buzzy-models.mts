import {BuzzyConnector} from '../lib/buzzy/connector'
import {writeFile} from 'node:fs/promises'
try{
 const raw=await new BuzzyConnector(process.env.IMPORT_USER_ID!).call('list_model',{})
 await writeFile('.env.buzzy-models.json',JSON.stringify(raw,null,2),{mode:0o600})
 console.log('Live list_model through guarded Anthropic MCP connector succeeded. Shape:',Array.isArray(raw)?`array(${raw.length})`:Object.keys(raw as object))

}catch(e){console.log('Live model read failed:',e instanceof Error?e.message:'unknown');process.exitCode=1}
