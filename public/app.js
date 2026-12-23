import {downloadPDF} from './pdf.js'
import {enableInstall} from './install.js'
import {scanReceipt} from './receipt.js'
import {personalReport,categories,today,report,csv,labelDate,labelMonth,periodOf} from './reports.js'
import {names} from './names.js'
import {sum, equal, exactAmounts, weighted, maxParts, ratioLabel, members, isEven, resizeGroup, parseAmount} from './split.js'

const $ = (selector, parent = document) => parent.querySelector(selector)
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const avatar = (name,i) => `<span class="avatar tone${i}" aria-hidden="true"></span>`
const money = (n, full=false) => '₹'+(Math.abs(n)/100).toLocaleString('en-IN',{minimumFractionDigits:full || n%100 ? 2 : 0,maximumFractionDigits:2})
const login = $('.login'), modal = $('dialog')
let slot, version = -1, group = {names,items:[]}, saving = false
const source = location.pathname.replace(/\/$/,'') === '/source'
async function api(endpoint, body) {
  const res = await fetch('/api/'+endpoint, body ? {
    method:'POST', headers:{'Content-Type':'application/json','X-Delhites':'1'}, body:JSON.stringify(body)
  } : {cache:'no-store'})
  const result = await res.json().catch(()=>({}))
  if (!res.ok) {
    if (res.status === 401 && slot != null) location.reload()
    throw Object.assign(Error(result.error || 'Could not complete the request. Please retry.'),{status:res.status})
  }
  return result
}
function handle(button, action, container) {
  return async e => {
    e.preventDefault()
    if(button.disabled) return
    button.disabled = true
    const error = $('[role=alert]',container)
    error.textContent = ''
    try { await action() }
    catch(err) { error.textContent = err.name==='NotAllowedError' ? 'Passkey cancelled or unavailable. Try your password.' : err.message }
    finally { button.disabled = false }
  }
}
function password(container,label,submit,action,create=false,before='') {
  const form = document.createElement('form')
  form.className = 'access'
  const field = (id,text) => `<div class="field"><label for="${id}">${text}</label><div class="passField">
    <input id="${id}" name="${id}" type="password" autocomplete="${create?'new':'current'}-password" required minlength="${create?8:1}" maxlength="128">
    <button type="button">Show</button></div></div>`
  form.innerHTML = before+field('password',label)+(create?field('repeat','Confirm password'):'')+
    '<p role="alert"></p><button class="primary">'+submit+'</button>'
  container.append(form)
  form.querySelectorAll('.passField button').forEach(button=>button.onclick=()=>{
    const input = button.previousElementSibling
    input.type = input.type==='text'?'password':'text'
    button.textContent = input.type==='text'?'Hide':'Show'
  })
  form.onsubmit = handle($('.primary',form),async()=>{
    const value = form.elements.password.value
    if(create && value!==form.elements.repeat.value) throw Error('Passwords do not match.')
    await action(value)
  },form)
  return form
}
async function start() {
  try {
    const status = await api('account')
    if(status.slot!=null) return enter(status)
    login.innerHTML = '<h1>Who’s signing in?</h1><p>Choose your profile to split expenses.</p><div class="roster"></div>'
    // Portrait order differs from the persistent account and ledger slots.
    const profileSlots = [0,1,3,2,4]
    profileSlots.forEach(i=>{
      const name = names[i]
      const first = !status.registered.includes(i)
      const button = document.createElement('button')
      button.className="tone"+i
      button.innerHTML = avatar(name,i)+"<strong>"+name+"</strong>"+'<small>'+(first?'Set password':'Sign in')+'</small>'
      $('.roster').append(button)
      button.onclick = ()=>{
        login.replaceChildren()
        const key = status.withKeys.includes(i) && window.PublicKeyCredential
        const form = password(login,first?'Create password (8+ characters)':'Password',first?'Create password':'Sign in',
          async password=>enter(await api('account',{slot:i,password,code:form.elements.code?.value,action:first?'register':'login'})),first,
          `<div class="row"><span class="person">${avatar(name,i)}${name}</span><button type="button">Change</button></div>
          <input class="accountName" autocomplete="username" value="${name}" readonly>
          ${first && status.needsCode?'<label class="field">Group setup code<input type="password" name="code" required maxlength="128" autocomplete="off"></label>':''}
          ${key?'<button type="button" class="keyLogin">Use a passkey</button><p class="keyHint">Fingerprint, face or device PIN</p><div class="divider">or</div>':''}`)
        const privacy=document.createElement('p')
        privacy.className='privacyNote'
        privacy.textContent='Group members can see your online status and last login after you sign in.'
        form.append(privacy)
        $('.row button',form).onclick=start
        if(!first){
          const reset=document.createElement('button')
          reset.type='button'
          reset.className='forgot muted'
          reset.textContent='Forgot password?'
          reset.onclick=()=>resetPassword(i)
          form.append(reset)
        }
        if(key) $('.keyLogin').onclick = handle($('.keyLogin'),async()=>{
          const {options} = await api('passkeys',{action:'begin',slot:i})
          const response = await SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options})
          enter(await api('passkeys',{action:'login',slot:i,response}))
        },form)
        const initialField=form.elements.code || form.elements.password
        initialField.focus()
      }
    })
  } catch {
    login.innerHTML='<p>Could not load your group. If you’re offline, reconnect and retry.</p><button class="primary">Retry</button>'
    $('button',login).onclick=start
  }
}
function enter({slot:i,recoveryReady,recoveryCode}) {
  slot=i
  $('header').hidden=false
  login.replaceChildren()
  $('.signout').innerHTML=avatar(names[i],i)+'<span>'+esc(names[i])+'</span>Sign out'
  $('.signout').onclick=async()=>{
    try { await api('account',{action:'logout'}); location.replace('/') }
    catch { alert('Sign out failed. Please retry.') }
  }
  $('.setupRecovery').hidden = recoveryReady
  if(recoveryCode) showCode(recoveryCode)
  startPresence()
  if(source) return showSource()
  loadProfile().catch(()=>{})
  $('.welcome').hidden=true
  $('.home').hidden=false
  if(modal.open) modal.addEventListener("close",sync,{once:true})
  else sync()
  setInterval(sync,7000)
}
function dialog(title,body='',cls='simple') {
  modal.className=cls
  modal.innerHTML=`<div class="row"><h2 id="heading">${title}</h2><button aria-label="Close">✕</button></div>${body}`
  $('button',modal).onclick=()=>{if(!saving) modal.close()}
  if(!modal.open) modal.showModal()
}
modal.oncancel=e=>{if(saving)e.preventDefault()}
modal.onclose=()=>{if(!modal.open)modal.replaceChildren()}
$('.manageKeys').onclick=async()=>{
  dialog('Security','<p>Loading…</p>','keyDialog')
  try {
    const {keys}=await api('passkeys')
    if(!modal.open) return
    dialog('Security','<h3>Password recovery</h3><p>Keep a personal code in case you forget your password.</p><button class="issue muted"></button><hr><h3>Passkeys</h3><p>Use your fingerprint, face or device PIN to sign in.</p>','keyDialog')
    $('.issue',modal).textContent=$('.setupRecovery').hidden?'Replace recovery code':'Create recovery code'
    $('.issue',modal).onclick=issueCode
    function choose(id) {
      dialog(id?'Remove passkey':'Add passkey','','keyDialog')
      password(modal,'Current Delhites password',id?'Remove':'Continue',async password=>{
        const result=await api('passkeys',{action:id?'remove':'add',slot,password,id})
        if(!id){
          const response=await SimpleWebAuthnBrowser.startRegistration({optionsJSON:result.options})
          await api('passkeys',{slot,action:'save',response})
        }
        if(modal.open) $('.manageKeys').click()
      })
    }
    for(const k of keys) {
      const row=document.createElement('div')
      row.className='keyRow'
      row.innerHTML='Passkey · '+new Date(k.created).toLocaleString('en-IN')+'<button class="danger">Remove</button>'
      $('button',row).onclick=()=>choose(k.id)
      modal.append(row)
    }
    const add=document.createElement('button')
    add.className='primary'
    add.textContent=window.PublicKeyCredential?'Add passkey':'Passkeys unavailable on this device'
    add.disabled=!window.PublicKeyCredential
    add.onclick=()=>choose()
    modal.append(add)
  } catch(e){if(modal.open) $('p',modal).textContent=e.message}
}
function showSource(){
  $('.navlink').href='/'
  $('.navlink').textContent='Expenses'
  $('.editGroup').hidden=true
  password(login,'Source password','Unlock source',async password=>{
    const {files,zip}=await api('source',{password})
    login.replaceChildren()
    $('.welcome').hidden=true
    $('.source').hidden=false
    $('.download').href='data:application/zip;base64,'+zip
    $('#lock').onclick=()=>location.reload()
    const pre=$('pre')
    $('.code button').onclick=()=>copy(pre.textContent,$('.code button'))
    for(const [path,text] of Object.entries(files)){
      const button=document.createElement('button')
      button.textContent=path
      button.onclick=()=>{
        $('.viewer .active')?.classList.remove('active')
        button.className='active'
        $('.code strong').textContent=path
        pre.textContent=text
        pre.scrollTop=0
      }
      $('.viewer aside').append(button)
    }
    $('.viewer aside button').click()
  },false,'<h1>Source code</h1>')
}
async function copy(text,button){
  try {
    await navigator.clipboard.writeText(text)
    const label=button.textContent
    button.textContent='Copied'
    setTimeout(()=>button.textContent=label,1500)
  } catch {dialog('Copy','<textarea readonly></textarea>'); $('textarea',modal).value=text; $('textarea',modal).select()}
}

