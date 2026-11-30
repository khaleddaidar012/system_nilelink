import {open} from 'node:fs/promises'
export async function contentType(file:string):Promise<string> {
  const handle=await open(file,'r'),buffer=Buffer.alloc(4096)
  let bytesRead=0
  try{bytesRead=(await handle.read(buffer,0,buffer.length,0)).bytesRead}finally{await handle.close()}
  const bytes=buffer.subarray(0,bytesRead),hex=bytes.subarray(0,12).toString('hex'),ascii=bytes.subarray(0,12).toString('ascii')
  if(ascii.startsWith('%PDF-'))return 'application/pdf'
  if(hex.startsWith('89504e470d0a1a0a'))return 'image/png'
  if(hex.startsWith('ffd8ff'))return 'image/jpeg'
  if(ascii.startsWith('GIF87a')||ascii.startsWith('GIF89a'))return 'image/gif'
  if(ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP')return 'image/webp'
  if(hex.startsWith('504b0304')||hex.startsWith('504b0506'))return 'application/zip'
  if(hex.startsWith('d0cf11e0a1b11ae1'))return 'application/x-ole-storage'
  if(hex.startsWith('4d5a')||hex.startsWith('7f454c46'))return 'application/x-executable'
  try {
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes,{stream:true})
    if(!bytes.includes(0)&&!/^\s*(?:<!doctype|<html|<svg|<script|<iframe|<\?xml)/i.test(text))return 'text/plain'
  }catch{}
  return 'application/octet-stream'
}
