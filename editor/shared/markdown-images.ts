import {fromMarkdown} from 'mdast-util-from-markdown';
import type {Nodes} from 'mdast';

export function managedImageFiles(body:string,moduleId:string):string[] {
  const prefix='/api/modules/'+moduleId+'/files/';
  if (!body.includes(prefix)) return [];
  const tree=fromMarkdown(body);
  const definitions=new Map(tree.children.flatMap(n=>n.type==='definition'?[[n.identifier,n.url] as const]:[]));
  const files=new Set<string>();
  function visit(node:Nodes) {
    const url=node.type==='image'?node.url:node.type==='imageReference'?definitions.get(node.identifier):undefined;
    if (url?.startsWith(prefix)) files.add(url.slice(prefix.length));
    if ('children' in node) node.children.forEach(visit);
  }
  visit(tree);
  return [...files];
}