function notice(message=''){
  $('.offline').hidden=!message
  $('.offline').textContent=message
}
async function sync(){
  if(saving||modal.open) return
  try {
    const snapshot=await api('group')
    if(saving||modal.open) return
    if(snapshot.version>version){
      const previous=group
      group=snapshot.data || {names,items:[]}
      render()
      if(version<0) expense($('#add'))
      else if(group.names.join()!==previous.names.join()){
        refreshParticipantNames($('#add'))
      }
      version=snapshot.version
      notice()
    } else if($('.offline').textContent.includes('Retrying')) notice()
  } catch {notice('Could not refresh balances. Retrying…')}
}
async function save(data,reset=false,clearAll=false){
  if(saving||version<0)return
  saving=true
  $('.home').inert=true
  modal.inert=true
  try{
    await api('group',{version,data,clearAll})
    version++
    group=data
    if(reset||clearAll) $('#categoryFilter').value=''
    if(modal.open) modal.close()
    render()
    notice()
    if(reset) {expense($('#add')); if(matchMedia('(max-width:840px)').matches) $('#settle').scrollIntoView()}
    else {
      refreshParticipantNames($('#add'))
    }
  } catch(e){
    if(e.status===409){
      if(modal.open)modal.close()
      saving=false
      await sync()
      notice('Someone updated the group. Review the balances and try again.')
    } else if(modal.open) $('[role=alert]',modal).textContent=e.message
    else notice(e.message)
  } finally {saving=false; $('.home').inert=false; modal.inert=false}
}
function exactLabel(bill,people){
  return people.map((name,i)=>bill.selected[i]?name+' '+money(bill.share[i]):'').filter(Boolean).join(' · ')
}
function render(){
  const {names:people,items}=group
  const {paid,share,net,payments:due}=report(group)
  $('.reportLink').disabled=false
  document.querySelector(".mySpend").disabled=false
  $('.editGroup').disabled=false
  $('.overview strong').textContent=money(sum(paid),true)
  $('.overview p').textContent=items.length+(items.length===1?' expense':' expenses')+' · 5 people'
  $('tbody').innerHTML=people.map((name,i)=>`<tr>
    <th scope="row"><span class="person">${avatar(name,i)}${esc(name)}</span></th>
    <td>${money(paid[i])}</td><td>${money(share[i])}</td>
    <td class="${net[i]>0?'positive':net[i]<0?'negative':'neutral'}">${net[i]>0?'+':net[i]<0?'−':''}${money(net[i])}</td></tr>`).join('')
  const copyButton=$('.payments button')
  copyButton.hidden=!due.length
  copyButton.onclick=()=>copy(due.map(p=>people[p.from]+' pays '+people[p.to]+' '+money(p.amount)).join('\n'),copyButton)
  $('#due').innerHTML=due.map(p=>`<div class="debt"><div class="payment"><span class="person">${avatar("",p.from)}${esc(people[p.from])}</span> <em>pays</em> <span class="person">${avatar("",p.to)}${esc(people[p.to])}</span><strong>${money(p.amount)}</strong></div><button class="record">Mark as settled</button></div>`).join('') ||
    '<p class="empty">'+(items.length?'Everyone is settled up.':'No payments due.')+'</p>'
  renderRepayments(due)
  $('.history button.muted').hidden=!items.length&&!group.repayments?.length
  const category=$('#categoryFilter').value
  $('#items').innerHTML=items.map((bill,index)=>{
    if(category && (bill.category||'Other')!==category) return ''
    const selected=members(bill)
    const who=bill.exact?exactLabel(bill,people):bill.parts?ratioLabel(bill,people):selected.every(Boolean)?'everyone':people.filter((_,i)=>selected[i]).join(', ')
    return `<button class="item" data-index="${index}">${avatar("",bill.paid.findIndex(Boolean))}<span><strong>${esc(bill.title)}</strong>
      <small>${esc(bill.category||'Other')} · ${labelDate(bill.date)} · Paid by ${esc(people[bill.paid.findIndex(Boolean)])} · Shared by ${esc(who)}</small></span>
      <b>${money(sum(bill.paid))}</b> ✎</button>`
  }).join('') || '<p class="empty">No matching expenses.</p>'
  document.querySelectorAll('.item').forEach(b=>b.onclick=()=>expense(modal,Number(b.dataset.index)))
}
function confirmChange(title,content,action){
  dialog(title,content+'<p role="alert"></p><div class="actions"><button>Cancel</button><button class="primary">'+(title==='Edit group'?'Save changes':title)+'</button></div>')
  $('.actions button',modal).onclick=()=>modal.close()
  $('.primary',modal).onclick=action
}
$('.history .muted').onclick=()=>confirmChange('Clear expenses','<p>Remove all expenses and repayment history for everyone?</p>',()=>save({...group,items:[],repayments:[]},false,true))
$('.editGroup').onclick=()=>confirmChange('Edit group','<p>These names appear on bills. Sign-in names stay the same.</p>'+
  group.names.map((n,i)=>`<label class="rename">${avatar(n,i)}<input aria-label="Person ${i+1}" maxlength="18" value="${esc(n)}"></label>`).join(''),()=>{
    const updated=Array.from(modal.querySelectorAll('input'),el=>el.value.trim())
    if(updated.includes('')||new Set(updated.map(n=>n.toLowerCase())).size!==5)
      return $('[role=alert]',modal).textContent='Enter five different names.'
    save({...group,names:updated})
  })
