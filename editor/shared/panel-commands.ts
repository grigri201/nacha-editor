import {z} from 'zod';
import {JsonFloat} from '../../packages/contracts/json-wire.js';

const number=(min:number,max:number)=>z.preprocess(value=>value instanceof JsonFloat?value.value:value,
  z.number().min(min).max(max)).meta({type:'number',minimum:min,maximum:max});
const coordinate=number(-1_000_000,1_000_000);
const minute=z.number().int().nonnegative();
export const navigationCommand=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('open'),module_id:z.string().uuid()}),
  z.strictObject({action:z.literal('home')}),
  z.strictObject({action:z.literal('phase'),phase_id:z.string().uuid()}),
  z.strictObject({action:z.literal('seek'),at_minute:minute}),
  z.strictObject({action:z.literal('select'),entity_id:z.string().uuid().nullable()}),
  z.strictObject({action:z.literal('pan'),x:coordinate,y:coordinate}),
  z.strictObject({action:z.literal('zoom'),scale:number(.01,2)}),
  z.strictObject({action:z.literal('fit')}),
  z.strictObject({action:z.literal('focus_dialogue')}),
  z.strictObject({action:z.literal('actor_offset'),actor_id:z.string().uuid(),location_id:z.string().uuid(),x:coordinate,y:coordinate}),
]);
export const playbackCommand=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('play'),at_minute:minute.optional()}),
  z.strictObject({action:z.literal('pause')}),z.strictObject({action:z.literal('resume')}),
  z.strictObject({action:z.literal('stop')}),
  z.strictObject({action:z.literal('choose'),branch:z.string().describe('使用提示中的选项，空字符串跳过')}),
]);
export const panelEditAction=z.enum(['flush','retry','undo','redo']);
export type NavigationCommand=z.infer<typeof navigationCommand>;
export type BoardNavigation=Exclude<NavigationCommand,{action:'home'|'open'}>;
export type PlaybackCommand=z.infer<typeof playbackCommand>;
export interface BoardControls{
  viewId:string;
  editing:boolean;
  state:()=>object;
  navigate:(command:BoardNavigation)=>void;
  playback:(command:PlaybackCommand)=>void;
}
