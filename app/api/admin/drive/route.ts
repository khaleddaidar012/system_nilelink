import {handleDrive} from '@/lib/drive/handler'
export const runtime='nodejs'
export const dynamic='force-dynamic'
export const GET=(request:Request)=>handleDrive(request)
export const POST=(request:Request)=>handleDrive(request)
export const PUT=(request:Request)=>handleDrive(request)
