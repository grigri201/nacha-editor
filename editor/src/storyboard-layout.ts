import {CARD_WIDTH,GRID,LOCATION_HEIGHT,LOCATION_WIDTH,LOCATION_WITH_NAME_HEIGHT,OBJECT_HEIGHT,OBJECT_WIDTH,currentArrival,type indexCues,type NodeView,type Point} from './storyboard-model';

const CARD_GAP=30, GROUP_GAP=120;
type Body=Point&{width:number;height:number};
export type ActorOffsets=Record<string,Record<string,Point>>;
type Member={id:string;width:number;height:number;minute:number;order:number;offset?:Point;labelSpace?:{width:number;height:number}};
type Circle=Point&{radius:number};
type PlacedGroup=Circle&{reach:number};

/** The location is fixed at the origin. Springs pull the cards in until their padded rectangles touch. */
function clusterCards(members:Member[],locationHeight:number){
 const label:Body={x:0,y:(locationHeight-LOCATION_HEIGHT)/2,width:LOCATION_WIDTH,height:locationHeight};
 const cards:Body[]=members.map(({width,height,offset},i)=>{
  const angle=Math.PI+i*Math.PI*(3-Math.sqrt(5)),radius=180*Math.sqrt(i+1);
  return {x:offset?.x??Math.cos(angle)*radius,y:offset?.y??Math.sin(angle)*radius,width,height};
 });
 function repel(card:Body,other:Body,share:number,gapX=CARD_GAP,gapY=CARD_GAP){
  const dx=card.x-other.x,dy=card.y-other.y;
  const overlapX=(card.width+other.width)/2+gapX-Math.abs(dx);
  const overlapY=(card.height+other.height)/2+gapY-Math.abs(dy);
  if(overlapX<=0||overlapY<=0)return 0;
  const axis=overlapX<overlapY?'x':'y',overlap=Math.min(overlapX,overlapY);
  const push=(card[axis]>=other[axis]?1:-1)*overlap;
  card[axis]+=push*share;
  other[axis]-=push*(1-share);
  return overlap;
 }
 for(let step=0;step<120;step++){
  const attraction=Math.max(0,1-step/65)*.09;
  let overlap=0;
  for(const [i,card] of cards.entries()){
   const offset=members[i].offset;
   card.x+=((offset?.x??0)-card.x)*attraction;card.y+=((offset?.y??0)-card.y)*attraction;
  }
  for(let i=0;i<cards.length;i++){
   for(let j=0;j<i;j++){
    const share=Boolean(members[i].offset)===Boolean(members[j].offset)?.5:members[i].offset?0:1;
    overlap=Math.max(overlap,repel(cards[i],cards[j],share));
   }
   const space=members[i].labelSpace;
   overlap=Math.max(overlap,repel(cards[i],label,1,space?.width,space?.height));
  }
  if(!attraction&&overlap<.25)break;
 }
 return cards;
}

/** Find the nearest clear point along a ray, including chains of overlapping exclusion circles. */
function clearDistance(origin:Point,direction:Point,obstacles:Circle[]){
 const intervals=[];
 for(const obstacle of obstacles){
  const dx=obstacle.x-origin.x,dy=obstacle.y-origin.y;
  const along=dx*direction.x+dy*direction.y,across=dx*direction.y-dy*direction.x;
  if(Math.abs(across)>=obstacle.radius)continue;
  const half=Math.sqrt(obstacle.radius**2-across**2);
  if(along+half>0)intervals.push({start:along-half,end:along+half});
 }
 intervals.sort((a,b)=>a.start-b.start);
 let travel=0;
 for(const interval of intervals){
  if(interval.start>travel)break;
  travel=Math.max(travel,interval.end+1);
 }
 return travel;
}

function spaceLocation(anchor:Point,obstacles:Circle[]):Point{
 const collision=obstacles.find(o=>Math.hypot(anchor.x-o.x,anchor.y-o.y)<o.radius);
 if(!collision)return anchor;
 const away=Math.atan2(anchor.y-collision.y,anchor.x-collision.x);
 let best=Infinity,point=anchor;
 for(let i=0;i<24;i++){
  const angle=away+i*Math.PI/12,direction={x:Math.cos(angle),y:Math.sin(angle)};
  const travel=clearDistance(anchor,direction,obstacles);
  if(travel<best-.01){best=travel;point={x:anchor.x+direction.x*travel,y:anchor.y+direction.y*travel};}
 }
 return point;
}

