import {z} from 'zod';
import {encode,type JsonValue} from '../../packages/contracts/codec.js';

export interface ToolResult {
  content: Array<{type:'text';text:string} | {type:'image';mimeType:string;data:string}>;
}
export function toolResult(value:unknown):ToolResult {
  return {content:[{type:'text',text:encode(value as JsonValue,false)}]};
}
type ToolOptions<S extends z.ZodRawShape> = {
  description:string;
  inputSchema?:S;
  annotations?:{readOnlyHint:boolean;destructiveHint:boolean;openWorldHint:boolean};
};
export class ToolRegistry {
  readonly entries=new Map<string,{
    description:string;
    parameters:Record<string,unknown>;
    run:(args:unknown)=>Promise<ToolResult>;
  }>();
  registerTool<S extends z.ZodRawShape>(name:string,options:ToolOptions<S>,
    execute:(args:z.output<z.ZodObject<S>>)=>Promise<ToolResult>) {
    if (this.entries.has(name)) throw Error('重复注册工具 '+name);
    const schema=z.object(options.inputSchema ?? {} as S).strict();
    const parameters=z.toJSONSchema(schema,{io:'input',unrepresentable:'any'});
    this.entries.set(name,{description:options.description,parameters,run:async args=>execute(schema.parse(args))});
  }
}
