const style = document.createElement("style")
style.textContent = `
  body {background:#151719; margin:0; display:grid; place-items:center; min-height:100dvh}
  #root {width:min(100vw,390px);height:min(100dvh,844px);overflow:hidden;display:flex;flex-direction:column}
  @media(min-width:430px) and (min-height:560px){
    #root {height:min(calc(100dvh - 36px),844px);border-radius:26px;box-shadow:0 0 0 5px #343638,0 12px 44px #0007}
  }`
document.head.append(style)
document.title="NileLink • Mobile Preview"
export {}
