import pdfMake from 'pdfmake/build/pdfmake';
import regular from '@expo-google-fonts/noto-sans-sc/400Regular/NotoSansSC_400Regular.ttf?inline';
import bold from '@expo-google-fonts/noto-sans-sc/700Bold/NotoSansSC_700Bold.ttf?inline';
import serif from '@expo-google-fonts/noto-serif-sc/400Regular/NotoSerifSC_400Regular.ttf?inline';
import serifBold from '@expo-google-fonts/noto-serif-sc/700Bold/NotoSerifSC_700Bold.ttf?inline';
import script from '@expo-google-fonts/ma-shan-zheng/400Regular/MaShanZheng_400Regular.ttf?inline';
import {manuscriptFonts} from './export-pdf-fonts';
import {pdfLayout} from './export-pdf-layout';
import type {ExportAsset,PdfRenderer} from './export-bundle';

pdfMake.addFontContainer({
 vfs:Object.fromEntries(Object.entries({regular,bold,serif,serifBold,script}).map(([name,url])=>[name,url.slice(url.indexOf(',')+1)])),
 fonts:manuscriptFonts('regular','bold','serif','serifBold','script'),
});
async function imageData(asset:ExportAsset):Promise<string>{
 const blob=new Blob([new Uint8Array(asset.bytes)],{type:asset.mime});
 if(asset.mime==='image/png'||asset.mime==='image/jpeg'){
  return new Promise((resolve,reject)=>{
   const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
  });
 }
 const bitmap=await createImageBitmap(blob);
 try{
  const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
  const context=canvas.getContext('2d');
  if(!context)throw Error('无法转换图片：'+asset.path);
  context.drawImage(bitmap,0,0);
  return canvas.toDataURL('image/png');
 }finally{bitmap.close();}
}
export const renderPdf:PdfRenderer=async(markdown,assets)=>
 pdfMake.createPdf(await pdfLayout(markdown,assets,imageData)).getBuffer();
