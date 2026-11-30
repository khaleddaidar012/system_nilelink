import {DriveError} from './gateway'
export function validateFileType(name:string,mime?:string|null) {
  if(/\.(exe|dll|com|scr|msi|ps1|bat|cmd|vbs|js|lnk|url|html?|svg)$/i.test(name))throw new DriveError('FILE_TYPE_NOT_ALLOWED',415)
  if(!mime)return
  const extension=name.split('.').pop()?.toLowerCase(),types:Record<string,string>={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',txt:'text/plain',csv:'text/plain',docx:'application/zip',xlsx:'application/zip',pptx:'application/zip',zip:'application/zip',doc:'application/x-ole-storage',xls:'application/x-ole-storage'}
  if(extension&&types[extension]&&types[extension]!==mime)throw new DriveError('FILE_TYPE_MISMATCH',415)
}
