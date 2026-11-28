export function manuscriptFonts(sans:string,sansBold:string,serif:string,serifBold:string,kai:string) {
  const family=(normal:string,bold:string)=>({normal,bold,italics:normal,bolditalics:bold});
  return {Sans:family(sans,sansBold),Serif:family(serif,serifBold),Kai:family(kai,kai)};
}
