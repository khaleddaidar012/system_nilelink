import React from "react"
import {Text,View} from "react-native"
import type {NileLinkPalette} from "../theme/tokens"
export function DeviceLink({locale,palette}:{locale:string;palette:NileLinkPalette}){
  return <View style={{padding:14,borderRadius:12,backgroundColor:palette.card,gap:6}}>
    <Text style={{color:palette.accent,fontWeight:"700"}}>NileLink Logistics</Text>
    <Text style={{color:palette.textSecondary,textAlign:locale==="ar"?"right":"left"}}>
      {locale==="ar"?"معاينة محلية • تسجيل الدخول والإشعارات الفعلية على الهاتف فقط":"Local preview • Sign-in and push alerts are available on mobile only"}
    </Text>
  </View>
}
