import {useId,useMemo,useState,type KeyboardEvent,type PropsWithChildren} from 'react';
import {useEditor} from './context';
import {attrs} from './model';

const tabs = [
  {key:'details',label:'详细信息'},
  {key:'attributes',label:'属性'},
  {key:'skills',label:'技能'},
] as const;
type ActorTab = typeof tabs[number]['key'];
type ActorStats = {
  attributes?:Record<string,number|string|null>;
  skills?:Record<string,number>;
};

function ActorStatList({initial,kind}:{initial?:ActorStats;kind:'attributes'|'skills'}) {
  const {catalog} = useEditor();
  const skillNames = useMemo(() => new Map<string,string>(
    (catalog.skills ?? []).map((skill:{code:string;name:string}) => [skill.code,skill.name])
  ),[catalog.skills]);
  const values = initial?.[kind] ?? {};
  const rows = kind === 'attributes'
    ? Object.entries(attrs).filter(([code]) => Object.hasOwn(values,code))
    : Object.keys(values).map(code => [code,skillNames.get(code) || code]);

  if (!rows.length) return <p className="sb-empty-label">{kind === 'attributes' ? '暂无属性' : '暂无技能'}</p>;
  return <dl className="sb-actor-stats">{rows.map(([code,label]) =>
    <div key={code}><dt>{label}</dt><dd>{values[code] ?? '不适用'}</dd></div>
  )}</dl>;
}

export function StoryboardActorTabs({initial,children}:PropsWithChildren<{initial?:ActorStats}>) {
  const id = useId();
  const [selected,setSelected] = useState<ActorTab>('details');

  function navigate(event:KeyboardEvent<HTMLButtonElement>,index:number) {
    let next:number;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const {key} = tabs[next];
    setSelected(key);
    document.getElementById(`${id}-tab-${key}`)?.focus();
  }

  return <>
    <div className="sb-actor-tabs" role="tablist" aria-label="角色信息">
      {tabs.map(({key,label},index) =>
        <button key={key} type="button" role="tab" id={`${id}-tab-${key}`} aria-controls={`${id}-panel-${key}`}
          aria-selected={key === selected} tabIndex={key === selected ? 0 : -1}
          onClick={() => setSelected(key)} onKeyDown={event => navigate(event,index)}>{label}</button>
      )}
    </div>
    {tabs.map(({key}) =>
      <section key={key} className="sb-inspector-body" role="tabpanel" id={`${id}-panel-${key}`}
        aria-labelledby={`${id}-tab-${key}`} hidden={key !== selected} tabIndex={0}>
        {key === 'details' ? children : key === selected && <ActorStatList initial={initial} kind={key}/>}
      </section>
    )}
  </>;
}
