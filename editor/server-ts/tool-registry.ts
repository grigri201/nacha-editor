import {z} from 'zod';
import {encode,type JsonValue} from '../../packages/contracts/codec.js';

export interface ToolResult {
  content: Array<{type:'text';text:string} | {type:'image';mimeType:string;data:string}>;
}
export function toolResult(value:unknown):ToolResult {
  return {content:[{type:'text',text:encode(value as JsonValue,false)}]};
}
export interface ToolAnnotations {
  readOnlyHint:boolean;
  destructiveHint:boolean;
  openWorldHint:boolean;
}
type ToolOptions<S extends z.ZodRawShape> = {
  description:string;
  inputSchema?:S;
  mcp?:{
    description?:string;
    inputSchema:(native:z.ZodObject<S>)=>z.ZodObject;
  };
  annotations?:ToolAnnotations;
};
export class ToolRegistry {
  readonly entries=new Map<string,{
    description:string;
    parameters:Record<string,unknown>;
    mcp?:{description:string;parameters:Record<string,unknown>};
    annotations?:ToolAnnotations;
    run:(args:unknown)=>Promise<ToolResult>;
  }>();
  registerTool<S extends z.ZodRawShape>(name:string,options:ToolOptions<S>,
    execute:(args:z.output<z.ZodObject<S>>)=>Promise<ToolResult>) {
    if (this.entries.has(name)) throw Error('重复注册工具 '+name);
    const schema=z.object(options.inputSchema ?? {} as S).strict();
    const parameters=(input:z.ZodObject)=>z.toJSONSchema(input,{io:'input',unrepresentable:'any'});
    const mcp=options.mcp && {
      description:options.mcp.description ?? options.description,
      parameters:parameters(options.mcp.inputSchema(schema)),
    };
    this.entries.set(name,{
      description:options.description,parameters:parameters(schema),
      ...(mcp?{mcp}:{}),...(options.annotations?{annotations:options.annotations}:{}),
      run:async args=>execute(schema.parse(args)),
    });
  }
}