function refreshParticipantNames(container){
  container.querySelectorAll('[name=payer] option').forEach((option,i)=>option.textContent=group.names[i])
  container.querySelectorAll('.participant').forEach((row,i)=>{
    const name=group.names[i]
    $('label',row).children[1].textContent=name
    $('input',row).setAttribute('aria-label','Include '+name)
    $('.exactBox input',row).setAttribute('aria-label','Amount for '+name)
    $('select',row).setAttribute('aria-label','Parts for '+name)
    $('.minus',row).setAttribute('aria-label','Decrease parts for '+name)
    $('.plus',row).setAttribute('aria-label','Increase parts for '+name)
  })
}
function expense(parent,index=-1){
  const bill=group.items[index], form=$('#bill').content.firstElementChild.cloneNode(true)
  const {amount,payer,note,billDate,category,receipt,photo}=form.elements
  for(const c of categories) category.add(new Option(c,c))
  category.value=bill?.category||'Other'
  receipt.value=bill?.receipt||''
  receipt.parentElement.hidden=!receipt.value
  const scan=$('.scan',form), status=$('.scanStatus',form)
  scan.onclick=()=>photo.click()
  photo.onchange=async()=>{
    const file=photo.files[0]
    if(!file)return
    photo.value=''
    if((amount.value||receipt.value)&&!confirm('Replace the current total and items with the scan?'))return
    scan.disabled=true
    form.querySelector('fieldset').disabled=true
    try{
      const result=await scanReceipt(file,message=>status.textContent=message)
      if(result.amount) amount.value=(result.amount/100).toFixed(2)
      const extracted=result.items.join('\n')
      receipt.value=extracted.slice(0,3000)
      receipt.parentElement.hidden=false
      status.textContent=(result.amount?'Check the detected total.':'No clear total. Enter it manually.')+' Review items before saving. Only the text is shared.'+(extracted.length>3000?' Only the first 3,000 characters fit.':'')
      update()
    }catch{
      status.textContent='Could not scan. Try a clear JPG, PNG or WebP under 12 MB, or enter the details below.'
      receipt.parentElement.hidden=false
    }finally{form.querySelector('fieldset').disabled=false;scan.disabled=false}
  }
  billDate.required=!bill || !!bill.date
  billDate.value=bill?(bill.date||''):today()
  let selected=bill?[...members(bill)]:names.map(()=>true)
  let mode=bill?.parts?'ratio':bill && (bill.exact||!isEven(bill))?'exact':'equal'
  const fields=[]
  const weights=names.map((_,i)=>bill?.parts?.[i] || 1)
  parent.replaceChildren(form)
  const noteButton=$('.noteLink',form)
  noteButton.onclick=()=>{note.parentElement.hidden=false;noteButton.hidden=true;note.focus()}
  if(bill){
    parent.className=''
    $('h2',form).id='heading'
    $('h2',form).textContent='Edit expense'
    noteButton.textContent='✕'
    noteButton.setAttribute('aria-label','Close')
    noteButton.onclick=()=>modal.close()
    note.parentElement.hidden=false
    note.value=bill.title
    amount.value=sum(bill.paid)/100
    $('.primary',form).textContent='Save changes'

    $('.danger',form).hidden=false
    $('.danger',form).onclick=()=>confirmChange('Delete expense','<p>Remove “'+esc(bill.title)+'” from the group?</p>',
      ()=>save({...group,items:group.items.filter((_,i)=>i!==index)}))
  }
  group.names.forEach((name,i)=>{
    payer.add(new Option(name,i))
    const number=document.createElement('button')
    number.type='button'
    number.textContent=i+1
    number.onclick=()=>{selected=resizeGroup(selected,i+1,+payer.value);update()}
    $('.numbers',form).append(number)
    const label=document.createElement('label')
    label.innerHTML=`<span class="check"><input type="checkbox"><svg viewBox="0 0 24 24"><path d="m4 12 5 5 11-11" stroke="currentColor" fill="none" stroke-width="3"/></svg></span><span>${esc(name)}</span><span class="portion"></span>${avatar(name,i)}`
    $('input',label).onchange=e=>{selected[i]=e.target.checked;update()}
    const row=document.createElement('div')
    row.className='participant'
    const stepper=document.createElement('div')
    stepper.className='stepper'
    stepper.innerHTML='<button type="button" class="minus">−</button><select></select><button type="button" class="plus">+</button>'
    const select=$('select',stepper)
    for(let n=1;n<=maxParts;n++) select.add(new Option(n,n))
    select.onchange=()=>{weights[i]=Number(select.value);update()}
    $('.minus',stepper).onclick=()=>{if(weights[i]>1) weights[i]--;update()}
    $('.plus',stepper).onclick=()=>{if(weights[i]<maxParts) weights[i]++;update()}
    const box=document.createElement('span')
    box.className='amount exactBox'
    box.innerHTML='<span>₹</span><input inputmode="decimal" maxlength="12" placeholder="0.00" autocomplete="off">'
    const field=$('input',box)
    if(bill && selected[i])field.value=(bill.share[i]/100).toFixed(2)
    field.oninput=update
    fields.push(field)
    row.append(label,stepper,box)
    $('.participants',form).append(row)
  })
  payer.value=bill?bill.paid.findIndex(Boolean):slot
  refreshParticipantNames(form)
  const modeButtons=form.querySelectorAll('.splitMode button')
  modeButtons.forEach(button=>button.onclick=()=>{
    mode=button.dataset.mode
    update()
  })
  function update(){
    const exact=mode==='exact', ratio=mode==='ratio'
    const {shares:manual,assigned,complete}=exactAmounts(fields.map(f=>f.value),selected)
    const auto=exact&&!amount.value.trim()
    const total=auto?assigned:parseAmount(amount.value), count=selected.filter(Boolean).length
    amount.required=!exact
    amount.placeholder=auto?(assigned?(assigned/100).toFixed(2):'Auto'):'0.00'
    form.classList.toggle('byExact',exact)
    $('.exactHint',form).hidden=!exact
    const parts=weights.map((n,i)=>selected[i]?n:0)
    const shares=exact?manual:ratio?weighted(total,parts):equal(total,selected)
    form.classList.toggle('byRatio',ratio)
    $('.ratioHint',form).hidden=!ratio
    modeButtons.forEach(b=>b.setAttribute('aria-pressed',mode===b.dataset.mode))
    form.querySelectorAll('.numbers button').forEach((b,i)=>b.setAttribute('aria-pressed',count===i+1))
    form.querySelectorAll('.participant').forEach((row,i)=>{
      const l=$('label',row)
      l.classList.toggle('included',selected[i])
      $('input',l).checked=selected[i]
      $('.portion',l).textContent=selected[i]&&total?money(shares[i]):'—'
      $('.exactBox',row).hidden=fields[i].disabled=!exact||!selected[i]
      fields[i].setAttribute('aria-invalid',String(exact&&manual[i]===null&&!!fields[i].value))
      $('.stepper',row).hidden=!ratio||!selected[i]
      $('select',row).value=weights[i]
      $('.minus',row).disabled=weights[i]<=1
      $('.plus',row).disabled=weights[i]>=maxParts
    })
    $('.splitSummary',form).textContent=!count?'Select at least one person.':
      !total&&amount.value?'Enter a positive total up to ₹10,00,00,000 with up to two decimal places.':
      ratio?'Ratio '+parts.filter(Boolean).join(' : ')+' · '+sum(parts)+(sum(parts)===1?' part':' parts'):
      !total?'':total%count?'Extra paise are allocated in group order.':money(total/count)+' each'
    const summary=$('.splitSummary',form)
    const mismatch=exact && (!complete || assigned!==total || assigned>1e10)
    if(exact && count){
      const gap=total-assigned
      summary.textContent=assigned>1e10?'Total exceeds ₹10,00,00,000.':
        !auto&&!total?'Enter a valid bill total or leave it blank.':
        manual.some((v,i)=>v===null&&fields[i].value.trim())?'Enter non-negative amounts with up to two decimal places.':
        gap<0?money(gap)+' over the bill total':
        gap>0?money(gap)+' left to assign':
        !complete?money(assigned)+' assigned · Fill every selected share, including zeros.':
        !total?'Enter at least one positive amount.':'Total · '+money(assigned,true)
    }
    summary.classList.toggle('negative',exact && assigned>total)
    $('.primary',form).disabled=!total||!count||mismatch
    return {total,shares,parts}
  }
  amount.oninput=update
  update()
  form.onsubmit=e=>{
    e.preventDefault()
    const {total,shares,parts}=update()
    if($('.primary',form).disabled)return
    const entry={category:category.value,...(receipt.value.trim()?{receipt:receipt.value.trim()}:{}),...(billDate.value?{date:billDate.value}:{}),title:note.value.trim()||'Expense',
      paid:names.map((_,i)=>+payer.value===i?total:0),selected:[...selected],share:shares,...(mode==='ratio'?{parts}:mode==='exact'?{exact:true}:{})}
    const items=bill?group.items.map((x,i)=>i===index?entry:x):[entry,...group.items]
    save({...group,items},!bill)
  }
  if(bill) modal.showModal()
}

