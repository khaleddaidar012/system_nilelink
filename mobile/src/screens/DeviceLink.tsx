import React, {useState,useEffect,useRef} from "react"
import {Platform,View,Text,TextInput,Pressable} from "react-native"
import AsyncStorage from "@react-native-async-storage/async-storage"
import {getNativePushToken} from "../notifications/expoNotificationsRuntime"
import type {SettingsScreenProps} from "./SettingsScreen"
import type {NileLinkPalette} from "../theme/tokens"

type Props = Pick<SettingsScreenProps,"api"|"locale"|"permissionState"|"soundChoice"|"soundEnabled"> & {
  palette:NileLinkPalette
  setSyncWarning:(value:boolean)=>void
}
export function DeviceLink({api,locale,palette,permissionState,soundChoice,soundEnabled,setSyncWarning}:Props){
  const ar=locale==="ar"
  const [name,setName]=useState("")
  const [password,setPassword]=useState("")
  const [linked,setLinked]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState(false)
  const [device,setDevice]=useState("")
  const queue=useRef(Promise.resolve())
  useEffect(()=>{
    let active=true
    async function sync(){
      if(permissionState==="undetermined")return
      let id=await AsyncStorage.getItem("nl-device-id")
      if(!id){
        id="nl-"+Date.now()+"-"+Math.random().toString(36).slice(2)
        await AsyncStorage.setItem("nl-device-id",id)
      }
      if(!active)return
      setDevice(id)
      if(!linked)return
      if(permissionState==="granted"){
        const pushToken=await getNativePushToken()
        if(!pushToken)throw Error()
        if(!active)return
        await api.registerDevice({deviceId:id,platform:Platform.OS==="android"?"android":"ios",pushToken,channelVersion:1,notificationsEnabled:true,soundEnabled,soundPreference:soundEnabled?soundChoice:"silent",locale})
      }else await api.revokeDevice({deviceId:id})
      if(active)setSyncWarning(false)
    }
    queue.current=queue.current.then(sync).catch(()=>{if(active)setSyncWarning(true)})
    return ()=>{active=false}
  },[permissionState,linked,locale,soundChoice,soundEnabled,api,setSyncWarning])
  async function submit(){
    setBusy(true);setError(false)
    try{
      if(linked){
        await queue.current
        if(device)await api.revokeDevice({deviceId:device})
        await api.logout()
      }else{
        await api.login(name.trim(),password)
        setPassword("")
      }
      setLinked(!linked);setSyncWarning(false)
    }catch{setError(true)}finally{setBusy(false)}
  }
  const input={color:palette.textPrimary,borderRadius:10,borderColor:palette.borderStrong,borderWidth:1,padding:12}
  return <View style={{backgroundColor:palette.card,padding:16,borderRadius:14,gap:10,marginBottom:16}}>
    <Text style={{color:palette.textPrimary,fontWeight:"700"}}>{ar?"حساب نايل لينك • الموقع الرئيسي":"NileLink account • Live site"}</Text>
    {linked?<Text style={{color:palette.textSecondary}}>{name}</Text>:<>
      <TextInput style={input} placeholderTextColor={palette.textSecondary} placeholder={ar?"البريد أو اسم المستخدم":"Email or username"} autoCapitalize="none" autoCorrect={false} value={name} onChangeText={setName}/>
      <TextInput style={input} placeholderTextColor={palette.textSecondary} placeholder={ar?"كلمة المرور":"Password"} secureTextEntry value={password} onChangeText={setPassword}/>
    </>}
    {error&&<Text style={{color:palette.danger}}>{ar?"تعذر إتمام العملية. راجع الاتصال وبيانات الدخول.":"Could not complete. Check your connection and credentials."}</Text>}
    <Pressable disabled={busy||(!linked&&(!name.trim()||!password))} onPress={submit} style={{backgroundColor:palette.accent,padding:12,borderRadius:10}}>
      <Text style={{textAlign:"center",color:palette.accentOnFill}}>{busy?"…":linked?(ar?"فصل الجهاز وتسجيل الخروج":"Disconnect and sign out"):(ar?"تسجيل الدخول":"Sign in")}</Text>
    </Pressable>
  </View>
}
