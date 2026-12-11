import {ACTION_MINUTES} from '../shared/action-timing.js';
/** Node SQLite editor store. Validation is mandatory and supplied by the authoring composition root. */
import { DatabaseSync,type SQLInputValue,type SQLOutputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { sha256 } from '../../packages/contracts/crypto.js';
import { encode,decode,type JsonValue } from '../../packages/contracts/codec.js';
import { object,list,text,type JsonObject } from '../../packages/contracts/json-data.js';
import { isObject } from '../../packages/contracts/contracts.js';
import { truth } from '../../packages/contracts/values.js';
import { COLLECTIONS,DEFAULT_START_LOCATION,Invalid,compatibleDocument,newModule } from './document.js';
import { IMAGE_TYPES } from './storyboard.js';
export const APP_ID = 0x45444954;
export const SCHEMA = `
CREATE TABLE modules(id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)), updated INTEGER NOT NULL);
CREATE TABLE records(module_id TEXT NOT NULL REFERENCES modules(id), id TEXT NOT NULL, collection TEXT NOT NULL, ordinal INTEGER NOT NULL, data TEXT NOT NULL CHECK(json_valid(data)), PRIMARY KEY(module_id,id));
CREATE TABLE refs(module_id TEXT NOT NULL, target TEXT NOT NULL, path TEXT NOT NULL, FOREIGN KEY(module_id,target) REFERENCES records(module_id,id) DEFERRABLE INITIALLY DEFERRED);
CREATE TABLE files(module_id TEXT NOT NULL REFERENCES modules(id), id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, pages TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(module_id,id));
CREATE INDEX records_order ON records(module_id,collection,ordinal);
CREATE INDEX refs_target ON refs(module_id,target);
`;
export interface Reference {target:string;path:string}
export interface Issue {path:string;message:string;code?:string}
export interface ImportedFileRecord {id:string;name:string;mime:string;size:number;sha256:string;pages:string[];status:string}
export type Validate = (doc:JsonObject,previous?:JsonObject,mode?:'preview') => {refs:Reference[];issues:Issue[]};
export const revision = (doc:JsonObject) => sha256(encode(doc,true));
const fileFields = 'module_id,id,name,mime,size,sha256,status';
const serialize = (value:JsonValue) => encode(value,false);
type Row = Record<string,SQLOutputValue>;
export class Store {
  readonly connection:DatabaseSync;
  constructor(readonly path:string,readonly validate:Validate,readonly now:()=>number = Date.now) {
    if (path !== ':memory:') mkdirSync(dirname(path),{recursive:true});
    const c = this.connection = new DatabaseSync(path);
    try {
      const app = c.prepare('PRAGMA application_id').get()!.application_id;
      const tables = c.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
      if (app !== APP_ID && (app || tables.length)) throw new Error('拒绝打开非 Editor 数据库');
      const version = c.prepare('PRAGMA user_version').get()!.user_version as number;
      if (version > 1) throw new Error('Editor 数据库版本高于应用版本');
      c.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
      if (version === 0) c.exec('BEGIN IMMEDIATE;'+SCHEMA+`PRAGMA application_id=${APP_ID}; PRAGMA user_version=1; COMMIT;`);
      c.exec('PRAGMA journal_mode=WAL');
    } catch(error) {c.close(); throw error;}
  }
  transaction<T>(callback:(c:DatabaseSync)=>T):T {
    const c = this.connection; c.exec('BEGIN IMMEDIATE');
    try {
      const result = callback(c);
      if (result && typeof (result as {then?:unknown}).then === 'function') throw new TypeError('Editor transaction callback must be synchronous');
      c.exec('COMMIT'); return result;
    } catch(error) {c.exec('ROLLBACK'); throw error;}
  }
  private all(sql:string,...params:SQLInputValue[]):Row[] {
    const stmt = this.connection.prepare(sql); stmt.setReadBigInts(true);
    return stmt.all(...params).map(r => Object.fromEntries(Object.entries(r).map(([k,v]) => [k,typeof v === 'bigint' && v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v])));
  }
  load(mid:string):JsonObject {
    const row = this.all('SELECT data FROM modules WHERE id=?',mid)[0]; if (!row) throw new Invalid('/id','模组不存在',404);
    const doc = object(decode(text(row.data))); for (const k of COLLECTIONS) doc[k] = [];
    for (const r of this.all('SELECT collection,data FROM records WHERE module_id=? ORDER BY ordinal',mid)) list(doc[text(r.collection)]).push(decode(text(r.data)));
    // Older drafts allowed shorter actions. Upgrade the read model without writing the draft.
    for(const cue of list(doc.storyboard_cues).map(object)){
      if(cue.kind==='action'&&typeof cue.duration_minutes==='number'&&Number.isInteger(cue.duration_minutes)&&cue.duration_minutes>=0&&cue.duration_minutes<ACTION_MINUTES)cue.duration_minutes=ACTION_MINUTES;
    }
    return compatibleDocument(doc);
  }
  listing():JsonObject[] {return this.all('SELECT data,updated FROM modules ORDER BY updated DESC').map(r => ({...object(decode(text(r.data))),updated:r.updated as number|bigint}));}
  private write(input:JsonObject,previous?:JsonObject) {
    const doc = compatibleDocument(input,previous),{refs,issues} = this.validate(doc,previous),mid = text(doc.id),c = this.connection;
    const assets = new Map(list(doc.assets).map(object).map(a => [a.id,a]));
    const file = (asset:JsonObject|undefined) => asset ? this.fileMetadata(mid,text(asset.file_id)) : undefined;
    for (const asset of assets.values()) if (!file(asset)) throw new Invalid('/assets','文件未上传或不属于本模组');
    const images={entities:{portrait_asset:'头像',scene_image_asset:'场景配图',item_image_asset:'物品图'},information:{image_asset:'信息配图'},actions:{image_asset:'行动配图'}};
    for (const [collection,fields] of Object.entries(images)) {
      for(const row of list(doc[collection]).map(object)) for(const [field,label] of Object.entries(fields)){
        if (!truth(row[field])) continue;
        const f=file(assets.get(row[field]));
        if (!f || !IMAGE_TYPES.has(text(f.mime))) throw new Invalid('/'+collection+'/'+text(row.id)+'/'+field,label+'必须是本模组受管图片');
      }
    }
    for (const source of list(doc.sources).map(object)) if (source.page != null) {
      const f = file(assets.get(source.asset)); if (!f || f.mime !== 'application/pdf') throw new Invalid('/sources','图片资料不使用 PDF 页码，请使用位置说明');
      const count = Number(this.all('SELECT json_array_length(pages) n FROM files WHERE module_id=? AND id=?',mid,text(f.id))[0]!.n); if (count && Number(source.page) > count) throw new Invalid('/sources','来源页码超出 PDF 页数');
    }
    const head = Object.fromEntries(Object.entries(doc).filter(([k]) => !(COLLECTIONS as readonly string[]).includes(k)));
    c.prepare('INSERT INTO modules VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated').run(mid,serialize(head),this.now());
    c.prepare('DELETE FROM refs WHERE module_id=?').run(mid); c.prepare('DELETE FROM records WHERE module_id=?').run(mid);
    const record = c.prepare('INSERT INTO records VALUES(?,?,?,?,?)');
    for (const collection of COLLECTIONS) for (const [ordinal,row] of list(doc[collection]).map(object).entries()) record.run(mid,text(row.id),collection,ordinal,serialize(row));
    const reference = c.prepare('INSERT INTO refs VALUES(?,?,?)'); for (const ref of refs) reference.run(mid,ref.target,ref.path);
    return {issues,saved_at:this.now(),revision:revision(doc)};
  }
  create(title:unknown,summary:unknown='',location:unknown=DEFAULT_START_LOCATION,opening:unknown=''):JsonObject {
    if (typeof title !== 'string' || typeof summary !== 'string' || typeof location !== 'string' || !title.trim() || !location.trim()) throw new Invalid('/title','请填写模组名称和首个地点');
    if (typeof opening !== 'string') throw new Invalid('/opening','开场正文必须是文本');
    const doc = newModule(title.trim(),summary,location.trim(),opening); this.transaction(() => this.write(doc)); return doc;
  }
  save(mid:string,doc:unknown,expectedRevision:string|null = null) {
    if (!isObject(doc) || doc.id !== mid) throw new Invalid('/id','不能改变模组身份');
    return this.transaction(() => {const previous = this.load(mid); if (expectedRevision !== null && expectedRevision !== revision(previous)) throw new Invalid('/revision','内容已被其他客户端修改，请刷新后重试',409); return this.write(doc as JsonObject,previous);});
  }
  importModule(input:JsonObject,importedFiles:ImportedFileRecord[]) {
    if (!isObject(input) || typeof input.id !== 'string') throw new Invalid('/id','模组标识不合法');
    const mid = input.id;
    return this.transaction(c => {
      if (this.all('SELECT 1 FROM modules WHERE id=?',mid).length) throw new Invalid('/id','模组标识已存在',409);
      // Satisfy files.module_id FK before validate/write; transaction rollback removes everything on failure.
      c.prepare('INSERT INTO modules VALUES(?,?,?)').run(mid,'{}',this.now());
      const insertFile = c.prepare('INSERT INTO files VALUES(?,?,?,?,?,?,?,?)');
      for (const f of importedFiles) insertFile.run(mid,f.id,f.name,f.mime,f.size,f.sha256,encode(f.pages,false),f.status);
      const saved = this.write(input);
      return {...saved,id:mid,title:text(input.title)};
    });
  }
  delete(mid:string,expectedRevision:string|null = null):{id:string;title:string} {
    return this.transaction(c => {
      const existing = this.load(mid);
      if (expectedRevision !== null && expectedRevision !== revision(existing)) throw new Invalid('/revision','内容已被其他客户端修改，请刷新后重试',409);
      c.prepare('DELETE FROM refs WHERE module_id=?').run(mid);
      c.prepare('DELETE FROM records WHERE module_id=?').run(mid);
      c.prepare('DELETE FROM files WHERE module_id=?').run(mid);
      c.prepare('DELETE FROM modules WHERE id=?').run(mid);
      return {id:mid,title:text(existing.title)};
    });
  }
  fileMetadata(mid:string,id:string):JsonObject|undefined {
    return this.all(`SELECT ${fileFields} FROM files WHERE module_id=? AND id=?`,mid,id)[0] as JsonObject|undefined;
  }
  fileSummaries(mid:string):JsonObject[] {
    return this.all(`SELECT ${fileFields},json_array_length(pages) page_count FROM files WHERE module_id=?`,mid) as JsonObject[];
  }
  matchingImages(mid:string,digest:string,mime:string):JsonObject[] {
    return this.all('SELECT id,name FROM files WHERE module_id=? AND sha256=? AND mime=?',mid,digest,mime) as JsonObject[];
  }
  filePage(mid:string,id:string,page:number):JsonObject {
    const valid=Number.isSafeInteger(page) && page>=1;
    const row=this.all(`SELECT ${fileFields},json_array_length(pages) page_count,json_extract(pages,?) text FROM files WHERE module_id=? AND id=?`,
      '$['+(valid?page-1:0)+']',mid,id)[0];
    if (!row) throw new Invalid('/file','资料不存在',404);
    if (!valid || page>Math.max(1,Number(row.page_count))) throw new Invalid('/page','页码超出范围');
    return {...row,page,text:row.text ?? ''} as JsonObject;
  }
  files(mid:string):JsonObject[] {return this.all('SELECT * FROM files WHERE module_id=?',mid).map(r => ({...r,pages:decode(text(r.pages))}) as JsonObject);}
  close():void {this.connection.close();}
}