function resetPassword(i){
  login.replaceChildren()
  const form=password(login,'New password (8+ characters)','Reset password',async password=>{
    await api('recovery',{action:'reset',slot:i,password,code:form.elements.recovery.value})
    login.innerHTML='<div class="access"><h1>Password reset</h1><p>Sign in again and save a new recovery code in Security.</p><button class="primary">Back to sign in</button></div>'
    $('button',login).onclick=start
  },true,`<div class="row"><span class="person">${avatar('',i)}${names[i]}</span><button type="button">Back</button></div>
    <input class="accountName" autocomplete="username" value="${names[i]}" readonly>
    <label class="field">Personal recovery code<input name="recovery" autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="80"></label>
    <p class="sub">Use the code you saved from Security. Resetting signs you out everywhere and removes saved passkeys.</p>`)
  $('.row button',form).onclick=async()=>{await start();$('.roster .tone'+i)?.click()}
  form.elements.recovery.focus()
}
function showCode(code){
  $('.setupRecovery').hidden=true
  dialog('Save your recovery code',`<p>Store this in your password manager. It works once for ${names[slot]} and won’t be shown again.</p>
    <code class="personalCode"></code><p class="sub">Keep it private. Anyone with this code can reset your password.</p>
    <div class="actions"><button class="muted">Copy code</button><button class="primary">Done</button></div>`)
  $('.personalCode').textContent=code
  $('.actions .muted',modal).onclick=async e=>{
    const button=e.currentTarget
    try{await navigator.clipboard.writeText(code);button.textContent='Copied'}
    catch{window.getSelection().selectAllChildren($('.personalCode'));button.textContent='Select and copy'}
  }
  $('.primary',modal).onclick=()=>modal.close()
}
function issueCode(){
  dialog('Password recovery','<p>Creating a new code cancels your previous one. Have a safe place ready to save it.</p>')
  password(modal,'Current password','Create recovery code',async password=>{
    const result=await api('recovery',{slot,action:'issue',password})
    showCode(result.code)
  })
}
$('.setupRecovery').onclick=issueCode

