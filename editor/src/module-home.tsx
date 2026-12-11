import type {PropsWithChildren, ReactNode} from 'react';
import {BookOpen, Clock, Cube, Plus, UploadSimple, WarningCircle} from '@phosphor-icons/react';
import {Button} from './controls';
import type {EditorTheme} from './editor-theme';
import type {Document} from './model';

export type ModuleListItem = Pick<Document, 'id' | 'title' | 'summary'> & {updated:number};

type HomeProps = PropsWithChildren<{
  theme:EditorTheme;
  editorChrome:ReactNode;
  modules:ModuleListItem[];
  loaded:boolean;
  available:boolean;
  busy:boolean;
  error:string;
  onCreate:()=>void;
  onImport?:()=>void;
  onOpen:(id:string)=>void;
}>;

const updateFormat = new Intl.DateTimeFormat('zh-CN', {
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false,
});

function BookCover({title}:{title:string}) {
  return <span className="module-book">
    <svg viewBox="0 0 180 232" fill="none" aria-hidden="true" focusable="false">
      <path d="M4 15 15 7h155l7 5v210a4 4 0 0 1-4 4H16c-7 0-12-5-12-12Z"
        fill="var(--book-spine)" stroke="var(--book-edge)"/>
      <path d="M15 8h150l8 6v207H16c-5 0-9-3-9-7s4-7 9-7Z" fill="var(--book-paper)"/>
      <path d="M169 13v200l-3 3H16m155-201v202l-2 2H17" stroke="var(--book-page-line)" strokeWidth=".8"/>
      <path d="M131 210h11v21l-5.5-4-5.5 4Z" fill="var(--book-ribbon)"/>
      <path d="M15 2h150a3 3 0 0 1 3 3v204a3 3 0 0 1-3 3H16c-6 0-10 2-12 6V14C4 7 8 2 15 2Z"
        fill="var(--book-cover)" stroke="var(--book-edge)"/>
      <path d="M15 2h6v210h-5c-6 0-10 2-12 6V14C4 7 8 2 15 2Z" fill="var(--book-spine)"/>
      <path d="M23 4v205" stroke="currentColor" opacity=".45"/>
      <g stroke="currentColor">
        <path d="M39 13h110l8 8v172l-8 8H39l-8-8V21Z" opacity=".75"/>
        <path d="M36 31v-8l5-5h10m85 0h11l5 5v8M6 29l12-2m-12 5 12-2m-12 153 12-2m-12 5 12-2"/>
        <path d="M72 180h14m16 0h14m-22-4 4 4-4 4-4-4Z"/>
      </g>
    </svg>
    <strong className="module-title">{title}</strong>
  </span>;
}

function ModuleEntry({item, archive, busy, onOpen}:{
  item:ModuleListItem; archive:boolean; busy:boolean; onOpen:HomeProps['onOpen'];
}) {
  const title = item.title || '未命名模组';
  const updated = new Date(item.updated);
  const summaryId = 'home-summary-'+item.id;
  const updatedId = 'home-updated-'+item.id;
  return <li>
    <button type="button" className="module-card" aria-label={'打开模组 '+title} title={title}
      aria-describedby={item.summary ? summaryId+' '+updatedId : updatedId}
      disabled={busy} onClick={()=>onOpen(item.id)}>
      {archive ? <BookCover title={title}/> : <>
        <Cube size={24} aria-hidden="true" focusable="false"/>
        <strong className="module-title">{title}</strong>
      </>}
      <span className="module-updated">
        {archive && <Clock size={13} aria-hidden/>}
        <time id={updatedId} dateTime={updated.toISOString()} title={'最后更新于 '+updated.toLocaleString('zh-CN')}>{updateFormat.format(updated)}</time>
      </span>
      {item.summary && <span className="module-summary" id={summaryId}>{item.summary}</span>}
    </button>
  </li>;
}

export function ModuleHome({theme, editorChrome, modules, loaded, available, busy, error, onOpen, onCreate, onImport, children}:HomeProps) {
  const archive = theme === 'coc';
  const EmptyIcon = archive ? BookOpen : Cube;
  return <div className={'module-home '+(archive ? 'home-archive' : 'home-workspace')}>
    <header className="sb-masthead home-masthead">{editorChrome}</header>
    <main className="home-main" aria-label="模组首页">
      <div className="home-catalog-tools">
        {archive && modules.length > 0 && <div className="archive-catalog-head">
          <h1>模组目录</h1><span>最近更新优先</span>
        </div>}
        {onImport && <Button icon={UploadSimple} disabled={!available || busy} onClick={onImport}>导入模组</Button>}
        <Button icon={Plus} variant="primary" disabled={!available || busy} onClick={onCreate}>创建模组</Button>
      </div>
      {error && <p className="home-error error" role="alert"><WarningCircle size={18} aria-hidden/>{error}</p>}
      {modules.length > 0 && <section className="home-catalog" aria-label="模组目录">
        <ul className="module-grid">
          {modules.map(item=><ModuleEntry key={item.id} item={item} archive={archive} busy={busy} onOpen={onOpen}/>)}
        </ul>
      </section>}
      {!loaded && <p className="home-state" role="status">正在加载模组…</p>}
      {available && !modules.length && <div className="home-state">
        <EmptyIcon size={36} weight="light" aria-hidden/><p>暂无模组</p>
      </div>}
    </main>
    {children}
  </div>;
}