export function layoutStoryboard(nodes:NodeView[],index:ReturnType<typeof indexCues>,minute:number,cueOrder:Map<string,number>,heights:Record<string,number>,locationHeights:Record<string,number>,offsets:ActorOffsets={},labelSpace?:(id:string,location:string)=>Member['labelSpace']){
 const visible=nodes.filter(n=>!n.node.hidden);
 const locations=visible.filter(n=>n.entity.kind==='location');
 const groups=new Map(locations.map(n=>[n.entity.id,[] as Member[]]));
 const destinations=new Map<string,string>(),positions=new Map<string,Point>();
 const freeCards:Circle[]=[],placed:PlacedGroup[]=[];
 for(const {entity,node,object} of visible){
  if(object){
   const anchor=object.links.find(link=>groups.has(link.location))?.location;
   if(anchor){
    groups.get(anchor)!.push({id:object.id,width:OBJECT_WIDTH,height:OBJECT_HEIGHT,minute:Infinity,order:0,offset:offsets[object.id]?.[anchor],labelSpace:labelSpace?.(object.id,anchor)});
    destinations.set(object.id,anchor);
   }
   continue;
  }
  if(entity.kind!=='actor')continue;
  const arrival=currentArrival(index,node.id,minute),group=arrival?.location&&groups.get(arrival.location);
  const height=heights[entity.id]??300;
  if(arrival?.location&&group){
   group.push({id:entity.id,width:CARD_WIDTH,height,offset:offsets[entity.id]?.[arrival.location],minute:arrival.at_minute,order:cueOrder.get(arrival.id)??0,labelSpace:labelSpace?.(entity.id,arrival.location)});
   destinations.set(entity.id,arrival.location);
  }else{
   freeCards.push({x:node.position.x+CARD_WIDTH/2,y:node.position.y+height/2,radius:Math.hypot(CARD_WIDTH,height)/2});
  }
 }
 for(const {entity,node} of locations){
  const members=groups.get(entity.id)!.sort((a,b)=>a.minute-b.minute||a.order-b.order);
  const locationHeight=locationHeights[entity.id]??LOCATION_WITH_NAME_HEIGHT;
  const cards=clusterCards(members,locationHeight);
  const labelRadius=Math.hypot(LOCATION_WIDTH/2,locationHeight-LOCATION_HEIGHT/2);
  let radius=labelRadius,reach=0;
  for(const card of cards){
   reach=Math.max(reach,Math.hypot(card.x,card.y));
   radius=Math.max(radius,Math.hypot(Math.abs(card.x)+card.width/2,Math.abs(card.y)+card.height/2));
  }
  // Keep every member closer to its own location, even beside a nearly empty group.
  const obstacles:Circle[]=placed.map(o=>({...o,radius:Math.max(6*GRID,Math.max(radius+o.radius,2*reach,2*o.reach)+GROUP_GAP)}));
  // Only exclude the actual occupied parts of this group around a free card.
  for(const free of freeCards){
   obstacles.push({...free,radius:free.radius+labelRadius+CARD_GAP});
   for(const card of cards)obstacles.push({...free,x:free.x-card.x,y:free.y-card.y,radius:free.radius+Math.hypot(card.width,card.height)/2+CARD_GAP});
  }
  const center=spaceLocation(node.position,obstacles);
  placed.push({...center,radius,reach});positions.set(entity.id,center);
  cards.forEach((card,i)=>positions.set(members[i].id,{x:center.x+card.x-card.width/2,y:center.y+card.y-card.height/2}));
 }
 return {positions,destinations};
}

type Bounds=Point&{width:number;height:number};
export function nodeBounds(n:NodeView,point:Point,actorHeight:number,locationHeight:number):Bounds{
 if(n.object)return {...point,width:OBJECT_WIDTH,height:OBJECT_HEIGHT};
 if(n.entity.kind==='actor')return {...point,width:CARD_WIDTH,height:actorHeight};
 return {x:point.x-LOCATION_WIDTH/2,y:point.y-LOCATION_HEIGHT/2,width:LOCATION_WIDTH,height:locationHeight};
}
const BUBBLE_WIDTH=246,BUBBLE_SPACE=246,SPEECH_GAP=16;
function nearestSpace(x:number,y:number,width:number,height:number,occupied:Bounds[],gap=SPEECH_GAP):Point{
 // At each obstacle edge, find the closest free horizontal span to the original cards.
 const ys=new Set([y,...occupied.flatMap(b=>[b.y-height-gap,b.y+b.height+gap])]);
 let best={x,y},distance=Infinity;
 for(const top of ys){
  const dy=top-y;
  if(dy*dy>=distance)continue;
  const barriers=occupied.filter(b=>top<b.y+b.height+gap&&top+height+gap>b.y)
   .map(b=>[b.x-width-gap,b.x+b.width+gap]).sort((a,b)=>a[0]-b[0]);
  let left=x,right=x;
  for(const [a,b] of barriers)if(right>a&&right<b)right=b;
  for(let i=barriers.length-1;i>=0;i--){const [a,b]=barriers[i];if(left>a&&left<b)left=a;}
  const candidate=x-left<right-x?left:right;
  const cost=(candidate-x)**2+dy*dy;
  if(cost<distance){distance=cost;best={x:candidate,y:top};}
 }
 return best;
}

