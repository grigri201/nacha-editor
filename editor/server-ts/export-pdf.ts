import pdfMake from 'pdfmake';
import {manuscriptFonts} from '../src/export-pdf-fonts.js';
import {pdfLayout} from '../src/export-pdf-layout.js';
import type {ExportAsset,PdfRenderer} from '../src/export-bundle.js';

async function imageData(asset:ExportAsset){
  const bytes=Buffer.from(asset.bytes);
  if(asset.mime==='image/jpeg'||asset.mime==='image/png')return 'data:'+asset.mime+';base64,'+bytes.toString('base64');
  const {createCanvas,loadImage}=await import('@napi-rs/canvas');
  const image=await loadImage(bytes);
  const canvas=createCanvas(image.width,image.height);
  canvas.getContext('2d').drawImage(image,0,0);
  return canvas.toDataURL('image/png');
}
export function pdfRenderer(paths:string[]):PdfRenderer {
  const [regular,bold,serif,serifBold,script]=paths;
  if(!regular||!bold||!serif||!serifBold||!script)throw Error('PDF 字体不完整');
  const fonts=manuscriptFonts(regular,bold,serif,serifBold,script);
  return async(markdown,assets)=>{
    const layout=await pdfLayout(markdown,assets,imageData);
    pdfMake.setFonts(fonts);
    pdfMake.setLocalAccessPolicy(path=>paths.includes(path));
    pdfMake.setUrlAccessPolicy(()=>false);
    return pdfMake.createPdf(layout).getBuffer();
  };
}
