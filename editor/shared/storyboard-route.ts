/** A marker belongs to the incoming track. Its choice governs cues from that minute onward. */
type RouteMarker = {at_minute:number; track?:string; selected_track?:string};

export function storyboardRoute<T extends RouteMarker>(markers:readonly T[]) {
  const visible:T[] = [];
  const switches:{minute:number;track:string}[] = [];
  let track = '', lastMinute = -1;
  for (const marker of [...markers].sort((a,b) => a.at_minute-b.at_minute)) {
    if (marker.at_minute === lastMinute || (marker.track ?? '') !== track) continue;
    visible.push(marker);
    lastMinute = marker.at_minute;
    if (marker.selected_track !== undefined && marker.selected_track !== track) {
      track = marker.selected_track;
      switches.push({minute:lastMinute,track});
    }
  }
  function trackAt(minute:number) {
    let low = 0, high = switches.length;
    while (low < high) {
      const mid = Math.floor((low+high)/2);
      if (switches[mid]!.minute <= minute) low = mid+1;
      else high = mid;
    }
    return switches[low-1]?.track ?? '';
  }
  return {markers:visible,switches,trackAt};
}