/** Keep the caption on its segment when possible. In a crowded cluster, bend the line through a clear spot. */
export function placeRelationCaption(line:{from:Point;to:Point;middle:Point;d:string},captions:string[],occupied:Bounds[]){
 if(!captions.length)return line;
 const width=Math.max(...captions.map(s=>Array.from(s).length))*12+8,height=captions.length*16;
 const left=width/2,top=height/2+9,gap=6;
 for(const t of [.5,.4,.6,.3,.7,.2,.8,.1,.9,0,1]){
  const middle={x:line.from.x+(line.to.x-line.from.x)*t,y:line.from.y+(line.to.y-line.from.y)*t};
  const x=middle.x-left,y=middle.y-top;
  if(occupied.some(b=>x<b.x+b.width+gap&&x+width+gap>b.x&&y<b.y+b.height+gap&&y+height+gap>b.y))continue;
  occupied.push({x,y,width,height});return {...line,middle};
 }
 const free=nearestSpace(line.middle.x-left,line.middle.y-top,width,height,occupied,gap);
 occupied.push({...free,width,height});
 const middle={x:free.x+left,y:free.y+top};
 return {...line,middle,d:`M ${line.from.x} ${line.from.y} L ${middle.x} ${middle.y} L ${line.to.x} ${line.to.y}`};
}

export function arrangeConversations(base:Map<string,Point>,nodes:NodeView[],groups:ReadonlyArray<{members:string[]}>,
 locations:Map<string,string>,heights:Record<string,number>,locationHeights:Record<string,number>){
 if(!groups.length)return base;
 const visible=nodes.filter(n=>!n.node.hidden);
 const actors=new Map(visible.filter(n=>n.entity.kind==='actor').map(n=>[n.entity.id,base.get(n.entity.id)??n.node.position]));
 const assigned=new Set<string>(),parties:string[][]=[];
 for(const group of groups){
  const places=new Map<string,string[]>();
  for(const id of group.members){
   if(!actors.has(id)||assigned.has(id))continue;
   assigned.add(id);
   const place=locations.get(id)??'',peers=places.get(place)??[];
   peers.push(id);places.set(place,peers);
  }
  parties.push(...places.values());
 }
 const positions=new Map(base),occupied:Bounds[]=[];
 for(const n of visible){
  const {node,entity}=n;
  if(assigned.has(entity.id))continue;
  const pos=base.get(entity.id)??node.position;
  occupied.push(nodeBounds(n,pos,heights[entity.id]??300,locationHeights[entity.id]??LOCATION_WITH_NAME_HEIGHT));
 }
 for(const ids of parties){
  const columns=Math.min(ids.length,Math.ceil(Math.sqrt(ids.length)));
  const width=columns*(BUBBLE_WIDTH+SPEECH_GAP)-SPEECH_GAP;
  const stride=BUBBLE_SPACE+Math.max(...ids.map(id=>heights[id]??300))+SPEECH_GAP;
  const height=stride*Math.ceil(ids.length/columns)-SPEECH_GAP;
  const anchor=actors.get(ids[0])!;
  const origin=nearestSpace(anchor.x-(BUBBLE_WIDTH-CARD_WIDTH)/2,anchor.y-BUBBLE_SPACE,width,height,occupied);
  occupied.push({...origin,width,height});
  ids.forEach((id,i)=>positions.set(id,{x:origin.x+i%columns*(BUBBLE_WIDTH+SPEECH_GAP)+(BUBBLE_WIDTH-CARD_WIDTH)/2,y:origin.y+Math.floor(i/columns)*stride+BUBBLE_SPACE}));
 }
 return positions;
}