$('.reportLink').onclick=()=>{
  const current=today().slice(0,7)
  const periods=new Set([...group.items,...(group.repayments||[])].map(periodOf))
  const undated=periods.delete('undated')
  periods.add(current)
  const months=[...periods].sort().reverse()
  if(undated) months.push('undated')
  dialog('Monthly report',`<div class="period row"><select aria-label="Report month">${months.map(m=>`<option value="${m}">${labelMonth(m)}</option>`).join('')}</select>
    <div class="exports"><button class="muted csv">Download CSV</button><button class="pdf">Download PDF</button></div></div><p class="pdfError" role="alert"></p><div class="reportBody" aria-live="polite"></div>`,'report')
  const select=$('.period select')
  select.value=current
  function draw(){
    const period=select.value, data=report(group,period), people=group.names
    const {items,paid,share,net,total,payments}=data
    const rows=people.map((name,i)=>`<tr><th scope="row"><span class="person">${avatar('',i)}${esc(name)}</span></th>
      <td>${money(paid[i])}</td><td>${money(share[i])}</td>
      <td class="${net[i]<0?'negative':'positive'}">${net[i]>0?'+':net[i]<0?'−':''}${money(net[i])}</td></tr>`).join('')
    $('.reportBody').innerHTML=`<div class="reportTotal"><div><small>Group spend · ${items.length} ${items.length===1?'expense':'expenses'}</small><strong>${money(total,true)}</strong></div>
      <div><small>Your share</small><strong>${money(share[slot],true)}</strong></div></div>
      ${undated?'<p class="sub">'+(period==='undated'?'Edit these bills in History to add dates.':'Older bills without dates are listed under Undated expenses.')+'</p>':''}
      ${data.repayments.length?`<h3>Repayments</h3>${data.repayments.map(p=>`<p>${labelDate(p.date)} · ${esc(people[p.from])} → ${esc(people[p.to])} · ${money(p.amount)}</p>`).join('')}`:''}
      ${items.length?`<div class="tableScroll"><table><thead><tr><th>Person</th><th>Paid</th><th>Share</th><th>Net</th></tr></thead><tbody>${rows}</tbody></table></div>
        <h3>Net movement this month</h3><p class="sub">Includes repayments made this month. Use Who pays whom for current debts.</p>
        ${payments.map(p=>`<div class="payment">${esc(people[p.from])} pays ${esc(people[p.to])}<strong>${money(p.amount)}</strong></div>`).join('')||'<p>Everyone is settled up.</p>'}
        <h3>Expense details</h3>
        ${items.slice().sort((a,b)=>(b.date||'').localeCompare(a.date||'')).map(b=>`<div class="payment"><span>${esc(b.title)}<br><small>${esc(b.category||'Other')} · ${labelDate(b.date)} · ${esc(people[b.paid.findIndex(Boolean)])} paid${b.exact?'<br>'+esc(exactLabel(b,people)):b.parts?'<br>'+esc(ratioLabel(b,people)):''}</small></span><strong>${money(sum(b.paid))}</strong></div>`).join('')}`:
      '<p class="empty">No expenses for this month.</p>'}`
    const download=$('.period .csv')
    download.disabled=!items.length&&!data.repayments.length
    const pdf=$('.period .pdf'),error=$('.pdfError')
    error.textContent=''
    pdf.disabled=download.disabled
    pdf.onclick=async()=>{
      pdf.disabled=select.disabled=true
      pdf.textContent='Preparing…'
      error.textContent=''
      try{await downloadPDF(people,period,data,slot)}
      catch{error.textContent='Could not create the PDF. Check your connection and retry, or download the CSV.'}
      finally{pdf.disabled=select.disabled=false;pdf.textContent='Download PDF'}
    }
    download.onclick=()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([csv(people,period,data)],{type:'text/csv;charset=utf-8'}))
      a.download='Delhites-'+period+'.csv'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }
  }
  select.onchange=draw
  draw()
}
enableInstall(dialog)
start()

