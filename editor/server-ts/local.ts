/** Local authoring composition; callers select the existing configured database. */
import { Store } from './store.js';
import { documentValidator } from './model.js';
import { authoringCatalog } from './catalog.js';
export function openEditorStore(path:string,now:()=>number = Date.now):Store {return new Store(path,documentValidator(authoringCatalog),now);}
