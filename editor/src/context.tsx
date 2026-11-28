import {createContext,useContext} from 'react';
import type {Catalog,Collection,Document,Issue} from './model';
import type {StoryboardSession} from './storyboard';
export type UI={page:'storyboard';selected:string;storyboardPhase?:string;storyboardMinute?:number;storyboardInspect?:string};
export type EditorContext={storyboardSupported?:boolean;encountersSupported?:boolean;truthSupported?:boolean;storyboardSessions?:Map<string,StoryboardSession>;flushSave?:()=>Promise<boolean>;d:Document;catalog:Catalog;ui:UI;issues:Issue[];files:any[];change:(fn:(d:Document)=>void,group?:string)=>void;patch:(c:Collection,id:string,value:Record<string,any>)=>void;go:(patch:Partial<UI>)=>void;remove:(c:Collection,id:string)=>void;guard:(fn:()=>void,options?:{unmountsForm:boolean})=>void;setBuffer:(id:string,dirty:boolean)=>void;notify:(message:string)=>void;refreshFiles:()=>Promise<void>};
export const Context=createContext<EditorContext>(null!);
export const useEditor=()=>useContext(Context);