// All profile activity is private to signed-in members. The last login changes
// on authentication only, independently of these visible-page updates.
function startPresence(){
  const link=$('.activityLink')
  const fmt=new Intl.DateTimeFormat('en-IN',{
    timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true
  })
  let state, pending=false, queued=false, renew=false, stream, timer
  function draw(){
    const count=state?.filter(m=>m.online).length
    link.lastElementChild.textContent=state?count+' online':'Group activity'
    link.classList.toggle('live',!!count)
    link.setAttribute('aria-label',state?'Group activity, '+count+' online':'Group activity')
    const list=$('.activityList',modal)
    if (!list) return
    if(!state){
      list.textContent=state===null?'Connection lost. Retrying…':'Checking activity…'
      return
    }
    list.innerHTML=names.map((name,i)=>{
      const record=state.find(m=>m.slot===i)
      const last=record?.lastLogin?'Last login · '+fmt.format(new Date(record.lastLogin)):
        record?'Last login unavailable':'No login yet'
      return `<li>${avatar(name,i)}<div class="activityText">
        <div class="row"><strong>${esc(name)}${slot===i?' (you)':''}</strong>
        <span class="presenceState ${record?.online?'live':''}"><span class="indicator"></span>${record?.online?'Online':'Offline'}</span></div>
        <small>${last}</small></div></li>`
    }).join('')
  }
  function expire(){
    if(!state) return
    const now=performance.now()
    let changed=false
    for(const m of state){
      if(m.online && now>=m.deadline){m.online=false;changed=true}
    }
    if(changed) draw()
  }
  async function refresh(touch=true){
    if(document.hidden || !navigator.onLine) return
    renew ||= touch
    if(pending){queued=true;return}
    pending=true
    const beat=renew
    renew=false
    const sent=performance.now()
    try{
      const update=await api('presence',beat?{}:undefined)
      if(update.slot!==slot){location.reload();return}
      if(!navigator.onLine) return
      const received=performance.now()
      state=update.members.map(m=>({...m,deadline:(received+sent)/2+m.remainingMs}))
    }catch{state=null}
    finally{
      pending=false
      draw()
      if(queued){queued=false;refresh(false)}
    }
  }
  link.onclick=()=>{
    dialog('Group activity','<p class="sub">Last login times are in India Standard Time.</p><ul class="activityList"></ul><p class="sub">Online means Delhites was open in a visible tab or app within the last minute.</p>','activityDialog')
    draw()
    refresh()
  }
  function connect(){
    stream?.close()
    clearInterval(timer)
    if(!navigator.onLine){state=null;draw();return}
    if(document.hidden) return
    // Only local expiration runs at 10 ms. Network updates are event driven.
    timer=setInterval(expire,10)
    refresh()
    if(window.EventSource){
      stream=new EventSource('/api/activity-events')
      stream.onmessage=event=>{if(event.data==='changed'||!pending) refresh(false)}
    }
  }
  document.addEventListener('visibilitychange',connect)
  window.addEventListener('online',connect)
  window.addEventListener('offline',connect)
  setInterval(()=>refresh(),15000)
  connect()
}

