import {createRequire} from 'node:module';
import pdfMake from 'pdfmake';
import {manuscriptFonts} from '../src/export-pdf-fonts.js';
import {pdfLayout} from '../src/export-pdf-layout.js';
import type {ExportAsset,PdfRenderer} from '../src/export-bundle.js';

const require=createRequire(import.meta.url);
const regular=require.resolve('@expo-google-fonts/noto-sans-sc/400Regular/NotoSansSC_400Regular.ttf');
const bold=require.resolve('@expo-google-fonts/noto-sans-sc/700Bold/NotoSansSC_700Bold.ttf');
const serif=require.resolve('@expo-google-fonts/noto-serif-sc/400Regular/NotoSerifSC_400Regular.ttf');
const serifBold=require.resolve('@expo-google-fonts/noto-serif-sc/700Bold/NotoSerifSC_700Bold.ttf');
const script=require.resolve('@expo-google-fonts/ma-shan-zheng/400Regular/MaShanZheng_400Regular.ttf');
pdfMake.addFonts(manuscriptFonts(regular,bold,serif,serifBold,script));
const fontPaths=new Set([regular,bold,serif,serifBold,script]);
pdfMake.setLocalAccessPolicy(path=>fontPaths.has(path));
pdfMake.setUrlAccessPolicy(()=>false);

async function imageData(asset:ExportAsset){
  const bytes=Buffer.from(asset.bytes);
  if(asset.mime==='image/jpeg'||asset.mime==='image/png')return 'data:'+asset.mime+';base64,'+bytes.toString('base64');
  const {createCanvas,loadImage}=await import('@napi-rs/canvas');
  const image=await loadImage(bytes);
  const canvas=createCanvas(image.width,image.height);
  canvas.getContext('2d').drawImage(image,0,0);
  return canvas.toDataURL('image/png');
}
export const renderPdf:PdfRenderer=async(markdown,assets)=>
  pdfMake.createPdf(await pdfLayout(markdown,assets,imageData)).getBuffer();
