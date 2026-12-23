export function enableInstall(dialog){
  if (!('serviceWorker' in navigator) || !isSecureContext) return
  navigator.serviceWorker.register('/sw.js').catch(()=>console.warn('Offline app shell unavailable.'))
  const buttons=document.querySelectorAll('.install')
  const standalone=matchMedia('(display-mode: standalone)')
  let promptEvent,installed=false
  function refresh(){
    buttons.forEach(button=>button.hidden=installed||standalone.matches||navigator.standalone===true)
  }
  refresh()
  standalone.addEventListener('change',refresh)
  window.addEventListener('beforeinstallprompt',e=>{
    e.preventDefault()
    promptEvent=e
    refresh()
  })
  window.addEventListener('appinstalled',()=>{installed=true;promptEvent=null;refresh()})
  buttons.forEach(button=>button.onclick=async()=>{
    if(promptEvent){
      const event=promptEvent
      promptEvent=null
      try{
        await event.prompt()
        if((await event.userChoice).outcome==='accepted') installed=true
        refresh()
        return
      }catch{ /* The browser may require its menu instead. */ }
    }
    dialog('Install Delhites',`<p>Open Delhites from your home screen. You’ll need internet to sign in and sync expenses.</p>
      <h3>iPhone or iPad</h3><p>Open in Safari. Tap Share → Add to Home Screen, then Add.</p>
      <h3>Android</h3><p>Open Chrome’s ⋮ menu and choose Add to Home screen → Install.</p>
      <h3>Desktop</h3><p>In Chrome or Edge, look for the install icon in the address bar. If it’s missing, the app may already be installed or installation may be unavailable.</p>`)
  })
}