for(const category of categories) $('#categoryFilter').add(new Option(category,category))
$('#categoryFilter').onchange=render
function renderRepayments(due){
  const payments=group.repayments||[]
  const describe=p=>esc(group.names[p.from])+' → '+esc(group.names[p.to])
  document.querySelectorAll('#due .record').forEach((button,i)=>{
    const p=due[i]
    button.onclick=()=>{
      dialog('Mark as settled',`<p>${describe(p)} · <b>${money(p.amount)} due</b></p>
        <p class="sub">Record money already paid. This won’t transfer funds.</p>
        <form class="repay"><label class="field">Amount repaid (₹)<input required inputmode="decimal" maxlength="14" value="${(p.amount/100).toFixed(2)}"></label>
        <p class="remaining"></p><p role="alert"></p><button class="primary">Record repayment</button></form>`)
      const input=$('.repay input')
      function preview(){
        const amount=parsePayment(input.value)
        const ok=amount>0 && amount<=p.amount
        $('.repay button').disabled=!ok
        $('.remaining').textContent=!ok?'Enter a positive amount up to '+money(p.amount):amount===p.amount?'Paid in full':money(p.amount-amount)+' left on this payment'
      }
      input.oninput=preview
      preview()
      $('.repay').onsubmit=e=>{
        e.preventDefault()
        const amount=parsePayment(input.value)
        if(amount>0 && amount<=p.amount)save({...group,repayments:[{...p,amount,date:today()},...payments]})
      }
    }
  })
  const box=$('#repaid')
  box.innerHTML=payments.length?`<details><summary>Repayment history (${payments.length})</summary>
    ${payments.map((p,i)=>`<div class="payment"><span>${describe(p)}<br><small>${labelDate(p.date)}</small></span><strong>${money(p.amount)}</strong>${i===0?'<button class="muted">Undo</button>':''}</div>`).join('')}</details>`:''
  if(payments.length) $('button',box).onclick=()=>confirmChange('Undo repayment',`<p>Remove the latest payment of ${money(payments[0].amount)} from ${describe(payments[0])}?</p>`,()=>save({...group,repayments:payments.slice(1)}))
}
function parsePayment(input){
  const match=/^(\d{1,12})(?:\.(\d{0,2}))?$/.exec(input.trim())
  return match?Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')):0
}

const icons=['','🛺','🦊','🐼','🐯','🚀','🎧']
let preferences={}, profileRequest
function identity(){
  const icon=icons[preferences.icon]
  return (icon?'<span class="myIcon">'+icon+'</span>':avatar('',slot))+
    '<span>'+esc(preferences.nickname||names[slot])+'</span>'
}
function applyProfile(data){
  preferences=data
  $('.signout').innerHTML=identity()+'Sign out'
}
function loadProfile(){
  if(!profileRequest) profileRequest=api('profile').then(applyProfile).finally(()=>profileRequest=null)
  return profileRequest
}
$('.myProfile').onclick=async()=>{
  dialog('My profile','<p>Loading…</p>','profileSettings')
  const token=modal.lastElementChild
  try {await loadProfile()} catch(e){token.textContent=e.message;return}
  if(!token.isConnected)return
  const {nickname='',icon=0,budget=0}=preferences
  dialog('My profile',`<p>Only you see these settings. Your login and group name stay the same.</p>
    <form><label>Nickname<input name="nickname" maxlength="24" placeholder="${esc(names[slot])}" value="${esc(nickname)}"></label>
    <fieldset><legend>Avatar</legend><div class="iconChoices">${icons.map((symbol,i)=>`<label><input type="radio" name="icon" value="${i}" aria-label="${symbol||'Original portrait'}" ${icon===i?'checked':''}><span>${symbol||avatar('',slot)}</span></label>`).join('')}</div></fieldset>
    <label>Monthly budget (₹)<input name="budget" inputmode="decimal" placeholder="No limit" value="${budget?(budget/100).toFixed(2):''}"></label>
    <small>Applies to every month. Leave blank to remove.</small>
    <p role="alert"></p><div class="row"><button type="button" class="muted defaults">Reset</button><button class="primary">Save profile</button></div></form>`,'profileSettings')
  const form=$('form',modal), fields=form.elements
  $('.defaults',form).onclick=()=>{fields.nickname.value=fields.budget.value='';fields.icon.value='0'}
  form.onsubmit=handle($('.primary',form),async()=>{
    const value=fields.budget.value.trim(), budget=parseAmount(value)
    if(value&&!budget)throw Error('Enter ₹0.01 to ₹10,00,00,000 with up to two decimal places.')
    applyProfile(await api('profile',{nickname:fields.nickname.value,icon:Number(fields.icon.value),budget}))
    if(form.isConnected)modal.close()
  },form)
}

document.querySelector(".mySpend").onclick=async()=>{
  dialog("My spending","<p>Loading…</p>","report personal")
  const pending=modal.lastElementChild
  let unavailable=false
  try {await loadProfile()} catch {unavailable=true}
  if(!pending.isConnected)return
  const current=today().slice(0,7)
  const months=[...new Set([current,...group.items.map(periodOf),...(group.repayments||[]).map(periodOf)])].sort().reverse()
  dialog('My spending',`<div class="row personalHead"><div class="person">${identity()}</div>
    <select aria-label="Spending month">${months.map(m=>`<option value="${m}">${labelMonth(m)}</option>`).join('')}<option value="">All time</option></select></div>
    ${unavailable?"<p>Profile unavailable. Budget may be out of date.</p>":""}
    <div class="personalBody" aria-live="polite"></div><button class="muted settingsLink">Edit profile & budget</button>`,'report personal')
  const select=$('select',modal)
  select.value=current
  $('.settingsLink').onclick=()=>$('.myProfile').click()
  function draw(){
    const {expenses,breakdown,spent,paid,balance}=personalReport(group,slot,select.value)
    const budget=select.value&&select.value!=='undated'?preferences.budget:0
    $('.personalBody').innerHTML=`<div class="reportTotal"><div><small>My share</small><strong>${money(spent,true)}</strong></div><div><small>I paid</small><strong>${money(paid,true)}</strong></div></div>
      ${budget?`<div class="row"><b>Budget · ${money(budget)}</b><span class="${spent>budget?'negative':'positive'}">${money(budget-spent)} ${spent>budget?'over':'left'}</span></div><progress aria-label="Budget used" max="${budget}" value="${Math.min(spent,budget)}"></progress>`:''}
      <p>Period balance after repayments · <b>${balance>0?'+':balance<0?'−':''}${money(balance,true)}</b></p>
      <h3>My share by category</h3>
      ${breakdown.map(({category,amount})=>`<div class="row"><b>${category}</b><span>${money(amount)}</span></div><progress aria-label="${category}" max="${spent}" value="${amount}"></progress>`).join('')||'<p>No expenses assigned to you for this period.</p>'}
      ${expenses.length?`<h3>My expenses · ${expenses.length}</h3>`:''}
      ${expenses.map(b=>`<div class="row spendItem"><div>${esc(b.title)}<br><small>${labelDate(b.date)} · ${esc(b.category||'Other')}</small></div><b>${money(b.share[slot],true)}</b></div>`).join('')}`
  }
  select.onchange=draw
  draw()
}
